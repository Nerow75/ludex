mod client;
pub mod guides;
pub mod reviews;

use crate::gog_online::vault::{self, HubKey};
use crate::library::manual::clean_text;
use crate::library::{Game, Platform};
use crate::{AppState, blocking, lock, store};
use client::{Action, Client, Failure, Invite, Me, People, Person, Play, Profile, Queue, Reason, TopGame};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

const CACHE: &str = "hub-cache.json";
const TOP: usize = 5;
const FIRST_SYNC: Duration = Duration::from_secs(120);
const SYNC_EVERY: Duration = Duration::from_secs(6 * 3600);

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Snapshot {
    me: Me,
    people: People,
    at: u64,
}

pub struct State {
    client: Option<Client>,
    vault: PathBuf,
    cache: PathBuf,
    key: Mutex<Option<HubKey>>,
    pending: Mutex<Option<HubKey>>,
    snapshot: Mutex<Option<Snapshot>>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HubView {
    available: bool,
    signed_in: bool,
    snapshot: Option<Snapshot>,
    problem: Option<String>,
    offline: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FriendAction {
    Ask,
    Accept,
    Refuse,
    Remove,
    Block,
    Unblock,
}

fn configured() -> Option<String> {
    let local = cfg!(debug_assertions);
    let chosen = if local { std::env::var("LUDEX_HUB_URL").ok() } else { None };
    chosen.as_deref().or(option_env!("LUDEX_HUB_URL")).and_then(|u| client::valid_base(u, local))
}

impl State {
    pub fn load(dir: &Path) -> Self {
        let client = configured().map(Client::new);
        let vault = vault::path_in(dir);
        let cache = dir.join(CACHE);
        let key = client.as_ref().and_then(|_| vault::load_hub_key(&vault).ok().flatten()).filter(|k| client::valid_key(&k.0));
        let snapshot = key.as_ref().and_then(|_| fs::read(&cache).ok()).and_then(|b| serde_json::from_slice(&b).ok());
        State { client, vault, cache, key: Mutex::new(key), pending: Mutex::default(), snapshot: Mutex::new(snapshot) }
    }

    fn client(&self) -> Result<&Client, String> {
        self.client.as_ref().ok_or_else(|| tr!("L'espace en ligne n'est pas ouvert dans cette version.", "The online space isn't open in this version."))
    }

    fn session(&self) -> Result<(&Client, HubKey), String> {
        let key = lock(&self.key)?.clone().ok_or_else(|| tr!("Crée d'abord ton profil.", "Create your profile first."))?;
        Ok((self.client()?, key))
    }

    fn view(&self, problem: Option<Failure>) -> Result<HubView, String> {
        Ok(HubView {
            available: self.client.is_some(),
            signed_in: lock(&self.key)?.is_some(),
            snapshot: lock(&self.snapshot)?.clone(),
            offline: problem == Some(Failure::Offline),
            problem: problem.map(|p| p.message()),
        })
    }

    fn enter(&self, key: HubKey) -> Result<(), String> {
        vault::save_hub_key(&self.vault, Some(&key))?;
        *lock(&self.key)? = Some(key);
        *lock(&self.pending)? = None;
        Ok(())
    }

    fn next_key(&self) -> Option<HubKey> {
        vault::load_hub_next(&self.vault).ok().flatten().filter(|k| client::valid_key(&k.0))
    }

    fn leave(&self) -> Result<(), String> {
        vault::save_hub_key(&self.vault, None)?;
        *lock(&self.key)? = None;
        *lock(&self.snapshot)? = None;
        let _ = fs::remove_file(&self.cache);
        Ok(())
    }

    fn keep(&self, snapshot: Snapshot) -> Result<(), String> {
        if let Ok(text) = serde_json::to_vec(&snapshot) {
            let tmp = self.cache.with_extension("json.tmp");
            if store::write_synced(&tmp, &text).and_then(|_| fs::rename(&tmp, &self.cache)).is_err() {
                let _ = fs::remove_file(&tmp);
            }
        }
        *lock(&self.snapshot)? = Some(snapshot);
        Ok(())
    }

    fn set_me(&self, me: Me) -> Result<(), String> {
        let people = lock(&self.snapshot)?.as_ref().map(|s| s.people.clone()).unwrap_or_default();
        self.keep(Snapshot { me, people, at: crate::notify::now() })
    }
}

fn play(games: &[Game], share_top: bool) -> Play {
    struct Sum<'a> {
        title: &'a str,
        minutes: u64,
        finished: bool,
        perfect: bool,
        listed: bool,
    }
    let mut sums: HashMap<String, Sum> = HashMap::new();
    for g in games.iter().filter(|g| !g.hidden && !g.is_tool) {
        let sum = sums.entry(g.title.trim().to_lowercase()).or_insert(Sum { title: &g.title, minutes: 0, finished: false, perfect: false, listed: false });
        sum.minutes += g.playtime_minutes.unwrap_or(0);
        sum.finished |= g.status == Some(crate::collections::Status::Done);
        sum.perfect |= g.achievements.as_ref().is_some_and(|a| a.total > 0 && a.unlocked >= a.total);
        sum.listed |= !matches!(g.platform, Platform::Other | Platform::Emulation);
    }
    let mut played: Vec<&Sum> = sums.values().filter(|s| s.listed && s.minutes > 0).collect();
    played.sort_by(|a, b| b.minutes.cmp(&a.minutes).then_with(|| a.title.cmp(b.title)));
    let count = |keep: fn(&Sum) -> bool| sums.values().filter(|s| keep(s)).count() as u32;
    Play {
        minutes: sums.values().map(|s| s.minutes).sum(),
        games: sums.len() as u32,
        finished: count(|s| s.finished),
        perfect: count(|s| s.perfect),
        top: if share_top { played.iter().take(TOP).map(|s| TopGame { title: s.title.to_string(), minutes: Some(s.minutes) }).collect() } else { Vec::new() },
    }
}

fn hide_time(mut play: Play, share_time: bool) -> Play {
    if !share_time {
        play.minutes = 0;
        for g in &mut play.top {
            g.minutes = None;
        }
    }
    play
}

fn refresh(app: &AppHandle) -> Result<HubView, String> {
    let state = app.state::<State>();
    let Ok((client, key)) = state.session() else { return state.view(None) };
    let games = lock(&app.state::<AppState>().games)?.clone();
    let read = || -> Result<Snapshot, Failure> {
        let mut me = client.me(&key)?;
        let mut people = People::default();
        if me.suspension.is_none() {
            if !games.is_empty() {
                me = client.sync_play(&key, &hide_time(play(&games, me.share_top), me.share_time))?;
            }
            people = client.people(&key)?;
        }
        Ok(Snapshot { me, people, at: crate::notify::now() })
    };
    match read() {
        Ok(snapshot) => {
            state.keep(snapshot)?;
            state.view(None)
        }
        Err(problem) => {
            if problem.gone()
                && let Some(next) = state.next_key()
                && client.me(&next).is_ok()
            {
                state.enter(next)?;
                return refresh(app);
            }
            state.view(Some(problem))
        }
    }
}

fn switch_key(client: &Client, key: &HubKey, next: &HubKey) -> Result<(), Failure> {
    let Err(problem) = client.change_key(key, next) else { return Ok(()) };
    if (problem == Failure::Offline || problem.gone()) && client.me(next).is_ok() {
        return Ok(());
    }
    Err(problem)
}

pub fn start(app: &AppHandle) {
    if app.state::<State>().client.is_none() {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(FIRST_SYNC);
        loop {
            let _ = refresh(&app);
            std::thread::sleep(SYNC_EVERY);
        }
    });
}

