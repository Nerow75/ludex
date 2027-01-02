//! Cartes interactives pour le 100 % : un fichier par appid Steam, embarqué dans l'app.
//! Ici, les points à trouver et ceux déjà cochés ; l'image vient de `map_images`.

use crate::achievement_lists::source_of;
use crate::{blocking, lock, AppState};
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashSet};
use tauri::{AppHandle, Manager};

const FILES: &[(u32, &str)] = &[
    (6, include_str!("game_maps/6.json")),
    (2_280, include_str!("game_maps/2280.json")),
    (2_310, include_str!("game_maps/2310.json")),
    (8_190, include_str!("game_maps/8190.json")),
    (9_480, include_str!("game_maps/9480.json")),
    (15_700, include_str!("game_maps/15700.json")),
    (15_710, include_str!("game_maps/15710.json")),
    (22_380, include_str!("game_maps/22380.json")),
    (39_210, include_str!("game_maps/39210.json")),
    (39_500, include_str!("game_maps/39500.json")),
    (39_510, include_str!("game_maps/39510.json")),
    (110_800, include_str!("game_maps/110800.json")),
    (234_900, include_str!("game_maps/234900.json")),
    (253_230, include_str!("game_maps/253230.json")),
    (264_710, include_str!("game_maps/264710.json")),
    (271_590, include_str!("game_maps/271590.json")),
    (304_240, include_str!("game_maps/304240.json")),
    (305_620, include_str!("game_maps/305620.json")),
    (312_520, include_str!("game_maps/312520.json")),
    (334_940, include_str!("game_maps/334940.json")),
    (335_300, include_str!("game_maps/335300.json")),
    (339_340, include_str!("game_maps/339340.json")),
    (360_830, include_str!("game_maps/360830.json")),
    (367_520, include_str!("game_maps/367520.json")),
    (368_340, include_str!("game_maps/368340.json")),
    (371_660, include_str!("game_maps/371660.json")),
    (377_160, include_str!("game_maps/377160.json")),
    (387_290, include_str!("game_maps/387290.json")),
    (395_620, include_str!("game_maps/395620.json")),
    (400_910, include_str!("game_maps/400910.json")),
    (405_830, include_str!("game_maps/405830.json")),
    (446_840, include_str!("game_maps/446840.json")),
    (458_580, include_str!("game_maps/458580.json")),
    (489_830, include_str!("game_maps/489830.json")),
    (499_170, include_str!("game_maps/499170.json")),
    (500_810, include_str!("game_maps/500810.json")),
    (504_230, include_str!("game_maps/504230.json")),
    (526_870, include_str!("game_maps/526870.json")),
    (553_420, include_str!("game_maps/553420.json")),
    (566_540, include_str!("game_maps/566540.json")),
    (570_940, include_str!("game_maps/570940.json")),
    (692_850, include_str!("game_maps/692850.json")),
    (743_890, include_str!("game_maps/743890.json")),
    (757_310, include_str!("game_maps/757310.json")),
    (785_790, include_str!("game_maps/785790.json")),
    (813_230, include_str!("game_maps/813230.json")),
    (813_630, include_str!("game_maps/813630.json")),
    (814_380, include_str!("game_maps/814380.json")),
    (835_430, include_str!("game_maps/835430.json")),
    (851_100, include_str!("game_maps/851100.json")),
    (881_100, include_str!("game_maps/881100.json")),
    (894_020, include_str!("game_maps/894020.json")),
    (916_730, include_str!("game_maps/916730.json")),
    (952_060, include_str!("game_maps/952060.json")),
    (969_990, include_str!("game_maps/969990.json")),
    (990_080, include_str!("game_maps/990080.json")),
    (1_005_450, include_str!("game_maps/1005450.json")),
    (1_030_300, include_str!("game_maps/1030300.json")),
    (1_046_400, include_str!("game_maps/1046400.json")),
    (1_057_090, include_str!("game_maps/1057090.json")),
    (1_086_940, include_str!("game_maps/1086940.json")),
    (1_150_690, include_str!("game_maps/1150690.json")),
    (1_172_710, include_str!("game_maps/1172710.json")),
    (1_174_180, include_str!("game_maps/1174180.json")),
    (1_203_620, include_str!("game_maps/1203620.json")),
    (1_203_630, include_str!("game_maps/1203630.json")),
    (1_211_020, include_str!("game_maps/1211020.json")),
    (1_231_880, include_str!("game_maps/1231880.json")),
    (1_245_620, include_str!("game_maps/1245620.json")),
    (1_284_190, include_str!("game_maps/1284190.json")),
    (1_284_210, include_str!("game_maps/1284210.json")),
    (1_307_580, include_str!("game_maps/1307580.json")),
    (1_321_440, include_str!("game_maps/1321440.json")),
    (1_326_470, include_str!("game_maps/1326470.json")),
    (1_342_490, include_str!("game_maps/1342490.json")),
    (1_369_630, include_str!("game_maps/1369630.json")),
    (1_371_980, include_str!("game_maps/1371980.json")),
    (1_478_500, include_str!("game_maps/1478500.json")),
    (1_522_870, include_str!("game_maps/1522870.json")),
    (1_546_970, include_str!("game_maps/1546970.json")),
    (1_546_990, include_str!("game_maps/1546990.json")),
    (1_547_000, include_str!("game_maps/1547000.json")),
    (1_562_430, include_str!("game_maps/1562430.json")),
    (1_623_730, include_str!("game_maps/1623730.json")),
    (1_643_320, include_str!("game_maps/1643320.json")),
    (1_657_630, include_str!("game_maps/1657630.json")),
    (1_798_010, include_str!("game_maps/1798010.json")),
    (1_798_020, include_str!("game_maps/1798020.json")),
    (1_799_840, include_str!("game_maps/1799840.json")),
    (1_869_290, include_str!("game_maps/1869290.json")),
    (1_962_700, include_str!("game_maps/1962700.json")),
    (1_985_810, include_str!("game_maps/1985810.json")),
    (1_998_340, include_str!("game_maps/1998340.json")),
    (2_080_690, include_str!("game_maps/2080690.json")),
    (2_107_550, include_str!("game_maps/2107550.json")),
    (2_230_650, include_str!("game_maps/2230650.json")),
    (2_344_520, include_str!("game_maps/2344520.json")),
    (2_358_720, include_str!("game_maps/2358720.json")),
    (2_404_370, include_str!("game_maps/2404370.json")),
    (2_420_110, include_str!("game_maps/2420110.json")),
    (2_661_300, include_str!("game_maps/2661300.json")),
    (2_763_670, include_str!("game_maps/2763670.json")),
    (2_904_040, include_str!("game_maps/2904040.json")),
    (3_286_930, include_str!("game_maps/3286930.json")),
    (3_599_690, include_str!("game_maps/3599690.json")),
    (4_249_100, include_str!("game_maps/4249100.json")),
    (4_249_110, include_str!("game_maps/4249110.json")),
    (4_249_120, include_str!("game_maps/4249120.json")),
];

