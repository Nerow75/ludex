//! Jeux installés hors des launchers déjà pris en charge, trouvés dans les dossiers de jeux.
//!
//! Dossiers lus : les sous-dossiers des dossiers « Jeux » ou « Games » à la racine de chaque
//! lecteur (un dossier « Jeux Epic » à l'intérieur est lu de la même façon), plus les
//! emplacements d'installation déclarés dans la désinstallation Windows quand ils contiennent un
//! jeu reconnaissable. Chaque dossier est ensuite rangé :
//! - Battle.net : `.product.db` et `.build.info` à la racine (voir `battlenet.rs`) ;
//! - EA : `__Installer\installerdata.xml` (voir `ea.rs`) ;
//! - Autres : exécutable principal choisi par score (nom proche du dossier, profondeur, taille).

use super::folders::{self, Content};
use super::versions::{self, Build};
use super::{art_url, engines, online, Game, Launch, LocalArt, Platform};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

/// Profondeur maximale de recherche de l'exécutable sous le dossier du jeu.
const MAX_DEPTH: usize = 3;

/// Nature d'un dossier de jeu.
#[derive(Debug, PartialEq, Eq)]
pub enum Kind {
    Battlenet,
    Ea(PathBuf),
    Other,
}

/// Range un dossier selon les fichiers laissés par son launcher.
pub fn kind(dir: &Path) -> Kind {
    if dir.join(".product.db").is_file() && dir.join(".build.info").is_file() {
        return Kind::Battlenet;
    }
    if let Some(xml) = find_installer_data(dir) {
        return Kind::Ea(xml);
    }
    Kind::Other
}

/// `__Installer\installerdata.xml`, à la racine ou un niveau plus bas (`FIFA\EA SPORTS FC 24\…`).
fn find_installer_data(dir: &Path) -> Option<PathBuf> {
    let direct = dir.join(r"__Installer\installerdata.xml");
    if direct.is_file() {
        return Some(direct);
    }
    subdirs(dir).into_iter().map(|d| d.join(r"__Installer\installerdata.xml")).find(|p| p.is_file())
}

pub(super) fn subdirs(dir: &Path) -> Vec<PathBuf> {
    let mut list: Vec<PathBuf> = fs::read_dir(dir)
        .map(|it| it.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect())
        .unwrap_or_default();
    list.sort();
    list
}

/// Un nom de dossier qui annonce une bibliothèque de jeux : « Jeux », « Games », « Jeux SSD », « My Games »…
/// Les dossiers Xbox (`XboxGames`) sont lus par la source Xbox.
pub fn is_library_name(name: &str) -> bool {
    let n = name.to_lowercase();
    !n.contains("xbox") && (n.split(|c: char| !c.is_alphanumeric()).any(|w| w == "jeux" || w == "jeu" || w == "games" || w == "game"))
}

/// Liste des dossiers candidats gardée pendant un scan, avec l'heure où elle a été établie.
static CANDIDATES: std::sync::Mutex<Option<(std::time::Instant, Found)>> = std::sync::Mutex::new(None);

#[derive(Clone, Debug, Default)]
struct Found {
    dirs: Vec<PathBuf>,
    chosen: Content,
}

fn found() -> Found {
    let mut cache = CANDIDATES.lock().unwrap_or_else(|e| e.into_inner());
    match cache.as_ref() {
        Some((at, found)) if at.elapsed() < std::time::Duration::from_secs(10) => found.clone(),
        _ => {
            let found = find_candidates();
            *cache = Some((std::time::Instant::now(), found.clone()));
            found
        }
    }
}

/// Dossiers candidats. EA, Battle.net et « Autres » les demandent tour à tour pendant un même
/// scan : la liste est gardée quelques secondes pour ne parcourir les disques qu'une fois.
pub fn candidates() -> Vec<PathBuf> {
    let list = found().dirs;
    // Dossier d'un jeu GOG en cours d'installation : jamais pris pour un jeu « Autres » à moitié
    // écrit (la surveillance voit le dossier apparaître pendant l'installation).
    let installing = INSTALLING.lock().unwrap_or_else(|e| e.into_inner()).clone();
    // Copie en cours ou ancien dossier d'un jeu déplacé (`game_move.rs`) : jamais un jeu.
    let list = list.into_iter().filter(|d| !is_move_leftover(d));
    match installing {
        Some(dir) => list.filter(|d| !same_dir(d, &dir)).collect(),
        None => list.collect(),
    }
}

/// Suffixes des dossiers de travail d'un déplacement de jeu : copie en cours, ancien dossier.
pub const MOVE_SUFFIXES: [&str; 2] = [".ludex-tmp", ".ludex-old"];

/// Dossier de travail d'un déplacement (nom qui finit par un suffixe de `MOVE_SUFFIXES`).
pub fn is_move_leftover(dir: &Path) -> bool {
    dir.file_name()
        .and_then(|n| n.to_str())
        .map(str::to_ascii_lowercase)
        .is_some_and(|n| MOVE_SUFFIXES.iter().any(|s| n.ends_with(s)))
}