fn known(id: &str) -> Result<(), String> {
    client::valid_id(id).then_some(()).ok_or_else(|| Failure::Refused("not_found".into()).message())
}

fn reason_text(raw: Option<String>) -> Option<String> {
    raw.and_then(|r| clean_text(&r, 300))
}

fn key_in(text: &str) -> Option<HubKey> {
    text.split(|c: char| !c.is_ascii_alphanumeric()).find(|w| client::valid_key(w)).map(|w| HubKey(w.into()))
}

fn key_text(name: &str, key: &HubKey) -> String {
    tr!(
        "Clé du profil Ludex en ligne de {name}.\r\nElle ouvre ton profil : garde-la pour toi. Sans elle, personne ne peut te rendre ton profil si ton PC est réinstallé.\r\n\r\n{}\r\n",
        "Key to {name}'s Ludex online profile.\r\nIt opens your profile: keep it to yourself. Without it, nobody can give your profile back if your PC is reinstalled.\r\n\r\n{}\r\n",
        key.0
    )
}

fn save_as(window: &WebviewWindow, title: String, filter: &str, extension: &str, name: String) -> Result<Option<PathBuf>, String> {
    let picked = window.dialog().file().set_title(title).add_filter(filter, &[extension]).set_file_name(name).set_parent(window).blocking_save_file();
    match picked.and_then(|f| f.into_path().ok()) {
        Some(path) if !path.is_absolute() => Err(tr!("Chemin invalide.", "Invalid path.")),
        other => Ok(other),
    }
}

