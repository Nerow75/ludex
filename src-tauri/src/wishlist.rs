//! Liste de souhaits locale, sans compte Steam : des jeux de la boutique Steam que l'utilisateur
//! veut suivre, avec leur prix et une alerte quand une promo commence.
//!
//! - Liste gardée dans `user-data.json` (`wishlist` : appid, titre, date d'ajout, prix vu à
//!   l'ajout), donc dans l'export des données.
//! - Ajout : le front envoie un texte de recherche borné, Ludex interroge l'API Web de Steam
//!   (`IStoreQueryService/SearchSuggestions`, sans clé) et garde les résultats ; le front renvoie ensuite
//!   un appid choisi parmi eux (jamais un titre ni une adresse).
//! - Prix : `IStoreBrowseService/GetItems` de la même API, par lots, dans le pays de `country.rs` : prix en centimes,
//!   remise, fin de la promo, jeu offert à garder (`is_free_to_keep`, prix nul). Sans offre d'achat :
//!   gratuit ou pas encore en vente ; `success` différent de 1 ou jeu invisible : retiré.
//! - Cache `wishlist-cache.json` (dossier de données) : dernier prix, plus bas vu, promo déjà
//!   signalée ; relu en fond au plus une fois par jour, ou quand une promo connue a pris fin
//!   (`sweep_due`).
//! - Promo nouvelle : remise qui apparaît, ou prix encore plus bas qu'à la dernière alerte. Une
//!   promo déjà là à l'ajout n'est jamais signalée (l'utilisateur la voit).
//!
//! Images : CDN de Steam, adresse reconstruite depuis l'appid et le nom de fichier vérifié que
//! donne l'API ; aucune adresse venue du réseau n'est gardée.

use crate::country::{self, Country};
use crate::library::Game;
use crate::{AppState, diagnostic, lock};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_opener::OpenerExt;
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Duration;

const SEARCH: &str = "https://api.steampowered.com/IStoreQueryService/SearchSuggestions/v1/";
const ITEMS: &str = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/";
const IMAGES: &str = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps";

/// Jeux suivis au plus.
pub const MAX_WISHES: usize = 500;
/// Recherche tapée par l'utilisateur, en caractères.
pub const MAX_QUERY: usize = 100;
/// Résultats de recherche montrés.
const MAX_RESULTS: usize = 10;
const MAX_TITLE: usize = 120;
/// Réponse lue au plus (une recherche fait ~4 Ko, un lot de prix ~5 Ko).
const MAX_BODY: u64 = 2 * 1024 * 1024;
/// Appids par requête de prix, et pause entre deux lots.
pub const BATCH: usize = 25;
pub const BATCH_GAP: Duration = Duration::from_millis(1500);
/// Prix relus au plus une fois par jour.
const SWEEP_EVERY: u64 = 24 * 3600;
const AFTER_SALE: u64 = 30 * 60;
const WANTED_TYPES: [u64; 4] = [0, 2, 4, 6];
/// Jeux retirés gardés en mémoire pour « Annuler ».
const KEEP_REMOVED: usize = 20;
/// À augmenter si le contenu du cache change : tout est relu.
const CACHE_VERSION: u32 = 2;

pub fn now() -> u64 {
    crate::notify::now()
}

pub fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().timeout(Duration::from_secs(10)).redirects(0).user_agent("Ludex (lanceur de jeux)").build()
}

/// Prix en centimes, dans une monnaie (code ISO de trois lettres).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Price {
    pub currency: String,
    /// Prix sans remise.
    pub initial: u32,
    /// Prix payé aujourd'hui.
    #[serde(rename = "final")]
    pub now: u32,
    /// Remise en %, 0 sans promo, 100 pour un jeu offert.
    pub discount: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until: Option<u64>,
}

impl Price {
    /// Prix relu d'un fichier ou du réseau : monnaie en trois majuscules, remise entre 0 et 100,
    /// prix payé jamais au-dessus du prix d'origine.
    fn checked(currency: &str, initial: u64, now: u64, discount: Option<u64>) -> Option<Price> {
        let currency = currency.trim();
        if currency.len() != 3 || !currency.bytes().all(|b| b.is_ascii_uppercase()) {
            return None;
        }
        let initial = u32::try_from(initial).ok()?;
        let now = u32::try_from(now).ok()?;
        if now > initial || initial == 0 {
            return None;
        }
        let discount = match discount {
            Some(d) if d < 100 => d as u8,
            Some(100) if now == 0 => 100,
            Some(_) => return None,
            None if now == 0 => 100,
            None => (((initial - now) as u64 * 100 + initial as u64 / 2) / initial as u64).min(99) as u8,
        };
        Some(Price { currency: currency.to_string(), initial, now, discount, until: None })
    }

    pub(crate) fn read(item: &serde_json::Value, currency: &str) -> Option<Price> {
        let option = item.get("best_purchase_option")?;
        let cents = |key: &str| {
            let value = option.get(key)?;
            value.as_u64().or_else(|| value.as_str()?.parse().ok())
        };
        let now = cents("final_price_in_cents")?;
        let price = Price::checked(currency, cents("original_price_in_cents").unwrap_or(now), now, Some(cents("discount_pct").unwrap_or(0)))?;
        let sale_end = option.pointer("/active_discounts/0/discount_end_date").and_then(|d| d.as_u64());
        let until = cents("free_to_keep_ends").or(sale_end).filter(|&d| d > 0 && price.on_sale());
        Some(Price { until, ..price })
    }

    pub(crate) fn at(&self, now: u64) -> Price {
        if self.until.is_some_and(|end| end <= now) {
            return Price { currency: self.currency.clone(), initial: self.initial, now: self.initial, discount: 0, until: None };
        }
        self.clone()
    }

    pub fn on_sale(&self) -> bool {
        self.discount > 0 && self.now < self.initial
    }
}

/// Jeu suivi, tel que gardé dans `user-data.json`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Wish {
    pub appid: u32,
    pub title: String,
    /// Date d'ajout, secondes Unix.
    pub added: u64,
    /// Prix vu au moment de l'ajout (`None` : gratuit ou sans prix).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub price: Option<Price>,
}

/// Titre d'un jeu de la boutique, sur une ligne, `MAX_TITLE` caractères au plus.
fn clean_title(raw: &str) -> Option<String> {
    crate::library::manual::clean_text(raw, MAX_TITLE)
}

/// Liste relue (fichier modifié à la main, archive importée) : appids non nuls et sans doublon,
/// titres renettoyés, prix revérifiés, `MAX_WISHES` au plus.
pub fn clean(list: Vec<Wish>) -> Vec<Wish> {
    let mut out: Vec<Wish> = Vec::new();
    for w in list {
        if w.appid == 0 || out.iter().any(|k| k.appid == w.appid) || out.len() >= MAX_WISHES {
            continue;
        }
        let Some(title) = clean_title(&w.title) else { continue };
        let price = w.price.and_then(|p| Price::checked(&p.currency, p.initial.into(), p.now.into(), Some(p.discount.into())));
        out.push(Wish { appid: w.appid, title, added: w.added, price });
    }
    out
}