/// Le même jeu vendu sous un autre appid : sa carte est celle du second.
const SAME: &[(u32, u32)] = &[
    (12_100, 1_546_970),
    (12_110, 1_546_990),
    (12_120, 1_547_000),
    (3_240_220, 271_590),
    (2_300, 2_280),
    (312_060, 39_210),
    (2_390, 3_286_930),
    (72_850, 489_830),
    (611_670, 489_830),
];

pub const MAX_FOUND: usize = 5000;
const ID_LEN: usize = 8;

pub type Found = BTreeSet<String>;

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
struct Category {
    key: String,
    #[serde(default)]
    achievement: Option<String>,
    /// Montrée à l'ouverture. Sans aucune marque : les sortes liées à un succès, sinon toutes.
    #[serde(default)]
    start: bool,
    name: Text,
    /// Combien le jeu en demande, quand ce n'est pas tout.
    #[serde(default)]
    goal: Option<Text>,
}

/// Autre succès lié à une sorte d'objets, en plus de celui écrit dans `Category`. `zone` absente : partout.
/// `point` : l'id du seul objet demandé, comme un boss.
#[derive(Deserialize)]
struct Link {
    achievement: String,
    category: String,
    #[serde(default)]
    zone: Option<String>,
    #[serde(default)]
    point: Option<String>,
}

