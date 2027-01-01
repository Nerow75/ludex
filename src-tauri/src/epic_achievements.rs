//! Succès Epic, lus par le compte Epic déjà connecté (`epic_online`) : aucune connexion de plus.
//!
//! Le launcher Epic ne garde aucun succès lisible sur le disque. Ludex pose les deux questions que
//! la boutique d'Epic pose elle-même (`POST https://store.epicgames.com/graphql`, non documenté) :
//! la liste des succès d'un jeu, publique, demandée sans jeton ni compte, puis ceux du joueur, avec
//! son jeton et son id de compte. Un jeu sans succès chez Epic ne déclenche jamais la seconde.
//!
//! Règles : espace de noms tiré du manifeste (jamais du front), redirections refusées, réponse
//! bornée, erreurs sans URL ni texte d'Epic. Un refus ne touche pas au compte (pas « à
//! reconnecter »). Sans réponse claire sur ce joueur, rien n'est posé : le jeu reste coché à la main.
//!
//! Clés : un succès reconnu dans la version Steam du jeu prend sa clé (`Item::alias`), pour garder
//! astuces, carte, notes et « À faire » ; les autres portent le préfixe `epic:`, car certaines clés
//! d'Epic (« 1 », « 2 ») désigneraient un autre succès chez Steam.
//!
//! Coupé (`ENABLED`) : jamais essayé avec un vrai compte, Nerow y a renoncé le 1er janvier 2027.
//! `init` ne pose alors aucun état, et tout le reste du module ne fait rien.

use crate::achievement_guides::{api_name_ok, appid_of};
use crate::achievement_lists as lists;
use crate::epic_online::api::{self, Failure};
use crate::epic_online::Epic;
use crate::library::manual::clean_text;
use crate::library::{Achievement, AchievementStore, Achievements, Game, Launch, Platform};
use crate::{diagnostic, lock, AppState};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

/// Lecture des succès Epic. `false` : aucune demande, les jeux Epic se cochent à la main. Pour la
/// rallumer, voir « Succès Epic » dans `docs/claude/succes.md` (textes, confidentialité, CSP).
pub const ENABLED: bool = false;

const FILE: &str = "achievements-epic.json";
/// À augmenter quand le contenu du cache change : tout est alors redemandé.
const CACHE_VERSION: u32 = 1;
const ENDPOINT: &str = "https://store.epicgames.com/graphql";
const LIST_AFTER: u64 = 7 * 24 * 3600;
const PLAYER_AFTER: u64 = 24 * 3600;
/// Relecture forcée depuis la fiche : pas plus d'une fois par 10 minutes.
const PLAYER_MIN: u64 = 600;
const GAP: Duration = Duration::from_millis(300);
const MAX_ITEMS: usize = 2_000;
const MAX_KEY: usize = 120;
/// Préfixe d'un succès que la version Steam n'a pas.
const PREFIX: &str = "epic:";

const LIST_QUERY: &str = "query Achievement($sandboxId: String!, $locale: String!) { Achievement { productAchievementsRecordBySandbox(sandboxId: $sandboxId, locale: $locale) { achievements { achievement { name hidden unlockedDisplayName lockedDisplayName unlockedDescription lockedDescription unlockedIconLink lockedIconLink rarity { percent } } } } } }";
const PLAYER_QUERY: &str = "query PlayerAchievement($epicAccountId: String!, $sandboxId: String!) { PlayerAchievement { playerAchievementGameRecordsBySandbox(epicAccountId: $epicAccountId, sandboxId: $sandboxId) { records { playerAchievements { playerAchievement { sandboxId epicAccountId achievementName unlocked unlockDate } } } } } }";

fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// Langue demandée à Epic ; une langue qu'il n'a pas revient en anglais.
fn language() -> &'static str {
    match crate::i18n::current().code() {
        "en" => "en-US",
        "es" => "es-ES",
        "zh-CN" => "zh-Hans",
        "zh-TW" => "zh-Hant",
        code => code,
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Item {
    pub key: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    /// Texte montré tant que le succès n'est pas débloqué, s'il diffère.
    #[serde(default)]
    pub locked_name: Option<String>,
    #[serde(default)]
    pub locked_description: Option<String>,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub icon_locked: Option<String>,
    #[serde(default)]
    pub hidden: bool,
    /// Part des joueurs Epic qui l'ont débloqué, en %.
    #[serde(default)]
    pub rarity: Option<f32>,
    /// Clé du même succès dans la version Steam.
    #[serde(default)]
    pub alias: Option<String>,
}

fn key_ok(key: &str) -> bool {
    api_name_ok(key) && key.len() <= MAX_KEY
}

impl Item {
    /// Mêmes filtres pour une réponse d'Epic et pour un cache relu.
    fn cleaned(self) -> Option<Item> {
        if !key_ok(&self.key) {
            return None;
        }
        Some(Item {
            name: clean_text(&self.name, 120).unwrap_or_else(|| self.key.clone()),
            description: self.description.and_then(|d| clean_text(&d, 400)),
            locked_name: self.locked_name.and_then(|n| clean_text(&n, 120)),
            locked_description: self.locked_description.and_then(|d| clean_text(&d, 400)),
            icon: self.icon.and_then(|u| icon_url(&u)),
            icon_locked: self.icon_locked.and_then(|u| icon_url(&u)),
            rarity: self.rarity.filter(|r| (0.0..=100.0).contains(r)),
            alias: self.alias.filter(|a| api_name_ok(a)),
            ..self
        })
    }

    fn api_name(&self) -> String {
        self.alias.clone().unwrap_or_else(|| format!("{PREFIX}{}", self.key))
    }

    /// Caché et pas encore débloqué : ni nom, ni description, ni icône (même règle que Steam).
    fn view(&self, unlocked: bool, unlocked_at: Option<u64>, reveal: bool) -> Achievement {
        let secret = self.hidden && !unlocked && !reveal;
        let locked = !unlocked && !self.hidden;
        let name = if locked { self.locked_name.as_ref().unwrap_or(&self.name) } else { &self.name };
        let description = if locked { self.locked_description.as_ref().or(self.description.as_ref()) } else { self.description.as_ref() };
        Achievement {
            store: AchievementStore::Epic,
            api_name: self.api_name(),
            name: if secret { String::new() } else { name.clone() },
            description: if secret { None } else { description.cloned() },
            icon: if secret { None } else { self.icon.clone() },
            icon_gray: if secret { None } else { self.icon_locked.clone().or_else(|| self.icon.clone()) },
            hidden: self.hidden,
            unlocked,
            unlocked_at,
            global_percent: self.rarity,
        }
    }
}

/// Icône d'un succès : seulement le CDN des succès d'Epic, en https, sans port, identifiants,
/// requête ni fragment. Adresse reconstruite par Ludex.
pub fn icon_url(raw: &str) -> Option<String> {
    let url = url::Url::parse(raw.trim()).ok()?;
    let plain = url.scheme() == "https" && url.username().is_empty() && url.password().is_none() && url.port().is_none() && url.query().is_none() && url.fragment().is_none();
    let safe = plain && url.host_str() == Some("shared-static-prod.epicgames.com") && url.path().starts_with("/epic-achievements/") && api::image_path_ok(url.path());
    safe.then(|| format!("https://shared-static-prod.epicgames.com{}", url.path()))
}

/// Comparaison des noms entre boutiques : lettres et chiffres seulement.
fn plain(name: &str) -> String {
    name.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

/// Retrouve chaque succès dans la liste Steam : par son nom s'il est unique des deux côtés, sinon
/// par sa clé quand tout montre que le jeu garde les mêmes chez les deux (moitié au moins de clés
/// communes, un nom au moins qui le confirme, aucun qui le contredit). Liste Steam vide : rien ne change.
pub fn link(items: &mut [Item], steam: &[lists::Item]) {
    if steam.is_empty() {
        return;
    }
    let keys: HashSet<&str> = steam.iter().map(|s| s.key.as_str()).collect();
    let mut theirs: HashMap<String, Option<&str>> = HashMap::new();
    for s in steam {
        theirs.entry(plain(&s.name)).and_modify(|k| *k = None).or_insert(Some(&s.key));
    }
    let mut ours: HashMap<String, usize> = HashMap::new();
    for i in items.iter() {
        *ours.entry(plain(&i.name)).or_default() += 1;
    }
    let named = |i: &Item| {
        let name = plain(&i.name);
        (!name.is_empty() && ours.get(&name) == Some(&1)).then(|| theirs.get(&name).copied().flatten()).flatten()
    };
    let shared = items.iter().filter(|i| keys.contains(i.key.as_str())).count();
    let confirmed = items.iter().any(|i| named(i) == Some(i.key.as_str()));
    let denied = items.iter().any(|i| keys.contains(i.key.as_str()) && named(i).is_some_and(|k| k != i.key));
    let same_keys = confirmed && !denied && shared * 2 >= items.len();

    let by_name: Vec<Option<String>> = items.iter().map(|i| named(i).map(String::from)).collect();
    let mut used: HashSet<String> = by_name.iter().flatten().cloned().collect();
    for (item, found) in items.iter_mut().zip(by_name) {
        let old = item.alias.take().filter(|a| keys.contains(a.as_str()));
        item.alias = found.or_else(|| {
            let guess = old.or_else(|| (same_keys && keys.contains(item.key.as_str())).then(|| item.key.clone()))?;
            used.insert(guess.clone()).then_some(guess)
        });
    }
}

/// Succès débloqués par le joueur : clé d'Epic et date, si Epic la donne.
pub type Progress = BTreeMap<String, Option<u64>>;

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct Entry {
    #[serde(default)]
    lang: String,
    #[serde(default)]
    appid: Option<u32>,
    #[serde(default)]
    listed: u64,
    #[serde(default)]
    items: Vec<Item>,
    #[serde(default)]
    checked: u64,
    /// `None` : Epic n'a rien dit de ce joueur, le jeu se coche à la main.
    #[serde(default)]
    progress: Option<Progress>,
}

/// Cache des succès Epic, par espace de noms.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Cache {
    #[serde(default)]
    version: u32,
    /// Compte à qui appartient la progression.
    #[serde(default)]
    user: Option<String>,
    #[serde(default)]
    games: BTreeMap<String, Entry>,
    #[serde(skip)]
    path: PathBuf,
}

/// Ce qu'un jeu doit relire.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Todo {
    id: String,
    namespace: String,
    appid: Option<u32>,
    list: bool,
    player: bool,
}