/// Dossier d'installation en cours (installeur GOG lancé par Ludex).
static INSTALLING: std::sync::Mutex<Option<PathBuf>> = std::sync::Mutex::new(None);

/// Pose ou retire le dossier en cours d'installation.
pub fn set_installing(dir: Option<&Path>) {
    *INSTALLING.lock().unwrap_or_else(|e| e.into_inner()) = dir.map(Path::to_path_buf);
}

fn same_dir(a: &Path, b: &Path) -> bool {
    let norm = |p: &Path| p.to_string_lossy().trim_end_matches(['\\', '/']).to_lowercase();
    norm(a) == norm(b)
}

/// Oublie la liste des dossiers candidats : un nouveau scan relit les disques (jeu tout juste installé).
pub fn forget_candidates() {
    *CANDIDATES.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

fn drive_libraries() -> Vec<PathBuf> {
    crate::drives::ready()
        .iter()
        .flat_map(|root| subdirs(root))
        .filter(|d| d.file_name().and_then(|n| n.to_str()).is_some_and(is_library_name))
        .collect()
}

/// Une bibliothèque dans la bibliothèque (« Jeux Epic ») : ses sous-dossiers sont des jeux.
fn is_nested_library(dir: &Path) -> bool {
    let name = dir.file_name().and_then(|n| n.to_str()).unwrap_or("");
    is_library_name(name) && kind(dir) == Kind::Other && !has_exe(dir)
}

/// Dossiers dont chaque sous-dossier direct est un jeu : bibliothèques à la racine des lecteurs
/// et bibliothèques qu'elles contiennent. Surveillés pour repérer un jeu ajouté ou supprimé.
pub fn automatic_libraries() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for root in drive_libraries() {
        let nested: Vec<PathBuf> = subdirs(&root).into_iter().filter(|d| is_nested_library(d)).collect();
        dirs.push(root);
        dirs.extend(nested);
    }
    dirs
}

pub fn library_dirs() -> Vec<PathBuf> {
    let mut seen = HashSet::new();
    let chosen = folders::chosen().into_iter().flat_map(|root| folders::content(&root).libraries);
    automatic_libraries().into_iter().chain(chosen).filter(|d| seen.insert(super::dir_key(&d.to_string_lossy()))).collect()
}

/// Sous-dossiers des bibliothèques de jeux, puis emplacements de la désinstallation Windows.
fn find_candidates() -> Found {
    let mut seen = HashSet::new();
    let mut found = Vec::new();
    let mut push = |dir: PathBuf, found: &mut Vec<PathBuf>| {
        if seen.insert(super::dir_key(&dir.to_string_lossy())) {
            found.push(dir);
        }
    };
    for root in drive_libraries() {
        for dir in subdirs(&root) {
            if is_nested_library(&dir) {
                subdirs(&dir).into_iter().for_each(|d| push(d, &mut found));
            } else {
                push(dir, &mut found);
            }
        }
    }
    let mut chosen = Content::default();
    for root in folders::chosen() {
        let content = folders::content(&root);
        content.games.iter().for_each(|d| push(d.clone(), &mut found));
        chosen.libraries.extend(content.libraries);
        chosen.games.extend(content.games);
        chosen.files.extend(content.files);
    }
    for dir in uninstall_locations() {
        if kind(&dir) != Kind::Other || has_engine_marker(&dir) {
            push(dir, &mut found);
        }
    }
    Found { dirs: found, chosen }
}

fn has_exe(dir: &Path) -> bool {
    fs::read_dir(dir).map(|it| it.flatten().any(|e| is_exe(&e.path()))).unwrap_or(false)
}

pub(super) fn loose_exes(dir: &Path) -> Vec<PathBuf> {
    let mut list: Vec<PathBuf> = fs::read_dir(dir)
        .map(|it| it.flatten().map(|e| e.path()).filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(is_game_exe_name) && p.is_file()).collect())
        .unwrap_or_default();
    list.sort();
    list
}

fn is_exe(path: &Path) -> bool {
    path.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("exe")) && path.is_file()
}

fn has_engine_marker(dir: &Path) -> bool {
    engines::detect(dir).is_some() || dir.join("Engine").join("Binaries").is_dir() || subdirs(dir).iter().any(|d| engines::detect(d).is_some())
}