/// Une image de carte : un jeu en a une seule, ou une par niveau.
#[derive(Deserialize)]
struct Plan {
    key: String,
    name: Text,
    width: u32,
    height: u32,
}

/// `plan` : la carte où se trouve la zone ; absent, c'est la première.
#[derive(Deserialize)]
struct Zone {
    #[serde(flatten)]
    name: Text,
    #[serde(default)]
    plan: Option<String>,
    #[serde(default)]
    at: Option<[f64; 2]>,
}

#[derive(Deserialize)]
struct Point {
    id: String,
    category: String,
    zone: String,
    x: f64,
    y: f64,
    name: Text,
    /// Où chercher exactement, ou le code d'un coffre.
    #[serde(default)]
    hint: Option<Text>,
}

#[derive(Deserialize)]
struct File {
    checked: String,
    credit: String,
    #[serde(default)]
    note: Option<Text>,
    plans: Vec<Plan>,
    categories: Vec<Category>,
    #[serde(default)]
    links: Vec<Link>,
    zones: BTreeMap<String, Zone>,
    points: Vec<Point>,
}

/// `by_hand` : la sauvegarde coche les autres sortes de ce jeu, pas celle-ci.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryView {
    key: String,
    name: String,
    start: bool,
    goal: Option<String>,
    by_hand: bool,
}

/// `zone` et `point` absents : le succès demande tous les objets de la sorte.
#[derive(Debug, PartialEq, Serialize)]
pub struct LinkView {
    achievement: String,
    category: String,
    zone: Option<String>,
    point: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct PlanView {
    key: String,
    name: String,
    width: u32,
    height: u32,
    image: String,
}

/// `at` : où écrire le nom sur la carte ; absent quand la place n'est pas sûre.
#[derive(Debug, PartialEq, Serialize)]
pub struct ZoneView {
    key: String,
    plan: String,
    name: String,
    at: Option<[f64; 2]>,
}

/// `x` et `y` vont de 0 à 1, depuis le coin en haut à gauche de l'image.
#[derive(Debug, PartialEq, Serialize)]
pub struct PointView {
    id: String,
    category: String,
    zone: String,
    plan: String,
    x: f64,
    y: f64,
    name: String,
    hint: Option<String>,
}

/// `reads_save` : Ludex sait cocher cette carte avec la sauvegarde du jeu. `save_limit` : ce qu'il n'y lit pas.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MapView {
    appid: u32,
    reads_save: bool,
    save_limit: Option<String>,
    checked: String,
    credit: String,
    note: Option<String>,
    plans: Vec<PlanView>,
    categories: Vec<CategoryView>,
    links: Vec<LinkView>,
    zones: Vec<ZoneView>,
    points: Vec<PointView>,
    found: Found,
}

pub fn map_of(appid: u32) -> u32 {
    SAME.iter().find(|(id, _)| *id == appid).map_or(appid, |(_, map)| *map)
}

fn file_of(appid: u32) -> Option<File> {
    let map = map_of(appid);
    FILES.iter().find(|(id, _)| *id == map).and_then(|(_, raw)| serde_json::from_str(raw).ok())
}

/// `without` : sortes de points laissées de côté.
#[cfg(test)]
pub fn point_ids(appid: u32, without: &[&str]) -> HashSet<String> {
    file_of(appid).map(|f| f.points.into_iter().filter(|p| !without.contains(&p.category.as_str())).map(|p| p.id).collect()).unwrap_or_default()
}

