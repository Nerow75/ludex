use crate::gog_online::vault::SteamKey;
use crate::library::{Achievement, Game, Platform};
use crate::steam_owned::Failure;
use crate::workshop::Preview;
use crate::{blocking, lock, AppState};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const CACHE_FILE: &str = "achievement-guides.json";
const CACHE_VERSION: u32 = 1;
const REFRESH_AFTER: u64 = 7 * 24 * 3600;
const API_BASE: &str = "https://api.steampowered.com";
const GUIDE_PAGE: &str = "https://steamcommunity.com/sharedfiles/filedetails/";
const COMMUNITY_APP: &str = "https://steamcommunity.com/app/";
pub const VIDEO_SEARCH: &str = "https://www.youtube.com/results";
pub const WEB_SEARCH: &str = "https://duckduckgo.com/";
const ALL_GUIDES: &str = "10";
const RANKED_BY_VOTE: &str = "0";
const ACHIEVEMENTS_TAG: &str = "Achievements";
pub const SHOWN: usize = 6;
const MAX_BODY: u64 = 2 * 1024 * 1024;
const MAX_TITLE: usize = 120;
const MAX_AUTHOR: usize = 64;
const MAX_CACHED_GAMES: usize = 2000;
pub const MAX_TODO: usize = 1000;
const MAX_API_NAME: usize = 128;