impl Cache {
    pub fn load(dir: &Path) -> Cache {
        let path = dir.join(FILE);
        let mut cache: Cache = std::fs::read(&path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        if cache.version != CACHE_VERSION {
            cache = Cache { version: CACHE_VERSION, ..Default::default() };
        }
        for entry in cache.games.values_mut() {
            entry.items = std::mem::take(&mut entry.items).into_iter().filter_map(Item::cleaned).take(MAX_ITEMS).collect();
        }
        cache.path = path;
        cache
    }

    /// Oublie tout. Fichier impossible à supprimer : réécrit vide.
    fn erase(&mut self) {
        self.claim(None);
        self.games.clear();
        if std::fs::remove_file(&self.path).is_err() && self.path.exists() {
            self.save();
        }
    }

    fn save(&self) {
        let tmp = self.path.with_extension("json.tmp");
        let write = || -> Result<(), String> {
            std::fs::write(&tmp, serde_json::to_vec(self).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
            std::fs::rename(&tmp, &self.path).map_err(|e| e.to_string())
        };
        if let Err(e) = write() {
            let _ = std::fs::remove_file(&tmp);
            log::warn!("Succès Epic non enregistrés : {e}");
        }
    }

    /// Un autre compte, ou plus aucun : la progression connue n'est pas la sienne.
    fn claim(&mut self, user: Option<&str>) -> bool {
        if self.user.as_deref() == user {
            return false;
        }
        self.user = user.map(String::from);
        for entry in self.games.values_mut() {
            entry.checked = 0;
            entry.progress = None;
        }
        true
    }

    fn todo(&self, game: &Game, at: u64, lang: &str, opened: bool) -> Option<Todo> {
        let namespace = namespace_of(game)?;
        let appid = appid_of(game);
        let old = self.games.get(&namespace);
        let list = old.is_none_or(|e| e.lang != lang || e.appid != appid || at.saturating_sub(e.listed) >= LIST_AFTER);
        let empty = !list && old.is_some_and(|e| e.items.is_empty());
        let player = !empty
            && old.is_none_or(|e| {
                let age = at.saturating_sub(e.checked);
                if opened { age > PLAYER_MIN } else { age > PLAYER_AFTER || game.last_played.is_some_and(|p| p > e.checked) }
            });
        (list || player).then(|| Todo { id: game.id.clone(), namespace, appid, list, player })
    }

    /// Liste d'un jeu. Une réponse vide n'efface pas une liste connue.
    /// `steam` : `None` si Steam n'a pas répondu, la liste est alors redemandée au prochain passage.
    fn record_list(&mut self, todo: &Todo, mut items: Vec<Item>, steam: Option<&[lists::Item]>, at: u64, lang: &str) {
        let entry = self.games.entry(todo.namespace.clone()).or_default();
        if entry.appid == todo.appid {
            let old: HashMap<&str, &String> = entry.items.iter().filter_map(|i| Some((i.key.as_str(), i.alias.as_ref()?))).collect();
            for item in &mut items {
                item.alias = old.get(item.key.as_str()).map(|a| (*a).clone());
            }
        }
        link(&mut items, steam.unwrap_or_default());
        if !items.is_empty() || entry.items.is_empty() {
            entry.items = items;
        }
        entry.lang = lang.to_string();
        entry.appid = todo.appid;
        entry.listed = if steam.is_some() { at } else { 0 };
    }

    /// Progression du joueur. Une réponse muette n'efface pas ce qui est connu.
    fn record_player(&mut self, namespace: &str, progress: Option<Progress>, at: u64) {
        let entry = self.games.entry(namespace.to_string()).or_default();
        entry.checked = at;
        if progress.is_some() {
            entry.progress = progress;
        }
    }

    fn known(&self, namespace: &str) -> Option<(&[Item], &Progress)> {
        let entry = self.games.get(namespace)?;
        (!entry.items.is_empty()).then_some(())?;
        Some((&entry.items, entry.progress.as_ref()?))
    }

    /// Résumé d'un jeu, comme celui de Steam ; `None` tant qu'Epic n'a rien dit de ce joueur.
    pub fn summary(&self, namespace: &str) -> Option<Achievements> {
        let (items, progress) = self.known(namespace)?;
        let done: Vec<&Option<u64>> = items.iter().filter_map(|i| progress.get(&i.key)).collect();
        let mut unlock_times: Vec<u64> = done.iter().filter_map(|at| **at).collect();
        unlock_times.sort_unstable();
        Some(Achievements {
            store: AchievementStore::Epic,
            unlocked: done.len() as u32,
            total: items.len() as u32,
            last_unlocked: unlock_times.last().copied(),
            unlock_times,
            manual: Vec::new(),
        })
    }

    pub fn details(&self, namespace: &str, reveal: bool) -> Option<Vec<Achievement>> {
        let (items, progress) = self.known(namespace)?;
        Some(items.iter().map(|i| i.view(progress.contains_key(&i.key), progress.get(&i.key).copied().flatten(), reveal)).collect())
    }
}

/// Espace de noms d'un jeu du launcher Epic, relu dans son adresse de lancement (écrite par
/// `library/epic.rs` depuis le manifeste). `None` : autre source, application, manifeste incomplet.
pub fn namespace_of(game: &Game) -> Option<String> {
    if game.platform != Platform::Epic || game.is_tool {
        return None;
    }
    let Launch::Uri(uri) = &game.launch else { return None };
    let ids = uri.strip_prefix("com.epicgames.launcher://apps/")?.split('?').next()?;
    let [namespace, _, app] = ids.split("%3A").collect::<Vec<_>>()[..] else { return None };
    (app == game.platform_id && api::id_ok(namespace)).then(|| namespace.to_string())
}

fn unreadable() -> Failure {
    Failure::Network(tr!("liste des succès illisible", "unreadable achievement list"))
}

/// Liste publique d'un jeu ; vide s'il n'a pas de succès chez Epic.
pub fn parse_list(text: &str) -> Result<Vec<Item>, Failure> {
    let reply: Value = serde_json::from_str(text).map_err(|_| unreadable())?;
    let record = reply.pointer("/data/Achievement/productAchievementsRecordBySandbox").ok_or_else(unreadable)?;
    let mut seen = HashSet::new();
    let items = record
        .get("achievements")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|a| a.get("achievement"))
        .filter_map(|a| {
            let text = |key: &str| a.get(key).and_then(Value::as_str).map(String::from);
            Item {
                key: text("name")?,
                name: text("unlockedDisplayName").unwrap_or_default(),
                description: text("unlockedDescription"),
                locked_name: text("lockedDisplayName"),
                locked_description: text("lockedDescription"),
                icon: text("unlockedIconLink"),
                icon_locked: text("lockedIconLink"),
                hidden: a.get("hidden").and_then(Value::as_bool).unwrap_or(false),
                rarity: a.pointer("/rarity/percent").and_then(Value::as_f64).map(|r| r as f32),
                alias: None,
            }
            .cleaned()
        })
        .filter(|i| seen.insert(i.key.clone()))
        .take(MAX_ITEMS)
        .collect();
    Ok(items)
}

/// Ce qu'Epic dit du joueur pour un jeu.
#[derive(Debug, PartialEq)]
pub enum Player {
    Progress(Progress),
    /// Réponse vide : jamais joué, ou Epic ne veut pas répondre. Rien ne permet de trancher.
    Unknown,
    Refused,
}

/// Lit la progression. Une entrée qui nomme un autre compte ou un autre jeu est écartée.
pub fn parse_player(text: &str, user: &str, namespace: &str) -> Result<Player, Failure> {
    let reply: Value = serde_json::from_str(text).map_err(|_| unreadable())?;
    let records = reply.pointer("/data/PlayerAchievement/playerAchievementGameRecordsBySandbox/records").and_then(Value::as_array);
    let Some(records) = records.filter(|r| !r.is_empty()) else {
        let refused = reply.get("errors").and_then(Value::as_array).is_some_and(|e| !e.is_empty());
        return Ok(if refused { Player::Refused } else { Player::Unknown });
    };
    let other = |a: &Value, key: &str, mine: &str| a.get(key).and_then(Value::as_str).is_some_and(|v| !v.eq_ignore_ascii_case(mine));
    let progress = records
        .iter()
        .filter_map(|r| r.get("playerAchievements").and_then(Value::as_array))
        .flatten()
        .filter_map(|a| a.get("playerAchievement"))
        .filter(|a| a.get("unlocked").and_then(Value::as_bool) == Some(true))
        .filter(|a| !other(a, "epicAccountId", user) && !other(a, "sandboxId", namespace))
        .filter_map(|a| {
            let key = a.get("achievementName").and_then(Value::as_str).filter(|k| key_ok(k))?;
            Some((key.to_string(), a.get("unlockDate").and_then(Value::as_str).and_then(crate::gog_achievements::parse_date)))
        })
        .take(MAX_ITEMS)
        .collect();
    Ok(Player::Progress(progress))
}

fn post(agent: &ureq::Agent, endpoint: &str, token: Option<&str>, query: &str, variables: Value) -> Result<String, Failure> {
    let mut request = agent.post(endpoint).set("Content-Type", "application/json");
    if let Some(token) = token {
        request = request.set("Authorization", &format!("bearer {token}"));
    }
    api::body(request.send_string(&json!({ "query": query, "variables": variables }).to_string()).map_err(api::failure)?)
}

pub fn request_list(agent: &ureq::Agent, endpoint: &str, namespace: &str, lang: &str) -> Result<Vec<Item>, Failure> {
    parse_list(&post(agent, endpoint, None, LIST_QUERY, json!({ "sandboxId": namespace, "locale": lang }))?)
}

pub fn request_player(agent: &ureq::Agent, endpoint: &str, token: &str, user: &str, namespace: &str) -> Result<Player, Failure> {
    match post(agent, endpoint, Some(token), PLAYER_QUERY, json!({ "epicAccountId": user, "sandboxId": namespace })) {
        Ok(text) => parse_player(&text, user, namespace),
        Err(Failure::Unauthorized | Failure::Status(403)) => Ok(Player::Refused),
        Err(e) => Err(e),
    }
}

/// État des succès Epic, posé une fois au démarrage (`init`), à part d'`AppState`.
pub struct EpicAchievements {
    cache: Mutex<Cache>,
    busy: AtomicBool,
    /// Un résumé calculé puis posé à la fois : le dernier posé est toujours le plus récent.
    publishing: Mutex<()>,
}

impl EpicAchievements {
    pub fn busy(&self) -> bool {
        self.busy.load(Ordering::SeqCst)
    }

