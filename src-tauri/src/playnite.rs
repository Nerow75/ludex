//! Import depuis Playnite : temps de jeu, statuts et favoris, pour changer d'application sans
//! repartir de zéro.
//!
//! Playnite garde sa bibliothèque dans des fichiers LiteDB (`playnite/litedb.rs`), un par sujet :
//! `games.db` (les jeux) et `completionstatuses.db` (le nom des statuts), dans le dossier de
//! `DatabasePath` de son `config.json`. Ludex les lit sans jamais rien y écrire.
//!
//! Deux temps, comme l'import d'un export (`transfer.rs`) : `import_playnite` trouve le dossier
//! (ou ouvre le sélecteur natif : aucun chemin ne passe par le front), lit et renvoie un aperçu ;
//! `apply_playnite` fait une copie de sécurité, puis ajoute ce qui manque. Rien n'est remplacé :
//! un statut déjà choisi dans Ludex reste, le temps de jeu gardé est le plus grand des deux
//! (jamais la somme), donc refaire l'import ne change rien. Steam et GOG Galaxy gardent leur
//! propre chiffre (`Game.playtime_source`).

mod litedb;

use crate::collections::Status;
use crate::library::manual::clean_title;
use crate::library::{Game, Launch, Platform, PlaytimeSource, ScanResult, dir_key};
use crate::saves::normalize_title;
use crate::store::UserData;
use crate::{AppState, blocking, lock, save_and_rescan, transfer, wait_scan};
use litedb::Value;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const GAMES: &str = "games.db";
const STATUSES: &str = "completionstatuses.db";
const CONFIG: &str = "config.json";
const MAX_CONFIG: u64 = 4 * 1024 * 1024;
const MAX_GAMES: usize = 100_000;
/// En dessous, le temps de jeu s'affiche « 0 min » : rien à reprendre.
const MIN_SECS: u64 = 60;
/// Au-delà (dix ans de jeu sans pause), chiffre jugé faux.
const MAX_SECS: u64 = 10 * 365 * 86_400;
/// Exemples donnés dans l'aperçu (jeux non retrouvés, statuts sans équivalent).
const MAX_EXAMPLES: usize = 5;

type Guid = [u8; 16];

// ------------------------------------------------------------------------------------------------
// Bibliothèque de Playnite

/// D'où vient un jeu de Playnite, d'après l'extension qui l'a importé.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Origin {
    Store(Platform),
    /// PlayStation : jamais le même jeu que celui installé sur ce PC.
    Console,
    /// Ajouté à la main, émulé, ou importé par une extension que Ludex ne connaît pas.
    Unknown,
}

/// Octets d'un Guid .NET : les trois premiers groupes sont petit-boutistes.
const fn guid(a: u32, b: u16, c: u16, d: [u8; 8]) -> Guid {
    let (a, b, c) = (a.to_le_bytes(), b.to_le_bytes(), c.to_le_bytes());
    [a[0], a[1], a[2], a[3], b[0], b[1], c[0], c[1], d[0], d[1], d[2], d[3], d[4], d[5], d[6], d[7]]
}

/// Extensions de bibliothèque fournies avec Playnite (`BuiltinExtensions` de son SDK).
const LIBRARIES: [(Guid, Origin); 11] = [
    (guid(0xCB91DFC9, 0xB977, 0x43BF, [0x8E, 0x70, 0x55, 0xF4, 0x6E, 0x41, 0x0F, 0xAB]), Origin::Store(Platform::Steam)),
    (guid(0xAEBE8B7C, 0x6DC3, 0x4A66, [0xAF, 0x31, 0xE7, 0x37, 0x5C, 0x6B, 0x5E, 0x9E]), Origin::Store(Platform::Gog)),
    (guid(0x00000002, 0xDBD1, 0x46C6, [0xB5, 0xD0, 0xB1, 0xBA, 0x55, 0x9D, 0x10, 0xE4]), Origin::Store(Platform::Epic)),
    (guid(0xC2F038E5, 0x8B92, 0x4877, [0x91, 0xF1, 0xDA, 0x90, 0x94, 0x15, 0x5F, 0xC5]), Origin::Store(Platform::Ubisoft)),
    (guid(0x85DD7072, 0x2F20, 0x4E76, [0xA0, 0x07, 0x41, 0x03, 0x5E, 0x39, 0x07, 0x24]), Origin::Store(Platform::Ea)),
    (guid(0xE3C26A3D, 0xD695, 0x4CB7, [0xA7, 0x69, 0x5F, 0xF7, 0x61, 0x2C, 0x7E, 0xDD]), Origin::Store(Platform::Battlenet)),
    (guid(0x7E4FBB5E, 0x2AE3, 0x48D4, [0x8B, 0xA0, 0x6B, 0x30, 0xE7, 0xA4, 0xE2, 0x87]), Origin::Store(Platform::Xbox)),
    (guid(0x402674CD, 0x4AF6, 0x4886, [0xB6, 0xEC, 0x0E, 0x69, 0x5B, 0xFA, 0x06, 0x88]), Origin::Store(Platform::Amazon)),
    (guid(0xE2A7D494, 0xC138, 0x489D, [0xBB, 0x3F, 0x1D, 0x78, 0x6B, 0xEE, 0xB6, 0x75]), Origin::Store(Platform::Amazon)),
    (guid(0x00000001, 0xEBB2, 0x4EEC, [0xAB, 0xCB, 0x7C, 0x89, 0x93, 0x7A, 0x42, 0xBB]), Origin::Store(Platform::Itch)),
    (guid(0xE4AC81CB, 0x1B1A, 0x4EC9, [0x86, 0x39, 0x9A, 0x96, 0x33, 0x98, 0x9A, 0x71]), Origin::Console),
];

