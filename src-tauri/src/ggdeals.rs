use crate::gog_online::vault::{self, GgDealsKey};
use crate::country::{self, Country};
use crate::{AppState, blocking, diagnostic, lock, wishlist};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const PRICES: &str = "https://api.gg.deals/v1/prices/by-steam-app-id/";
const SITE: &str = "https://gg.deals/";
const KEY_PAGE: &str = "https://gg.deals/api/";
const REGIONS: [&str; 18] = ["AU", "BE", "BR", "CA", "CH", "DE", "DK", "ES", "FI", "FR", "GB", "IE", "IT", "NL", "NO", "PL", "SE", "US"];
const PROBE_REGION: &str = "us";
const PROBE: u32 = 620;
const MAX_BODY: u64 = 2 * 1024 * 1024;
const BATCH: usize = 100;
const BATCH_GAP: Duration = Duration::from_secs(65);
const REFRESH_EVERY: u64 = 24 * 3600;
const RETRY_AFTER: u64 = 15 * 60;
const GAME: &str = "https://gg.deals/steam/app/";
const CACHE_VERSION: u32 = 2;

static KEY: Mutex<Option<GgDealsKey>> = Mutex::new(None);
static CACHE: Mutex<Option<Cache>> = Mutex::new(None);
static BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Failure {
    Refused,
    Limit,
    Status(u16),
    Network,
    Invalid,
}

