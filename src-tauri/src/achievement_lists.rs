use crate::achievement_guides::{api_name_ok, appid_of};
use crate::achievement_marks::GOAL_PREFIX;
use crate::library::manual::clean_text;
use crate::library::{Achievement, AchievementStore, Game, Platform, vi_builds};
use crate::steam_owned::Failure;
use crate::{diagnostic, lock};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::SystemTime;

const CACHE_FILE: &str = "achievement-lists.json";
const CACHE_VERSION: u32 = 1;
const REFRESH_AFTER: u64 = 7 * 24 * 3600;
const API_BASE: &str = "https://api.steampowered.com";
const MAX_NAME: usize = 120;
const MAX_DESCRIPTION: usize = 400;
const MAX_ITEMS: usize = 2000;
const MAX_CACHED_GAMES: usize = 2000;

/// GTA VI n'est pas sur Steam : numéro réservé, qu'aucun jeu de Steam ne porte.
pub const GTA_VI: u32 = 6;

/// Jeux absents de Steam : la liste est écrite par Ludex et embarquée, rien n'est demandé au réseau.
const BUNDLED: &[(u32, &str)] = &[(GTA_VI, include_str!("achievement_lists/6.json"))];

#[derive(Deserialize)]
struct Text {
    fr: String,
    en: String,
}

impl Text {
    fn read(self) -> String {
        if crate::i18n::french() { self.fr } else { self.en }
    }
}

#[derive(Deserialize)]
struct Written {
    key: String,
    #[serde(default)]
    hidden: bool,
    name: Text,
    description: Text,
}

#[derive(Deserialize)]
struct Bundle {
    items: Vec<Written>,
}

fn bundled(appid: u32) -> Option<Vec<Item>> {
    let (_, raw) = BUNDLED.iter().find(|(id, _)| *id == appid)?;
    let bundle: Bundle = serde_json::from_str(raw).ok()?;
    Some(
        bundle
            .items
            .into_iter()
            .map(|w| Item { key: w.key, name: w.name.read(), description: Some(w.description.read()), icon: None, icon_gray: None, hidden: w.hidden, percent: None })
            .collect(),
    )
}

fn now() -> u64 {
    SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Item {
    pub key: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub icon_gray: Option<String>,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default)]
    pub percent: Option<f32>,
}

impl Item {
    fn cleaned(self) -> Option<Item> {
        let key = self.key.trim().to_string();
        if !api_name_ok(&key) || key.starts_with(GOAL_PREFIX) {
            return None;
        }
        Some(Item {
            name: clean_text(&self.name, MAX_NAME).unwrap_or_else(|| key.clone()),
            description: self.description.and_then(|d| clean_text(&d, MAX_DESCRIPTION)),
            percent: self.percent.filter(|p| (0.0..=100.0).contains(p)),
            key,
            ..self
        })
    }

    pub fn view(&self, appid: u32, done: bool, reveal: bool) -> Achievement {
        let secret = self.hidden && !done && !reveal;
        let icon = |file: &Option<String>| file.as_deref().and_then(|f| crate::library::steam_achievement_icon(&appid.to_string(), f));
        Achievement {
            store: AchievementStore::Manual,
            api_name: self.key.clone(),
            name: if secret { String::new() } else { self.name.clone() },
            description: if secret { None } else { self.description.clone() },
            icon: if secret { None } else { icon(&self.icon) },
            icon_gray: if secret { None } else { icon(&self.icon_gray).or_else(|| icon(&self.icon)) },
            hidden: self.hidden,
            unlocked: done,
            unlocked_at: None,
            global_percent: self.percent,
        }
    }
}

fn percent(v: Option<&Value>) -> Option<f32> {
    match v? {
        Value::String(s) => s.trim().parse().ok(),
        Value::Number(n) => n.as_f64().map(|n| n as f32),
        _ => None,
    }
}

fn dedup(items: impl Iterator<Item = Item>) -> Vec<Item> {
    let mut seen = HashSet::new();
    items.filter_map(Item::cleaned).filter(|i| seen.insert(i.key.clone())).take(MAX_ITEMS).collect()
}