/// Relecture de `wishlist` dans `user-data.json` : une entrée illisible est ignorée sans perdre le
/// reste du fichier.
pub fn read_list<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<Wish>, D::Error> {
    let raw = Vec::<serde_json::Value>::deserialize(d)?;
    Ok(clean(raw.into_iter().filter_map(|v| serde_json::from_value(v).ok()).collect()))
}

/// Fusion d'un import : ce PC garde ses entrées, celles de l'archive dont l'appid manque sont ajoutées.
pub fn merge(mine: &mut Vec<Wish>, theirs: Vec<Wish>) {
    for w in theirs {
        if mine.len() >= MAX_WISHES {
            break;
        }
        if !mine.iter().any(|k| k.appid == w.appid) {
            mine.push(w);
        }
    }
}

/// Adresse de l'image d'un jeu de la boutique, reconstruite depuis son appid.
pub fn image_url(appid: u32) -> String {
    format!("{IMAGES}/{appid}/header.jpg")
}

pub fn picture_url(appid: u32, file: Option<&str>) -> String {
    file.filter(|f| crate::art::safe_asset(f)).map_or_else(|| image_url(appid), |file| format!("{IMAGES}/{appid}/{file}"))
}

/// Texte de recherche : `MAX_QUERY` caractères, sur une ligne. Erreur : rien à chercher.
pub fn clean_query(raw: &str) -> Result<String, String> {
    crate::collections::check_input(raw)?;
    crate::library::manual::clean_text(raw, MAX_QUERY).ok_or_else(|| tr!("Tape le titre d'un jeu à chercher.", "Type the title of a game to search for."))
}

// ------------------------------------------------------------------------------------------------
// Recherche

/// Jeu trouvé par la recherche de la boutique.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Hit {
    pub appid: u32,
    pub title: String,
    pub price: Option<Price>,
    pub image: Option<String>,
}

/// Réponse de la boutique illisible (forme inattendue).
fn unreadable() -> String {
    tr!("Réponse illisible de la boutique Steam.", "Unreadable response from the Steam store.")
}

fn context(country: Country) -> serde_json::Value {
    serde_json::json!({ "language": crate::i18n::steam_language(), "country_code": country.code, "steam_realm": 1 })
}

fn response(body: &str) -> Result<serde_json::Value, String> {
    let mut value: serde_json::Value = serde_json::from_str(body).map_err(|_| unreadable())?;
    value.get_mut("response").filter(|r| r.is_object()).map(serde_json::Value::take).ok_or_else(unreadable)
}

fn items(response: &serde_json::Value) -> impl Iterator<Item = (u32, &serde_json::Value)> {
    response.get("store_items").and_then(|i| i.as_array()).into_iter().flatten().filter_map(|item| {
        let appid = item.get("id")?.as_u64().and_then(|id| u32::try_from(id).ok()).filter(|&id| id > 0)?;
        Some((appid, item))
    })
}

fn shown(item: &serde_json::Value) -> bool {
    item.get("success").and_then(|s| s.as_u64()) == Some(1) && item.get("visible").and_then(|v| v.as_bool()) == Some(true)
}

/// Résultats de la recherche : jeux et contenus additionnels, titre nettoyé, prix vérifié.
pub fn parse_search(body: &str, currency: &str) -> Result<Vec<Hit>, String> {
    let response = response(body)?;
    let mut hits: Vec<Hit> = Vec::new();
    for (appid, item) in items(&response) {
        if !shown(item) || !WANTED_TYPES.contains(&item.get("type").and_then(|t| t.as_u64()).unwrap_or(0)) || hits.iter().any(|h| h.appid == appid) {
            continue;
        }
        let Some(title) = item.get("name").and_then(|n| n.as_str()).and_then(clean_title) else { continue };
        hits.push(Hit { appid, title, price: Price::read(item, currency), image: crate::art::asset(item, "header") });
        if hits.len() >= MAX_RESULTS {
            break;
        }
    }
    Ok(hits)
}

fn get(request: ureq::Request) -> Result<String, String> {
    let response = request.call().map_err(|e| e.to_string())?;
    if response.status() != 200 {
        return Err(tr!("Réponse {} de la boutique Steam.", "Response {} from the Steam store.", response.status()));
    }
    let mut body = String::new();
    response.into_reader().take(MAX_BODY).read_to_string(&mut body).map_err(|e| e.to_string())?;
    Ok(body)
}

/// Cherche un titre dans la boutique Steam (aucun compte).
pub fn search(agent: &ureq::Agent, query: &str) -> Result<Vec<Hit>, String> {
    let country = country::current();
    let input = serde_json::json!({
        "query_name": "",
        "search_term": query,
        "max_results": MAX_RESULTS * 2,
        "use_spellcheck": true,
        "context": context(country),
        "data_request": { "include_basic_info": false, "include_assets": true },
    });
    parse_search(&get(agent.get(SEARCH).query("input_json", &input.to_string()))?, country.currency)
}

// ------------------------------------------------------------------------------------------------
// Prix

/// Ce que la boutique dit d'un jeu.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Offer {
    /// En vente, avec son prix.
    Price { price: Price },
    /// Gratuit, ou pas encore en vente (aucun prix).
    NoPrice,
    /// Retiré de la vente, ou pas vendu dans le pays choisi.
    Unavailable,
}

/// Réponse de `GetItems` pour un lot : seuls les appids demandés sont gardés. Un appid absent de la
/// réponse, ou au prix incohérent, n'y est pas (rien de connu).
pub fn parse_prices(body: &str, asked: &[u32], currency: &str) -> Result<BTreeMap<u32, Offer>, String> {
    let response = response(body)?;
    let mut out = BTreeMap::new();
    for (appid, item) in items(&response).filter(|(appid, _)| asked.contains(appid)) {
        let offer = if !shown(item) {
            Offer::Unavailable
        } else if item.get("best_purchase_option").is_none() {
            Offer::NoPrice
        } else {
            let Some(price) = Price::read(item, currency) else { continue };
            Offer::Price { price }
        };
        out.insert(appid, offer);
    }
    Ok(out)
}

type Priced = (BTreeMap<u32, Offer>, BTreeMap<u32, String>);

/// Prix d'un lot d'appids (`BATCH` au plus).
pub fn fetch_prices(agent: &ureq::Agent, appids: &[u32], country: Country) -> Result<Priced, String> {
    let ids: Vec<serde_json::Value> = appids.iter().map(|id| serde_json::json!({ "appid": id })).collect();
    let input = serde_json::json!({ "ids": ids, "context": context(country), "data_request": { "include_basic_info": false, "include_assets": true } });
    let body = get(agent.get(ITEMS).query("input_json", &input.to_string()))?;
    Ok((parse_prices(&body, appids, country.currency)?, parse_images(&body, appids)?))
}