    fn with<T>(&self, read: impl FnOnce(&Cache) -> T) -> Option<T> {
        lock(&self.cache).ok().map(|c| read(&c))
    }
}

static STATE: OnceLock<EpicAchievements> = OnceLock::new();

/// Charge le cache (dans `setup`, avant le premier scan). `user` : compte connecté. Lecture coupée :
/// efface ce qu'une version d'essai a pu garder, et ne pose rien.
pub fn init(data_dir: &Path, user: Option<&str>) {
    if !ENABLED {
        for name in [FILE.to_string(), FILE.replace(".json", ".json.tmp")] {
            let _ = std::fs::remove_file(data_dir.join(name));
        }
        return;
    }
    let mut cache = Cache::load(data_dir);
    cache.claim(user);
    let _ = STATE.set(EpicAchievements { cache: Mutex::new(cache), busy: AtomicBool::new(false), publishing: Mutex::new(()) });
}

/// État des succès Epic ; `None` avant `init` (tests) et quand la lecture est coupée.
pub fn get() -> Option<&'static EpicAchievements> {
    STATE.get()
}

/// Pose les résumés connus sur les jeux Epic d'un scan (rien avant `init`).
pub fn apply(games: &mut [Game]) {
    let Some(Ok(cache)) = get().map(|s| lock(&s.cache)) else { return };
    for game in games.iter_mut().filter(|g| g.achievements.is_none()) {
        game.achievements = namespace_of(game).and_then(|n| cache.summary(&n));
    }
}

