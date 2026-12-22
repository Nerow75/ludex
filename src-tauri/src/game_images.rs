use crate::covers::{self, Crop, Cropped, Kind, Picked};
use crate::library::{Game, ART_ORIGIN};
use crate::{art, blocking, diagnostic, find_game, image_edit, images, lock, not_in_library, screenshots, steamgriddb, wait_scan, wishlist};
use crate::{AppState, ArtEvent, ART_EVENT, MAIN_WINDOW};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, DragDropEvent, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

const DRAG_EVENT: &str = "image-drag";
const DROP_EVENT: &str = "images-dropped";
const MAX_FILES: usize = 100;
const MAX_KNOWN: usize = 2_000;
const MAX_STEAM: usize = 6;

static DRAGGING: AtomicBool = AtomicBool::new(false);
static WAITING: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
static PROPOSED: Mutex<BTreeMap<String, (Kind, String)>> = Mutex::new(BTreeMap::new());

fn announce(app: &AppHandle, event: &ArtEvent) {
    let _ = app.emit(ART_EVENT, event.clone());
}

fn record(state: &AppState, id: &str, kind: Kind, file: PathBuf, choice: Picked) -> Result<ArtEvent, String> {
    {
        let mut data = lock(&state.data)?;
        let old = data.set_cover(id, kind, Some(choice.clone()));
        if let Err(e) = data.save(&state.data_path) {
            data.set_cover(id, kind, old);
            return Err(e);
        }
    }
    let mut games = lock(&state.games)?;
    let mut originals = lock(&state.originals)?;
    let game = games.iter_mut().find(|g| g.id == id).ok_or_else(not_in_library)?;
    covers::set(game, kind, file, &choice, &mut originals);
    Ok(ArtEvent::of(game))
}