fn parse_images(body: &str, asked: &[u32]) -> Result<BTreeMap<u32, String>, String> {
    let response = response(body)?;
    Ok(items(&response).filter(|(appid, _)| asked.contains(appid)).filter_map(|(appid, item)| Some((appid, crate::art::asset(item, "header")?))).collect())
}

// ------------------------------------------------------------------------------------------------
// Cache

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    /// Date du dernier prix connu.
    checked: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    offer: Option<Offer>,
    /// Plus bas prix vu par Ludex (même monnaie que le prix actuel).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    lowest: Option<Price>,
    /// Prix payé de la dernière promo signalée (ou déjà là à l'ajout) ; `None` hors promo.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    alerted: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none", deserialize_with = "crate::store::or_default")]
    image: Option<String>,
}

/// Promo à signaler.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sale {
    pub appid: u32,
    pub title: String,
    pub price: Price,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WishCache {
    #[serde(default)]
    version: u32,
    #[serde(default = "country::before_choice")]
    country: String,
    #[serde(default)]
    unsettled: bool,
    /// Dernière relecture complète des prix (secondes Unix).
    #[serde(default)]
    last_sweep: u64,
    #[serde(default)]
    items: BTreeMap<u32, Entry>,
    #[serde(skip)]
    path: PathBuf,
}

impl WishCache {
    pub fn load(dir: &Path) -> WishCache {
        let path = dir.join("wishlist-cache.json");
        let mut cache: WishCache = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        if cache.version != CACHE_VERSION {
            cache = WishCache { version: CACHE_VERSION, ..WishCache::default() };
        }
        cache.path = path;
        cache
    }

    /// Écrit dans un fichier temporaire puis le renomme.
    pub fn save(&self) -> Result<(), String> {
        if self.path.as_os_str().is_empty() {
            return Ok(());
        }
        let text = serde_json::to_string(self).map_err(|e| e.to_string())?;
        let tmp = self.path.with_extension("json.tmp");
        std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
        std::fs::rename(&tmp, &self.path).map_err(|e| e.to_string())
    }

    /// Les prix n'ont pas été relus depuis un jour, ou une promo a pris fin depuis.
    pub fn sweep_due(&self, now: u64) -> bool {
        let age = now.saturating_sub(self.last_sweep);
        let ended = || {
            self.items.values().any(|e| match &e.offer {
                Some(Offer::Price { price }) => price.until.is_some_and(|end| end > self.last_sweep && end <= now),
                _ => false,
            })
        };
        age >= SWEEP_EVERY || (age >= AFTER_SALE && ended())
    }

    pub fn swept(&mut self, now: u64) {
        self.last_sweep = now;
        self.unsettled = false;
    }

    /// Autre pays : les prix connus ne valent plus rien, et la première relecture ne signale aucune promo.
    fn settle(&mut self, country: Country) -> bool {
        if self.country == country.code {
            return false;
        }
        self.country = country.code.to_string();
        self.last_sweep = 0;
        self.unsettled = !self.items.is_empty();
        for entry in self.items.values_mut() {
            *entry = Entry { image: entry.image.take(), ..Entry::default() };
        }
        true
    }

    pub fn last_sweep(&self) -> Option<u64> {
        (self.last_sweep > 0).then_some(self.last_sweep)
    }

    /// Note le prix d'un jeu ; renvoie la promo si elle est nouvelle et `alert` est vrai (relecture
    /// de fond). À l'ajout (`alert` faux), une promo en cours est notée comme déjà vue.
    pub fn record(&mut self, appid: u32, offer: Offer, at: u64, alert: bool) -> Option<Price> {
        let entry = self.items.entry(appid).or_default();
        entry.checked = at;
        let mut fresh = None;
        match &offer {
            Offer::Price { price } => {
                let lower = entry.lowest.as_ref().is_none_or(|l| l.currency != price.currency || price.now < l.now);
                if lower {
                    entry.lowest = Some(price.clone());
                }
                if price.on_sale() {
                    if entry.alerted.is_none_or(|a| price.now < a) {
                        entry.alerted = Some(price.now);
                        if alert {
                            fresh = Some(price.clone());
                        }
                    }
                } else {
                    entry.alerted = None;
                }
            }
            Offer::NoPrice | Offer::Unavailable => entry.alerted = None,
        }
        entry.offer = Some(offer);
        fresh
    }

    pub fn picture(&mut self, appid: u32, image: Option<String>) {
        if image.is_some() {
            self.items.entry(appid).or_default().image = image;
        }
    }

    /// Oublie les jeux qui ne sont plus dans la liste.
    pub fn retain(&mut self, list: &[Wish]) {
        self.items.retain(|appid, _| list.iter().any(|w| w.appid == *appid));
    }
}

// ------------------------------------------------------------------------------------------------
// Vue pour le front

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WishView {
    pub appid: u32,
    pub title: String,
    pub added: u64,
    /// Prix vu à l'ajout.
    pub added_price: Option<Price>,
    /// Dernier prix connu (`None` : inconnu, gratuit ou indisponible, voir `offer`).
    pub price: Option<Price>,
    /// `price`, `noPrice`, `unavailable`, ou `unknown` (jamais relu).
    pub offer: &'static str,
    /// Plus bas prix vu, s'il est plus bas que le prix actuel.
    pub lowest: Option<Price>,
    pub checked: Option<u64>,
    pub image_url: String,
    /// Id du jeu dans la bibliothèque : « Déjà à toi ».
    pub owned: Option<String>,
    pub deal: Option<crate::ggdeals::Deal>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Wishlist {
    pub items: Vec<WishView>,
    /// Dernière relecture complète des prix.
    pub checked: Option<u64>,
    pub watching: bool,
    pub compared: bool,
}

/// Jeu de la bibliothèque qui est cet appid Steam.
pub fn owned(games: &[Game], appid: u32) -> Option<String> {
    games.iter().find(|g| g.steam_appid == Some(appid) || g.id == format!("steam:{appid}")).map(|g| g.id.clone())
}

/// Liste affichée : promos d'abord (plus grosse remise), puis les plus récemment ajoutés.
pub fn view(list: &[Wish], cache: &WishCache, games: &[Game]) -> Wishlist {
    let at = now();
    let mut items: Vec<WishView> = list
        .iter()
        .map(|w| {
            let entry = cache.items.get(&w.appid);
            let (price, offer) = match entry.and_then(|e| e.offer.as_ref()) {
                Some(Offer::Price { price }) => (Some(price.at(at)), "price"),
                Some(Offer::NoPrice) => (None, "noPrice"),
                Some(Offer::Unavailable) => (None, "unavailable"),
                None => (None, "unknown"),
            };
            let lowest = entry
                .and_then(|e| e.lowest.clone())
                .filter(|l| price.as_ref().is_some_and(|p| p.currency == l.currency && l.now < p.now));
            WishView {
                appid: w.appid,
                title: w.title.clone(),
                added: w.added,
                added_price: w.price.clone(),
                price,
                offer,
                lowest,
                checked: entry.map(|e| e.checked).filter(|&c| c > 0),
                image_url: picture_url(w.appid, entry.and_then(|e| e.image.as_deref())),
                owned: owned(games, w.appid),
                deal: None,
            }
        })
        .collect();
    items.sort_by(|a, b| {
        let discount = |v: &WishView| v.price.as_ref().map_or(0, |p| if p.on_sale() { p.discount } else { 0 });
        discount(b).cmp(&discount(a)).then(b.added.cmp(&a.added)).then(a.title.cmp(&b.title))
    });
    Wishlist { items, checked: cache.last_sweep(), watching: true, compared: false }
}

/// Résultat de recherche envoyé au front.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HitView {
    pub appid: u32,
    pub title: String,
    pub price: Option<Price>,
    pub image_url: String,
    pub owned: Option<String>,
    /// Déjà dans la liste.
    pub wished: bool,
}

