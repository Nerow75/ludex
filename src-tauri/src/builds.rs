use crate::game_move::keep_folder_ids;
use crate::library::finder::{self, Suggestion};
use crate::library::folders;
use crate::library::versions::{self, Build};
use crate::library::vi_builds;
use crate::library::{self, lnk, manual, Game, Platform, ScanResult};
use crate::store::UserData;
use crate::{AppState, LibraryUpdate, MAIN_WINDOW, blocking, check_unused, find_game, launch_args, lock, save_and_rescan, updated, wait_scan};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, DragDropEvent, Emitter, Manager, Runtime};
use tauri_plugin_dialog::DialogExt;

const MAX_ITEMS: usize = 100;
const MAX_EXES: usize = 40;
const HOVER_EVENT: &str = "drop-hover";
const DROP_EVENT: &str = "games-dropped";

static FOUND: Mutex<Vec<Suggestion>> = Mutex::new(Vec::new());

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Refusal {
    name: String,
    reason: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddReport {
    added: Vec<AddedGame>,
    folders: Vec<String>,
    refused: Vec<Refusal>,
    scan: Option<ScanResult>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddedGame {
    id: String,
    title: String,
}

#[derive(Debug, PartialEq, Eq)]
enum Item {
    Program { exe: PathBuf, args: String, title: Option<String> },
    Folder(PathBuf),
}

fn short_name(path: &Path) -> String {
    path.file_name().map_or_else(|| path.display().to_string(), |n| n.to_string_lossy().into_owned())
}

fn read_item(path: &Path) -> Result<Item, String> {
    if path.is_dir() {
        return read_folder(path);
    }
    if lnk::is_shortcut(path) {
        let link = lnk::read(path)
            .ok_or_else(|| tr!("Ce raccourci ne mène pas à un fichier de ce PC.", "This shortcut doesn't point to a file on this PC."))?;
        if link.target.is_dir() {
            return read_folder(&link.target);
        }
        if let Some(folder) = vi_folder(&link.target) {
            return Ok(folder);
        }
        let title = path.file_stem().and_then(|s| s.to_str()).and_then(manual::clean_title);
        return Ok(Item::Program { exe: manual::check_exe(&link.target)?, args: link.args, title });
    }
    if let Some(folder) = vi_folder(path) {
        return Ok(folder);
    }
    Ok(Item::Program { exe: manual::check_exe(path)?, args: String::new(), title: None })
}

/// Build de GTA VI : son dossier est suivi, pour qu'il rejoigne la fiche commune.
fn vi_folder(exe: &Path) -> Option<Item> {
    let dir = manual::game_dir(exe);
    (!folders::is_shared(&dir) && vi_builds::identify(&dir).is_some()).then_some(Item::Folder(dir))
}

fn read_folder(dir: &Path) -> Result<Item, String> {
    if vi_builds::has_builds(dir) {
        return Ok(Item::Folder(dir.to_path_buf()));
    }
    if vi_builds::holds_game_files(dir) {
        return Err(tr!("Ce dossier contient les fichiers de GTA VI : ajoute plutôt celui du build PC.", "This folder holds the GTA VI files: add the PC build's folder instead."));
    }
    let content = folders::content(dir);
    if content.games.is_empty() && content.files.is_empty() {
        return Err(tr!("Aucun jeu dans ce dossier.", "No game in this folder."));
    }
    let alone = content.libraries.is_empty();
    match library::executables(dir).into_iter().next() {
        Some(exe) if alone => Ok(Item::Program { exe: manual::check_exe(&exe)?, args: String::new(), title: None }),
        _ => Ok(Item::Folder(dir.to_path_buf())),
    }
}

fn add_items(app: &AppHandle, items: Vec<(String, Result<Item, String>)>) -> Result<AddReport, String> {
    let state = app.state::<AppState>();
    let automatic = library::automatic_folders();
    let scanning = wait_scan(&state);
    let mut refused: Vec<Refusal> = Vec::new();
    let mut programs: Vec<(PathBuf, String, String)> = Vec::new();
    let mut dirs: Vec<PathBuf> = Vec::new();
    {
        let known = lock(&state.data)?.settings.game_dirs.clone();
        let games = lock(&state.games)?;
        for (name, item) in items {
            let checked = item.and_then(|item| match item {
                Item::Program { exe, args, title } => {
                    check_unused(&games, &exe, None)?;
                    if let Some(g) = manual::folder_owner(&games, &exe) {
                        return Err(tr!("Déjà dans la bibliothèque avec « {} ».", "Already in the library with \"{}\".", g.title));
                    }
                    if !programs.iter().any(|(e, _, _)| versions::exe_key(e) == versions::exe_key(&exe)) {
                        let title = title.filter(|_| manual::has_no_product_name(&exe)).unwrap_or_else(|| manual::guess_title(&exe));
                        programs.push((exe, args, title));
                    }
                    Ok(())
                }
                Item::Folder(dir) => {
                    let all: Vec<PathBuf> = known.iter().chain(&dirs).cloned().collect();
                    dirs.push(folders::check(&dir, &all, &automatic)?);
                    Ok(())
                }
            });
            if let Err(reason) = checked {
                refused.push(Refusal { name, reason });
            }
        }
    }
    if programs.is_empty() && dirs.is_empty() {
        return Ok(AddReport { added: Vec::new(), folders: Vec::new(), refused, scan: None });
    }
    let names = dirs.iter().map(|d| short_name(d)).collect();
    let games = lock(&state.games)?.clone();
    let (ids, scan) = save_and_rescan(app, &state, scanning, |data| {
        change_folders(data, &games, |list| list.extend(dirs));
        programs
            .into_iter()
            .map(|(exe, args, title)| {
                let id = data.add_manual(exe, title);
                if let Ok(Some(args)) = launch_args::clean(&args) {
                    data.set_launch_args(&id, Some(args));
                }
                id
            })
            .collect::<Vec<String>>()
    })?;
    let added = ids.into_iter().filter_map(|id| scan.games.iter().find(|g| g.id == id).map(|g| AddedGame { id, title: g.title.clone() })).collect();
    Ok(AddReport { added, folders: names, refused, scan: Some(scan) })
}

fn change_folders(data: &mut UserData, games: &[Game], edit: impl FnOnce(&mut Vec<PathBuf>)) {
    let before = data.settings.game_dirs.clone();
    edit(&mut data.settings.game_dirs);
    keep_folder_ids(data, games, &before);
}

fn read_paths(paths: &[PathBuf]) -> Vec<(String, Result<Item, String>)> {
    paths.iter().take(MAX_ITEMS).map(|p| (short_name(p), read_item(p))).collect()
}

#[tauri::command]
pub async fn add_game(app: AppHandle, window: tauri::WebviewWindow) -> Result<Option<AddReport>, String> {
    blocking(move || {
        let picked = window
            .dialog()
            .file()
            .set_title(tr!("Ajouter des jeux", "Add games"))
            .add_filter(tr!("Exécutables et raccourcis", "Executables and shortcuts"), &["exe", "lnk"])
            .set_parent(&window)
            .blocking_pick_files();
        let Some(picked) = picked else { return Ok(None) };
        let paths: Vec<PathBuf> = picked.into_iter().filter_map(|f| f.into_path().ok()).collect();
        add_items(&app, read_paths(&paths)).map(Some)
    })
    .await
}

pub fn on_drag<R: Runtime>(window: &tauri::Window<R>, app: &AppHandle, event: &DragDropEvent) {
    if window.label() != MAIN_WINDOW {
        return;
    }
    if crate::game_images::on_drag(app, window.scale_factor().unwrap_or(1.0) * crate::accessibility::zoom(), event) {
        return;
    }
    match event {
        DragDropEvent::Enter { paths, .. } => drop(app.emit_to(MAIN_WINDOW, HOVER_EVENT, !paths.is_empty())),
        DragDropEvent::Leave => drop(app.emit_to(MAIN_WINDOW, HOVER_EVENT, false)),
        DragDropEvent::Drop { paths, .. } => {
            let _ = app.emit_to(MAIN_WINDOW, HOVER_EVENT, false);
            if paths.is_empty() {
                return;
            }
            let (app, paths) = (app.clone(), paths.clone());
            std::thread::spawn(move || {
                let report = add_items(&app, read_paths(&paths)).unwrap_or_else(|reason| AddReport {
                    added: Vec::new(),
                    folders: Vec::new(),
                    refused: vec![Refusal { name: tr!("Ajout impossible", "Couldn't add"), reason }],
                    scan: None,
                });
                let _ = app.emit_to(MAIN_WINDOW, DROP_EVENT, report);
            });
        }
        _ => {}
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameFolder {
    key: String,
    path: String,
    chosen: bool,
    found: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoldersUpdate {
    folders: Vec<GameFolder>,
    scan: ScanResult,
}

fn folder_list(state: &AppState) -> Result<Vec<GameFolder>, String> {
    let chosen = lock(&state.data)?.settings.game_dirs.clone();
    let row = |dir: PathBuf, chosen: bool| GameFolder { key: library::path_token(&dir), path: dir.display().to_string(), chosen, found: dir.is_dir() };
    Ok(chosen.into_iter().map(|d| row(d, true)).chain(library::automatic_folders().into_iter().map(|d| row(d, false))).collect())
}

#[tauri::command]
pub async fn game_folders(app: AppHandle) -> Result<Vec<GameFolder>, String> {
    blocking(move || folder_list(&app.state::<AppState>())).await
}

#[tauri::command]
pub async fn add_game_folder(app: AppHandle, window: tauri::WebviewWindow) -> Result<Option<FoldersUpdate>, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let picked = window
            .dialog()
            .file()
            .set_title(tr!("Dossier de jeux", "Game folder"))
            .set_parent(&window)
            .blocking_pick_folder()
            .and_then(|f| f.into_path().ok());
        let Some(picked) = picked else { return Ok(None) };
        let dir = folders::check(&picked, &lock(&state.data)?.settings.game_dirs.clone(), &library::automatic_folders())?;
        let scanning = wait_scan(&state);
        let games = lock(&state.games)?.clone();
        let ((), scan) = save_and_rescan(&app, &state, scanning, |data| change_folders(data, &games, |list| list.push(dir)))?;
        Ok(Some(FoldersUpdate { folders: folder_list(&state)?, scan }))
    })
    .await
}

#[tauri::command]
pub async fn remove_game_folder(app: AppHandle, key: String) -> Result<FoldersUpdate, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let same = |d: &PathBuf| library::path_token(d) == key;
        if !lock(&state.data)?.settings.game_dirs.iter().any(same) {
            return Err(tr!("Dossier introuvable dans la liste.", "Folder not found in the list."));
        }
        let scanning = wait_scan(&state);
        let games = lock(&state.games)?.clone();
        let ((), scan) = save_and_rescan(&app, &state, scanning, |data| change_folders(data, &games, |list| list.retain(|d| !same(d))))?;
        Ok(FoldersUpdate { folders: folder_list(&state)?, scan })
    })
    .await
}