/// Détail d'un jeu, lu dans le cache (aucune requête).
pub fn details(game: &Game) -> Option<Vec<Achievement>> {
    let namespace = namespace_of(game)?;
    get()?.with(|c| c.details(&namespace, false))?
}

pub fn revealed(game: &Game, key: &str) -> Option<Achievement> {
    let namespace = namespace_of(game)?;
    get()?.with(|c| c.details(&namespace, true))??.into_iter().find(|a| a.api_name == key)
}

fn to_fetch(app: &AppHandle, opened: Option<&str>) -> Vec<Todo> {
    let (Some(state), Some(ours)) = (app.try_state::<AppState>(), get()) else { return Vec::new() };
    let games: Vec<Game> = match lock(&state.games) {
        Ok(games) => games.iter().filter(|g| g.platform == Platform::Epic && opened.is_none_or(|id| g.id == id)).cloned().collect(),
        Err(_) => return Vec::new(),
    };
    let (at, lang) = (now(), language());
    ours.with(|c| games.iter().filter_map(|g| c.todo(g, at, lang, opened.is_some())).collect()).unwrap_or_default()
}

fn stopped(e: &str) -> bool {
    diagnostic::failed(diagnostic::Service::EpicAchievements, e);
    log::warn!("Succès Epic interrompus : {e}");
    false
}

