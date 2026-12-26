use crate::library::Game;
use crate::{country, diagnostic, epic_free, lock, wishlist};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_opener::OpenerExt;

const STEAM: &str = "https://api.steampowered.com/IStoreQueryService/Query/v1/";
const GAMERPOWER: &str = "https://www.gamerpower.com/api/giveaways";
const GAMERPOWER_SITE: &str = "https://www.gamerpower.com/";
const MAX_BODY: u64 = 4 * 1024 * 1024;
const MAX_GIFTS: usize = 40;
const MAX_TITLE: usize = 120;
const MAX_SLUG: usize = 160;
const REFRESH_EVERY: u64 = 6 * 3600;
const AFTER_END: u64 = 30 * 60;
const CACHE_VERSION: u32 = 1;
const CHANGED_EVENT: &str = "giveaways-changed";
const NEW_EVENT: &str = "giveaways-new";

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Shop {
    Steam,
    Gog,
    Ubisoft,
    Ea,
    BattleNet,
    Itch,
    DrmFree,
}

impl Shop {
    pub fn label(self) -> &'static str {
        match self {
            Shop::Steam => "Steam",
            Shop::Gog => "GOG",
            Shop::Ubisoft => "Ubisoft",
            Shop::Ea => "EA",
            Shop::BattleNet => "Battle.net",
            Shop::Itch => "itch.io",
            Shop::DrmFree => "DRM-free",
        }
    }

    fn of_platforms(platforms: &str) -> Option<Shop> {
        let names: Vec<String> = platforms.split(',').map(|p| p.trim().to_ascii_lowercase()).collect();
        let has = |wanted: &[&str]| names.iter().any(|n| wanted.contains(&n.as_str()));
        if has(&["steam", "epic games store"]) {
            return None;
        }
        [
            (Shop::Gog, &["gog"][..]),
            (Shop::Ubisoft, &["ubisoft", "ubisoft connect"]),
            (Shop::Ea, &["origin", "ea", "ea app"]),
            (Shop::BattleNet, &["battlenet", "battle.net"]),
            (Shop::Itch, &["itch.io", "itchio"]),
            (Shop::DrmFree, &["drm-free"]),
        ]
        .into_iter()
        .find_map(|(shop, wanted)| has(wanted).then_some(shop))
    }

    fn needs_end(self) -> bool {
        matches!(self, Shop::Itch | Shop::DrmFree)
    }

    fn announced(self) -> bool {
        !matches!(self, Shop::Itch | Shop::DrmFree)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Gift {
    pub id: String,
    pub title: String,
    pub shop: Shop,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    slug: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    image: Option<String>,
}

impl Gift {
    fn current(&self, now: u64) -> bool {
        self.end.is_none_or(|end| now < end)
    }

    fn appid(&self) -> Option<u32> {
        self.id.strip_prefix("steam:")?.parse().ok().filter(|&id| id > 0)
    }

    fn page(&self) -> Option<String> {
        match (self.shop, self.appid()) {
            (Shop::Steam, Some(appid)) => Some(format!("steam://store/{appid}")),
            (Shop::Steam, None) => None,
            _ => self.slug.as_deref().and_then(valid_slug).map(|slug| format!("{GAMERPOWER_SITE}{slug}")),
        }
    }

    fn image_url(&self) -> Option<String> {
        match self.appid() {
            Some(appid) => Some(wishlist::image_url(appid)),
            None => self.image.as_deref().and_then(safe_image),
        }
    }

    fn checked(self) -> Option<Gift> {
        let title = crate::library::manual::clean_text(&self.title, MAX_TITLE)?;
        let gift = Gift { title, image: self.image.as_deref().and_then(safe_image), ..self };
        gift.page()?;
        Some(gift)
    }

    fn owned(&self, games: &[Game]) -> Option<String> {
        self.appid().and_then(|appid| wishlist::owned(games, appid)).or_else(|| epic_free::owned(games, &self.title))
    }
}

fn valid_slug(slug: &str) -> Option<&str> {
    let ok = !slug.is_empty() && slug.len() <= MAX_SLUG && !slug.starts_with('-') && slug.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    ok.then_some(slug)
}

fn safe_image(url: &str) -> Option<String> {
    let path = url.strip_prefix(GAMERPOWER_SITE)?.strip_prefix("offers/")?;
    let safe = |part: &str| !part.is_empty() && !part.starts_with('.') && part.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'));
    let picture = [".jpg", ".jpeg", ".png", ".webp"].iter().any(|ext| path.ends_with(ext));
    (url.len() <= 300 && picture && path.split('/').count() <= 4 && path.split('/').all(safe)).then(|| url.to_string())
}

fn end_of(text: &str) -> Option<u64> {
    let date = chrono::NaiveDateTime::parse_from_str(text.trim(), "%Y-%m-%d %H:%M:%S").ok()?;
    u64::try_from(date.and_utc().timestamp()).ok()
}

fn game_title(raw: &str) -> Option<String> {
    let mut title = raw.trim();
    title = title.strip_suffix("Giveaway").unwrap_or(title).trim_end();
    if let Some(open) = title.rfind('(').filter(|&i| i > 0 && title.ends_with(')')) {
        title = title[..open].trim_end();
    }
    crate::library::manual::clean_text(title, MAX_TITLE)
}

fn unreadable(name: &str) -> String {
    tr!("Réponse illisible de {name}.", "Unreadable response from {name}.")
}

fn parse_steam(body: &str, now: u64) -> Result<Vec<Gift>, String> {
    let value: serde_json::Value = serde_json::from_str(body).map_err(|_| unreadable("Steam"))?;
    let response = value.get("response").filter(|r| r.is_object()).ok_or_else(|| unreadable("Steam"))?;
    let mut gifts: Vec<Gift> = Vec::new();
    for item in response.get("store_items").and_then(|i| i.as_array()).into_iter().flatten() {
        let number = |v: Option<&serde_json::Value>| v.and_then(|v| v.as_u64().or_else(|| v.as_str()?.parse().ok()));
        let option = &item["best_purchase_option"];
        let given = option["is_free_to_keep"] == true
            && number(option.get("final_price_in_cents")) == Some(0)
            && number(option.get("original_price_in_cents")).is_some_and(|p| p > 0);
        if !given || item["visible"] != true || number(item.get("type")).unwrap_or(0) != 0 {
            continue;
        }
        let Some(appid) = number(item.get("id")).and_then(|id| u32::try_from(id).ok()).filter(|&id| id > 0) else { continue };
        let Some(title) = item["name"].as_str().and_then(|n| crate::library::manual::clean_text(n, MAX_TITLE)) else { continue };
        let end = number(option.get("free_to_keep_ends")).filter(|&e| e > 0);
        gifts.push(Gift { id: format!("steam:{appid}"), title, shop: Shop::Steam, end, slug: None, image: None });
    }
    Ok(tidy(gifts, now))
}

fn parse_gamerpower(body: &str, now: u64) -> Result<Vec<Gift>, String> {
    let value: serde_json::Value = serde_json::from_str(body).map_err(|_| unreadable("GamerPower"))?;
    if value.get("status").and_then(|s| s.as_u64()) == Some(0) {
        return Ok(Vec::new());
    }
    let list = value.as_array().ok_or_else(|| unreadable("GamerPower"))?;
    let gifts = list
        .iter()
        .filter_map(|g| {
            let text = |key: &str| g.get(key).and_then(|v| v.as_str());
            let raw = text("title")?;
            let key_only = raw.split(|c: char| !c.is_alphanumeric()).any(|w| w.eq_ignore_ascii_case("key") || w.eq_ignore_ascii_case("keys"));
            if text("type") != Some("Game") || text("status").is_some_and(|s| s != "Active") || key_only {
                return None;
            }
            let id = g.get("id")?.as_u64().filter(|&id| id > 0)?;
            let shop = Shop::of_platforms(text("platforms")?)?;
            let end = text("end_date").and_then(end_of);
            if shop.needs_end() && end.is_none() {
                return None;
            }
            Some(Gift {
                id: format!("gp:{id}"),
                title: game_title(raw)?,
                shop,
                end,
                slug: Some(valid_slug(text("gamerpower_url")?.strip_prefix(GAMERPOWER_SITE)?)?.to_string()),
                image: text("thumbnail").and_then(safe_image),
            })
        })
        .collect();
    Ok(tidy(gifts, now))
}

fn tidy(mut gifts: Vec<Gift>, now: u64) -> Vec<Gift> {
    let mut seen = BTreeSet::new();
    gifts.retain(|g| g.current(now) && seen.insert(g.id.clone()));
    gifts.sort_by(|a, b| a.shop.cmp(&b.shop).then(a.end.unwrap_or(u64::MAX).cmp(&b.end.unwrap_or(u64::MAX))).then(a.title.cmp(&b.title)));
    gifts.truncate(MAX_GIFTS);
    gifts
}

fn read_body(request: ureq::Request, allowed: &[u16]) -> Result<String, String> {
    let response = request.call().map_err(|e| e.to_string()).and_then(|r| crate::net::checked(r, allowed))?;
    let mut body = String::new();
    response.into_reader().take(MAX_BODY).read_to_string(&mut body).map_err(|e| e.to_string())?;
    Ok(body)
}

fn fetch_steam(agent: &ureq::Agent, now: u64, country: &str) -> Result<Vec<Gift>, String> {
    let input = serde_json::json!({
        "query_name": "",
        "query": {
            "start": 0,
            "count": 50,
            "filters": {
                "type_filters": { "include_games": true },
                "price_filters": { "only_free_items": true, "min_discount_percent": 50 },
            },
        },
        "context": { "language": crate::i18n::steam_language(), "country_code": country, "steam_realm": 1 },
        "data_request": { "include_basic_info": false },
    });
    parse_steam(&read_body(agent.get(STEAM).query("input_json", &input.to_string()), &[])?, now)
}

fn fetch_gamerpower(agent: &ureq::Agent, now: u64) -> Result<Vec<Gift>, String> {
    parse_gamerpower(&read_body(agent.get(GAMERPOWER).query("type", "game"), &[])?, now)
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Listing {
    checked: u64,
    gifts: Vec<Gift>,
}

impl Listing {
    fn due(&self, now: u64) -> bool {
        let age = now.saturating_sub(self.checked);
        let ended = self.gifts.iter().filter_map(|g| g.end).any(|end| end > self.checked && end <= now);
        self.checked == 0 || age >= REFRESH_EVERY || (ended && age >= AFTER_END)
    }

    fn store(&mut self, gifts: Vec<Gift>, now: u64, seen: &mut BTreeSet<String>) {
        if self.checked == 0 {
            seen.extend(gifts.iter().map(|g| g.id.clone()));
        }
        self.gifts = gifts;
        self.checked = now;
    }
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Cache {
    version: u32,
    #[serde(default = "country::before_choice")]
    country: String,
    steam: Listing,
    gamerpower: Listing,
    seen: BTreeSet<String>,
    #[serde(skip)]
    path: PathBuf,
}

impl Cache {
    fn load(dir: &Path) -> Cache {
        let path = dir.join("giveaways-cache.json");
        let mut cache: Cache = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        if cache.version != CACHE_VERSION {
            cache = Cache { version: CACHE_VERSION, ..Cache::default() };
        }
        for list in [&mut cache.steam, &mut cache.gamerpower] {
            list.gifts = std::mem::take(&mut list.gifts).into_iter().filter_map(Gift::checked).take(MAX_GIFTS).collect();
        }
        cache.path = path;
        cache
    }

    fn save(&self) -> Result<(), String> {
        if self.path.as_os_str().is_empty() {
            return Ok(());
        }
        let text = serde_json::to_string(self).map_err(|e| e.to_string())?;
        let tmp = self.path.with_extension("json.tmp");
        std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
        std::fs::rename(&tmp, &self.path).map_err(|e| e.to_string())
    }

    fn all(&self) -> impl Iterator<Item = &Gift> {
        self.steam.gifts.iter().chain(&self.gamerpower.gifts)
    }

    fn settle(&mut self, country: &str) {
        if self.country != country {
            self.country = country.to_string();
            self.steam = Listing::default();
        }
    }

    fn due(&self, now: u64) -> bool {
        self.steam.due(now) || self.gamerpower.due(now)
    }

    fn fresh(&mut self, now: u64, games: &[Game]) -> Vec<Gift> {
        let new: Vec<Gift> = self.all().filter(|g| g.current(now) && !self.seen.contains(&g.id)).cloned().collect();
        let known: BTreeSet<String> = self.all().map(|g| g.id.clone()).collect();
        self.seen.retain(|id| known.contains(id));
        self.seen.extend(new.iter().map(|g| g.id.clone()));
        new.into_iter().filter(|g| g.shop.announced() && g.owned(games).is_none()).collect()
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GiftView {
    id: String,
    title: String,
    shop: Shop,
    end: Option<u64>,
    image_url: Option<String>,
    owned: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Giveaways {
    items: Vec<GiftView>,
    checked: Option<u64>,
    loading: bool,
    off: bool,
}

fn view(cache: &Cache, games: &[Game], now: u64, loading: bool) -> Giveaways {
    let items = cache
        .all()
        .filter(|g| g.current(now))
        .map(|g| GiftView { id: g.id.clone(), title: g.title.clone(), shop: g.shop, end: g.end, image_url: g.image_url(), owned: g.owned(games) })
        .collect();
    let checked = Some(cache.steam.checked.max(cache.gamerpower.checked)).filter(|&c| c > 0);
    Giveaways { items, checked, loading, off: false }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Fresh {
    title: String,
    shop: Shop,
}

#[derive(Default)]
pub struct State {
    cache: Mutex<Cache>,
    busy: AtomicBool,
    pending: Mutex<Vec<Fresh>>,
}

impl State {
    pub fn load(dir: &Path) -> State {
        State { cache: Mutex::new(Cache::load(dir)), ..State::default() }
    }
}

fn current_view<R: Runtime>(app: &AppHandle<R>, state: &State) -> Result<Giveaways, String> {
    if !epic_free::watched(app) {
        return Ok(Giveaways { off: true, ..Giveaways::default() });
    }
    let games = epic_free::games_of(app);
    Ok(view(&*lock(&state.cache)?, &games, epic_free::now(), state.busy.load(Ordering::SeqCst)))
}

#[tauri::command]
pub fn giveaways(app: AppHandle, state: tauri::State<'_, State>) -> Result<Giveaways, String> {
    refresh(&app);
    current_view(&app, &state)
}

#[tauri::command]
pub fn open_giveaway(app: AppHandle, state: tauri::State<'_, State>, id: Option<String>) -> Result<(), String> {
    let url = match id {
        None => GAMERPOWER_SITE.to_string(),
        Some(id) => lock(&state.cache)?
            .all()
            .find(|g| g.id == id)
            .and_then(Gift::page)
            .ok_or_else(|| tr!("Offre introuvable : elle a peut-être pris fin.", "Offer not found: it may have ended."))?,
    };
    app.opener().open_url(url, None::<&str>).map_err(|e| tr!("Impossible d'ouvrir la page : {e}", "Can't open the page: {e}"))
}

pub fn resolve(app: AppHandle) {
    if epic_free::notifications_on(&app) {
        refresh(&app);
    }
}

fn refresh(app: &AppHandle) {
    let Some(state) = app.try_state::<State>().filter(|_| epic_free::watched(app)) else { return };
    let due = lock(&state.cache).is_ok_and(|mut c| {
        c.settle(country::current().code);
        c.due(epic_free::now())
    });
    if !due || state.busy.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let Some(state) = app.try_state::<State>() else { return };
        read(&state);
        state.busy.store(false, Ordering::SeqCst);
        if let Ok(view) = current_view(&app, &state) {
            let _ = app.emit_to(crate::MAIN_WINDOW, CHANGED_EVENT, view);
        }
        announce(&app, &state);
    });
}

fn read(state: &State) {
    let agent = crate::net::agent(Duration::from_secs(15));
    let now = epic_free::now();
    let Ok((steam, gamerpower, country)) = lock(&state.cache).map(|c| (c.steam.due(now), c.gamerpower.due(now), c.country.clone())) else { return };
    let steam = steam.then(|| fetch_steam(&agent, now, &country));
    let gamerpower = gamerpower.then(|| fetch_gamerpower(&agent, now));
    match steam.iter().chain(&gamerpower).find_map(|r| r.as_ref().err()) {
        Some(e) => {
            diagnostic::failed(diagnostic::Service::Giveaways, e);
            log::warn!("Jeux offerts non relus : {e}");
        }
        None => diagnostic::ok(diagnostic::Service::Giveaways),
    }
    let Ok(mut cache) = lock(&state.cache) else { return };
    let same = cache.country == country;
    let Cache { steam: steam_list, gamerpower: gamerpower_list, seen, .. } = &mut *cache;
    if let Some(Ok(gifts)) = steam.filter(|_| same) {
        steam_list.store(gifts, now, seen);
    }
    if let Some(Ok(gifts)) = gamerpower {
        gamerpower_list.store(gifts, now, seen);
    }
    if let Err(e) = cache.save() {
        log::warn!("Cache des jeux offerts non enregistré : {e}");
    }
}

fn announce(app: &AppHandle, state: &State) {
    let games = epic_free::games_of(app);
    let gifts = {
        let Ok(mut cache) = lock(&state.cache) else { return };
        let gifts = cache.fresh(epic_free::now(), &games);
        if let Err(e) = cache.save() {
            log::warn!("Cache des jeux offerts non enregistré : {e}");
        }
        gifts
    };
    if gifts.is_empty() || !epic_free::notifications_on(app) || !epic_free::watched(app) {
        return;
    }
    if crate::notify::gifts_note(&gifts).is_some_and(|note| crate::notify_user(app, note)) {
        return;
    }
    if let Ok(mut pending) = lock(&state.pending) {
        pending.extend(gifts.into_iter().map(|g| Fresh { title: g.title, shop: g.shop }));
    }
    flush(app);
}

pub fn flush<R: Runtime>(app: &AppHandle<R>) {
    let Some(state) = app.try_state::<State>() else { return };
    let shown = app.get_webview_window(crate::MAIN_WINDOW).is_some_and(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false));
    if !shown {
        return;
    }
    let gifts = match lock(&state.pending) {
        Ok(mut pending) if !pending.is_empty() => std::mem::take(&mut *pending),
        _ => return,
    };
    let _ = app.emit_to(crate::MAIN_WINDOW, NEW_EVENT, gifts);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{Launch, Platform};

    const STEAM_BODY: &str = include_str!("giveaways_samples/steam.json");
    const GAMERPOWER_BODY: &str = include_str!("giveaways_samples/gamerpower.json");
    const NOW: u64 = 1_798_019_000;

    fn gift(id: &str, title: &str, shop: Shop, end: Option<u64>) -> Gift {
        Gift { id: id.into(), title: title.into(), shop, end, slug: (shop != Shop::Steam).then(|| "jeu".into()), image: None }
    }

    #[test]
    fn steam_games_only_and_really_given() {
        assert!(parse_steam(STEAM_BODY, NOW).unwrap().is_empty(), "contenus additionnels et simple promo écartés");
        let games = STEAM_BODY.replace("\"type\": 4", "\"type\": 0");
        let gifts = parse_steam(&games, NOW).unwrap();
        assert_eq!(gifts.len(), 4);
        assert!(gifts.iter().all(|g| g.shop == Shop::Steam && g.id != "steam:24010" && g.end.is_some()));
        assert_eq!(gifts[0].id, "steam:844890", "la fin la plus proche d'abord");
        assert_eq!(gifts[0].page().as_deref(), Some("steam://store/844890"));
        assert!(parse_steam("<html>", NOW).is_err());
        assert!(parse_steam("[]", NOW).is_err());
        assert!(parse_steam(r#"{"response":{"metadata":{}}}"#, NOW).unwrap().is_empty());
    }

    #[test]
    fn gamerpower_keeps_store_games_without_keys() {
        let entry = |id: u32, title: &str, kind: &str, platforms: &str, end: &str, page: &str| {
            format!(
                r#"{{"id":{id},"title":"{title}","type":"{kind}","platforms":"{platforms}","end_date":"{end}","status":"Active","gamerpower_url":"{page}","thumbnail":"https://www.gamerpower.com/offers/1/abc{id}.jpg","open_giveaway_url":"https://www.gamerpower.com/open/x"}}"#
            )
        };
        let site = "https://www.gamerpower.com/";
        let body = format!(
            "[{}]",
            [
                entry(1, "Lone Ruin (GOG) Giveaway", "Game", "PC, GOG", "2026-12-26 23:59:00", &format!("{site}lone-ruin-gog-giveaway")),
                entry(2, "Petit jeu (Itch.io) Giveaway", "Game", "PC, Itch.io, DRM-Free", "2027-01-05 23:59:59", &format!("{site}petit-jeu")),
                entry(10, "Gratuit depuis toujours (IndieGala) Giveaway", "Game", "PC, DRM-Free", "N/A", &format!("{site}toujours")),
                entry(3, "Skin", "DLC", "PC, GOG", "N/A", &format!("{site}skin")),
                entry(4, "Autre (GOG) Key Giveaway", "Game", "PC, GOG", "N/A", &format!("{site}autre")),
                entry(5, "Chez Epic (Epic Games) Giveaway", "Game", "PC, Epic Games Store", "N/A", &format!("{site}epic")),
                entry(6, "Fini (GOG) Giveaway", "Game", "PC, GOG", "2026-12-01 10:00:00", &format!("{site}fini")),
                entry(7, "Mobile", "Game", "Android, iOS", "N/A", &format!("{site}mobile")),
                entry(8, "Piège", "Game", "PC, GOG", "N/A", "https://evil.example/x"),
                entry(9, "Piège", "Game", "PC, GOG", "N/A", &format!("{site}../open?x=1")),
            ]
            .join(",")
        );
        let gifts = parse_gamerpower(&body, NOW).unwrap();
        assert_eq!(gifts.iter().map(|g| (g.id.as_str(), g.title.as_str(), g.shop)).collect::<Vec<_>>(), [("gp:1", "Lone Ruin", Shop::Gog), ("gp:2", "Petit jeu", Shop::Itch)]);
        assert_eq!(gifts[0].page().as_deref(), Some("https://www.gamerpower.com/lone-ruin-gog-giveaway"));
        assert_eq!(gifts[0].image_url().as_deref(), Some("https://www.gamerpower.com/offers/1/abc1.jpg"));
        assert!(parse_gamerpower(r#"{"status":0,"status_message":"No active giveaways available at the moment"}"#, NOW).unwrap().is_empty());
        assert!(parse_gamerpower("{}", NOW).is_err());
    }

    #[test]
    fn gamerpower_real_list() {
        let gifts = parse_gamerpower(GAMERPOWER_BODY, NOW).unwrap();
        assert_eq!(gifts.iter().map(|g| (g.id.as_str(), g.title.as_str(), g.shop)).collect::<Vec<_>>(), [("gp:3861", "Rulebound", Shop::Itch), ("gp:1482", "Will Glow the Wisp", Shop::Itch)]);
        assert!(gifts.iter().all(|g| g.end.is_some() && g.image_url().is_some() && g.page().is_some()));
    }

    #[test]
    fn titles_without_store_nor_giveaway() {
        assert_eq!(game_title("Dying Light (GOG) Giveaway").as_deref(), Some("Dying Light"));
        assert_eq!(game_title("Aven Colony").as_deref(), Some("Aven Colony"));
        assert_eq!(game_title("(GOG) Giveaway").as_deref(), Some("(GOG)"));
        assert_eq!(game_title("Giveaway"), None);
    }

    #[test]
    fn only_its_own_pictures() {
        assert!(safe_image("https://www.gamerpower.com/offers/1b/64a5.jpg").is_some());
        for bad in [
            "https://www.gamerpower.com/offers/1b/64a5.jpg?x=1",
            "https://www.gamerpower.com/offers/../a.jpg",
            "https://www.gamerpower.com/open/a.jpg",
            "https://www.gamerpower.com/offers/a.svg",
            "http://www.gamerpower.com/offers/a.jpg",
            "https://www.gamerpower.com.evil.example/offers/a.jpg",
        ] {
            assert!(safe_image(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn announces_new_gifts_once_and_never_the_first_list() {
        let mut cache = Cache::default();
        let a = gift("steam:1", "Premier", Shop::Steam, None);
        let b = gift("steam:2", "Second", Shop::Steam, Some(NOW + 100));
        let c = gift("steam:3", "Déjà là", Shop::Steam, None);
        let store = |cache: &mut Cache, gifts: Vec<Gift>, at: u64| {
            let Cache { steam, seen, .. } = cache;
            steam.store(gifts, at, seen);
        };
        store(&mut cache, vec![a.clone()], NOW);
        assert!(cache.fresh(NOW, &[]).is_empty(), "première lecture");
        let games = [Game::new(Platform::Steam, "3", "Déjà là", Launch::Uri(String::new()))];
        store(&mut cache, vec![a.clone(), b.clone(), c], NOW + 10);
        assert_eq!(cache.fresh(NOW + 10, &games), vec![b.clone()]);
        assert!(cache.fresh(NOW + 20, &games).is_empty());
        cache.gamerpower.checked = 1;
        cache.gamerpower.gifts = vec![gift("gp:1", "Sur itch", Shop::Itch, None), gift("gp:2", "Sur GOG", Shop::Gog, None)];
        assert_eq!(cache.fresh(NOW + 20, &games).iter().map(|g| g.id.as_str()).collect::<Vec<_>>(), ["gp:2"], "itch.io jamais signalé");
        store(&mut cache, vec![a.clone()], NOW + 30);
        cache.fresh(NOW + 30, &games);
        store(&mut cache, vec![a, b.clone()], NOW + 40);
        assert_eq!(cache.fresh(NOW + 40, &games), vec![b], "offre revenue");
    }

    #[test]
    fn another_country_reads_steam_again_in_silence() {
        let mut cache: Cache = serde_json::from_str(r#"{"version":1,"steam":{"checked":5,"gifts":[]},"gamerpower":{"checked":7,"gifts":[]}}"#).unwrap();
        cache.settle("FR");
        assert_eq!(cache.steam.checked, 5, "cache d'avant ce réglage : France");
        cache.settle("BR");
        assert_eq!((cache.steam.checked, cache.gamerpower.checked), (0, 7));
        let Cache { steam, seen, .. } = &mut cache;
        steam.store(vec![gift("steam:1", "A", Shop::Steam, None)], NOW, seen);
        assert!(cache.fresh(NOW, &[]).is_empty(), "la première liste d'un pays n'alerte pas");
    }

    #[test]
    fn reads_again_after_six_hours_or_an_end() {
        let mut seen = BTreeSet::new();
        let mut list = Listing::default();
        assert!(list.due(NOW));
        list.store(vec![gift("steam:1", "A", Shop::Steam, Some(NOW + 3600))], NOW, &mut seen);
        assert!(!list.due(NOW + 1800));
        assert!(list.due(NOW + 3600));
        list.store(Vec::new(), NOW, &mut seen);
        assert!(!list.due(NOW + 3600) && list.due(NOW + REFRESH_EVERY));
    }

    #[test]
    fn cache_is_checked_again() {
        let dir = std::env::temp_dir().join(format!("ludex-giveaways-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut cache = Cache::load(&dir);
        let good = gift("gp:1", "Bon", Shop::Gog, None);
        let mut bad = gift("gp:2", "Piège", Shop::Gog, None);
        bad.slug = Some("../x".into());
        cache.gamerpower = Listing { checked: NOW, gifts: vec![good.clone(), bad] };
        cache.steam = Listing { checked: NOW, gifts: vec![gift("steam:0", "Zéro", Shop::Steam, None)] };
        cache.save().unwrap();
        let again = Cache::load(&dir);
        assert_eq!(again.gamerpower.gifts, vec![good]);
        assert!(again.steam.gifts.is_empty());
        assert_eq!(view(&again, &[], NOW, false).checked, Some(NOW));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn notification_texts() {
        crate::i18n::with(crate::i18n::Lang::Fr, || {
            let one = crate::notify::gifts_note(&[gift("gp:1", "Lone Ruin", Shop::Gog, None)]).unwrap();
            assert_eq!((one.title.as_str(), one.body.as_str()), ("Offert sur GOG : Lone Ruin", "À récupérer sans tarder."));
            let many = crate::notify::gifts_note(&[gift("gp:2", "B", Shop::Gog, None), gift("gp:1", "A", Shop::Gog, None)]).unwrap();
            assert_eq!((many.title.as_str(), many.body.as_str(), many.key.as_str()), ("2 jeux offerts", "B, A.", "freeGames:gp:1,gp:2"));
            assert!(crate::notify::gifts_note(&[]).is_none());
        });
    }

    #[test]
    #[ignore]
    fn giveaways_this_pc() {
        let agent = crate::net::agent(Duration::from_secs(15));
        for (name, list) in [("Steam", fetch_steam(&agent, epic_free::now(), "FR")), ("GamerPower", fetch_gamerpower(&agent, epic_free::now()))] {
            match list {
                Ok(gifts) => {
                    println!("{name} : {} jeux offerts", gifts.len());
                    for g in gifts {
                        println!("- {} ({}) {} : {}", g.title, g.shop.label(), g.end.map(epic_free::until_text).unwrap_or_default(), g.page().unwrap_or_default());
                    }
                }
                Err(e) => println!("{name} : {e}"),
            }
        }
    }
}