/// Emplacements d'installation déclarés à Windows (programmes installés), hors dossiers trop larges.
pub(super) fn uninstall_locations() -> Vec<PathBuf> {
    #[cfg(windows)]
    {
        use super::reg;
        let mut dirs = Vec::new();
        let paths = [
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
            r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
        ];
        let keys = paths.iter().filter_map(|p| reg::hklm(p)).chain(reg::hkcu(paths[0]));
        for root in keys {
            for (_, key) in reg::children(&root) {
                let Some(dir) = reg::string(&key, "InstallLocation") else { continue };
                let dir = PathBuf::from(dir.trim_matches('"').replace('/', "\\"));
                if dir.components().count() >= 3 && dir.is_dir() {
                    dirs.push(dir);
                }
            }
        }
        dirs
    }
    #[cfg(not(windows))]
    Vec::new()
}

/// Morceaux de nom d'exécutable qui ne lancent pas le jeu : installeurs, utilitaires, anti-triche…
const NOT_GAME_EXE: &[&str] = &[
    "unins", "setup", "install", "redist", "dotnet", "directx", "dxsetup", "crash", "report", "update", "patch", "helper",
    "service", "easyanticheat", "anticheat", "touchup", "cleanup", "activation", "editor", "server", "uplay", "ffmpeg",
    "qtwebengine", "prereq", "benchmark", "config", "settings", "cef", "notification", "overlay", "gdf", "dowser", "launcherpatcher",
    "vc_", "vcredist", "7z", "java", "python", "subprocess", "uploader", "diagnostic", "repair", "verify", "register",
    "toggler", "unlocker", "language", "changer", "sfv", "dx9",
];

/// Le nom d'exécutable peut-il être celui du jeu ?
pub fn is_game_exe_name(name: &str) -> bool {
    let name = name.to_lowercase();
    name.ends_with(".exe") && !NOT_GAME_EXE.iter().any(|n| name.contains(n))
}

/// Launchers installés comme des programmes : jamais présentés comme des jeux.
pub(super) const LAUNCHER_APPS: &[&str] = &[
    "ubisoftconnect", "ubisoftgamelauncher", "steam", "epicgameslauncher", "eaapp", "eadesktop", "origin", "battlenet",
    "goggalaxy", "rockstargameslauncher", "riotclient", "battleyelauncher", "paradoxlauncher", "curseforge", "overwolf",
    "ankamalauncher", "hoyoplay", "unityhub", "contentmanager", "amazongames", "itch",
    "heroic", "humbleapp", "igclient", "legacygameslauncher", "wgc", "prismlauncher", "atlauncher", "minecraftlauncher", "gamejoltclient",
    "plariumplay", "bfgclient", "oculusclient",
    "stove", "stovelauncher", "dmmgameplayer", "nexonlauncher", "gfclient", "gameforgeclient", "viveport", "googleplaygames", "wegame",
    "geforcenow", "moonlight", "modrinthapp",
];
/// Dossiers où l'exécutable du jeu ne se trouve jamais.
pub const NOT_GAME_DIR: &[&str] = &[
    "_redist", "redist", "_commonredist", "commonredist", "__installer", "installer_resources", "directx", "battleye",
    "easyanticheat", "eac", "prereq", "prerequisites", "support", "support64", "tools", "thirdparty", "dotnet", "vcredist",
];

fn compact(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase()
}

/// Score d'un exécutable : nom proche du dossier, peu profond, gros.
fn score(exe: &Path, depth: usize, folder: &str) -> i64 {
    let stem = compact(exe.file_stem().and_then(|s| s.to_str()).unwrap_or(""));
    let folder = compact(folder);
    let similar = stem.len() >= 3 && (folder.contains(&stem) || stem.contains(&folder));
    let size_mb = exe.metadata().map(|m| m.len() / 1_000_000).unwrap_or(0).min(400) as i64;
    let mut s = size_mb / 10 - 10 * depth as i64;
    if similar {
        s += 100;
    }
    if stem.ends_with("be") && stem.len() > 4 {
        s -= 5; // variante BattlEye : on préfère l'exécutable normal à nom égal
    }
    s
}

pub fn main_exe(dir: &Path) -> Option<PathBuf> {
    ranked_exes(dir).into_iter().next()
}

pub(super) fn ranked_exes(dir: &Path) -> Vec<PathBuf> {
    let folder = dir.file_name().and_then(|n| n.to_str()).unwrap_or("");
    let mut found: Vec<(i64, PathBuf)> = Vec::new();
    let mut stack = vec![(dir.to_path_buf(), 0usize)];
    while let Some((current, depth)) = stack.pop() {
        let Ok(entries) = fs::read_dir(&current) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_lowercase();
            if path.is_dir() {
                if depth < MAX_DEPTH && !NOT_GAME_DIR.contains(&name.as_str()) && !name.starts_with('.') {
                    stack.push((path, depth + 1));
                }
            } else if is_game_exe_name(&name) {
                found.push((score(&path, depth, folder), path));
            }
        }
    }
    let paths: HashSet<PathBuf> = found.iter().map(|(_, path)| path.with_extension("").into_os_string().to_ascii_lowercase().into()).collect();
    found.retain(|(_, path)| battleye_target(path).is_none_or(|game| paths.contains(&game)));
    found.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    found.into_iter().map(|(_, path)| path).collect()
}