#[tauri::command]
pub async fn find_games(app: AppHandle) -> Result<Vec<Suggestion>, String> {
    blocking(move || {
        let games = lock(&app.state::<AppState>().games)?.clone();
        let found = finder::search(&games);
        *lock(&FOUND)? = found.clone();
        Ok(found)
    })
    .await
}

fn chosen_finds(found: &[Suggestion], keys: &[String]) -> Vec<(String, Result<Item, String>)> {
    found
        .iter()
        .filter(|s| keys.contains(&s.key))
        .take(MAX_ITEMS)
        .map(|s| {
            let item = vi_folder(&s.exe).map_or_else(|| manual::check_exe(&s.exe).map(|exe| Item::Program { exe, args: s.args.clone(), title: Some(s.title.clone()) }), Ok);
            (s.title.clone(), item)
        })
        .collect()
}

#[tauri::command]
pub async fn add_found_games(app: AppHandle, keys: Vec<String>) -> Result<AddReport, String> {
    blocking(move || {
        let items = chosen_finds(&lock(&FOUND)?, &keys);
        if items.is_empty() {
            return Err(tr!("Choisis au moins un jeu.", "Pick at least one game."));
        }
        add_items(&app, items)
    })
    .await
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Choice {
    key: String,
    label: String,
    detail: String,
    current: bool,
    version: bool,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Choices {
    automatic: Option<bool>,
    list: Vec<Choice>,
}

fn relative(exe: &Path, dir: Option<&Path>) -> String {
    dir.and_then(|d| exe.strip_prefix(d).ok()).unwrap_or(exe).display().to_string()
}

fn options_of(game: &Game) -> Vec<(Build, bool)> {
    let mut list: Vec<(Build, bool)> = if game.builds.len() > 1 { game.builds.iter().map(|b| (b.clone(), true)).collect() } else { Vec::new() };
    let Some(dir) = game.install_dir.as_deref().map(Path::new).filter(|d| !folders::is_shared(d)) else { return list };
    for exe in library::executables(dir).into_iter().take(MAX_EXES) {
        let in_version = game.builds.len() > 1 && game.builds.iter().any(|b| b.exe != exe && b.dir.as_deref().is_some_and(|d| d != dir && exe.starts_with(d) && !is_current(game, d)));
        if !in_version && !vi_builds::is_script_engine(&exe) && !list.iter().any(|(b, _)| versions::exe_key(&b.exe) == versions::exe_key(&exe)) {
            list.push((Build { label: short_name(&exe), dir: Some(dir.to_path_buf()), exe }, false));
        }
    }
    list
}

fn is_current(game: &Game, dir: &Path) -> bool {
    finder::launch_of(game).is_some_and(|exe| exe.starts_with(dir))
}

fn choices(game: &Game, pinned: bool) -> Choices {
    let current = finder::launch_of(game).map(versions::exe_key);
    let list = options_of(game)
        .into_iter()
        .map(|(b, version)| Choice {
            detail: if version { b.dir.as_deref().unwrap_or(&b.exe).display().to_string() } else { relative(&b.exe, b.dir.as_deref()) },
            key: b.key(),
            current: current.as_deref() == Some(b.key().as_str()),
            label: b.label,
            version,
        })
        .collect();
    Choices { automatic: (!game.manual).then_some(!pinned), list }
}

fn other_game(state: &AppState, id: &str) -> Result<Game, String> {
    let game = find_game(state, id)?;
    if game.platform != Platform::Other || game.via_launcher {
        return Err(tr!("{} est lancé par son launcher.", "{} is launched by its launcher.", game.title));
    }
    Ok(game)
}

#[tauri::command]
pub async fn game_builds(app: AppHandle, id: String) -> Result<Choices, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let game = other_game(&state, &id)?;
        let pinned = lock(&state.data)?.exes.contains_key(&id);
        Ok(choices(&game, pinned))
    })
    .await
}

