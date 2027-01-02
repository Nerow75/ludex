//! Builds PC non officiels de GTA VI (Tequila, LarpCity…), réunis sur une seule fiche. Ludex lance
//! ceux qui sont déjà sur ce PC : il n'en télécharge aucun, pas plus que les fichiers du jeu.

use super::versions::{self, Build};
use super::{Game, Launch, Platform, art_url, files, folders, local, manual};
use std::cmp::Reverse;
use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};
use std::time::SystemTime;

pub const ID: &str = "gta-vi";
pub const TITLE: &str = "Grand Theft Auto VI";
const GAME_EXE: &str = "game_scarlett_master.exe";
const SHADERS: &str = "shader-replace";
const LARP_ENGINE: &str = r"bin\larp.exe";
const SCRIPTS: [&str; 2] = ["series-s.cmd", "series-x.cmd"];
const MAX_DEPTH: usize = 2;

struct Runner {
    name: &'static str,
    hub: bool,
    sure: &'static [&'static str],
    likely: &'static [&'static str],
}

const fn runner(name: &'static str, sure: &'static [&'static str], likely: &'static [&'static str]) -> Runner {
    Runner { name, hub: false, sure, likely }
}

const RUNNERS: &[Runner] = &[
    Runner { name: "Americas Launcher", hub: true, sure: &["AmericasLauncher.exe"], likely: &[] },
    Runner { name: "XSEmu", hub: true, sure: &[r"bin\XSEmuLauncher.exe", "XSEmuLauncher.exe"], likely: &[] },
    runner("Tequila", &["tequila-launcher.exe"], &["tequila.exe"]),
    runner("Vodka Continued", &["vodka-continued-launcher.exe", "vodka-continued.exe"], &[]),
    runner("Vodka", &["vodka-launcher.exe"], &["vodka.exe"]),
    runner("Larp More Better", &["larp-launcher.exe"], &[]),
    runner("Darner", &[], &["darner.exe"]),
    runner("Clancy", &[], &["clancy.exe"]),
    runner("VIctory", &[], &["victory.exe", "victory-amd.exe"]),
];

/// Dossiers où Americas Launcher range ses builds, dans `%LOCALAPPDATA%`.
const KNOWN_DIRS: &[(&str, Option<&str>)] = &[
    ("CNF-Larp-Community", None),
    ("CNF-Larp", None),
    ("CNF-Larp-AMD", Some("Larp AMD")),
    ("vodka", None),
    ("revictory", Some("ReVIctory")),
    ("foxhound", Some("Foxhound")),
    ("gimzzylarp", Some("Gimzzy")),
];

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Found {
    pub name: &'static str,
    hub: bool,
    dir: PathBuf,
    starts: Vec<PathBuf>,
    engine: PathBuf,
}

impl Found {
    pub fn start(&self) -> &Path {
        &self.starts[0]
    }
}

fn file(dir: &Path, name: &str) -> Option<PathBuf> {
    Some(dir.join(files::native(name))).filter(|p| p.is_file())
}

fn larp_scripts(dir: &Path) -> Option<(Vec<PathBuf>, PathBuf)> {
    let engine = file(dir, LARP_ENGINE)?;
    let starts: Vec<PathBuf> = SCRIPTS.iter().filter_map(|name| file(dir, name)).collect();
    (!starts.is_empty()).then_some((starts, engine))
}

fn known_name(dir: &Path) -> Option<&'static str> {
    let folder = files::folder_name(dir);
    KNOWN_DIRS.iter().find(|(known, _)| folder.eq_ignore_ascii_case(known)).and_then(|&(_, name)| name)
}

/// Un dossier du chemin parle-t-il de GTA VI ?
fn named_after_game(dir: &Path) -> bool {
    dir.components().any(|c| {
        let Component::Normal(part) = c else { return false };
        let words: String = part.to_string_lossy().chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase();
        ["gtavi", "gta6", "grandtheftautovi", "grandtheftauto6"].iter().any(|n| words.contains(n))
    })
}

/// Build posé dans ce dossier. `trusted` : le contexte dit déjà que c'est GTA VI, un nom de fichier
/// courant (`victory.exe`) suffit alors.
fn identify_in(dir: &Path, trusted: bool) -> Option<Found> {
    let found = |name: &'static str, hub: bool, starts: Vec<PathBuf>, engine: PathBuf| Found { name: known_name(dir).unwrap_or(name), hub, dir: dir.to_path_buf(), starts, engine };
    if let Some((starts, engine)) = larp_scripts(dir) {
        return Some(found("LarpCity", false, starts, engine));
    }
    let trusted = trusted || named_after_game(dir) || dir.join(SHADERS).is_dir();
    RUNNERS.iter().find_map(|r| {
        let likely = if trusted { r.likely } else { &[] };
        let exe = r.sure.iter().chain(likely).find_map(|name| file(dir, name))?;
        Some(found(r.name, r.hub, vec![exe.clone()], exe))
    })
}

pub fn identify(dir: &Path) -> Option<Found> {
    identify_in(dir, false)
}

/// Un nom de fichier qui mérite de regarder le dossier de plus près (`finder.rs`).
pub fn is_hint(name: &str) -> bool {
    let sure = RUNNERS.iter().flat_map(|r| r.sure).filter(|s| !s.contains('\\'));
    SCRIPTS.iter().chain(sure).any(|known| name.eq_ignore_ascii_case(known))
}

/// Script de lancement d'un build, à côté de son moteur : le seul fichier lancé qui n'est pas un `.exe`.
pub fn is_script(path: &Path) -> bool {
    let named = path.file_name().and_then(|n| n.to_str()).is_some_and(|n| SCRIPTS.iter().any(|s| n.eq_ignore_ascii_case(s)));
    named && path.is_file() && path.parent().is_some_and(|dir| file(dir, LARP_ENGINE).is_some())
}

/// Moteur d'un build qui se lance par ses scripts : jamais proposé seul, il démarrerait sans réglages.
pub fn is_script_engine(exe: &Path) -> bool {
    exe.ends_with(files::native(LARP_ENGINE)) && exe.ancestors().nth(2).is_some_and(|dir| larp_scripts(dir).is_some())
}

pub fn holds_game_files(dir: &Path) -> bool {
    dir.join(GAME_EXE).is_file()
}

fn builds_in(root: &Path, trusted: bool) -> Vec<Found> {
    let mut dirs = Vec::new();
    let mut stack = vec![(root.to_path_buf(), 0usize)];
    let mut trusted = trusted;
    while let Some((dir, depth)) = stack.pop() {
        let game = holds_game_files(&dir);
        trusted |= game;
        if depth < MAX_DEPTH && (game || local::loose_exes(&dir).is_empty()) {
            stack.extend(files::subdirs(&dir).into_iter().filter(|d| is_open(d)).map(|d| (d, depth + 1)));
        }
        dirs.push(dir);
    }
    let mut found: Vec<Found> = Vec::new();
    for dir in dirs {
        if !found.iter().any(|f| dir.starts_with(&f.dir)) {
            found.extend(identify_in(&dir, trusted));
        }
    }
    found
}

pub fn has_builds(dir: &Path) -> bool {
    !builds_in(dir, false).is_empty()
}

fn is_open(dir: &Path) -> bool {
    let name = files::folder_name(dir).to_lowercase();
    !name.starts_with('.') && !local::NOT_GAME_DIR.contains(&name.as_str()) && !local::is_move_leftover(dir)
}

fn modified(path: &Path) -> Option<SystemTime> {
    path.metadata().and_then(|m| m.modified()).ok()
}

fn label(found: &Found, start: &Path) -> String {
    let version = versions::split(&files::folder_name(&found.dir)).label.filter(|l| l.contains('.'));
    let name = version.map_or_else(|| found.name.to_string(), |v| format!("{} {v}", found.name));
    match start.file_name().and_then(|n| n.to_str()).map(str::to_lowercase).as_deref() {
        Some("series-s.cmd") => tr!("{name}, Series S (12 Go de VRAM ou moins)", "{name}, Series S (12 GB of VRAM or less)"),
        Some("series-x.cmd") => tr!("{name}, Series X (16 Go de VRAM ou plus)", "{name}, Series X (16 GB of VRAM or more)"),
        _ => name,
    }
}

/// Une fiche pour tous les builds : un launcher qui les gère d'abord, puis le plus récent.
fn card(mut found: Vec<Found>) -> Option<Game> {
    let mut seen = HashSet::new();
    found.retain(|f| seen.insert(super::dir_key(&f.dir.to_string_lossy())));
    found.sort_by_cached_key(|f| (!f.hub, Reverse(modified(&f.engine)), f.dir.clone()));
    let first = found.first()?;
    let mut game = Game::new(Platform::Other, ID, TITLE, Launch::Exec { path: first.start().to_path_buf(), args: Vec::new() });
    game.install_dir = Some(first.dir.to_string_lossy().into_owned());
    game.version = Some(label(first, first.start()));
    game.icon_url = Some(art_url(&game, "icon"));
    game.local_art.icon = Some(first.engine.clone());
    let builds = found.iter().flat_map(|f| f.starts.iter().map(|s| Build { label: label(f, s), dir: Some(f.dir.clone()), exe: s.clone() })).collect();
    folders::add_builds(&mut game, builds);
    Some(game)
}

fn usual_places(local: &Path, drives: &[PathBuf]) -> Vec<PathBuf> {
    let known = KNOWN_DIRS.iter().map(|(name, _)| local.join(name));
    let ports = drives.iter().flat_map(|d| files::subdirs(&d.join("ViceLauncher").join("ports"))).map(|d| d.join("app"));
    known.chain(ports).filter(|d| d.is_dir()).collect()
}

/// La fiche, et les dossiers candidats qu'elle prend à la source « Autres ».
pub(super) fn scan(candidates: &[PathBuf]) -> (Option<Game>, Vec<PathBuf>) {
    scan_in(candidates, usual_places(&files::local_data(), &crate::drives::ready()))
}

fn scan_in(candidates: &[PathBuf], usual: Vec<PathBuf>) -> (Option<Game>, Vec<PathBuf>) {
    let mut found: Vec<Found> = usual.iter().flat_map(|d| builds_in(d, true)).collect();
    let mut taken = Vec::new();
    for dir in candidates {
        let here = builds_in(dir, false);
        if !here.is_empty() {
            taken.push(dir.clone());
            found.extend(here);
        } else if holds_game_files(dir) {
            taken.push(dir.clone());
            super::skip(&files::folder_name(dir), tr_str!("Fichiers de GTA VI, lancés par un build PC (Tequila, LarpCity…)", "GTA VI files, launched by a PC build (Tequila, LarpCity…)"));
        }
    }
    (card(found), taken)
}

/// Nom du build qui fait tourner GTA VI, pour le statut Discord : celui du processus vu, sinon
/// celui que Ludex lance.
pub fn running_name(game: &Game, process: Option<&str>) -> Option<&'static str> {
    if game.platform != Platform::Other || (game.platform_id != ID && game.title != TITLE) {
        return None;
    }
    let Launch::Exec { path, .. } = &game.launch else { return None };
    let build = process.and_then(|p| folders::build_of(game, Path::new(p))).or_else(|| folders::build_of(game, path));
    let dir = build.and_then(|b| b.dir.clone()).unwrap_or_else(|| manual::game_dir(path));
    identify_in(&dir, true).map(|f| f.name)
}