/// Les sortes dont aucun point n'est relié à la sauvegarde.
fn by_hand(file: &File, linked: &HashSet<String>) -> HashSet<String> {
    let read: HashSet<&str> = file.points.iter().filter(|p| linked.contains(&p.id)).map(|p| p.category.as_str()).collect();
    file.categories.iter().filter(|c| !read.contains(c.key.as_str())).map(|c| c.key.clone()).collect()
}

/// Nom du jeu, écrit devant les droits, et sortes de points que la sauvegarde ne coche pas.
pub fn read_from_save(map: u32, linked: &HashSet<String>) -> Option<(String, Vec<String>)> {
    let file = file_of(map)?;
    let (title, _) = file.credit.split_once(" © ")?;
    let hands = by_hand(&file, linked);
    Some((title.to_string(), file.categories.into_iter().filter(|c| hands.contains(&c.key)).map(|c| c.name.read()).collect()))
}

fn view(appid: u32, file: File, found: &Found) -> MapView {
    let map = map_of(appid);
    let linked = crate::map_saves::linked(map);
    let by_hand = linked.as_ref().map(|l| by_hand(&file, l)).unwrap_or_default();
    let known: HashSet<&str> = file.points.iter().map(|p| p.id.as_str()).collect();
    let found = found.iter().filter(|f| known.contains(f.as_str())).cloned().collect();
    let first = file.plans.first().map(|p| p.key.clone()).unwrap_or_default();
    let plans: BTreeMap<String, String> = file.zones.iter().map(|(key, z)| (key.clone(), z.plan.clone().unwrap_or_else(|| first.clone()))).collect();
    let plan_of = |zone: &str| plans.get(zone).cloned().unwrap_or_default();
    let links = file
        .categories
        .iter()
        .filter_map(|c| Some(LinkView { achievement: c.achievement.clone()?, category: c.key.clone(), zone: None, point: None }))
        .chain(file.links.into_iter().map(|l| LinkView { achievement: l.achievement, category: l.category, zone: l.zone, point: l.point }))
        .collect();
    MapView {
        appid: map,
        reads_save: linked.is_some(),
        save_limit: crate::map_saves::limit(map),
        checked: file.checked,
        credit: file.credit,
        note: file.note.map(Text::read),
        plans: file.plans.into_iter().map(|p| PlanView { image: crate::map_images::url(map, &p.key).unwrap_or_default(), key: p.key, name: p.name.read(), width: p.width, height: p.height }).collect(),
        categories: file.categories.into_iter().map(|c| CategoryView { by_hand: by_hand.contains(&c.key), key: c.key, name: c.name.read(), start: c.start, goal: c.goal.map(Text::read) }).collect(),
        links,
        zones: file.zones.into_iter().map(|(key, z)| ZoneView { plan: plan_of(&key), key, name: z.name.read(), at: z.at }).collect(),
        points: file
            .points
            .into_iter()
            .map(|p| PointView { id: p.id, category: p.category, plan: plan_of(&p.zone), zone: p.zone, x: p.x, y: p.y, name: p.name.read(), hint: p.hint.map(Text::read) })
            .collect(),
        found,
    }
}

fn point_ok(id: &str) -> bool {
    id.len() == ID_LEN && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// Une coche dont le point a quitté la carte reste enregistrée : il peut revenir avec une autre version.
pub fn clean_found(found: impl IntoIterator<Item = String>) -> Found {
    let mut seen = HashSet::new();
    found.into_iter().filter(|f| point_ok(f) && seen.insert(f.clone())).take(MAX_FOUND).collect()
}

pub fn read_found<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, Found>, D::Error> {
    let raw = serde_json::Value::deserialize(d)?;
    Ok(raw
        .as_object()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|(id, v)| {
            let list = v.as_array()?.iter().filter_map(|f| f.as_str().map(str::to_string));
            Some((id, clean_found(list)))
        })
        .filter(|(_, found)| !found.is_empty())
        .collect())
}