fn battleye_target(exe: &Path) -> Option<PathBuf> {
    let path = exe.with_extension("").to_str()?.to_ascii_lowercase();
    path.strip_suffix("_be").map(PathBuf::from)
}

/// « CrusaderKing » → « Crusader King », « Bus_Simulator-21 » → « Bus Simulator 21 », « PokeMMO » reste entier.
pub fn pretty_folder(name: &str) -> String {
    let chars: Vec<char> = name.chars().map(|c| if c == '_' || c == '-' || c == '.' { ' ' } else { c }).collect();
    let mut out = String::new();
    for (i, &c) in chars.iter().enumerate() {
        if i > 0 {
            let p = chars[i - 1];
            let next_lower = chars.get(i + 1).is_some_and(|n| n.is_lowercase());
            let word = p.is_lowercase() && c.is_uppercase() && next_lower;
            let number = p.is_alphabetic() && c.is_ascii_digit();
            if (word || number) && !out.ends_with(' ') {
                out.push(' ');
            }
        }
        if !(c == ' ' && out.ends_with(' ')) {
            out.push(c);
        }
    }
    out.trim().to_string()
}

pub fn product_name(exe: &Path) -> Option<String> {
    let stem = compact(exe.file_stem()?.to_str()?);
    declared_names(exe).into_iter().find(|name| compact(name) != stem)
}

fn same_name_as_folder(names: Vec<String>, folder: &str) -> Option<String> {
    let folder = compact(folder);
    names.into_iter().find(|name| compact(name) == folder)
}

fn declared_names(exe: &Path) -> Vec<String> {
    version_names(exe).unwrap_or_default()
}

fn version_names(exe: &Path) -> Option<Vec<String>> {
    #[cfg(windows)]
    {
        use pelite::{FileMap, PeFile};
        let map = FileMap::open(exe).ok()?;
        let file = PeFile::from_bytes(&map).ok()?;
        let info = file.resources().ok()?.version_info().ok()?;
        let lang = *info.translation().first()?;
        const GENERIC: &[&str] = &["unrealengine", "unrealgame", "bootstrappackagedgame", "unityplayer", "unity", "game", "launcher", "application", "myproject", "newunityproject", "godotengine", "nwjs", "rgssplayer", "electron"];
        let names = ["ProductName", "FileDescription"]
            .into_iter()
            .filter_map(|key| info.value(lang, key))
            .map(|v| v.trim().trim_end_matches('\0').trim().to_string())
            .filter(|v| {
                let c = compact(v);
                !v.is_empty() && v.len() <= 60 && !v.to_lowercase().ends_with(".exe") && !GENERIC.contains(&c.as_str()) && !c.contains("battleye")
            })
            .collect();
        Some(names)
    }
    #[cfg(not(windows))]
    {
        let _ = exe;
        None
    }
}

/// Plus grande icône d'un exécutable, en PNG ou en fichier .ico d'une seule image, avec son type MIME.
pub fn exe_icon(exe: &Path) -> Option<(Vec<u8>, &'static str)> {
    #[cfg(windows)]
    {
        use pelite::{FileMap, PeFile};
        let map = FileMap::open(exe).ok()?;
        let file = PeFile::from_bytes(&map).ok()?;
        let resources = file.resources().ok()?;
        let (_, group) = resources.icons().flatten().next()?;
        // Largeur 0 = 256 px dans un répertoire d'icônes.
        let size = |w: u8| if w == 0 { 256 } else { w as u32 };
        let entry = group.entries().iter().max_by_key(|e| (size(e.bWidth), e.wBitCount))?;
        let image = group.image(entry.nId).ok()?;
        if image.starts_with(b"\x89PNG") {
            return Some((image.to_vec(), "image/png"));
        }
        // Image DIB : on l'enveloppe dans un .ico d'une seule entrée, que la WebView sait afficher.
        let mut ico = Vec::with_capacity(22 + image.len());
        ico.extend_from_slice(&[0, 0, 1, 0, 1, 0]);
        ico.extend_from_slice(&[entry.bWidth, entry.bHeight, entry.bColorCount, 0]);
        ico.extend_from_slice(&entry.wPlanes.to_le_bytes());
        ico.extend_from_slice(&entry.wBitCount.to_le_bytes());
        ico.extend_from_slice(&(image.len() as u32).to_le_bytes());
        ico.extend_from_slice(&22u32.to_le_bytes());
        ico.extend_from_slice(image);
        Some((ico, "image/x-icon"))
    }
    #[cfg(not(windows))]
    {
        let _ = exe;
        None
    }
}

/// Identifiant stable tiré du chemin : `e-jeux-frostpunk`.
pub fn path_id(dir: &Path) -> String {
    let key = super::dir_key(&dir.to_string_lossy());
    let mut id = String::new();
    for c in key.chars() {
        if c.is_ascii_alphanumeric() {
            id.push(c);
        } else if !id.ends_with('-') {
            id.push('-');
        }
    }
    id.trim_matches('-').to_string()
}