fn now() -> u64 {
    SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Stored {
    id: u64,
    title: String,
    #[serde(default)]
    author: Option<String>,
    #[serde(default)]
    creator: Option<u64>,
    #[serde(default)]
    up: u32,
    #[serde(default)]
    down: u32,
    #[serde(default)]
    preview: Option<Preview>,
}

impl Stored {
    fn view(&self) -> Guide {
        let votes = self.up.saturating_add(self.down);
        Guide {
            id: self.id.to_string(),
            title: self.title.clone(),
            author: self.author.clone(),
            positive: (votes > 0).then(|| ((u64::from(self.up) * 100 + u64::from(votes) / 2) / u64::from(votes)) as u8),
            votes,
            preview_url: self.preview.as_ref().map(Preview::url),
        }
    }

    fn cleaned(mut self) -> Option<Stored> {
        self.title = crate::library::manual::clean_text(&self.title, MAX_TITLE)?;
        self.author = self.author.as_deref().and_then(|a| crate::library::manual::clean_text(a, MAX_AUTHOR));
        self.preview = self.preview.filter(Preview::valid);
        (self.id > 0).then_some(self)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Guide {
    pub id: String,
    pub title: String,
    pub author: Option<String>,
    pub positive: Option<u8>,
    pub votes: u32,
    pub preview_url: Option<String>,
}

fn id_of(v: Option<&Value>) -> Option<u64> {
    match v? {
        Value::String(s) if !s.is_empty() && s.len() <= 20 && s.bytes().all(|b| b.is_ascii_digit()) => s.parse().ok(),
        Value::Number(n) => n.as_u64(),
        _ => None,
    }
    .filter(|&n| n > 0)
}

fn count(v: Option<&Value>) -> u32 {
    v.and_then(Value::as_u64).map_or(0, |n| u32::try_from(n).unwrap_or(u32::MAX))
}

pub fn parse_query(text: &str) -> Result<Vec<Stored>, Failure> {
    let reply: Value = serde_json::from_str(text).map_err(|_| Failure::Invalid)?;
    let items = reply.get("response").ok_or(Failure::Invalid)?.get("publishedfiledetails").and_then(Value::as_array).cloned().unwrap_or_default();
    let mut seen = HashSet::new();
    Ok(items
        .iter()
        .filter(|item| item.get("result").and_then(Value::as_u64).is_none_or(|r| r == 1))
        .filter_map(|item| {
            let id = id_of(item.get("publishedfileid"))?;
            let votes = item.get("vote_data");
            let guide = Stored {
                id,
                title: item.get("title").and_then(Value::as_str).unwrap_or_default().to_string(),
                author: None,
                creator: id_of(item.get("creator")),
                up: count(votes.and_then(|v| v.get("votes_up"))),
                down: count(votes.and_then(|v| v.get("votes_down"))),
                preview: item.get("preview_url").and_then(Value::as_str).and_then(Preview::parse),
            }
            .cleaned()?;
            seen.insert(id).then_some(guide)
        })
        .take(SHOWN)
        .collect())
}

pub fn parse_players(text: &str, asked: &HashSet<u64>) -> HashMap<u64, String> {
    let Ok(reply) = serde_json::from_str::<Value>(text) else { return HashMap::new() };
    let players = reply.get("response").and_then(|r| r.get("players")).and_then(Value::as_array).cloned().unwrap_or_default();
    players
        .iter()
        .filter_map(|p| {
            let id = id_of(p.get("steamid")).filter(|id| asked.contains(id))?;
            let name = crate::library::manual::clean_text(p.get("personaname")?.as_str()?, MAX_AUTHOR)?;
            Some((id, name))
        })
        .collect()
}

pub fn failure(e: ureq::Error) -> Failure {
    match e {
        ureq::Error::Status(401 | 403, _) => Failure::Refused,
        ureq::Error::Status(code, _) => Failure::Status(code),
        ureq::Error::Transport(t) => Failure::Network(format!("{:?}", t.kind())),
    }
}

pub fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout_read(Duration::from_secs(30))
        .redirects(0)
        .user_agent(concat!("Ludex/", env!("CARGO_PKG_VERSION"), " (lanceur de jeux)"))
        .build()
}

pub fn body(response: ureq::Response) -> Result<String, Failure> {
    if response.status() != 200 {
        return Err(Failure::Status(response.status()));
    }
    let mut text = String::new();
    response.into_reader().take(MAX_BODY).read_to_string(&mut text).map_err(|_| Failure::Invalid)?;
    Ok(text)
}

pub fn fetch(agent: &ureq::Agent, base: &str, key: &SteamKey, appid: u32) -> Result<Vec<Stored>, Failure> {
    let response = agent
        .get(&format!("{base}/IPublishedFileService/QueryFiles/v1/"))
        .query("key", &key.0)
        .query("appid", &appid.to_string())
        .query("filetype", ALL_GUIDES)
        .query("query_type", RANKED_BY_VOTE)
        .query("numperpage", &SHOWN.to_string())
        .query("requiredtags[0]", ACHIEVEMENTS_TAG)
        .query("return_vote_data", "true")
        .call()
        .map_err(failure)?;
    let mut guides = parse_query(&body(response)?)?;
    let creators: HashSet<u64> = guides.iter().filter_map(|g| g.creator).collect();
    if creators.is_empty() {
        return Ok(guides);
    }
    let ids: Vec<String> = creators.iter().map(u64::to_string).collect();
    let names = agent
        .get(&format!("{base}/ISteamUser/GetPlayerSummaries/v2/"))
        .query("key", &key.0)
        .query("steamids", &ids.join(","))
        .call()
        .map_err(failure)
        .and_then(body)
        .map(|text| parse_players(&text, &creators))
        .unwrap_or_default();
    for g in &mut guides {
        g.author = g.creator.and_then(|c| names.get(&c).cloned());
    }
    Ok(guides)
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
struct Entry {
    #[serde(default)]
    checked: u64,
    #[serde(default)]
    guides: Vec<Stored>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Cache {
    #[serde(default)]
    version: u32,
    #[serde(default)]
    games: BTreeMap<u32, Entry>,
}

impl Cache {
    fn load(path: &Path) -> Cache {
        let Some(mut cache) = std::fs::read(path).ok().and_then(|b| serde_json::from_slice::<Cache>(&b).ok()).filter(|c| c.version == CACHE_VERSION) else {
            return Cache { version: CACHE_VERSION, ..Default::default() };
        };
        for entry in cache.games.values_mut() {
            let mut seen = HashSet::new();
            entry.guides = std::mem::take(&mut entry.guides).into_iter().filter_map(Stored::cleaned).filter(|g| seen.insert(g.id)).take(SHOWN).collect();
        }
        cache
    }

    fn save(&self, path: &Path) {
        let Ok(bytes) = serde_json::to_vec(self) else { return };
        let tmp = path.with_extension("json.tmp");
        if std::fs::write(&tmp, bytes).and_then(|_| std::fs::rename(&tmp, path)).is_err() {
            let _ = std::fs::remove_file(&tmp);
            log::warn!("Cache des guides de succès non enregistré");
        }
    }

    fn due(&self, appid: u32, at: u64) -> bool {
        self.games.get(&appid).is_none_or(|e| at.saturating_sub(e.checked) >= REFRESH_AFTER)
    }

    fn record(&mut self, appid: u32, guides: Vec<Stored>, at: u64) {
        let entry = self.games.entry(appid).or_default();
        entry.checked = at;
        if !guides.is_empty() || entry.guides.is_empty() {
            entry.guides = guides;
        }
        while self.games.len() > MAX_CACHED_GAMES {
            let Some(oldest) = self.games.iter().filter(|(a, _)| **a != appid).min_by_key(|(_, e)| e.checked).map(|(a, _)| *a) else { break };
            self.games.remove(&oldest);
        }
    }

    fn knows(&self, appid: u32, guide: u64) -> bool {
        self.games.get(&appid).is_some_and(|e| e.guides.iter().any(|g| g.id == guide))
    }

    fn views(&self, appid: u32) -> (Vec<Guide>, Option<u64>) {
        self.games.get(&appid).map(|e| (e.guides.iter().map(Stored::view).collect(), Some(e.checked).filter(|&c| c > 0))).unwrap_or_default()
    }
}

pub struct Guides {
    path: PathBuf,
    cache: Mutex<Cache>,
    fetching: Mutex<()>,
    busy: AtomicBool,
}

impl Guides {
    fn new(data_dir: &Path) -> Guides {
        let path = data_dir.join(CACHE_FILE);
        Guides { cache: Mutex::new(Cache::load(&path)), path, fetching: Mutex::new(()), busy: AtomicBool::new(false) }
    }

    pub fn busy(&self) -> bool {
        self.busy.load(Ordering::SeqCst)
    }
}

static STATE: OnceLock<Guides> = OnceLock::new();

pub fn init(data_dir: &Path) {
    let _ = STATE.set(Guides::new(data_dir));
}

pub fn get() -> Option<&'static Guides> {
    STATE.get()
}

pub fn appid_of(game: &Game) -> Option<u32> {
    let appid = if game.platform == Platform::Steam { game.platform_id.parse().ok() } else { game.steam_appid };
    appid.filter(|&a| a > 0)
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GuidesView {
    pub steam: bool,
    pub key: bool,
    pub guides: Vec<Guide>,
    pub checked: Option<u64>,
    pub error: Option<String>,
}

fn refused_message() -> String {
    tr!("Steam refuse la clé Web API enregistrée : remplace-la ou retire-la dans Paramètres > Comptes.", "Steam refuses the saved Web API key: replace or remove it in Settings > Accounts.")
}

fn refresh(guides: &Guides, key: &SteamKey, appid: u32, force: bool) -> Result<(), String> {
    let _guard = guides.fetching.lock().unwrap_or_else(|e| e.into_inner());
    if !force && !lock(&guides.cache)?.due(appid, now()) {
        return Ok(());
    }
    guides.busy.store(true, Ordering::SeqCst);
    let fetched = fetch(&agent(), API_BASE, key, appid);
    guides.busy.store(false, Ordering::SeqCst);
    match fetched {
        Ok(list) => {
            crate::diagnostic::ok(crate::diagnostic::Service::SteamGuides);
            let mut cache = lock(&guides.cache)?;
            cache.record(appid, list, now());
            cache.save(&guides.path);
            Ok(())
        }
        Err(e) => {
            let message = if e == Failure::Refused { refused_message() } else { e.message() };
            crate::diagnostic::failed(crate::diagnostic::Service::SteamGuides, &message);
            Err(message)
        }
    }
}

#[tauri::command]
pub async fn achievement_guides(app: AppHandle, id: String, force: bool) -> Result<GuidesView, String> {
    blocking(move || {
        let game = crate::find_game(&app.state::<AppState>(), &id)?;
        let key = app.try_state::<crate::steam_owned::SteamOwned>().and_then(|s| s.usable_key());
        let Some(appid) = appid_of(&game) else {
            return Ok(GuidesView { steam: false, key: key.is_some(), guides: Vec::new(), checked: None, error: None });
        };
        let guides = get().ok_or_else(|| tr!("Guides indisponibles.", "Guides unavailable."))?;
        let error = key.as_ref().and_then(|k| refresh(guides, k, appid, force).err());
        let (list, checked) = lock(&guides.cache)?.views(appid);
        Ok(GuidesView { steam: true, key: key.is_some(), guides: list, checked, error })
    })
    .await
}

fn guide_id(raw: &str) -> Option<u64> {
    (!raw.is_empty() && raw.len() <= 20 && raw.bytes().all(|b| b.is_ascii_digit())).then(|| raw.parse().ok()).flatten().filter(|&n| n > 0)
}

pub fn guide_url(guide: u64) -> String {
    format!("{GUIDE_PAGE}?id={guide}")
}

pub fn open(app: &AppHandle, url: String) -> Result<(), String> {
    app.opener().open_url(url, None::<&str>).map_err(|e| tr!("Impossible d'ouvrir le navigateur : {e}", "Couldn't open the browser: {e}"))
}

#[tauri::command]
pub async fn open_achievement_guide(app: AppHandle, id: String, guide: String) -> Result<(), String> {
    blocking(move || {
        let game = crate::find_game(&app.state::<AppState>(), &id)?;
        let not_found = || tr!("Ce guide n'est pas dans la liste de ce jeu.", "This guide isn't in this game's list.");
        let (Some(appid), Some(guide)) = (appid_of(&game), guide_id(&guide)) else { return Err(not_found()) };
        let known = get().map(|g| lock(&g.cache).map(|c| c.knows(appid, guide))).transpose()?.unwrap_or(false);
        if !known {
            return Err(not_found());
        }
        open(&app, guide_url(guide))
    })
    .await
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum HelpTarget {
    Guides,
    Video,
    Psthc,
    PsnProfiles,
    PowerPyx,
    TrueAchievements,
    RetroAchievements,
}

impl HelpTarget {
    fn trophy_site(self) -> Option<&'static str> {
        match self {
            HelpTarget::Guides | HelpTarget::Video => None,
            HelpTarget::Psthc => Some("psthc.fr"),
            HelpTarget::PsnProfiles => Some("psnprofiles.com"),
            HelpTarget::PowerPyx => Some("powerpyx.com"),
            HelpTarget::TrueAchievements => Some("trueachievements.com"),
            HelpTarget::RetroAchievements => Some("retroachievements.org"),
        }
    }
}

fn web_search(site: &str, title: &str, achievement: Option<&str>) -> Option<String> {
    let query = [Some(title), achievement].into_iter().flatten().collect::<Vec<_>>().join(" ");
    let mut url = url::Url::parse(WEB_SEARCH).ok()?;
    url.query_pairs_mut().append_pair("q", &format!("site:{site} {query}"));
    Some(url.into())
}

pub fn help_url(target: HelpTarget, appid: Option<u32>, title: &str, achievement: Option<&str>) -> Option<String> {
    match target {
        HelpTarget::Guides => {
            let mut url = url::Url::parse(&format!("{COMMUNITY_APP}{}/guides/", appid?)).ok()?;
            url.query_pairs_mut().append_pair("browsefilter", "toprated").append_pair("requiredtags[]", ACHIEVEMENTS_TAG);
            if let Some(name) = achievement {
                url.query_pairs_mut().append_pair("searchText", name);
            }
            Some(url.into())
        }
        HelpTarget::Video => {
            let query = match achievement {
                Some(name) => format!("{title} {name} achievement"),
                None => format!("{title} 100% achievement guide"),
            };
            let mut url = url::Url::parse(VIDEO_SEARCH).ok()?;
            url.query_pairs_mut().append_pair("search_query", &query);
            Some(url.into())
        }
        site => web_search(site.trophy_site()?, title, achievement),
    }
}

pub fn api_name_ok(raw: &str) -> bool {
    !raw.is_empty() && raw.len() <= MAX_API_NAME && !raw.chars().any(char::is_control)
}

pub fn searchable_name(list: &[Achievement], api: &str) -> Result<Option<String>, String> {
    let a = list.iter().find(|a| a.api_name == api).ok_or_else(|| tr!("Ce succès n'est pas dans la liste de ce jeu.", "This achievement isn't in this game's list."))?;
    Ok((!(a.hidden && !a.unlocked) && !a.name.is_empty()).then(|| a.name.clone()))
}

#[tauri::command]
pub async fn open_achievement_help(app: AppHandle, id: String, target: HelpTarget, achievement: Option<String>, revealed: bool) -> Result<(), String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let game = crate::find_game(&state, &id)?;
        let name = match achievement.as_deref() {
            Some(api) if api_name_ok(api) && revealed => Some(crate::achievement_marks::revealed(&state, &game, api)?.name),
            Some(api) if api_name_ok(api) => searchable_name(&crate::achievement_marks::list_of(&state, &game)?, api)?,
            Some(_) => return Err(tr!("Ce succès n'est pas dans la liste de ce jeu.", "This achievement isn't in this game's list.")),
            None => None,
        };
        let url = help_url(target, appid_of(&game), &game.title, name.as_deref())
            .ok_or_else(|| tr!("Aucun guide Steam pour ce jeu.", "No Steam guides for this game."))?;
        open(&app, url)
    })
    .await
}

pub fn prune_todo(todo: &[String], list: &[Achievement]) -> Vec<String> {
    let locked: HashSet<&str> = list.iter().filter(|a| !a.unlocked).map(|a| a.api_name.as_str()).collect();
    let goal = |name: &str| name.starts_with(crate::achievement_marks::GOAL_PREFIX);
    // Que des objectifs perso : la liste du jeu n'est pas encore lue, ses succès sont gardés.
    let unread = list.iter().all(|a| goal(&a.api_name));
    let mut seen = HashSet::new();
    let kept = |a: &str| locked.contains(a) || (unread && !goal(a));
    todo.iter().filter(|a| kept(a) && seen.insert(a.as_str())).take(MAX_TODO).cloned().collect()
}

fn save_todo(state: &AppState, game: &Game, todo: Vec<String>) -> Result<Vec<String>, String> {
    let mut data = lock(&state.data)?;
    if data.achievement_todo.get(&game.id).map_or(todo.is_empty(), |known| *known == todo) {
        return Ok(todo);
    }
    data.change(&state.data_path, |data| {
        data.set_achievement_todo(&game.id, todo.clone());
        Ok(())
    })?;
    Ok(todo)
}

#[tauri::command]
pub async fn achievement_todo(app: AppHandle, id: String) -> Result<Vec<String>, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let game = crate::find_game(&state, &id)?;
        let known = lock(&state.data)?.achievement_todo.get(&game.id).cloned().unwrap_or_default();
        if known.is_empty() {
            return Ok(known);
        }
        let list = crate::achievement_marks::list_of(&state, &game)?;
        if list.is_empty() {
            return Ok(known);
        }
        save_todo(&state, &game, prune_todo(&known, &list))
    })
    .await
}