pub fn hit_views(hits: &[Hit], list: &[Wish], games: &[Game]) -> Vec<HitView> {
    hits.iter()
        .map(|h| HitView {
            appid: h.appid,
            title: h.title.clone(),
            price: h.price.clone(),
            image_url: picture_url(h.appid, h.image.as_deref()),
            owned: owned(games, h.appid),
            wished: list.iter().any(|w| w.appid == h.appid),
        })
        .collect()
}

/// Ajout et retrait, sous le verrou de l'état : résultats de la dernière recherche et jeux retirés
/// récemment (pour « Annuler »), les seules sources d'un appid ajouté.
#[derive(Debug, Default)]
pub struct Picks {
    hits: Vec<Hit>,
    offers: Vec<Hit>,
    removed: Vec<Wish>,
}

impl Picks {
    pub fn set_hits(&mut self, hits: Vec<Hit>) {
        self.hits = hits;
    }

    /// Appid connu de la dernière recherche ou de la liste : sa page peut s'ouvrir.
    pub fn knows(&self, appid: u32) -> bool {
        self.hits.iter().chain(&self.offers).any(|h| h.appid == appid)
    }

    fn image(&self, appid: u32) -> Option<String> {
        self.hits.iter().chain(&self.offers).find(|h| h.appid == appid)?.image.clone()
    }

    /// Ajoute un jeu de la dernière recherche, ou remet un jeu retiré (même date d'ajout). Renvoie
    /// le prix de la recherche à noter dans le cache (`None` : jeu remis ou sans prix).
    pub fn add(&mut self, list: &mut Vec<Wish>, appid: u32, at: u64) -> Result<Option<Offer>, String> {
        if list.iter().any(|w| w.appid == appid) {
            return Ok(None);
        }
        if list.len() >= MAX_WISHES {
            return Err(tr!("Ta liste de souhaits compte déjà {MAX_WISHES} jeux.", "Your wishlist already has {MAX_WISHES} games."));
        }
        if let Some(i) = self.removed.iter().position(|w| w.appid == appid) {
            list.push(self.removed.remove(i));
            return Ok(None);
        }
        let hit = self.hits.iter().chain(&self.offers).find(|h| h.appid == appid).ok_or_else(|| tr!("Jeu introuvable : relance la recherche.", "Game not found: search again."))?;
        list.push(Wish { appid, title: hit.title.clone(), added: at, price: hit.price.clone() });
        Ok(Some(match &hit.price {
            Some(price) => Offer::Price { price: price.clone() },
            None => Offer::NoPrice,
        }))
    }

    /// Retire un jeu de la liste ; il reste en mémoire pour « Annuler ».
    pub fn remove(&mut self, list: &mut Vec<Wish>, appid: u32) -> bool {
        let Some(i) = list.iter().position(|w| w.appid == appid) else { return false };
        let wish = list.remove(i);
        self.removed.retain(|w| w.appid != appid);
        self.removed.push(wish);
        if self.removed.len() > KEEP_REMOVED {
            self.removed.remove(0);
        }
        true
    }
}

// ------------------------------------------------------------------------------------------------
// Commandes et relecture de fond

/// Événement `wishlist-changed` : liste à jour après une relecture des prix.
const CHANGED_EVENT: &str = "wishlist-changed";
/// Événement `wishlist-sale` : promos nouvelles, toast de l'appli quand aucune notification Windows
/// n'est partie.
const SALE_EVENT: &str = "wishlist-sale";

/// État de la liste de souhaits dans `AppState`.
#[derive(Default)]
pub struct State {
    cache: Mutex<WishCache>,
    picks: Mutex<Picks>,
    /// Une relecture des prix tourne.
    busy: AtomicBool,
    /// Promos à signaler quand la fenêtre principale sera de nouveau visible.
    pending: Mutex<Vec<Sale>>,
}

impl State {
    pub fn load(dir: &Path) -> State {
        let state = State { cache: Mutex::new(WishCache::load(dir)), ..State::default() };
        state.settle();
        state
    }

    pub fn settle(&self) {
        if let Ok(mut cache) = lock(&self.cache) {
            if !cache.settle(country::current()) {
                return;
            }
            if let Err(e) = cache.save() {
                log::warn!("Cache de la liste de souhaits non enregistré : {e}");
            }
        }
        if let Ok(mut picks) = lock(&self.picks) {
            picks.hits.clear();
            picks.offers.clear();
        }
        if let Ok(mut pending) = lock(&self.pending) {
            pending.clear();
        }
    }

    pub fn offer(&self, offers: Vec<Hit>) -> Result<(), String> {
        lock(&self.picks)?.offers = offers;
        Ok(())
    }

    pub fn offers(&self, appid: u32) -> Result<bool, String> {
        Ok(lock(&self.picks)?.offers.iter().any(|h| h.appid == appid))
    }
}

/// Liste affichée (liste, cache, bibliothèque ; verrous pris l'un après l'autre).
fn current(state: &AppState) -> Result<Wishlist, String> {
    let (list, watching, keyshops) = {
        let data = lock(&state.data)?;
        (data.wishlist.clone(), data.settings.watch_prices, data.settings.show_keyshops)
    };
    let cache = lock(&state.wishlist.cache)?;
    let games = lock(&state.games)?;
    let mut view = view(&list, &cache, &games);
    view.watching = watching;
    view.compared = watching && crate::ggdeals::on();
    if view.compared {
        for item in &mut view.items {
            item.deal = crate::ggdeals::deal(item.appid, keyshops);
        }
    }
    Ok(view)
}