fn origin(plugin: Option<Guid>) -> Origin {
    LIBRARIES.iter().find(|(id, _)| Some(*id) == plugin).map_or(Origin::Unknown, |(_, o)| *o)
}

/// Statut de Ludex pour un statut de Playnite, dont les noms sont libres. `Some(None)` : connu mais
/// sans rien à reprendre (« Not Played », et « Played » que Playnite pose seul dès la première
/// partie). `None` : nom créé par l'utilisateur, sans équivalent.
fn status_for(name: &str) -> Option<Option<Status>> {
    Some(match normalize_title(name).as_str() {
        "" | "not played" | "unplayed" | "played" | "non joue" | "pas joue" | "joue" => None,
        "beaten" | "completed" | "finished" | "termine" | "fini" | "complete" | "acheve" => Some(Status::Done),
        // En pause : commencé, ni fini ni abandonné. Ludex n'a pas de statut plus proche.
        "playing" | "on hold" | "en cours" | "en pause" => Some(Status::Playing),
        "abandoned" | "dropped" | "abandonne" => Some(Status::Dropped),
        "plan to play" | "to play" | "backlog" | "a jouer" | "a faire" | "prevu" => Some(Status::Todo),
        _ => return None,
    })
}

/// Jeu de Playnite qui a quelque chose à reprendre.
#[derive(Clone, Debug, PartialEq)]
struct Entry {
    title: String,
    origin: Origin,
    /// Id chez le launcher (appid Steam, id GOG…), vide pour un jeu ajouté à la main.
    game_id: String,
    dir: Option<String>,
    secs: u64,
    favorite: bool,
    status: Option<Status>,
}

/// Bibliothèque lue, en attente de confirmation.
#[derive(Debug, Default)]
pub struct Library {
    /// Jeux de Playnite, ceux sans rien à reprendre compris.
    total: usize,
    entries: Vec<Entry>,
    /// Statuts créés par l'utilisateur, posés sur au moins un jeu et sans équivalent.
    unknown_statuses: BTreeSet<String>,
}

fn field<'a>(fields: &[(&str, Value<'a>)], name: &str) -> Option<Value<'a>> {
    fields.iter().find(|(n, _)| *n == name).map(|(_, v)| *v)
}

fn text<'a>(fields: &[(&str, Value<'a>)], name: &str) -> Option<&'a str> {
    match field(fields, name) {
        Some(Value::Text(t)) => Some(t),
        _ => None,
    }
}