#[tauri::command]
pub async fn game_map(app: AppHandle, id: String) -> Result<Option<MapView>, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let game = crate::find_game(&state, &id)?;
        let Some((appid, file)) = source_of(&game).and_then(|a| Some((a, file_of(a)?))) else { return Ok(None) };
        let found = lock(&state.data)?.map_found.get(&game.id).cloned().unwrap_or_default();
        Ok(Some(view(appid, file, &found)))
    })
    .await
}

/// Tout ou rien : un seul point inconnu refuse la demande entière.
fn tick(found: &mut Found, file: &File, points: Vec<String>, value: bool) -> Result<(), String> {
    let known: HashSet<&str> = file.points.iter().map(|p| p.id.as_str()).collect();
    if points.iter().any(|p| !known.contains(p.as_str())) {
        return Err(tr!("Ce point n'est pas sur la carte de ce jeu.", "This point isn't on this game's map."));
    }
    for point in points {
        if value { found.insert(point) } else { found.remove(&point) };
    }
    // Liste pleine : les points inconnus partent, sinon la relecture couperait dans les vrais.
    if found.len() > MAX_FOUND {
        found.retain(|f| known.contains(f.as_str()));
    }
    Ok(())
}

#[tauri::command]
pub async fn set_map_found(app: AppHandle, id: String, points: Vec<String>, value: bool) -> Result<(), String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let game = crate::find_game(&state, &id)?;
        let file = source_of(&game).and_then(file_of).ok_or_else(|| tr!("Ludex n'a pas de carte pour ce jeu.", "Ludex has no map for this game."))?;
        lock(&state.data)?.change(&state.data_path, |data| {
            let mut found = data.map_found.get(&game.id).cloned().unwrap_or_default();
            tick(&mut found, &file, points, value)?;
            data.set_map_found(&game.id, found);
            Ok(())
        })
    })
    .await
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MapHelp {
    Photos,
    Video,
}

/// Recherche dans le navigateur, avec les noms anglais : ce sont eux qui donnent le plus de résultats.
fn help_url(target: MapHelp, title: &str, file: &File, point: &str) -> Option<String> {
    let p = file.points.iter().find(|p| p.id == point)?;
    let kind = file.categories.iter().find(|c| c.key == p.category).map(|c| c.name.en.as_str());
    let zone = file.zones.get(&p.zone).map(|z| z.name.en.as_str());
    let mut words = vec![title];
    for word in [Some(p.name.en.as_str()), kind, zone, Some("location")].into_iter().flatten() {
        if !words.iter().any(|w| w.to_lowercase().contains(&word.to_lowercase())) {
            words.push(word);
        }
    }
    let query = words.join(" ");
    let (base, key) = match target {
        MapHelp::Photos => (crate::achievement_guides::WEB_SEARCH, "q"),
        MapHelp::Video => (crate::achievement_guides::VIDEO_SEARCH, "search_query"),
    };
    let mut url = url::Url::parse(base).ok()?;
    url.query_pairs_mut().append_pair(key, &query);
    if target == MapHelp::Photos {
        url.query_pairs_mut().append_pair("iax", "images").append_pair("ia", "images");
    }
    Some(url.into())
}