pub fn publish(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>()
        && let Ok(view) = current(&state)
    {
        let _ = app.emit_to(crate::MAIN_WINDOW, CHANGED_EVENT, view);
    }
}

/// Remplace la liste et l'enregistre ; rien de changé en mémoire si l'écriture échoue.
fn store_list(state: &AppState, change: impl FnOnce(&mut Vec<Wish>, &mut Picks) -> Result<Option<Offer>, String>) -> Result<Option<Offer>, String> {
    let mut data = lock(&state.data)?;
    let mut list = data.wishlist.clone();
    let offer = change(&mut list, &mut *lock(&state.wishlist.picks)?)?;
    if list != data.wishlist {
        let before = std::mem::replace(&mut data.wishlist, list);
        if let Err(e) = data.save(&state.data_path) {
            data.wishlist = before;
            return Err(e);
        }
    }
    Ok(offer)
}

/// Liste de souhaits, sans requête.
#[tauri::command]
pub fn wishlist(state: tauri::State<'_, AppState>) -> Result<Wishlist, String> {
    current(&state)
}

/// Cherche un titre dans la boutique Steam ; les résultats sont gardés côté Rust, seule source
/// des ajouts.
#[tauri::command]
pub async fn wishlist_search(app: AppHandle, text: String) -> Result<Vec<HitView>, String> {
    let query = clean_query(&text)?;
    crate::blocking(move || {
        let state = app.state::<AppState>();
        let hits = match search(&agent(), &query) {
            Ok(hits) => {
                diagnostic::ok(diagnostic::Service::Wishlist);
                hits
            }
            Err(e) => {
                diagnostic::failed(diagnostic::Service::Wishlist, &e);
                return Err(tr!("La boutique Steam ne répond pas. Réessaie dans un moment.", "The Steam store isn't responding. Try again in a moment."));
            }
        };
        let list = lock(&state.data)?.wishlist.clone();
        let views = hit_views(&hits, &list, &lock(&state.games)?);
        lock(&state.wishlist.picks)?.set_hits(hits);
        Ok(views)
    })
    .await
}

/// Ajoute un jeu de la dernière recherche (ou remet un jeu retiré : « Annuler »).
#[tauri::command]
pub fn wishlist_add(app: AppHandle, state: tauri::State<'_, AppState>, appid: u32) -> Result<Wishlist, String> {
    let image = lock(&state.wishlist.picks)?.image(appid);
    let offer = store_list(&state, |list, picks| picks.add(list, appid, now()))?;
    // Prix de la recherche noté tout de suite ; une promo déjà là n'est jamais signalée.
    if let Some(offer) = offer {
        let mut cache = lock(&state.wishlist.cache)?;
        cache.record(appid, offer, now(), false);
        cache.picture(appid, image);
        if let Err(e) = cache.save() {
            log::warn!("Cache de la liste de souhaits non enregistré : {e}");
        }
    }
    crate::ggdeals::refresh(&app);
    current(&state)
}

/// Retire un jeu de la liste (gardé en mémoire pour « Annuler »).
#[tauri::command]
pub fn wishlist_remove(state: tauri::State<'_, AppState>, appid: u32) -> Result<Wishlist, String> {
    store_list(&state, |list, picks| {
        picks.remove(list, appid);
        Ok(None)
    })?;
    current(&state)
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Compared {
    appid: u32,
    deal: crate::ggdeals::Deal,
}

#[tauri::command]
pub async fn wishlist_compare(app: AppHandle) -> Result<Vec<Compared>, String> {
    crate::blocking(move || {
        let state = app.state::<AppState>();
        let (watching, keyshops) = {
            let data = lock(&state.data)?;
            (data.settings.watch_prices, data.settings.show_keyshops)
        };
        if !watching || !crate::ggdeals::on() {
            return Ok(Vec::new());
        }
        let appids: Vec<u32> = lock(&state.wishlist.picks)?.hits.iter().map(|h| h.appid).collect();
        crate::ggdeals::compare(&appids);
        Ok(appids.into_iter().filter_map(|appid| Some(Compared { appid, deal: crate::ggdeals::deal(appid, keyshops)? })).collect())
    })
    .await
}

fn known_in(state: &AppState, appid: u32) -> Result<bool, String> {
    let wished = lock(&state.data)?.wishlist.iter().any(|w| w.appid == appid);
    Ok(wished || lock(&state.wishlist.picks)?.knows(appid))
}

pub fn known(app: &AppHandle, appid: u32) -> Result<bool, String> {
    known_in(&app.state::<AppState>(), appid)
}

/// Ouvre dans Steam la page d'un jeu de la liste ou de la dernière recherche : adresse
/// `steam://store/<appid>` reconstruite ici.
#[tauri::command]
pub fn open_store_page(app: AppHandle, state: tauri::State<'_, AppState>, appid: u32) -> Result<(), String> {
    if !known_in(&state, appid)? {
        return Err(tr!("Jeu inconnu : relance la recherche.", "Unknown game: search again."));
    }
    app.opener().open_url(format!("steam://store/{appid}"), None::<&str>).map_err(|e| tr!("Impossible d'ouvrir Steam : {e}", "Can't open Steam: {e}"))
}

/// Relecture de fond des prix, au plus une fois par jour (après un scan) : lots espacés, puis
/// `wishlist-changed`, et pour les promos nouvelles une notification Windows ou `wishlist-sale`.
pub fn resolve(app: AppHandle) {
    let Some(state) = app.try_state::<AppState>() else { return };
    crate::ggdeals::refresh(&app);
    let due = lock(&state.wishlist.cache).is_ok_and(|c| c.sweep_due(now()));
    let idle = lock(&state.data).is_ok_and(|d| d.wishlist.is_empty() || !d.settings.watch_prices);
    if !due || idle || state.wishlist.busy.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        let Some(state) = app.try_state::<AppState>() else { return };
        while !sweep(&app, &state) {
            std::thread::sleep(BATCH_GAP);
        }
        state.wishlist.busy.store(false, Ordering::SeqCst);
    });
}