/// Titre sans information de version : le nom du dossier, ou celui de l'exécutable s'il est plus
/// complet (« EFT » → « Escape From Tarkov », « Schedule » → « Schedule I »).
pub(super) fn fallback_title(folder: &str, exe: &Path) -> String {
    let stem = exe.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    let stem = stem.strip_suffix("_BE").unwrap_or(stem);
    let name = versions::split(stem);
    let stem = if name.sure && !name.base.is_empty() { name.base.as_str() } else { stem };
    if compact(stem).len() > compact(folder).len() { pretty_folder(stem) } else { pretty_folder(folder) }
}

fn launcher_settings_title(dir: &Path) -> Option<String> {
    const MAX_SETTINGS: u64 = 1024 * 1024;
    let file = dir.join("launcher").join("launcher-settings.json");
    if file.metadata().ok()?.len() > MAX_SETTINGS {
        return None;
    }
    let text = fs::read_to_string(file).ok()?;
    let settings: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    super::manual::clean_title(settings.get("displayName")?.as_str()?)
}

fn own_folder(dir: &Path, exe: &Path) -> Option<String> {
    if has_exe(dir) {
        return None;
    }
    let own = super::manual::game_dir(exe);
    let name = own.file_name()?.to_str()?;
    let split = versions::split(name);
    let (inner, outer) = (compact(name), compact(dir.file_name()?.to_str()?));
    let related = inner.len() >= 4 && (outer.contains(&inner) || inner.contains(&outer));
    (own.parent() == Some(dir) && related && !split.sure && !split.base.is_empty()).then(|| name.to_string())
}

pub(super) fn build_in(dir: &Path, chosen: bool) -> Option<Game> {
    let versions = folders::versions_in(dir);
    let exe = match versions.first() {
        Some(build) => build.exe.clone(),
        None => main_exe(dir)?,
    };
    let folder = dir.file_name().and_then(|n| n.to_str()).unwrap_or("Jeu");
    let name = versions::split(folder);
    let parent = dir.parent().and_then(|p| p.file_name()).and_then(|n| n.to_str()).unwrap_or(folder);
    let shown = match (chosen && name.label.is_some(), name.base.is_empty()) {
        (true, true) => parent,
        (true, false) if name.sure => name.base.as_str(),
        _ => folder,
    };
    let title = product_name(&exe)
        .or_else(|| launcher_settings_title(dir))
        .or_else(|| same_name_as_folder(declared_names(&exe), shown))
        .unwrap_or_else(|| {
            let own = own_folder(dir, &exe).filter(|_| versions.is_empty());
            fallback_title(own.as_deref().unwrap_or(shown), &exe)
        });
    let names = [compact(&title), compact(exe.file_stem().and_then(|s| s.to_str()).unwrap_or(""))];
    if names.iter().any(|n| LAUNCHER_APPS.contains(&n.as_str())) {
        return None;
    }
    let id = match dir.parent().filter(|_| chosen) {
        Some(library) => folders::versioned_id(library, dir),
        None => path_id(dir),
    };
    let label = name.label.unwrap_or_else(|| folder.to_string());
    let mut game = Game::new(Platform::Other, &id, &title, Launch::Exec { path: exe.clone(), args: Vec::new() });
    game.install_dir = Some(dir.to_string_lossy().into_owned());
    game.version = versions.first().map(|b| b.label.clone()).or_else(|| (chosen && name.sure).then(|| label.clone()));
    game.builds = if versions.is_empty() { vec![Build { label, dir: Some(dir.to_path_buf()), exe }] } else { versions };
    Some(game)
}

/// Images locales posées sur le jeu, servies par le protocole `ludex` (jamais le chemin au front).
fn set_local_art(game: &mut Game, art: LocalArt) {
    if art.cover.is_some() {
        game.cover_url = Some(art_url(game, "cover"));
    }
    if art.hero.is_some() {
        game.hero_url = Some(art_url(game, "hero"));
    }
    if art.logo.is_some() {
        game.logo_url = Some(art_url(game, "logo"));
    }
    game.local_art = LocalArt { icon: game.local_art.icon.take(), ..art };
}