fn guid_of(fields: &[(&str, Value<'_>)], name: &str) -> Option<Guid> {
    match field(fields, name) {
        Some(Value::Guid(g)) => Some(g),
        _ => None,
    }
}

fn open(path: &Path) -> Result<fs::File, String> {
    fs::File::open(path).map_err(|e| io_error(&e))
}

/// Playnite ouvre ses bases en exclusivité : tant qu'il tourne, Windows refuse de les lire.
fn io_error(e: &std::io::Error) -> String {
    const SHARING_VIOLATION: i32 = 32;
    const LOCK_VIOLATION: i32 = 33;
    if cfg!(windows) && matches!(e.raw_os_error(), Some(SHARING_VIOLATION | LOCK_VIOLATION)) {
        return tr!(
            "Playnite est ouvert et garde sa bibliothèque pour lui : quitte-le (aussi dans la zone de notification), puis réessaie.",
            "Playnite is running and keeps its library locked: quit it (from the notification area too), then try again."
        );
    }
    tr!("Lecture de Playnite impossible : {e}", "Couldn't read Playnite: {e}")
}

fn read_error(e: litedb::Error) -> String {
    match e {
        litedb::Error::Io(e) => io_error(&e),
        litedb::Error::Unfinished => tr!(
            "La bibliothèque de Playnite n'a pas été fermée proprement : ouvre Playnite, quitte-le, puis réessaie.",
            "The Playnite library wasn't closed properly: open Playnite, quit it, then try again."
        ),
        litedb::Error::Format => tr!(
            "Bibliothèque de Playnite illisible : ouvre Playnite et mets-le à jour, quitte-le, puis réessaie.",
            "Unreadable Playnite library: open Playnite and update it, quit it, then try again."
        ),
    }
}

/// Noms des statuts par id.
fn read_statuses<R: Read + std::io::Seek>(input: R) -> Result<HashMap<Guid, String>, String> {
    let mut out = HashMap::new();
    litedb::documents(input, |doc| {
        let Some(fields) = litedb::fields(doc) else { return };
        if let (Some(id), Some(name)) = (guid_of(&fields, "_id"), text(&fields, "Name")) {
            out.insert(id, name.to_string());
        }
    })
    .map_err(read_error)?;
    Ok(out)
}

fn read_games<R: Read + std::io::Seek>(input: R, statuses: &HashMap<Guid, String>) -> Result<Library, String> {
    let mut library = Library::default();
    litedb::documents(input, |doc| {
        let Some(fields) = litedb::fields(doc) else { return };
        let Some(title) = text(&fields, "Name").and_then(clean_title) else { return };
        if library.total >= MAX_GAMES {
            return;
        }
        library.total += 1;
        let secs = match field(&fields, "Playtime") {
            Some(Value::Int(s)) => u64::try_from(s).ok().filter(|s| (MIN_SECS..=MAX_SECS).contains(s)).unwrap_or(0),
            _ => 0,
        };
        let favorite = field(&fields, "Favorite") == Some(Value::Bool(true));
        let status = guid_of(&fields, "CompletionStatusId").and_then(|id| statuses.get(&id)).and_then(|name| {
            status_for(name).unwrap_or_else(|| {
                library.unknown_statuses.extend(clean_title(name));
                None
            })
        });
        if secs == 0 && !favorite && status.is_none() {
            return;
        }
        library.entries.push(Entry {
            title,
            origin: origin(guid_of(&fields, "PluginId")),
            game_id: text(&fields, "GameId").unwrap_or_default().trim().to_string(),
            dir: text(&fields, "InstallDirectory").map(str::to_string),
            secs,
            favorite,
            status,
        });
    })
    .map_err(read_error)?;
    Ok(library)
}

/// Lit la bibliothèque du dossier `dir` (celui de `games.db`).
fn read_library(dir: &Path) -> Result<Library, String> {
    let statuses = dir.join(STATUSES);
    let statuses = if statuses.is_file() { read_statuses(open(&statuses)?)? } else { HashMap::new() };
    read_games(open(&dir.join(GAMES))?, &statuses)
}

// ------------------------------------------------------------------------------------------------
// Emplacement

/// `DatabasePath` de `config.json`, tel que Playnite l'écrit : `{PlayniteDir}` (version portable) et
/// `%AppData%` remplacés, chemin relatif compté depuis le dossier de Playnite.
fn database_path(raw: &str, program: Option<&Path>, roaming: Option<&Path>) -> Option<PathBuf> {
    let raw = raw.trim();
    for (variable, value) in [("{PlayniteDir}", program), ("%AppData%", roaming)] {
        if let Some(at) = raw.to_ascii_lowercase().find(&variable.to_ascii_lowercase()) {
            return Some(PathBuf::from(format!("{}{}{}", &raw[..at], value?.to_str()?, &raw[at + variable.len()..])));
        }
    }
    let path = PathBuf::from(raw);
    if path.is_absolute() { Some(path) } else { Some(program?.join(path)) }
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "PascalCase")]
struct Config {
    database_path: Option<String>,
}

fn configured_path(root: &Path) -> Option<String> {
    let mut bytes = Vec::new();
    fs::File::open(root.join(CONFIG)).ok()?.take(MAX_CONFIG).read_to_end(&mut bytes).ok()?;
    let bytes = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&bytes);
    serde_json::from_slice::<Config>(bytes).ok()?.database_path.filter(|p| !p.trim().is_empty())
}

/// Dossier de la bibliothèque pour un dossier de Playnite : celui de `config.json`, sinon `library`.
fn library_under(root: &Path, program: Option<&Path>, roaming: Option<&Path>) -> Option<PathBuf> {
    let configured = configured_path(root).and_then(|raw| database_path(&raw, program, roaming));
    configured.into_iter().chain([root.join("library")]).find(|dir| dir.join(GAMES).is_file())
}