#[cfg(test)]
mod tests {
    use super::super::folders::testing::tree;
    use super::*;

    fn names(root: &Path, trusted: bool) -> Vec<&'static str> {
        let mut names: Vec<_> = builds_in(root, trusted).into_iter().map(|f| f.name).collect();
        names.sort();
        names
    }

    fn launched(game: &Game) -> String {
        let Launch::Exec { path, .. } = &game.launch else { panic!() };
        files::folder_name(path)
    }

    #[test]
    fn recognises_each_build_by_its_files() {
        let root = tree(
            "vi-noms",
            &[
                "a/tequila-launcher.exe",
                "a/tequila.exe",
                "b/vodka-launcher.exe",
                "b/vodka.exe",
                "c/vodka-continued-launcher.exe",
                "d/larp-launcher.exe",
                "d/bin/larp.exe",
                "e/series-s.cmd",
                "e/series-x.cmd",
                "e/configure.cmd",
                "e/bin/larp.exe",
                "f/AmericasLauncher.exe",
                "g/bin/XSEmuLauncher.exe",
                "h/victory.exe",
                "h/shader-replace/x.bin",
            ],
        );
        let name = |dir: &str| identify(&root.join(dir)).map(|f| f.name);
        assert_eq!(
            ["a", "b", "c", "d", "e", "f", "g", "h"].map(name),
            ["Tequila", "Vodka", "Vodka Continued", "Larp More Better", "LarpCity", "Americas Launcher", "XSEmu", "VIctory"].map(Some)
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn common_names_need_a_clue() {
        let root = tree("vi-indices", &["Victory/victory.exe", "Scripts/series-s.cmd", "Jeu/victory.exe", "Jeu/game/game_scarlett_master.exe", "GTA VI/darner.exe"]);
        assert!(builds_in(&root.join("Victory"), false).is_empty());
        assert!(builds_in(&root.join("Scripts"), false).is_empty());
        assert!(!is_script(&root.join("Scripts").join("series-s.cmd")));
        assert_eq!(names(&root.join("Victory"), true), ["VIctory"]);
        assert_eq!(names(&root.join("GTA VI"), false), ["Darner"]);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn one_card_for_every_build() {
        let root = tree(
            "vi-fiche",
            &[
                "Jeux/GTA VI/game/game_scarlett_master.exe",
                "Jeux/GTA VI/tequila-win64/tequila-launcher.exe",
                "Jeux/GTA VI/tequila-win64/tequila.exe",
                "Jeux/GTA VI/Larp/series-s.cmd",
                "Jeux/GTA VI/Larp/series-x.cmd",
                "Jeux/GTA VI/Larp/bin/larp.exe",
                "Jeux/Dump/game_scarlett_master.exe",
                "Jeux/Hades/Hades.exe",
                "Local/foxhound/victory.exe",
            ],
        );
        let games = root.join("Jeux");
        let candidates = files::subdirs(&games);
        let (card, taken) = scan_in(&candidates, usual_places(&root.join("Local"), &[]));
        assert_eq!(taken, [games.join("Dump"), games.join("GTA VI")]);
        let card = card.unwrap();
        assert_eq!((card.id.as_str(), card.title.as_str()), ("other:gta-vi", TITLE));
        let mut labels: Vec<&str> = card.builds.iter().map(|b| b.label.split(" (").next().unwrap()).collect();
        labels.sort();
        assert_eq!(labels, ["Foxhound", "LarpCity, Series S", "LarpCity, Series X", "Tequila"]);
        assert!(card.version.is_some() && card.install_dir.is_some());
        assert!(scan_in(&[games.join("Hades")], Vec::new()).0.is_none());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_launcher_that_manages_builds_comes_first() {
        let root = tree("vi-ordre", &["Americas/AmericasLauncher.exe", "larp-v1.3.1/series-s.cmd", "larp-v1.3.1/bin/larp.exe"]);
        let dirs = files::subdirs(&root);
        let card = scan_in(&dirs, Vec::new()).0.unwrap();
        assert_eq!(launched(&card), "AmericasLauncher.exe");
        let larp = scan_in(&[root.join("larp-v1.3.1")], Vec::new()).0.unwrap();
        assert_eq!(launched(&larp), "series-s.cmd");
        assert!(larp.version.unwrap().starts_with("LarpCity v1.3.1, Series S"));
        assert!(is_script(&root.join("larp-v1.3.1").join("series-s.cmd")));
        assert!(is_script_engine(&root.join("larp-v1.3.1").join("bin").join("larp.exe")));
        assert!(!is_script_engine(&root.join("larp-v1.3.1").join("series-s.cmd")));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn names_the_build_that_runs() {
        let root = tree("vi-tourne", &["Americas/AmericasLauncher.exe", "tequila/tequila-launcher.exe", "tequila/tequila.exe", "Hades/Hades.exe"]);
        let card = scan_in(&files::subdirs(&root), Vec::new()).0.unwrap();
        let process = root.join("tequila").join("tequila.exe").to_string_lossy().into_owned();
        assert_eq!(running_name(&card, Some(&process)), Some("Tequila"));
        assert_eq!(running_name(&card, None), Some("Americas Launcher"));
        assert_eq!(running_name(&card, Some(r"c:\ailleurs\x.exe")), Some("Americas Launcher"));
        let hades = Game::new(Platform::Other, "hades", "Hades", Launch::Exec { path: root.join("Hades").join("Hades.exe"), args: Vec::new() });
        assert_eq!(running_name(&hades, None), None);
        let _ = std::fs::remove_dir_all(&root);
    }
}