/// Images de l'Ankama Launcher (zaap) pour un dossier de jeu `<jeu>-<version>` (« Dofus-dofus3 ») :
/// `<zaap>\repositories\production\<jeu>\<version>\data` : `cover.jpg` (jaquette), `home_cover.jpg`
/// (image de fond), `logo.png`. Une image absente de la version est prise dans `main`. Noms faits
/// de lettres et de chiffres seulement, sinon rien.
fn ankama_art(zaap: &Path, dir_name: &str) -> LocalArt {
    let (game, release) = dir_name.split_once('-').unwrap_or((dir_name, "main"));
    let simple = |s: &str| !s.is_empty() && s.len() <= 40 && s.bytes().all(|b| b.is_ascii_alphanumeric());
    if !simple(game) || !simple(release) {
        return LocalArt::default();
    }
    let base = zaap.join(r"repositories\production").join(game.to_ascii_lowercase());
    let file = |name: &str| {
        [release.to_ascii_lowercase(), "main".to_string()]
            .iter()
            .map(|r| base.join(r).join("data").join(name))
            .find(|p| p.is_file())
    };
    LocalArt { cover: file("cover.jpg"), hero: file("home_cover.jpg"), logo: file("logo.png"), icon: None }
}

/// Image de fond du lanceur de FiveM et RedM : `<dossier>\<nom>.app\citizen\resources\background_main.jpg`.
fn cfx_art(dir: &Path, title: &str) -> LocalArt {
    let hero = dir.join(format!(r"{title}.app\citizen\resources\background_main.jpg"));
    LocalArt { hero: hero.is_file().then_some(hero), ..LocalArt::default() }
}

/// Jeux de lanceurs tiers et de mods connus, à emplacement fixe : FiveM, RedM, RAGE MP, Roblox,
/// Ankama, Pokeisland. Les images du lanceur sont reprises quand il en garde (Ankama, FiveM, RedM).
fn known_launchers() -> Vec<Game> {
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    let zaap = std::env::var_os("APPDATA").map(|d| PathBuf::from(d).join("zaap"));
    let mut games = Vec::new();
    // `via_launcher` : l'exécutable est un lanceur qui ne transmet pas d'options au jeu.
    let mut add = |id: &str, title: &str, dir: PathBuf, exe: PathBuf, art: LocalArt, via_launcher: bool| {
        if exe.is_file() {
            let mut g = Game::new(Platform::Other, id, title, Launch::Exec { path: exe, args: Vec::new() });
            g.install_dir = Some(dir.to_string_lossy().into_owned());
            g.via_launcher = via_launcher;
            set_local_art(&mut g, art);
            games.push(g);
        }
    };
    if let Some(local) = &local {
        for (id, title) in [("fivem", "FiveM"), ("redm", "RedM")] {
            let dir = local.join(title);
            add(id, title, dir.clone(), dir.join(format!("{title}.exe")), cfx_art(&dir, title), false);
        }
        // Roblox : la version la plus récente de l'application.
        let versions = local.join(r"Roblox\Versions");
        let player = subdirs(&versions)
            .into_iter()
            .map(|d| d.join("RobloxPlayerBeta.exe"))
            .filter(|p| p.is_file())
            .max_by_key(|p| p.metadata().and_then(|m| m.modified()).ok());
        if let Some(player) = player {
            add("roblox", "Roblox", local.join("Roblox"), player, LocalArt::default(), false);
        }
        // Jeux Ankama (Dofus, Wakfu…) : lancés par l'Ankama Launcher, qui gère la connexion.
        let ankama = local.join(r"Programs\Ankama Launcher\Ankama Launcher.exe");
        if ankama.is_file() {
            for dir in subdirs(&local.join("Ankama")) {
                let name = dir.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
                if has_exe(&dir) {
                    let art = zaap.as_deref().map(|z| ankama_art(z, &name)).unwrap_or_default();
                    add(&format!("ankama-{}", compact(&name)), &ankama_title(&name), dir, ankama.clone(), art, true);
                }
            }
        }
        let pokeisland = local.join(r"Programs\Pokeisland-Launcher");
        add("pokeisland", "Pokeisland", pokeisland.clone(), pokeisland.join("Pokeisland Launcher.exe"), LocalArt::default(), true);
    }
    #[cfg(windows)]
    if let Some(dir) = super::reg::hkcu(r"Software\RAGE-MP").and_then(|k| super::reg::string(&k, "rage_path")) {
        let dir = PathBuf::from(dir);
        add("ragemp", "RAGE Multiplayer", dir.clone(), dir.join("ragemp_v.exe"), LocalArt::default(), false);
    }
    games
}

/// Dossier Ankama (`Dofus-dofus3`, `Wakfu-main`) → titre du jeu.
fn ankama_title(dir: &str) -> String {
    let (game, release) = dir.split_once('-').unwrap_or((dir, ""));
    match release.to_lowercase().as_str() {
        "dofus3" => "Dofus 3".to_string(),
        "retro" => "Dofus Retro".to_string(),
        "beta" => format!("{game} (bêta)"),
        _ => pretty_folder(game),
    }
}