impl Failure {
    fn message(self) -> String {
        match self {
            Failure::Refused => tr!("GG.deals a refusé la clé.", "GG.deals refused the key."),
            Failure::Limit => tr!("Limite de GG.deals atteinte. Nouvel essai plus tard.", "GG.deals limit reached. Ludex will try again later."),
            Failure::Status(code) => tr!("Réponse {} de GG.deals.", "Response {} from GG.deals.", code),
            Failure::Network => tr!("GG.deals ne répond pas.", "GG.deals isn't responding."),
            Failure::Invalid => tr!("Réponse illisible de GG.deals.", "Unreadable response from GG.deals."),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Quote {
    pub price: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lowest: Option<u32>,
}

impl Quote {
    fn read(prices: &Value, now: &str, lowest: &str) -> Option<Quote> {
        Some(Quote { price: cents(&prices[now])?, lowest: cents(&prices[lowest]) })
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Deal {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub official: Option<Quote>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub keyshops: Option<Quote>,
    pub currency: String,
    #[serde(skip_serializing_if = "String::is_empty", default)]
    url: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
struct Entry {
    checked: u64,
    deal: Option<Deal>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct Cache {
    version: u32,
    #[serde(default = "country::before_choice")]
    country: String,
    items: BTreeMap<u32, Entry>,
    #[serde(skip)]
    retry: u64,
    #[serde(skip)]
    path: PathBuf,
}

impl Cache {
    fn load(dir: &Path) -> Cache {
        let path = dir.join("ggdeals-cache.json");
        let mut cache: Cache = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        if cache.version != CACHE_VERSION {
            cache = Cache { version: CACHE_VERSION, ..Cache::default() };
        }
        for entry in cache.items.values_mut() {
            entry.deal = entry.deal.take().filter(|d| page_ok(&d.url) && currency_ok(&d.currency));
        }
        cache.path = path;
        cache
    }

    fn save(&self) {
        if self.path.as_os_str().is_empty() {
            return;
        }
        let tmp = self.path.with_extension("json.tmp");
        let written = serde_json::to_string(self).map_err(|e| e.to_string()).and_then(|text| std::fs::write(&tmp, text).and_then(|()| std::fs::rename(&tmp, &self.path)).map_err(|e| e.to_string()));
        if let Err(e) = written {
            log::warn!("Cache de GG.deals non enregistré : {e}");
        }
    }

    fn due(&self, wished: &[u32], now: u64) -> Vec<u32> {
        if now < self.retry {
            return Vec::new();
        }
        wished.iter().copied().filter(|id| self.items.get(id).is_none_or(|e| now.saturating_sub(e.checked) >= REFRESH_EVERY)).collect()
    }
}

impl Cache {
    fn settle(&mut self, country: Country) -> bool {
        if self.country == country.code {
            return false;
        }
        self.country = country.code.to_string();
        self.items.clear();
        true
    }

    fn tidy(&mut self, wished: &[u32], now: u64) {
        self.items.retain(|id, e| wished.contains(id) || now.saturating_sub(e.checked) < REFRESH_EVERY);
    }
}

fn with_cache<T: Default>(change: impl FnOnce(&mut Cache) -> T) -> T {
    CACHE.lock().unwrap_or_else(|e| e.into_inner()).as_mut().map(change).unwrap_or_default()
}

fn region_of(country: Country) -> Option<String> {
    if REGIONS.contains(&country.code) {
        return Some(country.code.to_ascii_lowercase());
    }
    let shared = match country.currency {
        "EUR" => "eu",
        "GBP" => "gb",
        "CHF" => "ch",
        _ => return None,
    };
    Some(shared.to_string())
}

pub fn covers(country: Country) -> bool {
    region_of(country).is_some()
}

pub fn settle() {
    with_cache(|c| {
        if c.settle(country::current()) {
            c.save();
        }
    });
}

fn page_ok(url: &str) -> bool {
    url.len() <= 300 && url.strip_prefix(SITE).is_some_and(|path| !path.is_empty() && !path.contains("..") && path.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'/' | b'.')))
}

fn currency_ok(code: &str) -> bool {
    code.len() == 3 && code.bytes().all(|b| b.is_ascii_uppercase())
}

fn cents(value: &Value) -> Option<u32> {
    let amount: f64 = value.as_str()?.trim().parse().ok()?;
    (0.0..1_000_000.0).contains(&amount).then(|| (amount * 100.0).round() as u32)
}

fn read_deal(game: &Value) -> Option<Deal> {
    let prices = &game["prices"];
    let deal = Deal {
        official: Quote::read(prices, "currentRetail", "historicalRetail"),
        keyshops: Quote::read(prices, "currentKeyshops", "historicalKeyshops"),
        currency: prices["currency"].as_str()?.to_string(),
        url: game["url"].as_str()?.to_string(),
    };
    let priced = deal.official.is_some() || deal.keyshops.is_some();
    (priced && page_ok(&deal.url) && currency_ok(&deal.currency)).then_some(deal)
}

fn parse(body: &str, asked: &[u32]) -> Result<BTreeMap<u32, Option<Deal>>, Failure> {
    let value: Value = serde_json::from_str(body).map_err(|_| Failure::Invalid)?;
    if value["success"] != true {
        return Err(Failure::Invalid);
    }
    Ok(asked.iter().map(|id| (*id, value["data"].get(id.to_string()).and_then(read_deal))).collect())
}

fn fetch_at(agent: &ureq::Agent, base: &str, key: &GgDealsKey, appids: &[u32], region: &str) -> Result<BTreeMap<u32, Option<Deal>>, Failure> {
    let ids: Vec<String> = appids.iter().map(u32::to_string).collect();
    let response = match agent.get(base).query("key", &key.0).query("ids", &ids.join(",")).query("region", region).call() {
        Ok(r) if r.status() == 200 => r,
        Ok(r) => return Err(Failure::Status(r.status())),
        Err(ureq::Error::Status(400 | 401 | 403, _)) => return Err(Failure::Refused),
        Err(ureq::Error::Status(429, _)) => return Err(Failure::Limit),
        Err(ureq::Error::Status(code, _)) => return Err(Failure::Status(code)),
        Err(ureq::Error::Transport(_)) => return Err(Failure::Network),
    };
    let mut body = String::new();
    response.into_reader().take(MAX_BODY).read_to_string(&mut body).map_err(|_| Failure::Network)?;
    parse(&body, appids)
}

fn fetch(key: &GgDealsKey, appids: &[u32], region: &str) -> Result<BTreeMap<u32, Option<Deal>>, Failure> {
    let result = fetch_at(&crate::net::agent(Duration::from_secs(15)), PRICES, key, appids, region);
    match &result {
        Ok(_) => diagnostic::ok(diagnostic::Service::GgDeals),
        Err(e) => diagnostic::failed(diagnostic::Service::GgDeals, e.message()),
    }
    result
}

pub fn init(data_dir: &Path) {
    match vault::load_ggdeals_key(&vault::path_in(data_dir)) {
        Ok(key) => *KEY.lock().unwrap_or_else(|e| e.into_inner()) = key,
        Err(e) => log::warn!("Clé GG.deals non lue : {e}"),
    }
    *CACHE.lock().unwrap_or_else(|e| e.into_inner()) = Some(Cache::load(data_dir));
    settle();
}

fn key() -> Option<GgDealsKey> {
    KEY.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

pub fn on() -> bool {
    key().is_some()
}

pub fn deal(appid: u32, keyshops: bool) -> Option<Deal> {
    with_cache(|c| c.items.get(&appid).and_then(|e| e.deal.clone())).and_then(|d| shown(d, keyshops))
}

fn shown(deal: Deal, keyshops: bool) -> Option<Deal> {
    let deal = Deal { url: String::new(), keyshops: deal.keyshops.filter(|_| keyshops), ..deal };
    (deal.official.is_some() || deal.keyshops.is_some()).then_some(deal)
}

pub fn compare(appids: &[u32]) {
    let Some(key) = key() else { return };
    let due = with_cache(|c| c.due(appids, wishlist::now()));
    if due.is_empty() {
        return;
    }
    if let Err(e) = keep(&key, &due[..due.len().min(BATCH)]) {
        log::warn!("Prix de GG.deals non lus pour la recherche : {}", e.message());
    }
}

fn keep(key: &GgDealsKey, appids: &[u32]) -> Result<(), Failure> {
    let country = country::current();
    let Some(region) = region_of(country) else { return Ok(()) };
    let deals = fetch(key, appids, &region);
    let now = wishlist::now();
    with_cache(|c| match &deals {
        Ok(_) if c.country != country.code => {}
        Ok(deals) => {
            c.items.extend(deals.iter().map(|(id, deal)| (*id, Entry { checked: now, deal: deal.clone() })));
            c.save();
        }
        Err(_) => c.retry = now + RETRY_AFTER,
    });
    deals.map(|_| ())
}

pub fn refresh(app: &AppHandle) {
    let wished: Vec<u32> = {
        let Some(state) = app.try_state::<AppState>() else { return };
        let Ok(data) = lock(&state.data) else { return };
        if !data.settings.watch_prices {
            return;
        }
        data.wishlist.iter().map(|w| w.appid).collect()
    };
    let Some(key) = key() else { return };
    let due = with_cache(|c| {
        c.tidy(&wished, wishlist::now());
        c.due(&wished, wishlist::now())
    });
    if due.is_empty() || BUSY.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        for (n, chunk) in due.chunks(BATCH).enumerate() {
            if n > 0 {
                std::thread::sleep(BATCH_GAP);
            }
            if !on() {
                break;
            }
            if let Err(e) = keep(&key, chunk) {
                log::warn!("Prix de GG.deals non relus : {}", e.message());
                break;
            }
        }
        BUSY.store(false, Ordering::SeqCst);
        wishlist::publish(&app);
    });
}

#[derive(Clone, Copy, Serialize)]
pub struct KeyView {
    saved: bool,
}

fn key_ok(raw: &str) -> Option<String> {
    let key = raw.trim();
    ((16..=128).contains(&key.len()) && key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')).then(|| key.to_string())
}

#[tauri::command]
pub fn ggdeals_key() -> KeyView {
    KeyView { saved: on() }
}

#[tauri::command]
pub async fn ggdeals_key_save(app: AppHandle, key: String) -> Result<KeyView, String> {
    crate::collections::check_input(&key)?;
    let key = key_ok(&key).map(GgDealsKey).ok_or_else(|| tr!("Clé invalide : copie-la en entier depuis GG.deals.", "Invalid key: copy all of it from GG.deals."))?;
    blocking(move || {
        fetch(&key, &[PROBE], &region_of(country::current()).unwrap_or_else(|| PROBE_REGION.to_string())).map_err(Failure::message)?;
        vault::save_ggdeals_key(&vault::path_in(&app.state::<AppState>().data_dir), Some(&key))?;
        *lock(&KEY)? = Some(key);
        with_cache(|c| c.retry = 0);
        refresh(&app);
        wishlist::publish(&app);
        Ok(KeyView { saved: true })
    })
    .await
}

#[tauri::command]
pub async fn ggdeals_key_remove(app: AppHandle) -> Result<KeyView, String> {
    blocking(move || {
        vault::save_ggdeals_key(&vault::path_in(&app.state::<AppState>().data_dir), None)?;
        *lock(&KEY)? = None;
        with_cache(|c| {
            c.items.clear();
            c.save();
        });
        wishlist::publish(&app);
        Ok(KeyView { saved: false })
    })
    .await
}

fn open(app: &AppHandle, url: String) -> Result<(), String> {
    app.opener().open_url(url, None::<&str>).map_err(|e| tr!("Impossible d'ouvrir GG.deals : {e}", "Couldn't open GG.deals: {e}"))
}

#[tauri::command]
pub fn ggdeals_key_page(app: AppHandle) -> Result<(), String> {
    open(&app, KEY_PAGE.to_string())
}

#[tauri::command]
pub fn open_ggdeals(app: AppHandle, appid: Option<u32>) -> Result<(), String> {
    let url = match appid {
        None => SITE.to_string(),
        Some(appid) if wishlist::known(&app, appid)? => with_cache(|c| c.items.get(&appid).and_then(|e| e.deal.as_ref()).map(|d| d.url.clone()))
            .filter(|url| page_ok(url))
            .unwrap_or_else(|| format!("{GAME}{appid}/")),
        Some(_) => return Err(tr!("Jeu inconnu : relance la recherche.", "Unknown game: search again.")),
    };
    open(&app, url)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;

    const BODY: &str = r#"{"success":true,"data":{
        "620":{"title":"Portal 2","url":"https://gg.deals/game/portal-2/","prices":{"currentRetail":"1.93","currentKeyshops":"0.99","historicalRetail":"0.97","historicalKeyshops":"0.50","currency":"EUR"}},
        "400":null,
        "10":{"title":"Piège","url":"https://evil.example/game/","prices":{"currentRetail":"1.00","historicalRetail":null,"currency":"EUR"}},
        "20":{"title":"Sans prix","url":"https://gg.deals/game/x/","prices":{"currentRetail":null,"historicalRetail":"1.00","currency":"EUR"}}}}"#;

    fn key() -> GgDealsKey {
        GgDealsKey("abcdefghij0123456789".into())
    }

    fn answer(status: u16, body: &'static str) -> (String, std::thread::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}/", listener.local_addr().unwrap());
        let handle = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut line = String::new();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            reader.read_line(&mut line).unwrap();
            let mut rest = String::new();
            while reader.read_line(&mut rest).unwrap() > 2 {
                rest.clear();
            }
            write!(stream, "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
            line
        });
        (base, handle)
    }

    #[test]
    fn official_shops_and_key_resellers_stay_apart() {
        let deals = parse(BODY, &[620, 400, 10, 20, 99]).unwrap();
        let portal = deals[&620].as_ref().unwrap();
        assert_eq!(portal.official, Some(Quote { price: 193, lowest: Some(97) }));
        assert_eq!(portal.keyshops, Some(Quote { price: 99, lowest: Some(50) }));
        assert_eq!(portal.currency, "EUR");
        let official = shown(portal.clone(), false).unwrap();
        assert_eq!((official.keyshops, official.official.is_some(), official.url.as_str()), (None, true, ""), "revendeurs coupés");
        let resold = Deal { official: None, ..portal.clone() };
        assert!(shown(resold.clone(), true).is_some() && shown(resold, false).is_none());
        assert!(deals[&400].is_none() && deals[&10].is_none() && deals[&20].is_none() && deals[&99].is_none());
        assert_eq!(parse(r#"{"success":false}"#, &[1]), Err(Failure::Invalid));
        assert_eq!(parse("<html>", &[1]), Err(Failure::Invalid));
    }

    #[test]
    fn asks_with_the_key_and_reads_refusals() {
        let agent = || ureq::AgentBuilder::new().redirects(0).build();
        let (base, asked) = answer(200, BODY);
        assert_eq!(fetch_at(&agent(), &base, &key(), &[620, 400], "fr").unwrap().len(), 2);
        assert!(asked.join().unwrap().starts_with("GET /?key=abcdefghij0123456789&ids=620%2C400&region=fr "));
        for (status, failure) in [(401, Failure::Refused), (400, Failure::Refused), (429, Failure::Limit), (500, Failure::Status(500)), (302, Failure::Status(302))] {
            let (base, _asked) = answer(status, "{}");
            assert_eq!(fetch_at(&agent(), &base, &key(), &[620], "fr"), Err(failure));
        }
        let gone = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
        let error = fetch_at(&agent(), &format!("http://{gone}/"), &key(), &[620], "fr").unwrap_err();
        assert!(!error.message().contains("abcdefghij"), "la clé ne sort jamais dans une erreur");
        assert!(!format!("{:?}", key()).contains("abcdefghij"));
    }

    #[test]
    fn page_stays_on_the_site() {
        for bad in ["https://gg.deals/", "https://gg.deals/../x", "https://gg.deals/game/x?ref=1", "https://gg.deals.evil.example/a", "http://gg.deals/game/x/"] {
            assert!(!page_ok(bad), "{bad}");
        }
    }

    #[test]
    fn region_follows_the_country_or_stays_unknown() {
        let region = |code: &str| region_of(country::find(code).unwrap());
        for (code, expected) in [("FR", "fr"), ("BR", "br"), ("PT", "eu"), ("LI", "ch"), ("JE", "gb"), ("US", "us")] {
            assert_eq!(region(code).as_deref(), Some(expected), "{code}");
        }
        assert!(region("JP").is_none() && region("AR").is_none(), "pas de prix d'un autre pays");
    }

    #[test]
    fn prices_of_another_country_are_dropped() {
        let mut cache: Cache = serde_json::from_str(r#"{"version":2,"items":{"1":{"checked":5,"deal":null}}}"#).unwrap();
        assert!(!cache.settle(country::find("FR").unwrap()) && cache.items.len() == 1, "cache d'avant ce réglage");
        assert!(cache.settle(country::find("DE").unwrap()) && cache.items.is_empty());
    }

    #[test]
    fn each_price_once_a_day() {
        let mut cache = Cache::default();
        cache.items.insert(1, Entry { checked: 1_000_000, deal: None });
        assert_eq!(cache.due(&[1, 2], 1_000_100), [2]);
        assert_eq!(cache.due(&[1, 2], 1_000_000 + REFRESH_EVERY), [1, 2]);
        cache.items.insert(3, Entry { checked: 1_000_000 + REFRESH_EVERY, deal: None });
        cache.tidy(&[], 1_000_000 + REFRESH_EVERY);
        assert_eq!(cache.items.keys().copied().collect::<Vec<_>>(), [3], "un prix cherché reste un jour, un souhait retiré s'efface");
        cache.items.insert(1, Entry { checked: 1_000_000, deal: None });
        cache.retry = 1_000_500;
        assert!(cache.due(&[1, 2], 1_000_100).is_empty());
    }

    #[test]
    fn keys_are_checked() {
        assert_eq!(key_ok("  abcdefghij0123456789 ").as_deref(), Some("abcdefghij0123456789"));
        assert!(key_ok("court").is_none() && key_ok("abcdefghij 0123456789").is_none() && key_ok("abcdefghij0123456789&x=1").is_none());
    }

    #[test]
    #[ignore]
    fn ggdeals_this_pc() {
        let Some(key) = std::env::var("LUDEX_GGDEALS_KEY").ok().and_then(|k| key_ok(&k)).map(GgDealsKey) else {
            println!("Pas de clé : LUDEX_GGDEALS_KEY absente");
            return;
        };
        println!("{:?}", fetch(&key, &[620, 1_145_360, 999_999_999], "fr").map_err(Failure::message));
    }
}