/// Faux si le pays a changé pendant la lecture : tout est à relire.
fn sweep(app: &AppHandle, state: &AppState) -> bool {
    let Ok(list) = lock(&state.data).map(|d| d.wishlist.clone()) else { return true };
    let country = country::current();
    let agent = agent();
    let mut sales: Vec<Sale> = Vec::new();
    let mut complete = true;
    for (n, chunk) in list.chunks(BATCH).enumerate() {
        if n > 0 {
            std::thread::sleep(BATCH_GAP);
        }
        let appids: Vec<u32> = chunk.iter().map(|w| w.appid).collect();
        match fetch_prices(&agent, &appids, country) {
            Ok((offers, images)) => {
                diagnostic::ok(diagnostic::Service::Wishlist);
                let Ok(mut cache) = lock(&state.wishlist.cache) else { return true };
                if cache.country != country.code {
                    return false;
                }
                let alert = !cache.unsettled;
                for (appid, image) in images {
                    cache.picture(appid, Some(image));
                }
                for (appid, offer) in offers {
                    if let Some(price) = cache.record(appid, offer, now(), alert)
                        && let Some(w) = chunk.iter().find(|w| w.appid == appid)
                    {
                        sales.push(Sale { appid, title: w.title.clone(), price });
                    }
                }
            }
            Err(e) => {
                // Réessayée au prochain scan : la journée n'est pas comptée comme relue. Les
                // promos des lots déjà lus restent notées et signalées.
                diagnostic::failed(diagnostic::Service::Wishlist, &e);
                log::warn!("Relecture des prix de la liste de souhaits interrompue : {e}");
                complete = false;
                break;
            }
        }
    }
    if let Ok(mut cache) = lock(&state.wishlist.cache) {
        if cache.country != country.code {
            return false;
        }
        if complete {
            cache.swept(now());
            cache.retain(&list);
        }
        if let Err(e) = cache.save() {
            log::warn!("Cache de la liste de souhaits non enregistré : {e}");
        }
    }
    publish(app);
    if sales.is_empty() {
        return true;
    }
    sales.sort_by_key(|a| std::cmp::Reverse(a.price.discount));
    if crate::notify::sale_note(&sales).is_some_and(|note| crate::notify_user(app, note)) {
        return true;
    }
    if let Ok(mut pending) = lock(&state.wishlist.pending) {
        pending.extend(sales);
    }
    flush(app);
    true
}