/// Lit ce qui manque à un jeu, l'enregistre et prévient le front. `false` : arrêt (pas de compte, réseau).
fn fetch_one(app: &AppHandle, todo: &Todo) -> bool {
    let (Some(epic), Some(ours)) = (app.try_state::<Epic>(), get()) else { return false };
    let lang = language();
    if epic.user().is_none() {
        return false;
    }
    if todo.list {
        let items = match request_list(&api::agent(), ENDPOINT, &todo.namespace, lang) {
            Ok(items) => items,
            Err(e) => return stopped(&e.message()),
        };
        let steam = todo.appid.filter(|_| !items.is_empty()).map_or(Some(Vec::new()), |a| lists::read(a).ok());
        let Ok(mut cache) = lock(&ours.cache) else { return false };
        if epic.user().is_none() {
            return false;
        }
        cache.record_list(todo, items, steam.as_deref(), now(), lang);
        cache.save();
    }
    let listed = ours.with(|c| c.games.get(&todo.namespace).is_some_and(|e| !e.items.is_empty())).unwrap_or(false);
    if todo.player && listed {
        // Les erreurs de la boutique ne disent rien de la connexion au compte : gardées à part.
        let asked = epic.call(app, |agent, session| {
            Ok((session.user_id.clone(), request_player(agent, ENDPOINT, &session.access_token, &session.user_id, &todo.namespace)))
        });
        let (user, player) = match asked {
            None => return false,
            Some(Err(e)) => return stopped(&e),
            Some(Ok((_, Err(e)))) => return stopped(&e.message()),
            Some(Ok((user, Ok(player)))) => (user, player),
        };
        let progress = match player {
            Player::Progress(progress) => Some(progress),
            Player::Unknown => None,
            Player::Refused => {
                diagnostic::failed(diagnostic::Service::EpicAchievements, &tr!("Epic refuse l'accès aux succès.", "Epic refused access to achievements."));
                None
            }
        };
        let Ok(mut cache) = lock(&ours.cache) else { return false };
        // Déconnexion ou autre compte pendant la requête : cette réponse n'est plus à personne.
        if epic.user().as_deref() != Some(user.as_str()) {
            return false;
        }
        cache.claim(Some(&user));
        cache.record_player(&todo.namespace, progress, now());
        cache.save();
    }
    diagnostic::ok(diagnostic::Service::EpicAchievements);
    publish(app, |g| g.id == todo.id);
    true
}