pub fn parse(text: &str) -> Result<Vec<Item>, Failure> {
    let reply: Value = serde_json::from_str(text).map_err(|_| Failure::Invalid)?;
    let list = reply.get("response").ok_or(Failure::Invalid)?.get("achievements").and_then(Value::as_array).cloned().unwrap_or_default();
    let field = |item: &Value, key: &str| item.get(key).and_then(Value::as_str).map(str::to_string);
    Ok(dedup(list.iter().map(|item| Item {
        key: field(item, "internal_name").unwrap_or_default(),
        name: field(item, "localized_name").unwrap_or_default(),
        description: field(item, "localized_desc"),
        icon: field(item, "icon"),
        icon_gray: field(item, "icon_gray"),
        hidden: item.get("hidden").is_some_and(|h| h.as_bool().unwrap_or(false) || h.as_u64() == Some(1)),
        percent: percent(item.get("player_percent_unlocked")),
    })))
}

pub fn fetch(agent: &ureq::Agent, base: &str, appid: u32, language: &str) -> Result<Vec<Item>, Failure> {
    let response = agent
        .get(&format!("{base}/IPlayerService/GetGameAchievements/v1/"))
        .query("appid", &appid.to_string())
        .query("language", language)
        .call()
        .map_err(crate::achievement_guides::failure)?;
    parse(&crate::achievement_guides::body(response)?)
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
struct Entry {
    #[serde(default)]
    checked: u64,
    #[serde(default)]
    lang: String,
    #[serde(default)]
    items: Vec<Item>,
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
            entry.items = dedup(std::mem::take(&mut entry.items).into_iter());
        }
        cache
    }

    fn save(&self, path: &Path) {
        let Ok(bytes) = serde_json::to_vec(self) else { return };
        let tmp = path.with_extension("json.tmp");
        if std::fs::write(&tmp, bytes).and_then(|_| std::fs::rename(&tmp, path)).is_err() {
            let _ = std::fs::remove_file(&tmp);
            log::warn!("Cache des listes de succès non enregistré");
        }
    }

    fn due(&self, appid: u32, lang: &str, at: u64) -> bool {
        self.games.get(&appid).is_none_or(|e| e.lang != lang || at.saturating_sub(e.checked) >= REFRESH_AFTER)
    }

    fn record(&mut self, appid: u32, lang: &str, items: Vec<Item>, at: u64) {
        let entry = self.games.entry(appid).or_default();
        entry.checked = at;
        entry.lang = lang.to_string();
        if !items.is_empty() || entry.items.is_empty() {
            entry.items = items;
        }
        while self.games.len() > MAX_CACHED_GAMES {
            let Some(oldest) = self.games.iter().filter(|(a, _)| **a != appid).min_by_key(|(_, e)| e.checked).map(|(a, _)| *a) else { break };
            self.games.remove(&oldest);
        }
    }

    fn items(&self, appid: u32) -> &[Item] {
        self.games.get(&appid).map_or(&[], |e| &e.items)
    }
}

pub struct Lists {
    path: PathBuf,
    cache: Mutex<Cache>,
    fetching: Mutex<()>,
    busy: AtomicBool,
}

impl Lists {
    pub fn busy(&self) -> bool {
        self.busy.load(Ordering::SeqCst)
    }
}

static STATE: OnceLock<Lists> = OnceLock::new();

pub fn init(data_dir: &Path) {
    let path = data_dir.join(CACHE_FILE);
    let _ = STATE.set(Lists { cache: Mutex::new(Cache::load(&path)), path, fetching: Mutex::new(()), busy: AtomicBool::new(false) });
}

pub fn get() -> Option<&'static Lists> {
    STATE.get()
}

/// Numéro de la liste d'un jeu : son appid Steam, sauf pour GTA VI.
pub fn source_of(game: &Game) -> Option<u32> {
    if game.platform == Platform::Other && (game.platform_id == vi_builds::ID || game.title == vi_builds::TITLE) {
        return Some(GTA_VI);
    }
    if game.emulation.is_some() || game.is_tool { None } else { appid_of(game) }
}

pub fn known(appid: u32) -> Vec<Item> {
    if let Some(items) = bundled(appid) {
        return items;
    }
    get().and_then(|s| lock(&s.cache).ok().map(|c| c.items(appid).to_vec())).unwrap_or_default()
}