/// Dossier du programme, d'après le lien `playnite://` que Playnite enregistre à chaque démarrage.
#[cfg(windows)]
fn program_dir() -> Option<PathBuf> {
    let key = crate::library::reg::hkcu(r"Software\Classes\Playnite\shell\open\command")?;
    program_from_command(&key.get_value::<String, _>("").ok()?)
}

#[cfg(not(windows))]
fn program_dir() -> Option<PathBuf> {
    None
}

/// Dossier de l'exécutable d'une commande `"C:\…\Playnite.DesktopApp.exe" --uridata "%1"`.
#[cfg_attr(not(windows), allow(dead_code))]
fn program_from_command(command: &str) -> Option<PathBuf> {
    let exe = command.trim_start().strip_prefix('"')?.split('"').next()?;
    let dir = &exe[..exe.rfind(['\\', '/'])?];
    (!dir.is_empty()).then(|| PathBuf::from(dir))
}

/// Bibliothèque de Playnite sur ce PC : version installée (`%APPDATA%\Playnite`), puis version
/// portable, qui garde tout dans son propre dossier.
fn find_library() -> Option<PathBuf> {
    let (roaming, program) = (dirs::config_dir(), program_dir());
    let installed = roaming.as_ref().map(|r| r.join("Playnite"));
    installed.iter().chain(&program).find_map(|root| library_under(root, program.as_deref(), roaming.as_deref()))
}

/// Dossier choisi à la main : la bibliothèque elle-même, ou le dossier de Playnite.
fn library_in(picked: &Path) -> Option<PathBuf> {
    if picked.join(GAMES).is_file() {
        return Some(picked.to_path_buf());
    }
    library_under(picked, Some(picked), dirs::config_dir().as_deref())
}

// ------------------------------------------------------------------------------------------------
// Correspondance avec la bibliothèque de Ludex

/// Jeu de Ludex qui correspond à un jeu de Playnite.
#[derive(Clone, Debug, PartialEq)]
struct Target {
    id: String,
    /// Pas dans la bibliothèque : ses données l'attendent, il les retrouve une fois installé.
    later: bool,
    /// Le launcher donne son propre temps de jeu : celui de Playnite ne servirait à rien.
    launcher_playtime: bool,
}

impl Target {
    fn of(game: &Game) -> Self {
        Target { id: game.id.clone(), later: false, launcher_playtime: game.playtime_source == Some(PlaytimeSource::Launcher) }
    }
}

/// Id de Ludex d'un jeu pas installé, pour les launchers où Playnite et Ludex gardent le même
/// (appid Steam, id de produit GOG, nom d'application Epic).
fn future_target(platform: Platform, game_id: &str) -> Option<Target> {
    let digits = |max: usize| game_id.len() <= max && game_id.bytes().all(|b| b.is_ascii_digit()) && !game_id.starts_with('0');
    let valid = !game_id.is_empty()
        && match platform {
            Platform::Steam => digits(10) && game_id.parse::<u32>().is_ok(),
            Platform::Gog => digits(20),
            Platform::Epic => game_id.len() <= 64 && game_id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.')),
            _ => false,
        };
    valid.then(|| Target { id: game_key(platform, game_id), later: true, launcher_playtime: platform == Platform::Steam })
}

fn game_key(platform: Platform, game_id: &str) -> String {
    Game::new(platform, game_id, "", Launch::Uri(String::new())).id
}

/// Seul élément d'une liste : deux candidats valent aucun, un mauvais choix serait pire que rien.
fn only<'a>(mut found: impl Iterator<Item = &'a Game>) -> Option<&'a Game> {
    let first = found.next()?;
    found.next().is_none().then_some(first)
}