#[tauri::command]
pub async fn set_achievement_todo(app: AppHandle, id: String, achievement: String, value: bool) -> Result<Vec<String>, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let game = crate::find_game(&state, &id)?;
        let list = crate::achievement_marks::list_of(&state, &game)?;
        let missing = || tr!("Ce succès n'est pas dans la liste de ce jeu.", "This achievement isn't in this game's list.");
        if !api_name_ok(&achievement) {
            return Err(missing());
        }
        let found = list.iter().find(|a| a.api_name == achievement).ok_or_else(missing)?;
        let mut todo = lock(&state.data)?.achievement_todo.get(&game.id).cloned().unwrap_or_default();
        todo.retain(|a| *a != achievement);
        if value && !found.unlocked {
            todo.push(achievement);
        }
        save_todo(&state, &game, prune_todo(&todo, &list))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::AchievementStore;
    use std::io::{BufRead, BufReader, Write};

    const QUERY: &str = include_str!("achievement_guides_samples/query.json");
    const PLAYERS: &str = include_str!("achievement_guides_samples/players.json");

    fn ach(api: &str, unlocked: bool, hidden: bool) -> Achievement {
        Achievement {
            store: AchievementStore::Steam,
            api_name: api.into(),
            name: if hidden && !unlocked { String::new() } else { format!("Nom {api}") },
            description: None,
            icon: None,
            icon_gray: None,
            hidden,
            unlocked,
            unlocked_at: None,
            global_percent: None,
        }
    }

    #[test]
    fn lit_la_reponse_des_guides() {
        let guides = parse_query(QUERY).unwrap();
        let ids: Vec<u64> = guides.iter().map(|g| g.id).collect();
        assert_eq!(ids, vec![2238809372, 2231460116, 2237471586], "retiré, doublon, id nul et titre vide écartés");
        let first = guides[0].view();
        assert_eq!(first.title, "100% Achievement Guide (All Prophecies)");
        assert_eq!((first.positive, first.votes), (Some(97), 1570));
        assert_eq!(first.preview_url.as_deref(), Some("https://images.steamusercontent.com/ugc/1679375539263891234/5A1B2C3D4E5F60718293A4B5C6D7E8F901234567/?imw=128&imh=128&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=false"));
        let second = guides[1].view();
        assert_eq!(second.preview_url, None, "vignette d'un hôte inconnu refusée");
        assert_eq!((second.positive, second.votes), (None, 0));
        assert_eq!(guides[2].view().preview_url.as_deref().map(|u| u.starts_with("https://images.steamusercontent.com/ugc/123456789/")), Some(true));
        assert_eq!(guides[2].view().positive, Some(75));
        let text = serde_json::to_string(&guides).unwrap();
        assert!(!text.contains("Ne doit jamais"), "description jamais gardée");
        assert_eq!(parse_query(r#"{"response":{}}"#).unwrap(), Vec::new());
        assert_eq!(parse_query("<html>"), Err(Failure::Invalid));
        assert_eq!(parse_query("{}"), Err(Failure::Invalid));
    }

    #[test]
    fn auteurs_demandes_seulement() {
        let asked: HashSet<u64> = [76561198000000001, 76561198000000002].into();
        let names = parse_players(PLAYERS, &asked);
        assert_eq!(names.get(&76561198000000001).map(String::as_str), Some("Zagreus_Fan"));
        assert_eq!(names.len(), 1, "pseudo vide et joueur non demandé écartés");
        assert!(parse_players("nope", &asked).is_empty());
    }

    fn server(replies: Vec<(u16, &'static str)>) -> (String, std::thread::JoinHandle<Vec<String>>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let handle = std::thread::spawn(move || {
            let mut lines = Vec::new();
            for (status, body) in replies {
                let (mut stream, _) = listener.accept().unwrap();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut first = String::new();
                reader.read_line(&mut first).unwrap();
                loop {
                    let mut line = String::new();
                    reader.read_line(&mut line).unwrap();
                    if line == "\r\n" || line.is_empty() {
                        break;
                    }
                }
                let extra = if status == 302 { "Location: http://ailleurs.invalid/\r\n" } else { "" };
                let _ = write!(stream, "HTTP/1.1 {status} X\r\n{extra}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                lines.push(first);
            }
            lines
        });
        (base, handle)
    }

    #[test]
    fn requetes_et_refus_sans_cle_dans_le_message() {
        let key = SteamKey("0123456789ABCDEF0123456789ABCDEF".into());
        let (base, srv) = server(vec![(200, QUERY), (200, PLAYERS)]);
        let guides = fetch(&agent(), &base, &key, 1145360).unwrap();
        let lines = srv.join().unwrap();
        assert!(lines[0].starts_with("GET /IPublishedFileService/QueryFiles/v1/?"), "{}", lines[0]);
        for part in ["appid=1145360", "filetype=10", "query_type=0", "numperpage=6", "requiredtags%5B0%5D=Achievements", "return_vote_data=true"] {
            assert!(lines[0].contains(part), "{part} absent de {}", lines[0]);
        }
        assert!(lines[1].starts_with("GET /ISteamUser/GetPlayerSummaries/v2/?"), "{}", lines[1]);
        assert!(lines[1].contains("76561198000000001") && lines[1].contains("76561198000000002"));
        assert_eq!(guides[0].author.as_deref(), Some("Zagreus_Fan"));
        assert_eq!(guides[1].author, None);

        let (base, srv) = server(vec![(200, QUERY), (500, "")]);
        let guides = fetch(&agent(), &base, &key, 1).unwrap();
        srv.join().unwrap();
        assert_eq!(guides.len(), 3, "pseudos indisponibles : guides gardés sans auteur");
        assert!(guides.iter().all(|g| g.author.is_none()));

        for (status, expected) in [(403, Failure::Refused), (401, Failure::Refused), (429, Failure::Status(429)), (302, Failure::Status(302))] {
            let (base, srv) = server(vec![(status, "<html>Forbidden</html>")]);
            let err = fetch(&agent(), &base, &key, 1).unwrap_err();
            srv.join().unwrap();
            assert_eq!(err, expected);
            assert!(!format!("{err:?} {}", err.message()).contains(&key.0));
        }
        let err = fetch(&agent(), "http://127.0.0.1:9", &key, 1).unwrap_err();
        assert!(matches!(err, Failure::Network(_)));
        assert!(!err.message().contains(&key.0) && !err.message().contains("127.0.0.1"));
    }

    #[test]
    fn cache_garde_une_liste_connue() {
        let dir = std::env::temp_dir().join(format!("ludex-guides-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join(CACHE_FILE);
        let mut cache = Cache::load(&path);
        assert!(cache.due(7, 100));
        cache.record(7, parse_query(QUERY).unwrap(), 100);
        assert!(!cache.due(7, 100 + REFRESH_AFTER - 1));
        assert!(cache.due(7, 100 + REFRESH_AFTER));
        cache.record(7, Vec::new(), 200);
        assert_eq!(cache.views(7).0.len(), 3, "réponse vide : liste connue gardée");
        assert_eq!(cache.views(7).1, Some(200));
        assert!(cache.knows(7, 2238809372) && !cache.knows(7, 1) && !cache.knows(8, 2238809372));
        cache.save(&path);
        let text = std::fs::read_to_string(&path).unwrap();
        assert!(!text.to_ascii_lowercase().contains("key"));
        let back = Cache::load(&path);
        assert_eq!(back.views(7), cache.views(7));
        std::fs::write(&path, r#"{"version":1,"games":{"7":{"checked":5,"guides":[{"id":3,"title":"\u0007 ok ","preview":{"ugc":"x","hash":"y"}},{"id":0,"title":"nul"},{"id":4,"title":"  "}]}}}"#).unwrap();
        let back = Cache::load(&path);
        let (list, _) = back.views(7);
        assert_eq!(list.len(), 1, "id nul et titre vide écartés à la relecture");
        assert_eq!((list[0].title.as_str(), list[0].preview_url.as_deref()), ("ok", None));
        std::fs::write(&path, r#"{"version":99}"#).unwrap();
        assert!(Cache::load(&path).games.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn cache_borne() {
        let mut cache = Cache { version: CACHE_VERSION, ..Default::default() };
        for appid in 0..(MAX_CACHED_GAMES as u32 + 5) {
            cache.record(appid + 1, Vec::new(), u64::from(appid));
        }
        assert_eq!(cache.games.len(), MAX_CACHED_GAMES);
        assert!(!cache.games.contains_key(&1), "le plus ancien part d'abord");
    }

    #[test]
    fn adresses_reconstruites() {
        assert_eq!(guide_url(2238809372), "https://steamcommunity.com/sharedfiles/filedetails/?id=2238809372");
        assert_eq!(guide_id("2238809372"), Some(2238809372));
        for bad in ["", "0", "12a", "-1", "123456789012345678901", "https://evil.example/"] {
            assert_eq!(guide_id(bad), None, "{bad}");
        }
        assert_eq!(
            help_url(HelpTarget::Guides, Some(1145360), "Hades", None).as_deref(),
            Some("https://steamcommunity.com/app/1145360/guides/?browsefilter=toprated&requiredtags%5B%5D=Achievements")
        );
        assert_eq!(
            help_url(HelpTarget::Guides, Some(1145360), "Hades", Some("Rien à craindre & co")).as_deref(),
            Some("https://steamcommunity.com/app/1145360/guides/?browsefilter=toprated&requiredtags%5B%5D=Achievements&searchText=Rien+%C3%A0+craindre+%26+co")
        );
        assert_eq!(help_url(HelpTarget::Guides, None, "Hades", None), None);
        assert_eq!(
            help_url(HelpTarget::Video, None, "Hades", Some("Fin #1")).as_deref(),
            Some("https://www.youtube.com/results?search_query=Hades+Fin+%231+achievement")
        );
        assert_eq!(help_url(HelpTarget::Video, Some(1), "Hades", None).as_deref(), Some("https://www.youtube.com/results?search_query=Hades+100%25+achievement+guide"));
    }

    #[test]
    fn cherche_sur_les_sites_de_trophees_sans_lire_leurs_pages() {
        assert_eq!(help_url(HelpTarget::Psthc, None, "Hades", None).as_deref(), Some("https://duckduckgo.com/?q=site%3Apsthc.fr+Hades"));
        assert_eq!(help_url(HelpTarget::PsnProfiles, Some(1), "Hades", Some("Fin & co")).as_deref(), Some("https://duckduckgo.com/?q=site%3Apsnprofiles.com+Hades+Fin+%26+co"));
        for (key, site) in [("psthc", "psthc.fr"), ("psnProfiles", "psnprofiles.com"), ("powerPyx", "powerpyx.com"), ("trueAchievements", "trueachievements.com"), ("retroAchievements", "retroachievements.org")] {
            let target: HelpTarget = serde_json::from_value(serde_json::json!(key)).unwrap();
            assert_eq!(target.trophy_site(), Some(site));
        }
        assert!(serde_json::from_str::<HelpTarget>(r#""video""#).is_ok());
        assert!(serde_json::from_str::<HelpTarget>(r#""https://evil.example""#).is_err());
    }

    #[test]
    fn appid_du_jeu() {
        let mut game = Game::new(Platform::Steam, "1145360", "Hades", crate::library::Launch::Uri(String::new()));
        assert_eq!(appid_of(&game), Some(1145360));
        game.platform_id = "abc".into();
        assert_eq!(appid_of(&game), None);
        game.platform = Platform::Gog;
        game.steam_appid = Some(1145360);
        assert_eq!(appid_of(&game), Some(1145360), "jeu GOG retrouvé sur Steam");
        game.steam_appid = Some(0);
        assert_eq!(appid_of(&game), None);
    }

    #[test]
    fn nom_cherche_sans_rien_devoiler() {
        let list = [ach("A", false, false), ach("SECRET", false, true), ach("VU", true, true)];
        assert_eq!(searchable_name(&list, "A").unwrap().as_deref(), Some("Nom A"));
        assert_eq!(searchable_name(&list, "SECRET").unwrap(), None, "caché non débloqué : recherche par le jeu seul");
        assert_eq!(searchable_name(&list, "VU").unwrap().as_deref(), Some("Nom VU"));
        assert!(searchable_name(&list, "AUTRE").is_err());
        assert!(api_name_ok("ACH_WIN_1") && !api_name_ok("") && !api_name_ok("a\nb") && !api_name_ok(&"x".repeat(129)));
    }

    #[test]
    fn a_faire_sans_debloques_ni_doublons() {
        let list = [ach("A", false, false), ach("B", true, false), ach("C", false, true)];
        let todo: Vec<String> = ["A", "B", "A", "X", "C"].iter().map(|s| s.to_string()).collect();
        assert_eq!(prune_todo(&todo, &list), vec!["A".to_string(), "C".to_string()]);
    }

    #[test]
    fn a_faire_garde_tant_que_la_liste_du_jeu_n_est_pas_lue() {
        let todo: Vec<String> = ["ACH_1", "ludex:1", "ludex:2"].iter().map(|s| s.to_string()).collect();
        let goals = [ach("ludex:1", false, false), ach("ludex:2", true, false)];
        assert_eq!(prune_todo(&todo, &goals), ["ACH_1", "ludex:1"]);
        let read = [ach("ACH_1", true, false), ach("ludex:1", false, false)];
        assert_eq!(prune_todo(&todo, &read), ["ludex:1"]);
    }
}