pub fn read(appid: u32) -> Result<Vec<Item>, String> {
    if let Some(items) = bundled(appid) {
        return Ok(items);
    }
    let Some(lists) = get() else { return Ok(Vec::new()) };
    let lang = crate::i18n::steam_language();
    let _guard = lists.fetching.lock().unwrap_or_else(|e| e.into_inner());
    if !lock(&lists.cache)?.due(appid, lang, now()) {
        return Ok(known(appid));
    }
    lists.busy.store(true, Ordering::SeqCst);
    let fetched = fetch(&crate::achievement_guides::agent(), API_BASE, appid, lang);
    lists.busy.store(false, Ordering::SeqCst);
    match fetched {
        Ok(items) => {
            diagnostic::ok(diagnostic::Service::AchievementLists);
            let mut cache = lock(&lists.cache)?;
            cache.record(appid, lang, items, now());
            cache.save(&lists.path);
            Ok(cache.items(appid).to_vec())
        }
        Err(e) => {
            let message = e.message();
            diagnostic::failed(diagnostic::Service::AchievementLists, &message);
            let old = known(appid);
            if old.is_empty() { Err(message) } else { Ok(old) }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = include_str!("achievement_lists_samples/steam.json");

    #[test]
    fn lit_la_liste_publique_de_steam() {
        let items = parse(SAMPLE).unwrap();
        let keys: Vec<&str> = items.iter().map(|i| i.key.as_str()).collect();
        assert_eq!(keys, ["AchFirstEscape", "AchSecret", "AchBare"], "doublon, clé vide et clé réservée écartés");
        assert_eq!(items[0].percent, Some(38.4));
        assert_eq!((items[1].name.as_str(), items[1].percent, items[1].hidden), ("Un secret", Some(3.1), true));
        assert_eq!((items[2].name.as_str(), items[2].percent), ("AchBare", None), "sans nom, la clé sert ; pourcentage hors bornes écarté");
    }

    #[test]
    fn gta_vi_a_sa_liste_sans_appid_steam() {
        let game = |platform, id: &str, title: &str| Game::new(platform, id, title, crate::library::Launch::Exec { path: "jeu.exe".into(), args: Vec::new() });
        assert_eq!(source_of(&game(Platform::Other, vi_builds::ID, "Autre nom")), Some(GTA_VI));
        assert_eq!(source_of(&game(Platform::Other, "abc", vi_builds::TITLE)), Some(GTA_VI), "ajouté à la main");
        assert_ne!(source_of(&game(Platform::Other, "abc", "Un autre jeu")), Some(GTA_VI));
        let items = read(GTA_VI).unwrap();
        assert_eq!((items.len(), items.iter().filter(|i| i.hidden).count()), (55, 28));
        assert_eq!(dedup(items.clone().into_iter()), items, "clés uniques, textes déjà propres");
        assert_eq!(items[1].view(GTA_VI, false, false).name, "", "trophée caché");
    }

    #[test]
    fn un_jeu_sans_succes_donne_une_liste_vide() {
        assert_eq!(parse(r#"{"response":{}}"#).unwrap(), Vec::new());
        assert!(parse("<html>").is_err());
    }

    #[test]
    fn un_succes_cache_reste_masque_tant_quil_nest_pas_fait_ou_revele() {
        let items = parse(SAMPLE).unwrap();
        let masked = items[1].view(1145360, false, false);
        assert_eq!((masked.name.as_str(), masked.description, masked.icon), ("", None, None));
        assert_eq!(items[1].view(1145360, false, true).name, "Un secret");
        let done = items[1].view(1145360, true, false);
        assert_eq!(done.name, "Un secret");
        assert_eq!(done.icon_gray, done.icon, "icône grisée piégée : l'icône en couleur sert");
        assert!(items[0].view(1145360, false, false).icon.unwrap().ends_with("/apps/1145360/0a1b2c3d4e5f60718293a4b5c6d7e8f901234567.jpg"));
    }

    #[test]
    fn la_liste_est_relue_apres_une_semaine_ou_un_changement_de_langue() {
        let mut cache = Cache::default();
        assert!(cache.due(7, "french", 1_000));
        cache.record(7, "french", parse(SAMPLE).unwrap(), 1_000);
        assert!(!cache.due(7, "french", 1_000 + REFRESH_AFTER - 1));
        assert!(cache.due(7, "english", 1_000));
        assert!(cache.due(7, "french", 1_000 + REFRESH_AFTER));
        cache.record(7, "french", Vec::new(), 2_000);
        assert_eq!(cache.items(7).len(), 3, "une réponse vide n'efface pas une liste connue");
    }
}