fn write(path: &Path, bytes: &[u8]) -> Result<String, String> {
    fs::write(path, bytes).map_err(|e| tr!("Écriture impossible : {e}", "Couldn't write the file: {e}"))?;
    Ok(path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default())
}

#[tauri::command]
pub async fn hub(app: AppHandle) -> Result<HubView, String> {
    blocking(move || app.state::<State>().view(None)).await
}

#[tauri::command]
pub async fn hub_refresh(app: AppHandle) -> Result<HubView, String> {
    blocking(move || refresh(&app)).await
}

#[tauri::command]
pub async fn hub_invite_needed(app: AppHandle) -> Result<bool, String> {
    blocking(move || Ok(app.state::<State>().client()?.invite_needed()?)).await
}

#[tauri::command]
pub async fn hub_sign_up(app: AppHandle, profile: Profile, invite: String, old_enough: bool) -> Result<HubView, String> {
    blocking(move || {
        let state = app.state::<State>();
        if lock(&state.key)?.is_some() {
            return refresh(&app);
        }
        let client = state.client()?;
        let key = match &mut *lock(&state.pending)? {
            Some(key) => key.clone(),
            empty => empty.insert(client::new_key()?).clone(),
        };
        let invite: String = invite.chars().filter(char::is_ascii_alphanumeric).take(20).collect();
        let me = client.sign_up(&key, &profile, &invite, old_enough)?;
        state.enter(key)?;
        state.set_me(me)?;
        refresh(&app)
    })
    .await
}

#[tauri::command]
pub async fn hub_open_key(window: WebviewWindow) -> Result<Option<HubView>, String> {
    blocking(move || {
        let app = window.app_handle();
        let state = app.state::<State>();
        let picked = window
            .dialog()
            .file()
            .set_title(tr!("Ouvrir la clé de mon profil", "Open my profile key"))
            .add_filter(tr_str!("Clé Ludex", "Ludex key"), &["txt"])
            .set_parent(&window)
            .blocking_pick_file()
            .and_then(|f| f.into_path().ok());
        let Some(path) = picked else { return Ok(None) };
        let mut text = String::new();
        let read = fs::File::open(path).and_then(|f| f.take(4096).read_to_string(&mut text));
        let key = read.ok().and_then(|_| key_in(&text)).ok_or_else(|| tr!("Ce fichier n'est pas une clé de profil Ludex.", "This file isn't a Ludex profile key."))?;
        let me = state.client()?.me(&key)?;
        state.enter(key)?;
        state.set_me(me)?;
        refresh(app).map(Some)
    })
    .await
}

#[tauri::command]
pub async fn hub_save_key(window: WebviewWindow) -> Result<Option<String>, String> {
    blocking(move || {
        let state = window.state::<State>();
        let (_, key) = state.session()?;
        let name = lock(&state.snapshot)?.as_ref().map(|s| s.me.person.name.clone()).unwrap_or_default();
        let title = tr!("Enregistrer la clé de mon profil", "Save my profile key");
        let Some(path) = save_as(&window, title, tr_str!("Clé Ludex", "Ludex key"), "txt", "ludex-cle-profil.txt".into())? else { return Ok(None) };
        write(&path, key_text(&name, &key).as_bytes()).map(Some)
    })
    .await
}

#[tauri::command]
pub async fn hub_change_key(app: AppHandle) -> Result<(), String> {
    blocking(move || {
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        let next = match state.next_key() {
            Some(next) => next,
            None => client::new_key()?,
        };
        vault::save_hub_next(&state.vault, Some(&next))?;
        if let Err(problem) = switch_key(client, &key, &next) {
            if problem != Failure::Offline && !problem.gone() {
                let _ = vault::save_hub_next(&state.vault, None);
            }
            return Err(problem.message());
        }
        state.enter(next)
    })
    .await
}