fn merge_titles(games: Vec<Game>) -> Vec<Game> {
    let mut kept: Vec<Game> = Vec::new();
    for game in games {
        let title = compact(&game.title);
        match kept.iter_mut().find(|g| compact(&g.title) == title) {
            Some(first) if !first.builds.is_empty() && !game.builds.is_empty() => folders::add_builds(first, game.builds),
            Some(_) => super::skip(&game.title, tr_str!("Même titre déjà vu dans un autre dossier", "Same title already found in another folder")),
            None => kept.push(game),
        }
    }
    kept
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    let mut games = known_launchers();
    let chosen = found().chosen;
    let is_chosen = |dir: &Path| chosen.games.iter().any(|d| same_dir(d, dir)) && !folders::chosen().iter().any(|root| same_dir(root, dir));
    let online: Vec<(PathBuf, Game)> = online::scan().into_iter().filter(|(dir, _)| !chosen.games.iter().any(|d| online::overlaps(d, dir))).collect();
    let is_online = |dir: &Path| online.iter().any(|(known, _)| online::overlaps(known, dir));
    let mut built = Vec::new();
    let candidates = candidates();
    let (vi, vi_dirs) = super::vi_builds::scan(&candidates);
    games.extend(vi);
    for dir in candidates.iter().filter(|d| !vi_dirs.contains(d) && kind(d) == Kind::Other && !is_online(d)) {
        // Dossier d'un émulateur (source « Émulation ») : ses jeux sont les ROMs, pas lui.
        if super::emulation::is_emulator_dir(dir) {
            let folder = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            super::skip(&folder, tr_str!("Émulateur (source Émulation)", "Emulator (Emulation source)"));
            continue;
        }
        match build_in(dir, is_chosen(dir)) {
            Some(game) => built.push(game),
            None => {
                let folder = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                let reason = if main_exe(dir).is_some() {
                    tr_str!("Launcher, pas un jeu", "Launcher, not a game")
                } else {
                    tr_str!("Aucun exécutable de jeu dans le dossier", "No game executable in the folder")
                };
                super::skip(&folder, reason);
            }
        }
    }
    for library in &chosen.libraries {
        built.extend(chosen.files.iter().filter(|f| f.parent() == Some(library.as_path())).filter_map(|f| folders::single_file(library, f)));
    }
    games.extend(online.into_iter().map(|(_, game)| game));
    games.extend(folders::group(built));
    let games = merge_titles(games);
    Ok(Some(games))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tree(files: &[&str]) -> PathBuf {
        static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let number = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let root = std::env::temp_dir().join(format!("ludex-local-{}-{number}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        for f in files {
            let path = root.join(f);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, b"").unwrap();
        }
        root
    }

    #[test]
    fn picks_the_game_executable() {
        let root = tree(&[
            r"Cyberpunk 2077\setup_redlauncher.exe",
            r"Cyberpunk 2077\REDprelauncher.exe",
            r"Cyberpunk 2077\unins000.exe",
            r"Cyberpunk 2077\bin\x64\Cyberpunk2077.exe",
            r"Cyberpunk 2077\_Redist\vcredist_x64.exe",
            r"Cyberpunk 2077\BattlEye\BEService_x64.exe",
        ]);
        let exe = main_exe(&root.join("Cyberpunk 2077")).unwrap();
        assert!(exe.ends_with(r"bin\x64\Cyberpunk2077.exe"), "{exe:?}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn prefers_the_normal_exe_over_battleye() {
        let root = tree(&[r"EFT\EscapeFromTarkov.exe", r"EFT\EscapeFromTarkov_BE.exe", r"EFT\UnityCrashHandler64.exe"]);
        assert!(main_exe(&root.join("EFT")).unwrap().ends_with("EscapeFromTarkov.exe"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_battleye_launcher_alone_is_not_a_game() {
        let root = tree(&[r"EFT\EscapeFromTarkov_BE.exe", r"EFT\UnityCrashHandler64.exe", r"EFT\NLog\NLog.dll", r"EFT\Logs\a.log"]);
        assert_eq!(main_exe(&root.join("EFT")), None);
        assert!(build_in(&root.join("EFT"), false).is_none());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn titles_come_from_the_best_source() {
        let root = tree(&[
            r"CrusaderKing\binaries\ck3.exe",
            r"CrusaderKing\launcher\launcher-settings.json",
            r"Aassassins_Creed_Unity\Assassin's Creed Unity\ACU.exe",
            r"Schedule\game\Schedule I.exe",
            r"MonJeu\MonJeu 1.2.0\bin\mj.exe",
            r"Autre\Outil Divers\zz.exe",
        ]);
        let settings = root.join(r"CrusaderKing\launcher\launcher-settings.json");
        let title = |folder: &str| build_in(&root.join(folder), false).unwrap().title;
        fs::write(&settings, r#"{"gameId":"ck3","displayName":"Crusader Kings III"}"#).unwrap();
        assert_eq!(title("CrusaderKing"), "Crusader Kings III");
        fs::write(&settings, r#"{"displayName":3}"#).unwrap();
        assert_eq!(title("CrusaderKing"), "Crusader King");
        assert_eq!(title("Aassassins_Creed_Unity"), "Assassin's Creed Unity");
        assert_eq!(title("Schedule"), "Schedule I");
        assert_eq!(title("MonJeu"), "Mon Jeu");
        assert_eq!(title("Autre"), "Autre");
        assert_eq!(same_name_as_folder(vec!["Bansight".into()], "BanSight").as_deref(), Some("Bansight"));
        assert_eq!(same_name_as_folder(vec!["USF7".into()], "XDefiant"), None);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn classifies_folders() {
        let root = tree(&[
            r"StarCraft II\.product.db",
            r"StarCraft II\.build.info",
            r"FIFA\EA SPORTS FC 24\__Installer\installerdata.xml",
            r"Frostpunk\Frostpunk.exe",
        ]);
        assert_eq!(kind(&root.join("StarCraft II")), Kind::Battlenet);
        assert!(matches!(kind(&root.join("FIFA")), Kind::Ea(_)));
        assert_eq!(kind(&root.join("Frostpunk")), Kind::Other);
        let game = build_in(&root.join("Frostpunk"), false).unwrap();
        assert_eq!(game.platform, Platform::Other);
        assert_eq!(game.title, "Frostpunk");
        assert!(game.id.starts_with("other:") && game.id.ends_with("frostpunk"));
        assert!(build_in(&root.join("StarCraft II"), false).is_none()); // aucun exécutable
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn names_and_libraries() {
        assert_eq!(pretty_folder("CrusaderKing"), "Crusader King");
        assert_eq!(pretty_folder("Bus_Simulator-21"), "Bus Simulator 21");
        assert_eq!(pretty_folder("FootballManager2024"), "Football Manager 2024");
        assert_eq!(pretty_folder("PokeMMO"), "PokeMMO");
        assert_eq!(fallback_title("EFT", Path::new(r"C:\EFT\EscapeFromTarkov_BE.exe")), "Escape From Tarkov");
        assert_eq!(fallback_title("Frostpunk", Path::new(r"C:\F\Frostpunk.exe")), "Frostpunk");
        assert!(is_library_name("Jeux SSD") && is_library_name("Games") && is_library_name("Jeux Epic"));
        assert!(!is_library_name("XboxGames") && !is_library_name("Gameplay") && !is_library_name("Logiciel SSD"));
        assert_eq!(ankama_title("Dofus-dofus3"), "Dofus 3");
        assert_eq!(ankama_title("Wakfu-main"), "Wakfu");
        assert_eq!(path_id(Path::new(r"E:\Jeux\Need for Speed(TM) Rivals\")), "e-jeux-need-for-speed-tm-rivals");
    }

    #[test]
    fn finds_launcher_art_of_ankama_and_cfx_games() {
        let zaap = std::env::temp_dir().join(format!("ludex-zaap-{}", std::process::id()));
        let _ = fs::remove_dir_all(&zaap);
        let data = |release: &str| zaap.join(r"repositories\production\dofus").join(release).join("data");
        for (release, files) in [("dofus3", &["cover.jpg", "home_cover.jpg"][..]), ("main", &["cover.jpg", "logo.png"][..])] {
            fs::create_dir_all(data(release)).unwrap();
            for f in files {
                fs::write(data(release).join(f), b"").unwrap();
            }
        }
        let art = ankama_art(&zaap, "Dofus-dofus3");
        assert_eq!(art.cover, Some(data("dofus3").join("cover.jpg")));
        assert_eq!(art.hero, Some(data("dofus3").join("home_cover.jpg")));
        // Absente de la version : prise dans `main`.
        assert_eq!(art.logo, Some(data("main").join("logo.png")));
        assert!(ankama_art(&zaap, "Wakfu-main").cover.is_none());
        // Aucun nom bizarre ne sort du dossier de zaap.
        assert!(ankama_art(&zaap, "..-dofus3").cover.is_none());
        assert!(ankama_art(&zaap, "Dofus-..").cover.is_none());

        let mut game = Game::new(Platform::Other, "ankama-dofusdofus3", "Dofus 3", Launch::Uri(String::new()));
        game.local_art.icon = Some(PathBuf::from("dofus.exe"));
        set_local_art(&mut game, art);
        assert_eq!(game.cover_url, Some(art_url(&game, "cover")));
        assert!(game.hero_url.is_some() && game.logo_url.is_some());
        assert_eq!(game.local_art.icon, Some(PathBuf::from("dofus.exe")));

        let cfx = zaap.join("FiveM");
        fs::create_dir_all(cfx.join(r"FiveM.app\citizen\resources")).unwrap();
        assert!(cfx_art(&cfx, "FiveM").hero.is_none());
        fs::write(cfx.join(r"FiveM.app\citizen\resources\background_main.jpg"), b"").unwrap();
        let art = cfx_art(&cfx, "FiveM");
        assert!(art.hero.is_some() && art.cover.is_none());
        let _ = fs::remove_dir_all(&zaap);
    }
}
