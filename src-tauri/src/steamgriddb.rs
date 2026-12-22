use crate::covers::Kind;
use crate::gog_online::vault::{self, GridDbKey};
use crate::{blocking, diagnostic, lock, AppState};
use serde::Serialize;
use serde_json::Value;
use std::io::Read;
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const API: &str = "https://www.steamgriddb.com/api/v2";
const IMAGES: &str = "https://cdn2.steamgriddb.com/";
const KEY_PAGE: &str = "https://www.steamgriddb.com/profile/preferences/api";
const MAX_BODY: u64 = 4 * 1024 * 1024;
const MAX_IMAGES: usize = 40;

static KEY: Mutex<Option<GridDbKey>> = Mutex::new(None);

#[derive(Debug, PartialEq, Eq)]
pub enum Failure {
    Refused,
    Missing,
    Status(u16),
    Network,
    Invalid,
}

impl Failure {
    pub fn message(&self) -> String {
        match self {
            Failure::Refused => tr!("SteamGridDB a refusé la clé.", "SteamGridDB refused the key."),
            Failure::Missing => tr!("Jeu inconnu de SteamGridDB.", "Game unknown to SteamGridDB."),
            Failure::Status(code) => tr!("Réponse {} de SteamGridDB.", "Response {} from SteamGridDB.", code),
            Failure::Network => tr!("SteamGridDB ne répond pas.", "SteamGridDB isn't responding."),
            Failure::Invalid => tr!("Réponse illisible de SteamGridDB.", "Unreadable response from SteamGridDB."),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Found {
    pub url: String,
    pub thumb: String,
    pub width: u32,
    pub height: u32,
    pub author: Option<String>,
}

pub fn init(data_dir: &Path) {
    match vault::load_griddb_key(&vault::path_in(data_dir)) {
        Ok(key) => *KEY.lock().unwrap_or_else(|e| e.into_inner()) = key,
        Err(e) => log::warn!("Clé SteamGridDB non lue : {e}"),
    }
}

pub fn key() -> Option<GridDbKey> {
    KEY.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

fn key_ok(raw: &str) -> Option<String> {
    let key = raw.trim();
    ((16..=64).contains(&key.len()) && key.bytes().all(|b| b.is_ascii_alphanumeric())).then(|| key.to_string())
}

pub fn allowed(url: &str) -> bool {
    url.strip_prefix(IMAGES).is_some_and(|path| {
        !path.is_empty() && path.len() <= 200 && !path.contains("..") && path.chars().all(|c| c.is_ascii_alphanumeric() || "/_-.".contains(c))
    })
}

fn get(agent: &ureq::Agent, key: &GridDbKey, url: &str, query: &[(&str, &str)]) -> Result<Value, Failure> {
    let mut request = agent.get(url).set("Authorization", &format!("Bearer {}", key.0));
    for (name, value) in query {
        request = request.query(name, value);
    }
    let response = match request.call() {
        Ok(r) if r.status() == 200 => r,
        Ok(r) => return Err(Failure::Status(r.status())),
        Err(ureq::Error::Status(401 | 403, _)) => return Err(Failure::Refused),
        Err(ureq::Error::Status(404, _)) => return Err(Failure::Missing),
        Err(ureq::Error::Status(code, _)) => return Err(Failure::Status(code)),
        Err(ureq::Error::Transport(_)) => return Err(Failure::Network),
    };
    let mut body = String::new();
    response.into_reader().take(MAX_BODY).read_to_string(&mut body).map_err(|_| Failure::Network)?;
    let mut value: Value = serde_json::from_str(&body).map_err(|_| Failure::Invalid)?;
    if value["success"] != true {
        return Err(Failure::Invalid);
    }
    Ok(value["data"].take())
}

fn pick_game(data: &Value, title: &str) -> Option<(u64, String)> {
    let list = data.as_array()?;
    let read = |g: &Value| Some((g["id"].as_u64()?, g["name"].as_str()?.chars().filter(|c| !c.is_control()).take(120).collect::<String>()));
    let wanted = crate::art::compact(title);
    let same = list.iter().find(|g| g["name"].as_str().is_some_and(|n| crate::art::compact(n) == wanted));
    same.or_else(|| list.first()).and_then(read)
}

fn read_images(data: &Value) -> Vec<Found> {
    let text = |v: &Value| v.as_str().filter(|u| allowed(u)).map(String::from);
    let side = |v: &Value| v.as_u64().and_then(|n| u32::try_from(n).ok()).unwrap_or(0);
    data.as_array()
        .into_iter()
        .flatten()
        .filter(|i| i["nsfw"] != true)
        .filter_map(|i| {
            let url = text(&i["url"])?;
            let thumb = text(&i["thumb"]).unwrap_or_else(|| url.clone());
            let author = i["author"]["name"].as_str().and_then(|n| crate::library::manual::clean_text(n, 40));
            Some(Found { url, thumb, width: side(&i["width"]), height: side(&i["height"]), author })
        })
        .take(MAX_IMAGES)
        .collect()
}

fn request_of(kind: Kind) -> (&'static str, &'static [(&'static str, &'static str)]) {
    match kind {
        Kind::Cover => ("grids", &[("dimensions", "600x900,342x482,660x930"), ("types", "static"), ("nsfw", "false")]),
        Kind::Hero => ("heroes", &[("types", "static"), ("nsfw", "false")]),
        Kind::Logo => ("logos", &[("types", "static"), ("nsfw", "false")]),
    }
}

fn images_at(agent: &ureq::Agent, base: &str, key: &GridDbKey, title: &str, kind: Kind) -> Result<(Option<String>, Vec<Found>), Failure> {
    let term: String = url::form_urlencoded::byte_serialize(title.as_bytes()).collect::<String>().replace('+', "%20");
    let found = get(agent, key, &format!("{base}/search/autocomplete/{term}"), &[])?;
    let Some((game, name)) = pick_game(&found, title) else { return Ok((None, Vec::new())) };
    let (path, query) = request_of(kind);
    let data = get(agent, key, &format!("{base}/{path}/game/{game}"), query)?;
    Ok((Some(name), read_images(&data)))
}

pub fn images(agent: &ureq::Agent, key: &GridDbKey, title: &str, kind: Kind) -> Result<(Option<String>, Vec<Found>), Failure> {
    let result = images_at(agent, API, key, title, kind);
    match &result {
        Ok(_) | Err(Failure::Missing) => diagnostic::ok(diagnostic::Service::GridDb),
        Err(e) => diagnostic::failed(diagnostic::Service::GridDb, &e.message()),
    }
    match result {
        Err(Failure::Missing) => Ok((None, Vec::new())),
        other => other,
    }
}

#[derive(Clone, Copy, Serialize)]
pub struct KeyView {
    saved: bool,
}

fn view() -> KeyView {
    KeyView { saved: key().is_some() }
}

#[tauri::command]
pub fn griddb_key() -> KeyView {
    view()
}

#[tauri::command]
pub async fn griddb_key_save(app: AppHandle, key: String) -> Result<KeyView, String> {
    crate::collections::check_input(&key)?;
    let key = key_ok(&key).map(GridDbKey).ok_or_else(|| tr!("Clé invalide : copie-la en entier depuis SteamGridDB.", "Invalid key: copy all of it from SteamGridDB."))?;
    blocking(move || {
        let state = app.state::<AppState>();
        images(&crate::net::agent(Duration::from_secs(15)), &key, "Portal", Kind::Logo).map_err(|e| e.message())?;
        vault::save_griddb_key(&vault::path_in(&state.data_dir), Some(&key))?;
        *lock(&KEY)? = Some(key);
        Ok(view())
    })
    .await
}

#[tauri::command]
pub async fn griddb_key_remove(app: AppHandle) -> Result<KeyView, String> {
    blocking(move || {
        vault::save_griddb_key(&vault::path_in(&app.state::<AppState>().data_dir), None)?;
        *lock(&KEY)? = None;
        Ok(view())
    })
    .await
}

#[tauri::command]
pub fn griddb_key_page(app: AppHandle) -> Result<(), String> {
    app.opener()
        .open_url(KEY_PAGE, None::<&str>)
        .map_err(|e| tr!("Impossible d'ouvrir la page de SteamGridDB : {e}", "Couldn't open the SteamGridDB page: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;

    fn server(replies: Vec<(u16, &'static str)>) -> (String, std::thread::JoinHandle<Vec<String>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let handle = std::thread::spawn(move || {
            replies
                .into_iter()
                .map(|(status, body)| {
                    let (mut stream, _) = listener.accept().unwrap();
                    let mut asked = String::new();
                    let mut reader = BufReader::new(stream.try_clone().unwrap());
                    loop {
                        let mut line = String::new();
                        reader.read_line(&mut line).unwrap();
                        if line.trim().is_empty() {
                            break;
                        }
                        asked.push_str(&line);
                    }
                    write!(stream, "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
                    asked
                })
                .collect()
        });
        (base, handle)
    }

    fn agent() -> ureq::Agent {
        ureq::AgentBuilder::new().redirects(0).build()
    }

    fn key() -> GridDbKey {
        GridDbKey("0123456789abcdef0123456789abcdef".into())
    }

    const GAMES: &str = r#"{"success":true,"data":[{"id":1,"name":"Hades II"},{"id":2,"name":"Hades"}]}"#;
    const GRIDS: &str = r#"{"success":true,"data":[
        {"id":9,"width":600,"height":900,"nsfw":false,"url":"https://cdn2.steamgriddb.com/grid/ab12.png","thumb":"https://cdn2.steamgriddb.com/thumb/ab12.jpg","author":{"name":"Ana"}},
        {"id":10,"width":600,"height":900,"nsfw":true,"url":"https://cdn2.steamgriddb.com/grid/cd.png","thumb":"https://cdn2.steamgriddb.com/thumb/cd.jpg"},
        {"id":11,"width":600,"height":900,"nsfw":false,"url":"https://evil.example/grid/ef.png","thumb":"https://cdn2.steamgriddb.com/thumb/ef.jpg"}]}"#;

    #[test]
    fn asks_for_the_same_title_then_its_images() {
        let (base, asked) = server(vec![(200, GAMES), (200, GRIDS)]);
        let (game, images) = images_at(&agent(), &base, &key(), "Hades", Kind::Cover).unwrap();
        assert_eq!(game.as_deref(), Some("Hades"));
        assert_eq!(images.len(), 1, "image adulte et hôte étranger écartés");
        assert_eq!((images[0].width, images[0].author.as_deref()), (600, Some("Ana")));
        let asked = asked.join().unwrap();
        assert!(asked[0].starts_with("GET /search/autocomplete/Hades "));
        assert!(asked[1].starts_with("GET /grids/game/2?"));
        assert!(asked.iter().all(|a| a.contains("Authorization: Bearer 0123456789abcdef")));
    }

    #[test]
    fn a_title_never_leaves_its_place_in_the_address() {
        let (base, asked) = server(vec![(200, r#"{"success":true,"data":[]}"#)]);
        assert_eq!(images_at(&agent(), &base, &key(), "../a?b=1&c d", Kind::Logo).unwrap(), (None, Vec::new()));
        assert!(asked.join().unwrap()[0].starts_with("GET /search/autocomplete/..%2Fa%3Fb%3D1%26c%20d "));
    }

    #[test]
    fn a_refused_key_is_said_without_showing_it() {
        let (base, asked) = server(vec![(401, "{}")]);
        let error = images_at(&agent(), &base, &key(), "Hades", Kind::Hero).unwrap_err();
        assert_eq!(error, Failure::Refused);
        assert!(!error.message().contains("0123"));
        assert_eq!(format!("{:?}", key()), "GridDbKey(..)");
        asked.join().unwrap();
        let (base, asked) = server(vec![(200, "<html>")]);
        assert_eq!(images_at(&agent(), &base, &key(), "Hades", Kind::Hero).unwrap_err(), Failure::Invalid);
        asked.join().unwrap();
    }

    #[test]
    fn keys_and_addresses_are_checked() {
        assert_eq!(key_ok("  0123456789abcdef0123456789abcdef\n").as_deref(), Some("0123456789abcdef0123456789abcdef"));
        assert!(key_ok("court").is_none() && key_ok("0123456789abcdef 0123456789abcde").is_none());
        assert!(allowed("https://cdn2.steamgriddb.com/grid/ab12.png"));
        for bad in ["http://cdn2.steamgriddb.com/a.png", "https://cdn2.steamgriddb.com.evil.fr/a.png", "https://cdn2.steamgriddb.com/../a", "https://cdn2.steamgriddb.com/a?b=1", "https://cdn2.steamgriddb.com/"] {
            assert!(!allowed(bad), "{bad}");
        }
    }
}