/// Le front n'envoie que l'id du jeu et celui du point : l'adresse se construit ici.
#[tauri::command]
pub async fn open_map_help(app: AppHandle, id: String, point: String, target: MapHelp) -> Result<(), String> {
    blocking(move || {
        let game = crate::find_game(&app.state::<AppState>(), &id)?;
        let url = source_of(&game)
            .and_then(file_of)
            .and_then(|file| help_url(target, &game.title, &file, &point))
            .ok_or_else(|| tr!("Ce point n'est pas sur la carte de ce jeu.", "This point isn't on this game's map."))?;
        crate::achievement_guides::open(&app, url)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    const SILKSONG: u32 = 1_030_300;

    /// Règles d'écriture d'une carte, pour tous les jeux.
    #[test]
    fn cartes_bien_ecrites() {
        for (appid, raw) in FILES {
            let file: File = serde_json::from_str(raw).unwrap_or_else(|e| panic!("{appid} : {e}"));
            assert!(file.checked.len() == 10 && file.credit.contains('©') && !file.plans.is_empty(), "{appid}");
            assert!(file.note.as_ref().is_none_or(|n| !n.fr.is_empty() && !n.en.is_empty()), "{appid}");
            let inside = |v: f64| (0.0..=1.0).contains(&v);
            let fits = |t: &Text, at: &str, max: usize| {
                for s in [&t.fr, &t.en] {
                    assert!(!s.trim().is_empty() && s.chars().count() <= max && !s.contains('\u{2014}'), "{appid} {at} : {s}");
                }
            };
            let text = |t: &Text, at: &str| fits(t, at, 80);
            let categories: HashSet<&str> = file.categories.iter().map(|c| c.key.as_str()).collect();
            assert_eq!(categories.len(), file.categories.len(), "{appid} : catégorie en double");
            for c in &file.categories {
                text(&c.name, &c.key);
                c.goal.iter().for_each(|g| text(g, &c.key));
                assert!(file.points.iter().any(|p| p.category == c.key), "{appid} {} : catégorie vide", c.key);
                assert!(c.achievement.as_deref().is_none_or(crate::achievement_guides::api_name_ok), "{appid} {}", c.key);
            }
            let mut links = HashSet::new();
            for l in &file.links {
                assert!(links.insert((&l.achievement, &l.category, &l.zone, &l.point)), "{appid} {} : lié deux fois", l.achievement);
                assert!(crate::achievement_guides::api_name_ok(&l.achievement), "{appid} {}", l.achievement);
                assert!(file.points.iter().any(|p| p.category == l.category && l.zone.as_ref().is_none_or(|z| p.zone == *z) && l.point.as_ref().is_none_or(|id| p.id == *id)), "{appid} {} : aucun point", l.achievement);
            }
            let plans: HashSet<&str> = file.plans.iter().map(|p| p.key.as_str()).collect();
            assert_eq!(plans.len(), file.plans.len(), "{appid} : carte en double");
            for p in &file.plans {
                text(&p.name, &p.key);
                assert!(p.width > 0 && p.height > 0, "{appid} {}", p.key);
                assert!(crate::map_images::url(*appid, &p.key).is_some(), "{appid} {} : image absente", p.key);
            }
            for (key, z) in &file.zones {
                text(&z.name, key);
                assert!(z.plan.as_deref().is_none_or(|p| plans.contains(p)), "{appid} {key} : carte inconnue");
                assert!(z.at.is_none_or(|[x, y]| inside(x) && inside(y)), "{appid} {key} : hors de la carte");
                assert!(file.points.iter().any(|p| p.zone == *key), "{appid} {key} : zone vide");
            }
            let mut seen = HashSet::new();
            for p in &file.points {
                text(&p.name, &p.id);
                p.hint.iter().for_each(|h| fits(h, &p.id, 300));
                assert!(point_ok(&p.id) && seen.insert(p.id.as_str()), "{appid} {} : id en double ou mal écrit", p.id);
                assert!(categories.contains(p.category.as_str()) && file.zones.contains_key(&p.zone), "{appid} {}", p.id);
                assert!(inside(p.x) && inside(p.y), "{appid} {} : hors de la carte", p.id);
            }
            assert!(seen.len() <= MAX_FOUND, "{appid}");
        }
    }

    #[test]
    fn une_reedition_montre_la_carte_du_meme_jeu() {
        for (other, map) in SAME {
            assert!(!FILES.iter().any(|(id, _)| id == other), "{other}");
            let file = file_of(*other).unwrap_or_else(|| panic!("{other}"));
            assert_eq!(view(*other, file, &Found::new()).appid, *map, "l'image est celle du jeu d'origine");
        }
    }

    #[test]
    fn gta_vi_a_sa_carte_sans_appid_steam() {
        let v = view(crate::achievement_lists::GTA_VI, file_of(crate::achievement_lists::GTA_VI).unwrap(), &Found::new());
        assert!(v.links.iter().any(|l| l.achievement == "GTAVI_31") && v.categories.iter().any(|c| c.start) && v.categories.iter().any(|c| !c.start));
    }

    #[test]
    fn cocher_puis_decocher_un_point_de_la_carte() {
        let file = file_of(SILKSONG).unwrap();
        let point = file.points[0].id.clone();
        let mut found = Found::new();
        tick(&mut found, &file, vec![point.clone(), point.clone()], true).unwrap();
        assert_eq!(found, Found::from([point.clone()]));
        let other = file.points[1].id.clone();
        for unknown in ["00000000", "../secret"] {
            assert!(tick(&mut found, &file, vec![other.clone(), unknown.into()], true).is_err());
        }
        assert_eq!(found, Found::from([point.clone()]), "rien de coché quand un point est refusé");
        tick(&mut found, &file, vec![point], false).unwrap();
        assert!(found.is_empty());
    }

    #[test]
    fn la_recherche_ne_vise_que_duckduckgo_et_youtube() {
        let mut file = file_of(SILKSONG).unwrap();
        let id = file.points[0].id.clone();
        file.points[0].name.en = "Chest & key?q=#1".into();
        let photos = help_url(MapHelp::Photos, "Jeu &ia=web", &file, &id).unwrap();
        assert!(photos.starts_with("https://duckduckgo.com/?q=Jeu+%26ia%3Dweb+Chest+%26+key%3Fq%3D%231+"), "{photos}");
        assert!(photos.ends_with("+location&iax=images&ia=images"), "{photos}");
        let video = help_url(MapHelp::Video, "Silksong", &file, &id).unwrap();
        assert!(video.starts_with("https://www.youtube.com/results?search_query=Silksong+Chest"), "{video}");
        for unknown in ["00000000", "https://example.com", ""] {
            assert_eq!(help_url(MapHelp::Photos, "Silksong", &file, unknown), None);
        }
    }

    #[test]
    fn des_points_inconnus_ne_chassent_jamais_un_vrai() {
        let file = file_of(SILKSONG).unwrap();
        let point = file.points[0].id.clone();
        let mut found = clean_found((0..=MAX_FOUND).map(|n| format!("{n:08x}")));
        assert_eq!(found.len(), MAX_FOUND);
        tick(&mut found, &file, vec![point.clone()], true).unwrap();
        assert_eq!(clean_found(found), Found::from([point]));
        let twice = (0..MAX_FOUND).flat_map(|n| [format!("{n:08x}"), format!("{n:08x}")]);
        assert_eq!(clean_found(twice).len(), MAX_FOUND, "un doublon ne compte pas");
    }

    #[test]
    fn la_vue_ne_compte_que_les_points_de_la_carte() {
        let file = file_of(SILKSONG).unwrap();
        let (point, total) = (file.points[0].id.clone(), file.points.len());
        let v = view(SILKSONG, file, &Found::from([point.clone(), "00000000".into()]));
        assert_eq!(v.found, Found::from([point]));
        assert_eq!(v.points.len(), total);
        assert!(file_of(1).is_none());
    }

    #[test]
    fn coches_abimees_ignorees_sans_perdre_les_autres() {
        #[derive(Deserialize)]
        struct Data {
            #[serde(deserialize_with = "read_found")]
            found: BTreeMap<String, Found>,
        }
        let raw = r#"{"found":{"steam:1":["0a1b2c3d",4,"ABC","0a1b2c3d"],"steam:2":"non","steam:3":["x"]}}"#;
        for broken in [r#"{"found":[]}"#, r#"{"found":null}"#, r#"{"found":"x"}"#] {
            assert!(serde_json::from_str::<Data>(broken).unwrap().found.is_empty(), "{broken}");
        }
        let data: Data = serde_json::from_str(raw).unwrap();
        assert_eq!(data.found, BTreeMap::from([("steam:1".to_string(), Found::from(["0a1b2c3d".to_string()]))]));
    }
}