pub fn put(app: &AppHandle, id: &str, kind: Kind, bytes: Vec<u8>, ext: &'static str) -> Result<ArtEvent, String> {
    let state = app.state::<AppState>();
    let (bytes, ext) = image_edit::fit(bytes, ext, kind)?;
    let _scanning = wait_scan(&state);
    find_game(&state, id)?;
    let root = lock(&state.images)?.root().to_path_buf();
    let file = covers::save(&root, id, kind, &bytes, ext)?;
    let event = record(&state, id, kind, file, Picked::new(ext, covers::stamp()))?;
    covers::remove_source(&root, id, kind);
    announce(app, &event);
    Ok(event)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Slot {
    kind: Kind,
    source_url: Option<String>,
    area: Option<Crop>,
}

fn slot_of(game: &Game, picked: Option<&Picked>, kind: Kind) -> Slot {
    let shown = match kind {
        Kind::Cover => &game.cover_url,
        Kind::Hero => &game.hero_url,
        Kind::Logo => &game.logo_url,
    };
    let local = game.local_art.get(kind.as_str()).and(shown.clone());
    match picked.filter(|_| game.custom_art.contains(&kind)).and_then(|p| Some((p, p.cropped.as_ref()?))) {
        Some((p, c)) => {
            let source = format!("{}-source?v={}", crate::library::art_url(game, kind.as_str()), p.at);
            Slot { kind, source_url: Some(source), area: Some(c.area) }
        }
        None => Slot { kind, source_url: local, area: None },
    }
}

fn slots(state: &AppState, id: &str) -> Result<Vec<Slot>, String> {
    let game = find_game(state, id)?;
    let data = lock(&state.data)?;
    let custom = data.covers.get(id);
    Ok(Kind::ALL.iter().map(|&kind| slot_of(&game, custom.and_then(|c| c.get(kind)), kind)).collect())
}

#[tauri::command]
pub fn game_images(state: tauri::State<'_, AppState>, id: String) -> Result<Vec<Slot>, String> {
    slots(&state, &id)
}

pub fn source(state: &AppState, id: &str, kind: &str) -> Option<PathBuf> {
    let kind = Kind::ALL.into_iter().find(|k| k.as_str() == kind)?;
    let picked = lock(&state.data).ok()?.covers.get(id)?.get(kind)?.clone();
    let root = lock(&state.images).ok()?.root().to_path_buf();
    covers::source_file(&root, id, kind, &picked)
}

#[tauri::command]
pub async fn crop_image(app: AppHandle, id: String, kind: Kind, area: Crop) -> Result<ArtEvent, String> {
    let area = area.checked()?;
    blocking(move || {
        let state = app.state::<AppState>();
        let _scanning = wait_scan(&state);
        let game = find_game(&state, &id)?;
        let root = lock(&state.images)?.root().to_path_buf();
        let picked = lock(&state.data)?.covers.get(&id).and_then(|c| c.get(kind)).cloned();
        let kept = picked.as_ref().and_then(|p| covers::source_file(&root, &id, kind, p)).filter(|f| f.is_file());
        let from = kept
            .clone()
            .or_else(|| game.local_art.get(kind.as_str()).cloned())
            .ok_or_else(|| tr!("Cette image n'est pas encore sur ce PC. Réessaie dans un moment.", "This image isn't on this PC yet. Try again in a moment."))?;
        let (bytes, ext) = covers::check_image(&from)?;
        let (choice, file) = if area.is_whole() {
            let file = covers::save(&root, &id, kind, &bytes, ext)?;
            (Picked::new(ext, covers::stamp()), file)
        } else {
            let (cut, cut_ext) = image_edit::crop(&bytes, area, kind)?;
            if kept.is_none() {
                covers::save_source(&root, &id, kind, &bytes, ext)?;
            }
            let file = covers::save(&root, &id, kind, &cut, cut_ext)?;
            (Picked { cropped: Some(Cropped { source: ext.to_string(), area }), ..Picked::new(cut_ext, covers::stamp()) }, file)
        };
        let event = record(&state, &id, kind, file, choice)?;
        if area.is_whole() {
            covers::remove_source(&root, &id, kind);
        }
        announce(&app, &event);
        Ok(event)
    })
    .await
}

#[cfg(windows)]
fn clipboard_image() -> Result<(Vec<u8>, &'static str), String> {
    let nothing = || tr!("Aucune image à coller : copie d'abord une image.", "No image to paste: copy an image first.");
    let mut clipboard = arboard::Clipboard::new().map_err(|_| nothing())?;
    if let Ok(files) = clipboard.get().file_list()
        && let Some(file) = files.iter().find(|f| is_image(f))
    {
        return covers::check_image(file);
    }
    let picture = clipboard.get_image().map_err(|_| nothing())?;
    let bytes = image_edit::png_of(picture.width, picture.height, &picture.bytes)?;
    let ext = covers::check_bytes(tr_str!("L'image copiée", "The copied image"), &bytes)?;
    Ok((bytes, ext))
}

#[cfg(not(windows))]
fn clipboard_image() -> Result<(Vec<u8>, &'static str), String> {
    Err(tr!("Coller une image fonctionne seulement sous Windows.", "Pasting an image only works on Windows."))
}

#[tauri::command]
pub async fn paste_image(app: AppHandle, id: String, kind: Kind) -> Result<ArtEvent, String> {
    blocking(move || {
        let (bytes, ext) = clipboard_image()?;
        put(&app, &id, kind, bytes, ext)
    })
    .await
}

#[tauri::command]
pub async fn screenshot_as_image(app: AppHandle, id: String, kind: Kind, key: String) -> Result<ArtEvent, String> {
    blocking(move || {
        let unknown = || tr!("Capture inconnue.", "Unknown screenshot.");
        if !screenshots::valid_key(&key) {
            return Err(unknown());
        }
        let file = lock(&app.state::<AppState>().shots)?.file(&key, false).ok_or_else(unknown)?;
        let (bytes, ext) = covers::check_image(&file)?;
        put(&app, &id, kind, bytes, ext)
    })
    .await
}

fn is_image(path: &Path) -> bool {
    path.extension().and_then(|e| e.to_str()).is_some_and(|e| covers::EXTENSIONS.iter().any(|x| e.eq_ignore_ascii_case(x)))
}

const COVER_WORDS: [&str; 7] = ["cover", "jaquette", "poster", "grid", "boxart", "capsule", "vertical"];
const HERO_WORDS: [&str; 7] = ["hero", "fond", "background", "banner", "banniere", "bannière", "wallpaper"];

fn named_kind(stem: &str) -> (Option<Kind>, &str) {
    let trimmed = stem.trim_end_matches([')', ']', ' ']);
    let Some(at) = trimmed.rfind([' ', '_', '-', '.', '(', '[']) else { return (None, stem) };
    let last = trimmed[at + 1..].to_lowercase();
    let kind = if COVER_WORDS.contains(&last.as_str()) {
        Kind::Cover
    } else if HERO_WORDS.contains(&last.as_str()) {
        Kind::Hero
    } else if last == "logo" {
        Kind::Logo
    } else {
        return (None, stem);
    };
    (Some(kind), trimmed[..at].trim_end_matches([' ', '_', '-', '.', '(', '[']))
}

fn guess(stem: &str, width: u32, height: u32, games: &[Game]) -> (Kind, Option<String>) {
    let (named, name) = named_kind(stem);
    let steam = name.strip_suffix('p').unwrap_or(name).parse::<u32>().ok();
    let kind = named.unwrap_or(if width * 10 > height * 13 { Kind::Hero } else { Kind::Cover });
    let wanted = art::compact(name);
    let base = art::without_edition(&wanted);
    let title = |g: &&Game| !wanted.is_empty() && art::compact(&g.title) == wanted;
    let edition = |g: &&Game| !base.is_empty() && art::without_edition(&art::compact(&g.title)) == base;
    let found = games
        .iter()
        .find(title)
        .or_else(|| steam.and_then(|appid| games.iter().find(|g| g.steam_appid == Some(appid))))
        .or_else(|| games.iter().find(edition));
    (kind, found.map(|g| g.id.clone()))
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Waiting {
    index: usize,
    name: String,
    url: String,
    kind: Kind,
    game_id: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Refused {
    name: String,
    reason: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Batch {
    at: Option<(f64, f64)>,
    images: Vec<Waiting>,
    refused: Vec<Refused>,
}

fn batch(state: &AppState, paths: &[PathBuf], at: Option<(f64, f64)>) -> Result<Batch, String> {
    let games = lock(&state.games)?.clone();
    let stamp = covers::stamp();
    let (mut kept, mut images, mut refused) = (Vec::new(), Vec::new(), Vec::new());
    for path in paths.iter().take(MAX_FILES) {
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        match covers::check_image(path).and_then(|(bytes, _)| covers::dimensions(&bytes).ok_or_else(|| tr!("Image illisible.", "Unreadable image."))) {
            Ok((width, height)) => {
                let stem = path.file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                let (kind, game_id) = guess(&stem, width, height, &games);
                let index = kept.len();
                images.push(Waiting { index, name, url: format!("{ART_ORIGIN}/waiting/{index}?v={stamp}"), kind, game_id });
                kept.push(path.clone());
            }
            Err(reason) => refused.push(Refused { name, reason }),
        }
    }
    *lock(&WAITING)? = kept;
    Ok(Batch { at, images, refused })
}

pub fn waiting_file(rest: &str) -> Option<PathBuf> {
    let index: usize = rest.parse().ok()?;
    WAITING.lock().ok()?.get(index).cloned()
}

#[derive(Clone, Serialize)]
pub struct Drag {
    x: f64,
    y: f64,
    count: usize,
}

pub fn on_drag(app: &AppHandle, scale: f64, event: &DragDropEvent) -> bool {
    let send = |drag: Option<Drag>| drop(app.emit_to(MAIN_WINDOW, DRAG_EVENT, drag));
    match event {
        DragDropEvent::Enter { paths, position } => {
            let all = !paths.is_empty() && paths.iter().all(|p| is_image(p));
            DRAGGING.store(all, Ordering::SeqCst);
            if all {
                send(Some(Drag { x: position.x / scale, y: position.y / scale, count: paths.len() }));
            }
            all
        }
        DragDropEvent::Over { position } => {
            let dragging = DRAGGING.load(Ordering::SeqCst);
            if dragging {
                send(Some(Drag { x: position.x / scale, y: position.y / scale, count: 0 }));
            }
            dragging
        }
        DragDropEvent::Leave => {
            let dragging = DRAGGING.swap(false, Ordering::SeqCst);
            if dragging {
                send(None);
            }
            dragging
        }
        DragDropEvent::Drop { paths, position } => {
            DRAGGING.store(false, Ordering::SeqCst);
            if paths.is_empty() || !paths.iter().all(|p| is_image(p)) {
                return false;
            }
            send(None);
            let (app, paths, at) = (app.clone(), paths.clone(), (position.x / scale, position.y / scale));
            std::thread::spawn(move || match batch(&app.state::<AppState>(), &paths, Some(at)) {
                Ok(found) => drop(app.emit_to(MAIN_WINDOW, DROP_EVENT, found)),
                Err(e) => log::warn!("Images déposées non lues : {e}"),
            });
            true
        }
        _ => false,
    }
}

#[tauri::command]
pub async fn pick_images(app: AppHandle, window: tauri::WebviewWindow) -> Result<Option<Batch>, String> {
    blocking(move || {
        let picked = window
            .dialog()
            .file()
            .set_title(tr!("Images de plusieurs jeux", "Images for several games"))
            .add_filter("Image (PNG, JPEG, WebP)", &covers::EXTENSIONS)
            .set_parent(&window)
            .blocking_pick_files();
        let Some(picked) = picked else { return Ok(None) };
        let paths: Vec<PathBuf> = picked.into_iter().filter_map(|f| f.into_path().ok()).collect();
        batch(&app.state::<AppState>(), &paths, None).map(Some)
    })
    .await
}

#[derive(Deserialize)]
pub struct Placed {
    index: usize,
    id: String,
    kind: Kind,
}

#[derive(Serialize)]
pub struct Applied {
    done: usize,
    refused: Vec<Refused>,
}

#[tauri::command]
pub async fn place_images(app: AppHandle, items: Vec<Placed>) -> Result<Applied, String> {
    blocking(move || {
        let files = lock(&WAITING)?.clone();
        let mut applied = Applied { done: 0, refused: Vec::new() };
        for item in items.iter().take(MAX_FILES) {
            let Some(file) = files.get(item.index) else { return Err(tr!("Dépose de nouveau tes images.", "Drop your images again.")) };
            match covers::check_image(file).and_then(|(bytes, ext)| put(&app, &item.id, item.kind, bytes, ext)) {
                Ok(_) => applied.done += 1,
                Err(reason) => {
                    let name = file.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                    applied.refused.push(Refused { name, reason });
                }
            }
        }
        Ok(applied)
    })
    .await
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
enum Origin {
    Steam,
    SteamGridDb,
}

#[derive(Serialize)]
pub struct Proposal {
    key: String,
    thumb: String,
    origin: Origin,
    label: String,
}

#[derive(Serialize)]
pub struct Proposals {
    images: Vec<Proposal>,
    errors: Vec<String>,
}

fn remember(kind: Kind, url: &str) -> String {
    let key = format!("{:016x}", images::fnv(url));
    let mut known = PROPOSED.lock().unwrap_or_else(|e| e.into_inner());
    if known.len() >= MAX_KNOWN {
        known.clear();
    }
    known.insert(key.clone(), (kind, url.to_string()));
    key
}

fn from_steam(query: &str, own: Option<u32>, kind: Kind) -> Result<Vec<Proposal>, String> {
    let agent = wishlist::agent();
    let hits = wishlist::search(&agent, query)?;
    let mut names: Vec<(u32, String)> = Vec::new();
    if let Some(appid) = own {
        let name = hits.iter().find(|h| h.appid == appid).map_or_else(|| query.to_string(), |h| h.title.clone());
        names.push((appid, name));
    }
    names.extend(hits.into_iter().filter(|h| Some(h.appid) != own).map(|h| (h.appid, h.title)));
    names.truncate(MAX_STEAM);
    let appids: Vec<u32> = names.iter().map(|(id, _)| *id).collect();
    let official = art::official_images(&agent, &appids)?;
    Ok(names
        .iter()
        .flat_map(|(appid, name)| official.iter().filter(move |o| o.appid == *appid && o.kind == kind).map(move |o| (o, name)))
        .filter(|(o, _)| images::allowed(&o.url) && images::allowed(&o.thumb))
        .map(|(o, name)| Proposal { key: remember(kind, &o.url), thumb: o.thumb.clone(), origin: Origin::Steam, label: name.clone() })
        .collect())
}

fn from_griddb(query: &str, kind: Kind) -> Result<Vec<Proposal>, String> {
    let Some(key) = steamgriddb::key() else { return Ok(Vec::new()) };
    let agent = crate::net::agent(Duration::from_secs(15));
    let (game, found) = steamgriddb::images(&agent, &key, query, kind).map_err(|e| e.message())?;
    let game = game.unwrap_or_default();
    Ok(found
        .into_iter()
        .map(|f| {
            let label = match &f.author {
                Some(author) => tr!("{game}, {} × {}, par {author}", "{game}, {} × {}, by {author}", f.width, f.height),
                None => format!("{game}, {} × {}", f.width, f.height),
            };
            Proposal { key: remember(kind, &f.url), thumb: f.thumb, origin: Origin::SteamGridDb, label }
        })
        .collect())
}

#[tauri::command]
pub async fn propose_images(app: AppHandle, id: String, kind: Kind, text: String) -> Result<Proposals, String> {
    let query = wishlist::clean_query(&text)?;
    blocking(move || {
        let game = find_game(&app.state::<AppState>(), &id)?;
        let own = game.steam_appid.filter(|_| art::compact(&game.title) == art::compact(&query));
        let steam = std::thread::spawn({
            let query = query.clone();
            move || from_steam(&query, own, kind)
        });
        let mut found = Proposals { images: Vec::new(), errors: Vec::new() };
        match from_griddb(&query, kind) {
            Ok(list) => found.images = list,
            Err(e) => found.errors.push(e),
        }
        match steam.join() {
            Ok(Ok(list)) => {
                diagnostic::ok(diagnostic::Service::Art);
                found.images.splice(0..0, list);
            }
            Ok(Err(e)) => {
                diagnostic::failed(diagnostic::Service::Art, &e);
                found.errors.push(tr!("La boutique Steam ne répond pas.", "The Steam store isn't responding."));
            }
            Err(_) => found.errors.push(tr!("La boutique Steam ne répond pas.", "The Steam store isn't responding.")),
        }
        Ok(found)
    })
    .await
}

fn download(url: &str) -> Result<Vec<u8>, String> {
    let failed = || tr!("Cette image n'a pas pu être téléchargée.", "This image couldn't be downloaded.");
    if !images::allowed(url) && !steamgriddb::allowed(url) {
        return Err(failed());
    }
    let response = images::agent().get(url).call().map_err(|_| failed())?;
    if response.status() != 200 {
        return Err(failed());
    }
    let mut bytes = Vec::new();
    response.into_reader().take(covers::MAX_BYTES + 1).read_to_end(&mut bytes).map_err(|_| failed())?;
    Ok(bytes)
}

#[tauri::command]
pub async fn use_proposal(app: AppHandle, id: String, kind: Kind, key: String) -> Result<ArtEvent, String> {
    blocking(move || {
        let known = lock(&PROPOSED)?.get(&key).cloned();
        let url = known.filter(|(k, _)| *k == kind).map(|(_, url)| url).ok_or_else(|| tr!("Relance la recherche.", "Search again."))?;
        let bytes = download(&url)?;
        let ext = covers::check_bytes(tr_str!("Cette image", "This image"), &bytes)?;
        put(&app, &id, kind, bytes, ext)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{Launch, Platform};

    fn game(id: &str, title: &str, appid: Option<u32>) -> Game {
        let mut g = Game::new(Platform::Other, id, title, Launch::Uri(String::new()));
        g.steam_appid = appid;
        g
    }

    #[test]
    fn file_names_say_the_game_and_the_kind() {
        let games = [game("hades", "Hades", Some(1145360)), game("sims", "Les Sims™ 4", None), game("witcher", "The Witcher 3: Wild Hunt - Complete Edition", None)];
        let of = |stem: &str, w, h| {
            let (kind, id) = guess(stem, w, h, &games);
            (kind, id.unwrap_or_default())
        };
        assert_eq!(of("Hades", 600, 900), (Kind::Cover, "other:hades".into()));
        assert_eq!(of("hades", 1920, 620), (Kind::Hero, "other:hades".into()));
        assert_eq!(of("Hades_logo", 600, 900), (Kind::Logo, "other:hades".into()));
        assert_eq!(of("Les Sims 4 (jaquette)", 900, 600), (Kind::Cover, "other:sims".into()));
        assert_eq!(of("1145360p", 600, 900), (Kind::Cover, "other:hades".into()));
        assert_eq!(of("1145360_hero", 600, 900), (Kind::Hero, "other:hades".into()));
        assert_eq!(of("The Witcher 3 Wild Hunt", 600, 900), (Kind::Cover, "other:witcher".into()));
        assert_eq!(of("Vacances", 600, 900), (Kind::Cover, String::new()));
        assert_eq!(of("logo", 600, 900), (Kind::Cover, String::new()));
        assert_eq!(of("™", 600, 900), (Kind::Cover, String::new()));
    }

    #[test]
    fn a_proposal_is_known_by_its_key_only() {
        let key = remember(Kind::Hero, "https://cdn2.steamgriddb.com/hero/ab.png");
        assert_eq!(key.len(), 16);
        assert_eq!(PROPOSED.lock().unwrap().get(&key).unwrap().0, Kind::Hero);
        assert!(download("https://example.org/a.png").is_err());
        assert!(download("file:///etc/passwd").is_err());
    }

    #[test]
    fn waiting_images_are_found_by_index_only() {
        assert_eq!(waiting_file("../a.png"), None);
        assert_eq!(waiting_file("-1"), None);
        assert_eq!(waiting_file("999999"), None);
    }

    #[test]
    fn only_images_are_taken_from_a_drop() {
        assert!(is_image(Path::new("a.PNG")) && is_image(Path::new("b.webp")));
        assert!(!is_image(Path::new("jeu.exe")) && !is_image(Path::new("dossier")));
    }

    #[test]
    fn a_cropped_image_gives_its_source_back() {
        let mut g = game("hades", "Hades", None);
        assert!(slot_of(&g, None, Kind::Cover).source_url.is_none());
        g.local_art.cover = Some(PathBuf::from("cover.jpg"));
        g.cover_url = Some("ludex/cover".into());
        assert_eq!(slot_of(&g, None, Kind::Cover).source_url.as_deref(), Some("ludex/cover"));
        g.custom_art.push(Kind::Cover);
        let area = Crop { x: 0, y: 0, w: 5_000, h: 5_000 };
        let picked = Picked { cropped: Some(Cropped { source: "png".into(), area }), ..Picked::new("jpg", 7) };
        let slot = slot_of(&g, Some(&picked), Kind::Cover);
        assert!(slot.source_url.unwrap().ends_with("/cover-source?v=7"));
        assert_eq!(slot.area, Some(area));
    }
}