#[tauri::command]
pub async fn hub_sign_out(app: AppHandle) -> Result<HubView, String> {
    blocking(move || {
        let state = app.state::<State>();
        state.leave()?;
        state.view(None)
    })
    .await
}

#[tauri::command]
pub async fn hub_delete(app: AppHandle) -> Result<HubView, String> {
    blocking(move || {
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        match client.delete(&key) {
            Err(f) if !f.gone() => return Err(f.message()),
            _ => state.leave()?,
        }
        state.view(None)
    })
    .await
}

#[tauri::command]
pub async fn hub_export(window: WebviewWindow) -> Result<Option<String>, String> {
    blocking(move || {
        let state = window.state::<State>();
        let (client, key) = state.session()?;
        let data = client.export(&key)?;
        let title = tr!("Enregistrer mes données en ligne", "Save my online data");
        let Some(path) = save_as(&window, title, "JSON", "json", "ludex-profil-en-ligne.json".into())? else { return Ok(None) };
        write(&path, serde_json::to_string_pretty(&data).map_err(|e| e.to_string())?.as_bytes()).map(Some)
    })
    .await
}

#[tauri::command]
pub async fn hub_update_profile(app: AppHandle, profile: Profile) -> Result<HubView, String> {
    blocking(move || {
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        state.set_me(client.update_profile(&key, &profile)?)?;
        refresh(&app)
    })
    .await
}

#[tauri::command]
pub async fn hub_find(app: AppHandle, query: String) -> Result<Option<Person>, String> {
    blocking(move || {
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        match clean_text(&query, 40) {
            Some(query) => Ok(client.find(&key, &query)?),
            None => Ok(None),
        }
    })
    .await
}

#[tauri::command]
pub async fn hub_friend(app: AppHandle, id: String, action: FriendAction) -> Result<HubView, String> {
    blocking(move || {
        known(&id)?;
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        match action {
            FriendAction::Ask => client.ask(&key, &id)?,
            FriendAction::Accept => client.answer(&key, &id, true)?,
            FriendAction::Refuse => client.answer(&key, &id, false)?,
            FriendAction::Remove => client.remove(&key, &id)?,
            FriendAction::Block => client.block(&key, &id, true)?,
            FriendAction::Unblock => client.block(&key, &id, false)?,
        }
        refresh(&app)
    })
    .await
}

#[tauri::command]
pub async fn hub_report(app: AppHandle, id: String, reason: Reason, detail: Option<String>) -> Result<(), String> {
    blocking(move || {
        known(&id)?;
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        Ok(client.report(&key, &id, reason, reason_text(detail).as_deref())?)
    })
    .await
}

#[tauri::command]
pub async fn hub_appeal(app: AppHandle, detail: String) -> Result<HubView, String> {
    blocking(move || {
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        state.set_me(client.appeal(&key, &detail)?)?;
        state.view(None)
    })
    .await
}

#[tauri::command]
pub async fn hub_invite(app: AppHandle) -> Result<Invite, String> {
    blocking(move || {
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        Ok(client.invite(&key)?)
    })
    .await
}

#[tauri::command]
pub async fn hub_queue(app: AppHandle) -> Result<Queue, String> {
    blocking(move || {
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        Ok(client.queue(&key)?)
    })
    .await
}

#[tauri::command]
pub async fn hub_moderate(app: AppHandle, id: String, action: Action, reason: Option<String>, days: Option<u32>) -> Result<Queue, String> {
    blocking(move || {
        known(&id)?;
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        client.moderate(&key, &id, action, reason_text(reason).as_deref(), days)?;
        Ok(client.queue(&key)?)
    })
    .await
}

#[tauri::command]
pub async fn hub_set_moderator(app: AppHandle, id: String, moderator: bool) -> Result<HubView, String> {
    blocking(move || {
        known(&id)?;
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        client.set_moderator(&key, &id, moderator)?;
        refresh(&app)
    })
    .await
}

#[tauri::command]
pub fn hub_rules(app: AppHandle) -> Result<(), String> {
    let state = app.state::<State>();
    app.opener().open_url(format!("{}/regles/", state.client()?.base()), None::<&str>).map_err(|e| tr!("Impossible d'ouvrir le navigateur : {e}", "Couldn't open the browser: {e}"))
}

#[cfg(test)]
mod tests;