#[tauri::command]
pub async fn choose_build(app: AppHandle, id: String, key: Option<String>) -> Result<LibraryUpdate, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let game = other_game(&state, &id)?;
        let exe = match &key {
            Some(key) => {
                let found = options_of(&game).into_iter().find(|(b, _)| b.key() == *key);
                let (build, _) = found.ok_or_else(|| tr!("Cette version n'est plus sur le disque.", "This version is no longer on the disk."))?;
                Some(if vi_builds::is_script(&build.exe) { build.exe } else { manual::check_exe(&build.exe)? })
            }
            None if game.manual => return Err(tr!("Choisis une version.", "Pick a version.")),
            None => None,
        };
        let scanning = wait_scan(&state);
        if let Some(exe) = &exe {
            check_unused(&lock(&state.games)?, exe, Some(&id))?;
        }
        let ((), scan) = save_and_rescan(&app, &state, scanning, |data| match exe {
            Some(exe) => data.set_exe(&id, exe),
            None => data.reset_exe(&id),
        })?;
        updated(id, scan)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::folders::testing::tree;
    use crate::library::Launch;
    use std::fs;

    fn fake_exe() -> Vec<u8> {
        let mut bytes = vec![0u8; 0x100];
        bytes[..2].copy_from_slice(b"MZ");
        bytes[60..64].copy_from_slice(&0x80u32.to_le_bytes());
        bytes[0x80..0x84].copy_from_slice(b"PE\0\0");
        bytes
    }

    fn game(root: &Path, exe: &Path) -> Game {
        let mut g = Game::new(Platform::Other, "x", "Jeu", Launch::Exec { path: exe.to_path_buf(), args: Vec::new() });
        g.install_dir = Some(root.to_string_lossy().into_owned());
        g
    }

    #[test]
    fn dropped_items_become_games_or_folders() {
        let root = tree("depot", &["Jeu/Jeu.exe", "Jeu/data/a.bin", "Builds/A/A.exe", "Builds/B/B.exe", "Vide/lisez-moi.txt", "note.txt", "casse.lnk"]);
        let exe = root.join("Jeu").join("Jeu.exe");
        fs::write(&exe, fake_exe()).unwrap();
        let program = Item::Program { exe: exe.clone(), args: String::new(), title: None };
        assert_eq!(read_item(&exe).as_ref(), Ok(&program));
        assert_eq!(read_item(&root.join("Jeu")).as_ref(), Ok(&program));
        assert_eq!(read_item(&root.join("Builds")), Ok(Item::Folder(root.join("Builds"))));
        for bad in ["Vide", "note.txt", "casse.lnk", "absent.exe"] {
            assert!(read_item(&root.join(bad)).is_err(), "{bad}");
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_gta_vi_build_is_followed_by_its_folder() {
        let root = tree("depot-vi", &["Tequila/tequila-launcher.exe", "Larp/series-s.cmd", "Larp/bin/larp.exe", "Jeu/game_scarlett_master.exe"]);
        let folder = |name: &str| Ok(Item::Folder(root.join(name)));
        assert_eq!(read_item(&root.join("Tequila")), folder("Tequila"));
        assert_eq!(read_item(&root.join("Tequila").join("tequila-launcher.exe")), folder("Tequila"));
        assert_eq!(read_item(&root.join("Larp")), folder("Larp"));
        assert_eq!(read_item(&root.join("Larp").join("bin").join("larp.exe")), folder("Larp"));
        assert!(read_item(&root.join("Jeu")).is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn only_keys_of_the_last_search_are_added() {
        let root = tree("cles", &["Jeu/Jeu.exe"]);
        let exe = root.join("Jeu").join("Jeu.exe");
        fs::write(&exe, fake_exe()).unwrap();
        let found = [Suggestion { key: versions::exe_key(&exe), title: "Jeu".into(), folder: String::new(), engine: "Unity", exe, args: "-w".into() }];
        assert!(chosen_finds(&found, &["C:\\Windows\\System32\\cmd.exe".into(), "0".into()]).is_empty());
        let items = chosen_finds(&found, &[found[0].key.clone()]);
        assert!(matches!(&items[..], [(name, Ok(Item::Program { args, .. }))] if name == "Jeu" && args == "-w"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn choices_list_versions_then_other_executables() {
        let root = tree("choix-fiche", &["Jeu/1.0/Jeu.exe", "Jeu/1.0/JeuVR.exe", "Jeu/1.1/Jeu.exe", "Jeu/1.1/JeuVR.exe", "Jeu/1.1/setup.exe"]);
        let dir = root.join("Jeu");
        let latest = dir.join("1.1").join("Jeu.exe");
        let mut g = game(&dir, &latest);
        let build = |v: &str| Build { label: v.into(), dir: Some(dir.join(v)), exe: dir.join(v).join("Jeu.exe") };
        g.builds = vec![build("1.1"), build("1.0")];
        let out = choices(&g, false);
        assert_eq!(out.automatic, Some(true));
        let rows: Vec<(&str, bool, bool)> = out.list.iter().map(|c| (c.label.as_str(), c.current, c.version)).collect();
        assert_eq!(rows, [("1.1", true, true), ("1.0", false, true), ("JeuVR.exe", false, false)]);
        assert!(out.list[2].detail.starts_with("1.1"));

        g.builds.clear();
        g.manual = true;
        let out = choices(&g, false);
        assert_eq!((out.automatic, out.list.len()), (None, 4));
        g.install_dir = None;
        assert!(choices(&g, false).list.is_empty());
        let _ = fs::remove_dir_all(&root);
    }
}