/// Jeu de Ludex de chaque entrée. D'abord par id de launcher, qui ne se trompe pas ; puis, parmi les
/// jeux restants, par dossier d'installation et par titre, seulement s'il n'y a qu'un candidat.
fn resolve(entries: &[Entry], games: &[Game]) -> Vec<Option<Target>> {
    let by_id: HashMap<String, &Game> = games.iter().map(|g| (g.id.to_lowercase(), g)).collect();
    let mut out: Vec<Option<Target>> = entries
        .iter()
        .map(|e| {
            let Origin::Store(platform) = e.origin else { return None };
            if e.game_id.is_empty() {
                return None;
            }
            let known = by_id.get(&game_key(platform, &e.game_id).to_lowercase());
            known.map(|g| Target::of(g)).or_else(|| future_target(platform, &e.game_id))
        })
        .collect();

    let taken: HashSet<String> = out.iter().flatten().map(|t| t.id.clone()).collect();
    let free: Vec<(&Game, String, Option<String>)> = games
        .iter()
        .filter(|g| !g.is_tool && !taken.contains(&g.id))
        .map(|g| (g, normalize_title(&g.title), g.install_dir.as_deref().map(dir_key)))
        .collect();
    for (e, target) in entries.iter().zip(&mut out) {
        if target.is_some() || e.origin == Origin::Console {
            continue;
        }
        let same_origin = |g: &Game| match e.origin {
            Origin::Store(p) => g.platform == p,
            _ => true,
        };
        let title = normalize_title(&e.title);
        let dir = e.dir.as_deref().map(dir_key).filter(|d| !d.is_empty());
        // Plusieurs ROMs partagent un dossier : pour un émulateur, seul le titre compte.
        let by_dir = || only(free.iter().filter(|(g, _, d)| g.platform != Platform::Emulation && same_origin(g) && dir.is_some() && *d == dir).map(|f| f.0));
        let by_title = || only(free.iter().filter(|(g, t, _)| same_origin(g) && !title.is_empty() && *t == title).map(|f| f.0));
        *target = by_dir().or_else(by_title).map(Target::of);
    }
    out
}

// ------------------------------------------------------------------------------------------------
// Ce que l'import ajoute

/// Ce qui serait ajouté aux préférences, et ce qui ne peut pas l'être.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    /// Jeux de la bibliothèque de Playnite.
    total: usize,
    favorites: usize,
    statuses: usize,
    playtimes: usize,
    /// Jeux pas installés dont les données attendent, parmi ceux qui reçoivent quelque chose.
    later: usize,
    /// Jeux avec quelque chose à reprendre, mais introuvables dans Ludex.
    missing: usize,
    missing_titles: Vec<String>,
    unknown_statuses: Vec<String>,
}

#[derive(Debug, Default)]
struct Plan {
    favorites: BTreeSet<String>,
    status: BTreeMap<String, Status>,
    playtime: BTreeMap<String, u64>,
    summary: Summary,
}

fn plan(library: &Library, current: &UserData, games: &[Game]) -> Plan {
    let mut out = Plan::default();
    let mut later = BTreeSet::new();
    let mut missing: Vec<&str> = Vec::new();
    for (e, target) in library.entries.iter().zip(resolve(&library.entries, games)) {
        let Some(target) = target else {
            missing.push(&e.title);
            continue;
        };
        let id = &target.id;
        let mut added = false;
        if e.favorite && !current.favorites.contains(id) {
            out.favorites.insert(id.clone());
            added = true;
        }
        if let Some(status) = e.status.filter(|_| !current.status.contains_key(id)) {
            out.status.entry(id.clone()).or_insert(status);
            added = true;
        }
        if !target.launcher_playtime && e.secs > current.playtime.get(id).copied().unwrap_or(0) {
            let best = out.playtime.entry(id.clone()).or_insert(0);
            *best = (*best).max(e.secs);
            added = true;
        }
        if added && target.later {
            later.insert(target.id);
        }
    }
    missing.sort_by_key(|t| normalize_title(t));
    out.summary = Summary {
        total: library.total,
        favorites: out.favorites.len(),
        statuses: out.status.len(),
        playtimes: out.playtime.len(),
        later: later.len(),
        missing: missing.len(),
        missing_titles: missing.into_iter().take(MAX_EXAMPLES).map(str::to_string).collect(),
        unknown_statuses: library.unknown_statuses.iter().take(MAX_EXAMPLES).cloned().collect(),
    };
    out
}

/// Ajoute le contenu du plan, sans rien retirer ni baisser.
fn add(data: &mut UserData, plan: Plan) {
    data.favorites.extend(plan.favorites);
    for (id, status) in plan.status {
        data.status.entry(id).or_insert(status);
    }
    for (id, secs) in plan.playtime {
        let mine = data.playtime.entry(id).or_insert(0);
        *mine = (*mine).max(secs);
    }
}

// ------------------------------------------------------------------------------------------------
// Commandes

/// Import terminé : bibliothèque relue, ce qui a été ajouté et nom de la copie de sécurité.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayniteDone {
    scan: ScanResult,
    summary: Summary,
    backup: String,
}

