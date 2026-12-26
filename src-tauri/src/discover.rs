use crate::country::{self, Country};
use crate::library::Game;
use crate::metadata::{Details, Item, MetaCache};
use crate::wishlist::{self, Hit, Price};
use crate::{AppState, art, blocking, diagnostic, epic_free, i18n, lock, metadata};
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::BTreeSet;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager};

const QUERY: &str = "https://api.steampowered.com/IStoreQueryService/Query/v1/";
const MAX_BODY: u64 = 4 * 1024 * 1024;
const MAX_TITLE: usize = 120;
const MAX_LIKES: usize = 24;
const MAX_SEARCHES: usize = 6;
const TAGS_PER_SEARCH: usize = 3;
const RESULTS: usize = 40;
const GAP: Duration = Duration::from_millis(700);
const REFRESH_EVERY: u64 = 24 * 3600;
const MIN_REVIEWS: u64 = 200;
const MIN_POSITIVE: u64 = 75;
const MOST_RELEVANT: u32 = 12;
const ADULT: [u64; 2] = [3, 4];
const MAX_SKIPPED: usize = 1000;
const CACHE_VERSION: u32 = 1;

const TOO_COMMON: &[u32] = &[
    9, 19, 21, 113, 122, 128, 492, 493, 597, 599, 699, 701, 1685, 1697, 1742, 1756, 3834, 3839, 3841, 3843, 3859, 3871, 3964, 4026, 4136, 4166, 4175, 4182, 4190, 4191, 4242, 4305, 4345,
    4667, 4711, 4726, 5144, 5411, 5577, 5611, 6650, 7208, 7368, 8013, 9130, 12095, 24904,
];

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Reviews {
    count: u64,
    positive: u8,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Find {
    appid: u32,
    title: String,
    item: Item,
    reviews: Reviews,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    price: Option<Price>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    image: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    hero: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct Search {
    game: String,
    tags: Vec<u32>,
}

fn searches(likes: &[String], games: &[Game], meta: &MetaCache) -> Vec<Search> {
    let mut out: Vec<Search> = Vec::new();
    for id in likes.iter().take(MAX_LIKES) {
        if out.len() >= MAX_SEARCHES {
            break;
        }
        let Some(appid) = games.iter().find(|g| g.id == *id && !g.hidden && !g.is_tool).and_then(|g| g.steam_appid) else { continue };
        let tags: Vec<u32> = meta.tags_of(appid).iter().copied().filter(|t| !TOO_COMMON.contains(t)).take(TAGS_PER_SEARCH).collect();
        let already = |s: &Search| tags.iter().filter(|t| s.tags.contains(t)).count() > 1;
        if tags.len() < 2 || out.iter().any(already) {
            continue;
        }
        out.push(Search { game: id.clone(), tags });
    }
    out
}

fn input(tags: &[u32], language: &str, country: Country) -> String {
    let group = |tags: &[u32]| serde_json::json!({ "tagids": tags.iter().map(u32::to_string).collect::<Vec<_>>() });
    let (first, others) = tags.split_at(tags.len().min(1));
    serde_json::json!({
        "query": {
            "start": 0,
            "count": RESULTS,
            "sort": MOST_RELEVANT,
            "filters": {
                "released_only": true,
                "type_filters": { "include_games": true },
                "tagids_must_match": [group(first), group(others)],
            },
        },
        "context": { "language": language, "country_code": country.code, "steam_realm": 1 },
        "data_request": { "include_basic_info": true, "include_reviews": true, "include_release": true, "include_tag_count": 20, "include_assets": true },
    })
    .to_string()
}

fn unreadable() -> String {
    tr!("Réponse illisible de la boutique Steam.", "Unreadable response from the Steam store.")
}

fn read_find(value: &serde_json::Value, currency: &str) -> Option<Find> {
    let number = |path: &str| value.pointer(path).and_then(|v| v.as_u64());
    let appid = number("/id").and_then(|id| u32::try_from(id).ok()).filter(|&id| id > 0)?;
    let game = number("/success") == Some(1) && number("/type").unwrap_or(0) == 0 && value.get("visible").and_then(|v| v.as_bool()) == Some(true);
    let warnings = value.get("content_descriptorids").and_then(|v| v.as_array()).into_iter().flatten();
    if !game || warnings.filter_map(|d| d.as_u64()).any(|d| ADULT.contains(&d)) {
        return None;
    }
    let count = number("/reviews/summary_filtered/review_count")?;
    let positive = number("/reviews/summary_filtered/percent_positive").filter(|p| *p <= 100)?;
    if count < MIN_REVIEWS || positive < MIN_POSITIVE {
        return None;
    }
    let price = Price::read(value, currency);
    let free = value.get("is_free").and_then(|v| v.as_bool()) == Some(true);
    if price.is_none() && !free {
        return None;
    }
    let title = value.get("name").and_then(|n| n.as_str()).and_then(|n| crate::library::manual::clean_text(n, MAX_TITLE))?;
    Some(Find { appid, title, item: metadata::read_item(value)?, reviews: Reviews { count, positive: positive as u8 }, price, image: art::asset(value, "header"), hero: art::asset(value, "library_hero") })
}

fn parse(body: &str, currency: &str) -> Result<Vec<Find>, String> {
    let value: serde_json::Value = serde_json::from_str(body).map_err(|_| unreadable())?;
    let response = value.get("response").filter(|r| r.is_object()).ok_or_else(unreadable)?;
    let mut finds: Vec<Find> = Vec::new();
    for find in response.get("store_items").and_then(|i| i.as_array()).into_iter().flatten().filter_map(|item| read_find(item, currency)) {
        if finds.len() < RESULTS && !finds.iter().any(|f| f.appid == find.appid) {
            finds.push(find);
        }
    }
    Ok(finds)
}

fn fetch(agent: &ureq::Agent, tags: &[u32], country: Country) -> Result<Vec<Find>, String> {
    let response = agent.get(QUERY).query("input_json", &input(tags, i18n::steam_language(), country)).call().map_err(|e| e.to_string())?;
    let mut body = String::new();
    crate::net::checked(response, &[])?.into_reader().take(MAX_BODY).read_to_string(&mut body).map_err(|e| e.to_string())?;
    parse(&body, country.currency)
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
struct Shelf {
    tags: Vec<u32>,
    checked: u64,
    #[serde(default)]
    finds: Vec<Find>,
}

impl Shelf {
    fn fresh(&self, now: u64) -> bool {
        self.checked <= now && now - self.checked < REFRESH_EVERY
    }
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct Cache {
    #[serde(default)]
    version: u32,
    #[serde(default)]
    language: String,
    #[serde(default = "country::before_choice")]
    country: String,
    #[serde(default)]
    shelves: Vec<Shelf>,
    #[serde(skip)]
    path: PathBuf,
}

impl Cache {
    fn load(dir: &Path) -> Cache {
        let path = dir.join("discover-cache.json");
        let read: Cache = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        let shelves = if read.version == CACHE_VERSION { read.shelves } else { Vec::new() };
        Cache { version: CACHE_VERSION, language: read.language, country: read.country, shelves, path }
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

    fn speak(&mut self, language: &str, country: Country) {
        if self.language != language || self.country != country.code {
            self.language = language.to_string();
            self.country = country.code.to_string();
            self.shelves.clear();
        }
    }

    fn shelf(&self, tags: &[u32]) -> Option<&Shelf> {
        self.shelves.iter().find(|s| s.tags == tags)
    }

    fn store(&mut self, tags: &[u32], finds: Vec<Find>, now: u64) {
        self.shelves.retain(|s| s.tags != tags);
        self.shelves.push(Shelf { tags: tags.to_vec(), checked: now, finds });
    }

    fn keep(&mut self, plan: &[Search]) {
        self.shelves.retain(|s| plan.iter().any(|p| p.tags == s.tags));
    }

    fn forget(&mut self) {
        self.shelves.clear();
        if !self.path.as_os_str().is_empty()
            && let Err(e) = std::fs::remove_file(&self.path)
            && e.kind() != std::io::ErrorKind::NotFound
        {
            log::warn!("Idées de Découvrir non effacées : {e}");
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FindView {
    appid: u32,
    title: String,
    details: Details,
    reviews: Reviews,
    price: Option<Price>,
    image_url: String,
    hero_url: Option<String>,
    #[serde(skip)]
    image: Option<String>,
    wished: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Discover {
    finds: Vec<FindView>,
    checked: Option<u64>,
    partial: bool,
    skipped: usize,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct SearchView {
    id: String,
    tags: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Plan {
    on: bool,
    searches: Vec<SearchView>,
}

struct Known<'a> {
    games: &'a [Game],
    wished: &'a [u32],
    skipped: &'a [u32],
}

fn view(cache: &Cache, plan: &[Search], known: &Known, meta: &MetaCache, now: u64) -> Discover {
    let shelves: Vec<&Shelf> = plan.iter().filter_map(|s| cache.shelf(&s.tags)).collect();
    let mut seen = BTreeSet::new();
    let finds = shelves
        .iter()
        .flat_map(|s| &s.finds)
        .filter(|f| seen.insert(f.appid) && !known.skipped.contains(&f.appid))
        .filter(|f| wishlist::owned(known.games, f.appid).is_none() && epic_free::owned(known.games, &f.title).is_none())
        .map(|f| FindView {
            appid: f.appid,
            title: f.title.clone(),
            details: meta.describe(f.item.clone()),
            reviews: f.reviews.clone(),
            price: f.price.as_ref().map(|p| p.at(now)),
            image_url: wishlist::picture_url(f.appid, f.image.as_deref()),
            hero_url: f.hero.as_deref().map(|hero| wishlist::picture_url(f.appid, Some(hero))),
            image: f.image.clone(),
            wished: known.wished.contains(&f.appid),
        })
        .collect();
    let partial = plan.iter().any(|s| !cache.shelf(&s.tags).is_some_and(|s| s.fresh(now)));
    Discover { finds, checked: shelves.iter().map(|s| s.checked).min(), partial, skipped: known.skipped.len() }
}

pub fn read_skipped<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<u32>, D::Error> {
    let raw = serde_json::Value::deserialize(d)?;
    let ids = raw.as_array().into_iter().flatten().filter_map(|v| v.as_u64()).filter_map(|id| u32::try_from(id).ok());
    Ok(clean_skipped(ids))
}

pub fn clean_skipped(ids: impl IntoIterator<Item = u32>) -> Vec<u32> {
    let mut out: Vec<u32> = Vec::new();
    for id in ids {
        if id > 0 && !out.contains(&id) {
            out.push(id);
        }
    }
    let extra = out.len().saturating_sub(MAX_SKIPPED);
    out.drain(..extra);
    out
}

#[derive(Default)]
pub struct State {
    cache: Mutex<Cache>,
    reading: Mutex<()>,
}

impl State {
    pub fn load(dir: &Path) -> State {
        State { cache: Mutex::new(Cache::load(dir)), ..State::default() }
    }

    pub fn forget(&self) {
        if let Ok(mut cache) = lock(&self.cache) {
            cache.forget();
        }
    }
}

fn allowed(state: &AppState) -> Result<bool, String> {
    Ok(lock(&state.data)?.settings.discover)
}

fn plan_of(state: &AppState, likes: &[String]) -> Result<Vec<Search>, String> {
    let games = lock(&state.games)?.clone();
    let meta = lock(&state.meta)?;
    Ok(searches(likes, &games, &meta))
}

#[tauri::command]
pub fn discover_plan(state: tauri::State<'_, AppState>, likes: Vec<String>) -> Result<Plan, String> {
    let plan = plan_of(&state, &likes)?;
    let on = allowed(&state)?;
    let meta = lock(&state.meta)?;
    let searches = plan.into_iter().map(|s| SearchView { tags: s.tags.iter().filter_map(|t| meta.tag_name(*t)).collect(), id: s.game }).collect();
    Ok(Plan { on, searches })
}

#[tauri::command]
pub async fn discover(app: AppHandle, likes: Vec<String>) -> Result<Discover, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let store = app.state::<State>();
        let _reading = lock(&store.reading)?;
        if !allowed(&state)? {
            return Err(tr!("Découvrir est coupé.", "Discover is off."));
        }
        let plan = plan_of(&state, &likes)?;
        let error = read(&state, &store, &plan)?;
        let (wished, skipped) = {
            let data = lock(&state.data)?;
            (data.wishlist.iter().map(|w| w.appid).collect::<Vec<_>>(), data.not_for_me.clone())
        };
        let games = lock(&state.games)?.clone();
        let view = {
            let cache = lock(&store.cache)?;
            let meta = lock(&state.meta)?;
            view(&cache, &plan, &Known { games: &games, wished: &wished, skipped: &skipped }, &meta, wishlist::now())
        };
        if view.finds.is_empty() && error {
            return Err(tr!("La boutique Steam ne répond pas. Réessaie dans un moment.", "The Steam store isn't responding. Try again in a moment."));
        }
        state.wishlist.offer(view.finds.iter().map(|f| Hit { appid: f.appid, title: f.title.clone(), price: f.price.clone(), image: f.image.clone() }).collect())?;
        Ok(view)
    })
    .await
}

fn read(state: &AppState, store: &State, plan: &[Search]) -> Result<bool, String> {
    let agent = crate::net::agent(Duration::from_secs(15));
    let country = country::current();
    let due: Vec<&Search> = {
        let mut cache = lock(&store.cache)?;
        cache.speak(i18n::steam_language(), country);
        let now = wishlist::now();
        plan.iter().filter(|s| !cache.shelf(&s.tags).is_some_and(|s| s.fresh(now))).collect()
    };
    let mut failed = false;
    for (n, search) in due.iter().enumerate() {
        if n > 0 {
            std::thread::sleep(GAP);
        }
        if !allowed(state)? {
            return Ok(false);
        }
        match fetch(&agent, &search.tags, country) {
            Ok(finds) => {
                diagnostic::ok(diagnostic::Service::Discover);
                lock(&store.cache)?.store(&search.tags, finds, wishlist::now());
            }
            Err(e) => {
                diagnostic::failed(diagnostic::Service::Discover, &e);
                log::warn!("Idées de Découvrir non relues : {e}");
                failed = true;
                break;
            }
        }
    }
    if !due.is_empty() {
        let mut cache = lock(&store.cache)?;
        if allowed(state)? {
            cache.keep(plan);
            if let Err(e) = cache.save() {
                log::warn!("Idées de Découvrir non enregistrées : {e}");
            }
        }
    }
    Ok(failed)
}

#[tauri::command]
pub fn discover_skip(state: tauri::State<'_, AppState>, appid: u32, value: bool) -> Result<usize, String> {
    if value && !state.wishlist.offers(appid)? {
        return Err(tr!("Jeu inconnu : rouvre la page.", "Unknown game: open the page again."));
    }
    lock(&state.data)?.change(&state.data_path, |data| {
        let others = data.not_for_me.iter().copied().filter(|&id| id != appid);
        data.not_for_me = clean_skipped(others.chain(value.then_some(appid)));
        Ok(data.not_for_me.len())
    })
}

#[tauri::command]
pub fn discover_skip_none(state: tauri::State<'_, AppState>) -> Result<(), String> {
    lock(&state.data)?.change(&state.data_path, |data| {
        data.not_for_me.clear();
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{Launch, Platform};

    const BODY: &str = include_str!("discover_samples/idees.json");
    const NOW: u64 = 1_798_000_000;
    const HADES: u32 = 1145360;
    const HADES_2: u32 = 1145350;
    const ISAAC: u32 = 250900;
    const TANKS: u32 = 1407200;

    fn game(appid: u32, title: &str) -> Game {
        Game::new(Platform::Steam, &appid.to_string(), title, Launch::Uri(String::new()))
    }

    fn owned(appid: u32, title: &str) -> Game {
        Game { steam_appid: Some(appid), ..game(appid, title) }
    }

    fn meta() -> MetaCache {
        MetaCache::sample(
            &[(HADES, &[42804, 3959, 1646, 492]), (HADES_2, &[19, 3959, 1646, 42804]), (413150, &[87918, 3964, 10235, 1654]), (10, &[19, 1663])],
            &[(42804, "Action et roguelike"), (3959, "Roguelite"), (1646, "Hack 'n' Slash"), (87918, "Simulation de ferme"), (10235, "Simulation de vie")],
        )
    }

    fn ids(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    fn appids(view: &Discover) -> Vec<u32> {
        view.finds.iter().map(|f| f.appid).collect()
    }

    fn france() -> Country {
        country::find("FR").unwrap()
    }

    #[test]
    fn cherche_par_les_tags_parlants_des_jeux_aimes() {
        let games = [owned(HADES, "Hades"), owned(HADES_2, "Hades II"), owned(413150, "Stardew Valley"), owned(10, "Trop vague"), Game { hidden: true, ..owned(ISAAC, "Masqué") }];
        let plan = searches(&ids(&["steam:1145360", "steam:1145350", "steam:10", "steam:250900", "inconnu", "steam:413150"]), &games, &meta());
        assert_eq!(
            plan,
            [
                Search { game: "steam:1145360".into(), tags: vec![42804, 3959, 1646] },
                Search { game: "steam:413150".into(), tags: vec![87918, 10235, 1654] },
            ]
        );
    }

    #[test]
    fn la_demande_ne_contient_que_des_genres() {
        let sent = input(&[42804, 3959, 1646], "french", france());
        let value: serde_json::Value = serde_json::from_str(&sent).unwrap();
        assert_eq!(value.pointer("/query/filters/tagids_must_match").unwrap(), &serde_json::json!([{ "tagids": ["42804"] }, { "tagids": ["3959", "1646"] }]));
        assert_eq!(value.as_object().unwrap().len(), 3);
        assert!(!sent.contains("1145360") && !sent.contains("Hades"));
    }

    #[test]
    fn garde_les_jeux_bien_notes_et_tout_public() {
        let finds = parse(BODY, "EUR").unwrap();
        assert_eq!(finds.iter().map(|f| f.appid).collect::<Vec<_>>(), [HADES_2, ISAAC, HADES, TANKS], "mal noté et réservé aux adultes écartés");
        let hades = &finds[0];
        assert_eq!(hades.reviews, Reviews { count: 117614, positive: 95 });
        assert_eq!(hades.price.as_ref().map(|p| (p.now, p.initial, p.discount)), Some((1739, 2899, 40)));
        assert_eq!(hades.item.developers, ["Supergiant Games"]);
        assert!(finds[3].price.is_none(), "gratuit");
        assert_eq!(hades.image.as_deref(), Some("91ac334a2c137d08968ccc0bc474a02579602100/header.jpg"));
        assert_eq!(parse(&BODY.replace("/header.jpg", "/../header.jpg"), "EUR").unwrap()[0].image, None, "chemin douteux écarté");
        assert!(parse("<html>", "EUR").is_err());
        assert!(parse("[]", "EUR").is_err());
        assert!(parse(r#"{"response":{}}"#, "EUR").unwrap().is_empty());
    }

    #[test]
    fn retire_les_jeux_possedes_et_ecartes() {
        let plan = [Search { game: "steam:1145360".into(), tags: vec![42804, 3959, 1646] }];
        let mut cache = Cache::default();
        cache.store(&plan[0].tags, parse(BODY, "EUR").unwrap(), NOW);
        let games = [owned(HADES, "Hades"), Game::new(Platform::Epic, "hades2", "Hades II", Launch::Uri(String::new()))];
        let seen = |games: &[Game], skipped: &[u32]| view(&cache, &plan, &Known { games, wished: &[TANKS], skipped }, &meta(), NOW);
        let all = seen(&games, &[]);
        assert_eq!(appids(&all), [ISAAC, TANKS]);
        assert!(!all.finds[0].wished && all.finds[1].wished && !all.partial);
        assert_eq!(all.finds[0].details.tags, ["Action et roguelike"]);
        assert_eq!(appids(&seen(&games, &[ISAAC])), [TANKS]);
        assert!(view(&cache, &plan, &Known { games: &games, wished: &[], skipped: &[] }, &meta(), NOW + REFRESH_EVERY).partial);
    }

    #[test]
    fn une_promo_finie_reprend_son_prix() {
        let plan = [Search { game: "a".into(), tags: vec![1, 2] }];
        let mut cache = Cache::default();
        cache.store(&[1, 2], parse(BODY, "EUR").unwrap(), NOW);
        let price = |now| view(&cache, &plan, &Known { games: &[], wished: &[], skipped: &[] }, &meta(), now).finds[0].price.clone().unwrap();
        assert_eq!(price(NOW).now, 1739);
        assert_eq!((price(1_799_085_600).now, price(1_799_085_600).discount), (2899, 0));
    }

    #[test]
    fn cache_par_langue_borne_et_effacable() {
        let dir = std::env::temp_dir().join(format!("ludex-discover-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut cache = Cache::load(&dir);
        cache.speak("french", france());
        cache.store(&[1, 2], parse(BODY, "EUR").unwrap(), NOW);
        cache.store(&[3, 4], Vec::new(), NOW);
        cache.keep(&[Search { game: "a".into(), tags: vec![1, 2] }]);
        cache.save().unwrap();
        let mut again = Cache::load(&dir);
        assert_eq!(again.shelves, cache.shelves);
        assert_eq!(again.shelves.len(), 1);
        assert!(again.shelves[0].fresh(NOW + REFRESH_EVERY - 1) && !again.shelves[0].fresh(NOW + REFRESH_EVERY) && !again.shelves[0].fresh(NOW - 1));
        again.speak("french", france());
        assert_eq!(again.shelves.len(), 1);
        again.speak("english", france());
        assert!(again.shelves.is_empty());
        cache.forget();
        assert!(cache.shelves.is_empty() && !dir.join("discover-cache.json").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn jeux_ecartes_relus_sans_doublon_ni_exces() {
        #[derive(Deserialize)]
        struct Holder(#[serde(deserialize_with = "read_skipped")] Vec<u32>);
        let read = |text: &str| serde_json::from_str::<Holder>(text).unwrap().0;
        assert_eq!(read(r#"[5, 0, "x", 5, -2, 7]"#), [5, 7]);
        assert!(read(r#"{"a":1}"#).is_empty());
        let many = clean_skipped(1..=(MAX_SKIPPED as u32 + 2));
        assert_eq!((many.len(), many[0]), (MAX_SKIPPED, 3), "les plus anciens partent d'abord");
    }

    #[test]
    #[ignore = "interroge la vraie boutique Steam"]
    fn discover_this_pc() {
        let agent = crate::net::agent(Duration::from_secs(15));
        let finds = fetch(&agent, &[42804, 3959, 1646], france()).unwrap();
        for f in &finds {
            println!("{} · {} % sur {} avis · {:?}", f.title, f.reviews.positive, f.reviews.count, f.price.as_ref().map(|p| p.now));
        }
        assert!(finds.len() > 10);
    }
}