/// Envoie les promos en attente si la fenêtre principale est à l'écran ; sinon elles attendent le
/// retour sur la fenêtre.
pub fn flush<R: Runtime>(app: &AppHandle<R>) {
    let Some(state) = app.try_state::<AppState>() else { return };
    let shown = app
        .get_webview_window(crate::MAIN_WINDOW)
        .is_some_and(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false));
    if !shown {
        return;
    }
    let sales = match lock(&state.wishlist.pending) {
        Ok(mut pending) if !pending.is_empty() => std::mem::take(&mut *pending),
        _ => return,
    };
    let _ = app.emit_to(crate::MAIN_WINDOW, SALE_EVENT, sales);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::country::money;

    const PRICES: &str = include_str!("wishlist_samples/prix.json");
    const SEARCH_BODY: &str = include_str!("wishlist_samples/recherche.json");
    const SEARCH_EMPTY: &str = include_str!("wishlist_samples/recherche-vide.json");

    fn price(currency: &str, initial: u32, now: u32, discount: u8) -> Price {
        Price { currency: currency.into(), initial, now, discount, until: None }
    }

    fn until(end: u64, price: Price) -> Price {
        Price { until: Some(end), ..price }
    }

    const SOLDES: u64 = 1_799_085_600;

    fn wish(appid: u32, title: &str, added: u64) -> Wish {
        Wish { appid, title: title.into(), added, price: None }
    }

    #[test]
    fn lit_les_prix_d_un_lot_enregistre() {
        let asked = [1426210, 2215430, 1145360, 730, 999999999, 222621, 42];
        let offers = parse_prices(PRICES, &asked, "EUR").unwrap();
        assert_eq!(offers[&1426210], Offer::Price { price: until(SOLDES, price("EUR", 3999, 799, 80)) });
        assert_eq!(offers[&2215430], Offer::Price { price: until(SOLDES, price("EUR", 5999, 2999, 50)) });
        assert_eq!(offers[&730], Offer::NoPrice);
        assert_eq!(offers[&999999999], Offer::Unavailable);
        assert_eq!(offers[&222621], Offer::Price { price: until(SOLDES, price("EUR", 699, 0, 100)) }, "offert à garder");
        assert!(!offers.contains_key(&42));
        assert_eq!(parse_prices(PRICES, &[730], "EUR").unwrap().len(), 1);
    }

    #[test]
    fn image_au_chemin_donne_par_steam() {
        let body = r#"{"response":{"store_items":[{"id":5,"assets":{"header":"ab12/header.jpg"}},{"id":6,"assets":{"header":"../../x.jpg"}},{"id":7,"assets":{"header":"header.jpg"}}]}}"#;
        let images = parse_images(body, &[5, 6]).unwrap();
        assert_eq!(images, BTreeMap::from([(5, "ab12/header.jpg".to_string())]));
        let mut cache = WishCache::default();
        cache.picture(5, images.get(&5).cloned());
        cache.picture(5, None);
        let shown = view(&[wish(5, "Récent", 1), wish(8, "Ancien", 2)], &cache, &[]);
        let urls: Vec<&str> = shown.items.iter().map(|i| i.image_url.as_str()).collect();
        assert!(urls.contains(&format!("{IMAGES}/5/ab12/header.jpg").as_str()) && urls.contains(&format!("{IMAGES}/8/header.jpg").as_str()));
        assert_eq!(picture_url(5, Some("https://ailleurs.example/x.jpg")), image_url(5));
    }

    #[test]
    fn refuse_les_prix_incoherents() {
        let item = |id: u32, option: &str| format!(r#"{{"id":{id},"success":1,"visible":true,"best_purchase_option":{option}}}"#);
        let body = format!(
            r#"{{"response":{{"store_items":[{},{},{},{},{}]}}}}"#,
            item(1, r#"{"final_price_in_cents":"150","original_price_in_cents":"100"}"#),
            item(2, r#"{"final_price_in_cents":"50","original_price_in_cents":"100","discount_pct":100}"#),
            item(3, r#"{"final_price_in_cents":"0","original_price_in_cents":"0"}"#),
            item(4, r#"{"final_price_in_cents":"beaucoup"}"#),
            item(5, r#"{"final_price_in_cents":"1999"}"#),
        );
        let offers = parse_prices(&body, &[1, 2, 3, 4, 5], "EUR").unwrap();
        assert_eq!(offers.keys().copied().collect::<Vec<_>>(), [5]);
        assert_eq!(offers[&5], Offer::Price { price: price("EUR", 1999, 1999, 0) });
        assert!(parse_prices("<html>", &[1], "EUR").is_err());
        assert!(parse_prices("[]", &[1], "EUR").is_err());
        assert!(parse_prices(r#"{"response":{}}"#, &[1], "EUR").unwrap().is_empty());
    }

    #[test]
    fn promo_finie_plus_affichee_et_relue() {
        let sale = until(1_000_000, price("EUR", 2000, 500, 75));
        assert_eq!(sale.at(999_999), sale);
        assert_eq!(sale.at(1_000_000), price("EUR", 2000, 2000, 0));
        let mut cache = WishCache::default();
        cache.record(1, Offer::Price { price: sale }, 990_000, true);
        cache.swept(990_000);
        assert!(!cache.sweep_due(999_000));
        assert!(cache.sweep_due(1_000_000));
        cache.swept(999_900);
        assert!(!cache.sweep_due(1_000_100), "relue il y a quelques minutes");
        cache.swept(1_000_100);
        assert!(!cache.sweep_due(1_010_000), "déjà relue depuis la fin");
    }

    #[test]
    fn jeu_offert_signale_meme_apres_une_promo() {
        let mut cache = WishCache::default();
        cache.record(1, Offer::Price { price: price("EUR", 2000, 100, 95) }, 1, true);
        let free = price("EUR", 2000, 0, 100);
        assert_eq!(cache.record(1, Offer::Price { price: free.clone() }, 2, true), Some(free));
    }

    #[test]
    fn lit_la_recherche_enregistree() {
        let hits = parse_search(SEARCH_BODY, "EUR").unwrap();
        assert_eq!(hits[0].appid, 1426210);
        assert_eq!(hits[0].title, "It Takes Two");
        assert_eq!(hits[0].price, Some(until(SOLDES, price("EUR", 3999, 799, 80))));
        assert!(hits.iter().all(|h| !h.title.contains("Bande originale")), "musique écartée");
        assert!(parse_search(SEARCH_EMPTY, "EUR").unwrap().is_empty());
        assert!(parse_search("pas du json", "EUR").is_err());
    }

    #[test]
    fn recherche_jeux_seulement_et_titres_nettoyes() {
        let body = r#"{"response":{"store_items":[
            {"id":5,"success":1,"visible":true,"type":11,"name":"Musique"},
            {"id":7,"success":1,"visible":true,"type":0,"name":"  Jeu\u0000  avec\n espaces "},
            {"id":7,"success":1,"visible":true,"type":0,"name":"Doublon"},
            {"id":0,"success":1,"visible":true,"type":0,"name":"Zéro"},
            {"id":8,"success":1,"visible":true,"type":0,"name":"   "},
            {"id":6,"success":1,"visible":false,"type":0,"name":"Invisible"},
            {"id":9,"success":1,"visible":true,"type":0,"name":"Gratuit","is_free":true}]}}"#;
        let hits = parse_search(body, "EUR").unwrap();
        assert_eq!(hits.iter().map(|h| h.appid).collect::<Vec<_>>(), [7, 9]);
        assert_eq!(hits[0].title, "Jeu avec espaces");
        assert_eq!(hits[1].price, None);
    }

    #[test]
    fn texte_de_recherche_borne() {
        assert_eq!(clean_query("  hades \n ").unwrap(), "hades");
        assert!(clean_query("   ").is_err());
        assert_eq!(clean_query(&"a".repeat(300)).unwrap().chars().count(), MAX_QUERY);
        assert!(clean_query(&"a".repeat(5000)).is_err());
        assert_eq!(clean_query("   ").unwrap_err(), "Tape le titre d'un jeu à chercher.");
        crate::i18n::with(crate::i18n::Lang::En, || {
            assert_eq!(clean_query("   ").unwrap_err(), "Type the title of a game to search for.");
            assert_eq!(parse_search("{}", "EUR").unwrap_err(), "Unreadable response from the Steam store.");
        });
    }

    #[test]
    fn autre_pays_prix_oublies_sans_alerte() {
        let mut cache: WishCache = serde_json::from_str(r#"{"version":2,"lastSweep":50}"#).unwrap();
        cache.record(1, Offer::Price { price: price("EUR", 2000, 1000, 50) }, 40, true);
        cache.picture(1, Some("ab12/header.jpg".into()));
        assert!(!cache.settle(country::find("FR").unwrap()), "cache d'avant ce réglage : France");
        assert!(cache.settle(country::find("BR").unwrap()) && cache.unsettled);
        assert!(cache.sweep_due(SWEEP_EVERY));
        let v = view(&[wish(1, "Hades", 1)], &cache, &[]);
        assert_eq!((v.items[0].offer, v.items[0].price.clone(), v.items[0].lowest.clone()), ("unknown", None, None));
        assert!(v.items[0].image_url.ends_with("/ab12/header.jpg"));
        cache.swept(70);
        assert!(!cache.unsettled);
        let mut empty = WishCache::default();
        assert!(empty.settle(country::find("BR").unwrap()) && !empty.unsettled);
    }

    #[test]
    fn prix_dans_la_monnaie_du_pays() {
        let sent = context(country::find("JP").unwrap());
        assert_eq!(sent["country_code"], "JP");
        let item = serde_json::json!({ "best_purchase_option": { "final_price_in_cents": "86000", "original_price_in_cents": "430000", "discount_pct": 80 } });
        assert_eq!(Price::read(&item, "JPY"), Some(price("JPY", 430_000, 86_000, 80)));
    }

    #[test]
    fn promo_signalee_une_fois() {
        let mut cache = WishCache::default();
        let full = Offer::Price { price: price("EUR", 2000, 2000, 0) };
        let half = Offer::Price { price: price("EUR", 2000, 1000, 50) };
        let quarter = Offer::Price { price: price("EUR", 2000, 500, 75) };
        assert_eq!(cache.record(1, full.clone(), 10, true), None);
        assert_eq!(cache.record(1, half.clone(), 20, true), Some(price("EUR", 2000, 1000, 50)));
        // Même promo le lendemain : rien.
        assert_eq!(cache.record(1, half.clone(), 30, true), None);
        // Encore plus bas : signalée.
        assert_eq!(cache.record(1, quarter.clone(), 40, true), Some(price("EUR", 2000, 500, 75)));
        // Fin de la promo, puis la même revient : signalée de nouveau.
        assert_eq!(cache.record(1, full, 50, true), None);
        assert_eq!(cache.record(1, half.clone(), 60, true), Some(price("EUR", 2000, 1000, 50)));
        // Plus bas vu gardé.
        assert_eq!(cache.items[&1].lowest, Some(price("EUR", 2000, 500, 75)));
        // Promo déjà là à l'ajout : jamais signalée.
        assert_eq!(cache.record(2, half.clone(), 10, false), None);
        assert_eq!(cache.record(2, half, 20, true), None);
        assert_eq!(cache.record(2, quarter, 30, true), Some(price("EUR", 2000, 500, 75)));
    }

    #[test]
    fn cache_relu_et_relecture_quotidienne() {
        let dir = std::env::temp_dir().join(format!("ludex-wishlist-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut cache = WishCache::load(&dir);
        assert!(cache.sweep_due(now()));
        cache.record(5, Offer::Price { price: price("EUR", 1000, 500, 50) }, 100, true);
        cache.swept(1_000_000);
        cache.save().unwrap();
        let back = WishCache::load(&dir);
        assert_eq!(back.items[&5].alerted, Some(500));
        assert!(!back.sweep_due(1_000_000 + 3600));
        assert!(back.sweep_due(1_000_000 + 24 * 3600));
        // Autre version : tout est relu.
        std::fs::write(dir.join("wishlist-cache.json"), r#"{"version":99,"lastSweep":5,"items":{}}"#).unwrap();
        assert_eq!(WishCache::load(&dir).last_sweep(), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn liste_nettoyee_et_fusionnee() {
        let raw = r#"[{"appid":10,"title":" A ","added":5,"price":{"currency":"EUR","initial":100,"final":50,"discount":50}},
            {"appid":10,"title":"Doublon","added":6},
            {"appid":0,"title":"Zéro","added":1},
            {"appid":11,"title":"\u0000","added":1},
            {"appid":12,"title":"Prix faux","added":1,"price":{"currency":"€","initial":1,"final":2,"discount":0}},
            {"appid":"x"}]"#;
        let list = read_list(&mut serde_json::Deserializer::from_str(raw)).unwrap();
        assert_eq!(list.iter().map(|w| w.appid).collect::<Vec<_>>(), [10, 12]);
        assert_eq!(list[0].title, "A");
        assert_eq!(list[0].price, Some(price("EUR", 100, 50, 50)));
        assert_eq!(list[1].price, None);
        let mut mine = vec![wish(10, "Mien", 1)];
        merge(&mut mine, vec![wish(10, "Autre", 2), wish(20, "Nouveau", 3)]);
        assert_eq!(mine.iter().map(|w| (w.appid, w.title.as_str())).collect::<Vec<_>>(), [(10, "Mien"), (20, "Nouveau")]);
    }

    #[test]
    fn ajout_seulement_depuis_la_recherche_et_annuler() {
        let mut picks = Picks::default();
        let mut list = Vec::new();
        assert!(picks.add(&mut list, 1426210, 100).is_err());
        picks.set_hits(parse_search(SEARCH_BODY, "EUR").unwrap());
        let offer = picks.add(&mut list, 1426210, 100).unwrap();
        assert_eq!(offer, Some(Offer::Price { price: until(SOLDES, price("EUR", 3999, 799, 80)) }));
        assert_eq!(list[0].title, "It Takes Two");
        // Déjà là : rien.
        assert_eq!(picks.add(&mut list, 1426210, 200).unwrap(), None);
        assert_eq!(list.len(), 1);
        assert!(picks.remove(&mut list, 1426210));
        assert!(list.is_empty());
        // Nouvelle recherche sans ce jeu : « Annuler » le remet quand même, avec sa date d'ajout.
        picks.set_hits(Vec::new());
        assert_eq!(picks.add(&mut list, 1426210, 300).unwrap(), None);
        assert_eq!(list[0].added, 100);
        assert!(!picks.remove(&mut list, 42));
    }

    #[test]
    fn vue_promos_d_abord_et_deja_a_toi() {
        let list = vec![wish(1, "Ancien", 10), wish(2, "Récent", 30), wish(3, "En promo", 20), wish(4, "Inconnu", 5)];
        let mut cache = WishCache::default();
        cache.record(1, Offer::Price { price: price("EUR", 1000, 400, 60) }, 1, true);
        cache.record(1, Offer::Price { price: price("EUR", 1000, 1000, 0) }, 2, true);
        cache.record(2, Offer::NoPrice, 2, true);
        cache.record(3, Offer::Price { price: price("EUR", 2000, 1000, 50) }, 2, true);
        let mut owned_game = Game::new(crate::library::Platform::Steam, "2", "Récent", crate::library::Launch::Uri(String::new()));
        owned_game.steam_appid = Some(2);
        let games = vec![owned_game];
        let v = view(&list, &cache, &games);
        assert_eq!(v.items.iter().map(|i| i.appid).collect::<Vec<_>>(), [3, 2, 1, 4]);
        assert_eq!(v.items[1].owned.as_deref(), Some("steam:2"));
        assert_eq!(v.items[1].offer, "noPrice");
        // Plus bas vu montré seulement s'il est sous le prix actuel.
        assert_eq!(v.items[2].lowest, Some(price("EUR", 1000, 400, 60)));
        assert_eq!(v.items[0].lowest, None);
        assert_eq!(v.items[3].offer, "unknown");
        assert_eq!(v.items[0].image_url, "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3/header.jpg");
        let hits = hit_views(&[Hit { appid: 3, title: "En promo".into(), price: None, image: Some("ab12/header.jpg".into()) }], &list, &games);
        assert!(hits[0].wished && hits[0].owned.is_none());
    }

    /// Relevé réel : recherche puis prix de quelques jeux (`--ignored`, réseau).
    #[test]
    #[ignore]
    fn wishlist_this_pc() {
        let agent = agent();
        let t = std::time::Instant::now();
        for query in ["hades", "it takes two", "cyberpunk", "zzqqxxrien"] {
            let hits = search(&agent, query).unwrap();
            println!("Recherche « {query} » : {} résultats en {:?}", hits.len(), t.elapsed());
            for h in hits.iter().take(4) {
                let p = h.price.as_ref().map_or("sans prix".to_string(), |p| format!("{} (-{} %)", money(p.now, &p.currency), p.discount));
                println!("  {} {} : {p}", h.appid, h.title);
            }
        }
        let featured: serde_json::Value = agent
            .get("https://store.steampowered.com/api/featuredcategories")
            .query("cc", "fr")
            .call()
            .ok()
            .and_then(|r| r.into_string().ok())
            .and_then(|b| serde_json::from_str(&b).ok())
            .unwrap_or_default();
        let mut appids: Vec<u32> = featured["specials"]["items"]
            .as_array()
            .map(|a| a.iter().filter_map(|i| i["id"].as_u64().map(|i| i as u32)).take(30).collect())
            .unwrap_or_default();
        appids.extend([1145360, 105600, 730, 1091500, 999999999]);
        appids.dedup();
        let mut cache = WishCache::default();
        for (n, chunk) in appids.chunks(BATCH).enumerate() {
            if n > 0 {
                std::thread::sleep(BATCH_GAP);
            }
            let t = std::time::Instant::now();
            let (offers, _) = fetch_prices(&agent, chunk, country::current()).unwrap();
            println!("Lot de {} appids : {} réponses en {:?}", chunk.len(), offers.len(), t.elapsed());
            for (appid, offer) in offers {
                let sale = cache.record(appid, offer.clone(), now(), true);
                let text = match offer {
                    Offer::Price { price } => format!("{} au lieu de {} (-{} %)", money(price.now, &price.currency), money(price.initial, &price.currency), price.discount),
                    Offer::NoPrice => "gratuit ou sans prix".into(),
                    Offer::Unavailable => "indisponible".into(),
                };
                println!("  {appid} : {text}{}", if sale.is_some() { " : promo signalée" } else { "" });
            }
        }
    }
}