/// Lit la bibliothèque de Playnite et la garde en attente de confirmation (`apply_playnite`). Rien
/// n'est écrit. Sélecteur natif si Playnite n'est pas trouvé, ou si `pick`. `None` : annulé.
#[tauri::command]
pub async fn import_playnite(app: AppHandle, window: WebviewWindow, pick: bool) -> Result<Option<Summary>, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        *lock(&state.pending_playnite)? = None;
        let found = if pick { None } else { find_library() };
        let dir = match found {
            Some(dir) => dir,
            None => {
                let picked = window
                    .dialog()
                    .file()
                    .set_title(tr_str!("Choisir le dossier de Playnite", "Choose the Playnite folder"))
                    .set_parent(&window)
                    .blocking_pick_folder()
                    .and_then(|f| f.into_path().ok());
                let Some(picked) = picked else { return Ok(None) };
                library_in(&picked).ok_or_else(|| {
                    tr!(
                        "Aucune bibliothèque Playnite dans ce dossier : choisis celui qui contient « games.db », ou le dossier de Playnite.",
                        "No Playnite library in this folder: choose the one that contains \"games.db\", or the Playnite folder."
                    )
                })?
            }
        };
        let library = read_library(&dir)?;
        // Un scan en cours n'a pas encore tous les jeux : les titres ne seraient pas retrouvés.
        drop(wait_scan(&state));
        let games = lock(&state.games)?.clone();
        let summary = plan(&library, &*lock(&state.data)?, &games).summary;
        *lock(&state.pending_playnite)? = Some(library);
        Ok(Some(summary))
    })
    .await
}

/// Oublie la bibliothèque en attente.
#[tauri::command]
pub fn cancel_playnite(app: AppHandle) -> Result<(), String> {
    *lock(&app.state::<AppState>().pending_playnite)? = None;
    Ok(())
}