/// Pose sur ces jeux ce que le cache sait, sinon ce qui est coché à la main, et prévient le front.
fn publish(app: &AppHandle, pick: impl Fn(&Game) -> bool) {
    let (Some(state), Some(ours)) = (app.try_state::<AppState>(), get()) else { return };
    let _one = ours.publishing.lock().unwrap_or_else(|e| e.into_inner());
    let mut fresh: Vec<Game> = match lock(&state.games) {
        Ok(games) => games.iter().filter(|g| namespace_of(g).is_some() && pick(g)).map(|g| Game { achievements: None, ..g.clone() }).collect(),
        Err(_) => return,
    };
    apply(&mut fresh);
    match lock(&state.data) {
        Ok(data) => crate::achievement_marks::apply(&mut fresh, &data),
        Err(_) => return,
    }
    let mut changed = Vec::new();
    if let Ok(mut games) = lock(&state.games) {
        for Game { id, achievements, .. } in fresh {
            if let Some(g) = games.iter_mut().find(|g| g.id == id).filter(|g| g.achievements != achievements) {
                g.achievements = achievements.clone();
                changed.push((id, achievements));
            }
        }
    }
    for (id, achievements) in changed {
        let _ = app.emit(crate::gog_achievements::EVENT, json!({ "id": id, "achievements": achievements }));
    }
}

/// Après un scan ou une connexion : relit les jeux Epic dont la liste est vieille, un à la fois,
/// sans tenir de verrou pendant les requêtes. Rien sans compte Epic connecté.
pub fn resolve(app: AppHandle) {
    let Some(ours) = get() else { return };
    let user = app.try_state::<Epic>().and_then(|e| e.user());
    if let Some(user) = &user {
        let _ = lock(&ours.cache).map(|mut c| c.claim(Some(user)));
    }
    // Une déconnexion a pu tomber pendant le scan : l'état des jeux est toujours remis d'accord.
    publish(&app, |_| true);
    if user.is_none() || to_fetch(&app, None).is_empty() || ours.busy.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        for (i, todo) in to_fetch(&app, None).iter().enumerate() {
            if i > 0 {
                std::thread::sleep(GAP);
            }
            if !fetch_one(&app, todo) {
                break;
            }
        }
        ours.busy.store(false, Ordering::SeqCst);
    });
}

/// Compte Epic déconnecté : cache effacé, les jeux reviennent à la coche à la main.
pub fn forget(app: &AppHandle) {
    let Some(ours) = get() else { return };
    if let Ok(mut cache) = lock(&ours.cache) {
        cache.erase();
    }
    publish(app, |_| true);
}

/// Depuis la fiche (déjà hors du fil principal) : relit ce jeu si sa progression a plus de 10 minutes.
pub fn refresh_game(app: &AppHandle, id: &str) {
    if app.try_state::<Epic>().and_then(|e| e.user()).is_none() {
        return;
    }
    if let Some(todo) = to_fetch(app, Some(id)).first() {
        fetch_one(app, todo);
    }
}

#[cfg(test)]
mod tests;