/// Ajoute ce que la bibliothèque en attente a en plus : copie de sécurité, écriture, rescan.
#[tauri::command]
pub async fn apply_playnite(app: AppHandle) -> Result<PlayniteDone, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let library = lock(&state.pending_playnite)?.take().ok_or_else(|| tr!("Lis d'abord la bibliothèque de Playnite.", "Read the Playnite library first."))?;
        let scanning = wait_scan(&state);
        let backup = transfer::safety_copy(&app, &state)?;
        let games = lock(&state.games)?.clone();
        let (summary, scan) = save_and_rescan(&app, &state, scanning, |data| {
            let plan = plan(&library, data, &games);
            let summary = plan.summary.clone();
            add(data, plan);
            summary
        })?;
        Ok(PlayniteDone { scan, summary, backup })
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    fn sample() -> Library {
        let statuses = read_statuses(Cursor::new(include_bytes!("playnite_samples/completionstatuses.db"))).unwrap();
        assert_eq!(statuses.len(), 9);
        read_games(Cursor::new(include_bytes!("playnite_samples/games.db")), &statuses).unwrap()
    }

    fn game(platform: Platform, id: &str, title: &str) -> Game {
        Game::new(platform, id, title, Launch::Uri(String::new()))
    }

    fn entry(title: &str, origin: Origin, game_id: &str) -> Entry {
        Entry { title: title.into(), origin, game_id: game_id.into(), dir: None, secs: 3600, favorite: false, status: None }
    }

    fn ids(entries: &[Entry], games: &[Game]) -> Vec<Option<String>> {
        resolve(entries, games).into_iter().map(|t| t.map(|t| t.id)).collect()
    }

    #[test]
    fn reads_playtime_favorites_statuses_and_launchers() {
        let library = sample();
        assert_eq!(library.total, 7);
        assert_eq!(library.unknown_statuses, BTreeSet::from(["Speedrun".to_string()]));
        let find = |title: &str| library.entries.iter().find(|e| e.title == title).unwrap().clone();
        let hades = find("Hades");
        assert_eq!((hades.origin, hades.game_id.as_str()), (Origin::Store(Platform::Epic), "Min"));
        assert_eq!((hades.secs, hades.favorite, hades.status), (90_061, true, Some(Status::Done)));
        let portal = find("Portal 2");
        assert_eq!((portal.origin, portal.secs, portal.status), (Origin::Store(Platform::Steam), 39_600, Some(Status::Done)));
        assert_eq!(find("Cyberpunk 2077™").status, Some(Status::Playing));
        assert_eq!(find("StarCraft II").status, Some(Status::Dropped));
        let manual = find("Éclat d'Été");
        assert_eq!((manual.origin, manual.status, manual.dir.as_deref()), (Origin::Unknown, Some(Status::Todo), Some(r"D:\Jeux\Eclat")));
        // Jamais lancé, et statut sans équivalent seul : rien à reprendre.
        assert_eq!(library.entries.len(), 5);
    }

    #[test]
    fn default_and_translated_statuses_are_known() {
        for (name, status) in [
            ("Not Played", None),
            ("Played", None),
            ("Beaten", Some(Status::Done)),
            ("Completed", Some(Status::Done)),
            ("Playing", Some(Status::Playing)),
            ("Abandoned", Some(Status::Dropped)),
            ("On Hold", Some(Status::Playing)),
            ("Plan to Play", Some(Status::Todo)),
            ("Terminé", Some(Status::Done)),
            ("  à jouer ", Some(Status::Todo)),
        ] {
            assert_eq!(status_for(name), Some(status), "{name}");
        }
        assert_eq!(status_for("Speedrun"), None);
    }

    #[test]
    fn launcher_ids_come_before_titles() {
        let games = [game(Platform::Steam, "620", "Portal 2 (renommé)"), game(Platform::Epic, "Portal", "Portal 2")];
        let entries = [entry("Portal 2", Origin::Store(Platform::Steam), "620")];
        assert_eq!(ids(&entries, &games), [Some("steam:620".into())]);
    }

    #[test]
    fn games_not_installed_wait_under_their_future_id() {
        let entries = [
            entry("Half-Life", Origin::Store(Platform::Steam), "70"),
            entry("The Witcher 3", Origin::Store(Platform::Gog), "1495134320"),
            entry("Hades", Origin::Store(Platform::Epic), "Min"),
            // Id différent entre Playnite et Ludex, ou piégé : jamais inventé.
            entry("Overwatch", Origin::Store(Platform::Battlenet), "Pro"),
            entry("Mod", Origin::Store(Platform::Steam), "17522880000000000000"),
            entry("Piège", Origin::Store(Platform::Epic), "../../x"),
            entry("Sans id", Origin::Store(Platform::Gog), ""),
        ];
        assert_eq!(ids(&entries, &[]), [Some("steam:70".into()), Some("gog:1495134320".into()), Some("epic:Min".into()), None, None, None, None]);
        assert!(resolve(&entries, &[])[0].as_ref().is_some_and(|t| t.later && t.launcher_playtime));
    }

    #[test]
    fn other_launchers_fall_back_to_a_title_of_the_same_launcher() {
        let games = [game(Platform::Battlenet, "sc2", "StarCraft II"), game(Platform::Other, "x", "FIFA 23"), game(Platform::Ea, "1", "EA SPORTS FC™ 24")];
        let entries = [
            entry("STARCRAFT II", Origin::Store(Platform::Battlenet), "s2"),
            entry("FIFA 23", Origin::Store(Platform::Ea), "Origin.OFR.50.1"),
            entry("EA Sports FC 24", Origin::Store(Platform::Ea), "Origin.OFR.50.2"),
        ];
        assert_eq!(ids(&entries, &games), [Some("battlenet:sc2".into()), None, Some("ea:1".into())]);
    }

    #[test]
    fn games_added_by_hand_match_by_folder_then_by_title() {
        let mut renamed = game(Platform::Other, "eclat", "Un autre titre");
        renamed.install_dir = Some("d:/jeux/ECLAT/".into());
        let games = [renamed, game(Platform::Riot, "valorant.live", "VALORANT")];
        let mut by_dir = entry("Éclat d'Été", Origin::Unknown, "");
        by_dir.dir = Some(r"D:\Jeux\Eclat".into());
        assert_eq!(ids(&[by_dir, entry("Valorant", Origin::Unknown, "")], &games), [Some("other:eclat".into()), Some("riot:valorant.live".into())]);
    }

    #[test]
    fn a_doubt_is_never_settled_at_random() {
        let mut tool = game(Platform::Other, "outil", "Outil");
        tool.is_tool = true;
        let games = [game(Platform::Other, "a", "Doom"), game(Platform::Rockstar, "b", "DOOM"), tool, game(Platform::Xbox, "c", "Halo")];
        let entries = [entry("Doom", Origin::Unknown, ""), entry("Outil", Origin::Unknown, ""), entry("Halo", Origin::Console, "CUSA")];
        assert_eq!(ids(&entries, &games), [None, None, None]);
    }

    #[test]
    fn a_game_found_by_id_is_not_reused_for_its_title() {
        let games = [game(Platform::Steam, "379720", "DOOM")];
        let entries = [entry("DOOM", Origin::Unknown, ""), entry("DOOM", Origin::Store(Platform::Steam), "379720")];
        assert_eq!(ids(&entries, &games), [None, Some("steam:379720".into())]);
    }

    #[test]
    fn import_adds_without_replacing_and_only_once() {
        let library = sample();
        let mut portal = game(Platform::Steam, "620", "Portal 2");
        portal.playtime_minutes = Some(10);
        portal.playtime_source = Some(PlaytimeSource::Launcher);
        let games = [portal, game(Platform::Epic, "Min", "Hades"), game(Platform::Battlenet, "sc2", "StarCraft II")];
        let mut data = UserData::default();
        data.set_status("epic:Min", Some(Status::Playing));
        data.playtime.insert("battlenet:sc2".into(), 9000);
        data.set_favorite("steam:440", true);

        let first = plan(&library, &data, &games);
        assert_eq!(
            first.summary,
            Summary {
                total: 7,
                favorites: 2,
                statuses: 3,
                playtimes: 2,
                later: 1,
                missing: 1,
                missing_titles: vec!["Éclat d'Été".into()],
                unknown_statuses: vec!["Speedrun".into()],
            }
        );
        add(&mut data, first);
        assert_eq!(data.favorites, BTreeSet::from(["epic:Min", "steam:440", "steam:620"].map(String::from)));
        // Choix de Ludex gardé, temps le plus long gardé, temps de Steam laissé à Steam.
        assert_eq!(data.status["epic:Min"], Status::Playing);
        assert_eq!(data.status["gog:1423049311"], Status::Playing);
        assert_eq!(data.playtime["epic:Min"], 90_061);
        assert_eq!(data.playtime["battlenet:sc2"], 9000);
        assert!(!data.playtime.contains_key("steam:620"));

        let again = plan(&library, &data, &games).summary;
        assert_eq!((again.favorites, again.statuses, again.playtimes, again.later), (0, 0, 0, 0));
    }

    #[test]
    fn finds_the_library_from_the_settings_of_playnite() {
        let (program, roaming) = (Path::new("P:/Playnite"), Path::new("R:/Roaming"));
        let path = |raw: &str| database_path(raw, Some(program), Some(roaming)).unwrap().to_string_lossy().replace('\\', "/");
        assert_eq!(path(r"{PlayniteDir}\library"), "P:/Playnite/library");
        assert_eq!(path(r"%APPDATA%\Playnite\library"), "R:/Roaming/Playnite/library");
        assert_eq!(path("library"), "P:/Playnite/library");
        assert_eq!(database_path(r"{PlayniteDir}\library", None, Some(roaming)), None);

        let command = "\"C:\\Jeux d'Éloïse\\Playnite\\Playnite.DesktopApp.exe\" --uridata \"%1\"";
        assert_eq!(program_from_command(command), Some(PathBuf::from(r"C:\Jeux d'Éloïse\Playnite")));
        assert_eq!(program_from_command("Playnite.exe"), None);
    }

    #[test]
    fn a_picked_folder_may_be_playnite_or_its_library() {
        let root = std::env::temp_dir().join(format!("ludex-playnite-Éloïse-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let moved = root.join("Ma bibliothèque");
        fs::create_dir_all(root.join("library")).unwrap();
        fs::create_dir_all(&moved).unwrap();
        assert_eq!(library_in(&root), None);
        fs::write(root.join("library").join(GAMES), b"").unwrap();
        assert_eq!(library_in(&root), Some(root.join("library")));
        assert_eq!(library_in(&root.join("library")), Some(root.join("library")));
        // Bibliothèque déplacée dans les réglages de Playnite : elle passe avant `library`.
        fs::write(moved.join(GAMES), include_bytes!("playnite_samples/games.db")).unwrap();
        fs::write(root.join(CONFIG), format!("\u{feff}{}", serde_json::json!({ "Autre": 1, "DatabasePath": moved }))).unwrap();
        assert_eq!(library_in(&root), Some(moved.clone()));
        // Sans fichier de statuts : temps et favoris quand même.
        let library = read_library(&moved).unwrap();
        assert_eq!((library.total, library.entries.len()), (7, 5));
        assert!(library.entries.iter().all(|e| e.status.is_none()));
        let _ = fs::remove_dir_all(&root);
    }

    /// Bibliothèque Playnite réelle de ce PC, en lecture seule : dossier trouvé, puis ce que
    /// l'import ajouterait à des préférences vides. Rien n'est écrit.
    #[test]
    #[ignore = "relevé réel sur ce PC"]
    fn playnite_this_pc() {
        let Some(dir) = find_library() else {
            println!("Playnite introuvable sur ce PC");
            return;
        };
        println!("bibliothèque : {}", dir.display());
        let library = read_library(&dir).unwrap();
        let games = crate::library::scan().games;
        let plan = plan(&library, &UserData::default(), &games);
        println!("{:#?}", plan.summary);
        for (e, t) in library.entries.iter().zip(resolve(&library.entries, &games)) {
            println!("{:<40} {:>7} min  {:?}  {:?}", e.title, e.secs / 60, e.status, t.map(|t| t.id));
        }
    }
}
