//! Cartes interactives pour le 100 % : un fichier par appid Steam, embarqué dans l'app.
//! L'image de la carte reste côté front ; ici, les points à trouver et ceux déjà cochés.

use crate::achievement_lists::source_of;
use crate::{blocking, lock, AppState};
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashSet};
use tauri::{AppHandle, Manager};

const FILES: &[(u32, &str)] = &[
    (813_630, include_str!("game_maps/813630.json")),
    (990_080, include_str!("game_maps/990080.json")),
    (1_030_300, include_str!("game_maps/1030300.json")),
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
    name: Text,
}

#[derive(Deserialize)]
struct Zone {
    #[serde(flatten)]
    name: Text,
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
}

#[derive(Deserialize)]
struct File {
    checked: String,
    credit: String,
    #[serde(default)]
    note: Option<Text>,
    width: u32,
    height: u32,
    categories: Vec<Category>,
    zones: BTreeMap<String, Zone>,
    points: Vec<Point>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct CategoryView {
    key: String,
    name: String,
    achievement: Option<String>,
}

/// `at` : où écrire le nom sur la carte ; absent quand la place n'est pas sûre.
#[derive(Debug, PartialEq, Serialize)]
pub struct ZoneView {
    key: String,
    name: String,
    at: Option<[f64; 2]>,
}

/// `x` et `y` vont de 0 à 1, depuis le coin en haut à gauche de l'image.
#[derive(Debug, PartialEq, Serialize)]
pub struct PointView {
    id: String,
    category: String,
    zone: String,
    x: f64,
    y: f64,
    name: String,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct MapView {
    appid: u32,
    checked: String,
    credit: String,
    note: Option<String>,
    width: u32,
    height: u32,
    categories: Vec<CategoryView>,
    zones: Vec<ZoneView>,
    points: Vec<PointView>,
    found: Found,
}

fn file_of(appid: u32) -> Option<File> {
    FILES.iter().find(|(id, _)| *id == appid).and_then(|(_, raw)| serde_json::from_str(raw).ok())
}

fn view(appid: u32, file: File, found: &Found) -> MapView {
    let known: HashSet<&str> = file.points.iter().map(|p| p.id.as_str()).collect();
    let found = found.iter().filter(|f| known.contains(f.as_str())).cloned().collect();
    MapView {
        appid,
        checked: file.checked,
        credit: file.credit,
        note: file.note.map(Text::read),
        width: file.width,
        height: file.height,
        categories: file.categories.into_iter().map(|c| CategoryView { key: c.key, name: c.name.read(), achievement: c.achievement }).collect(),
        zones: file.zones.into_iter().map(|(key, z)| ZoneView { key, name: z.name.read(), at: z.at }).collect(),
        points: file
            .points
            .into_iter()
            .map(|p| PointView { id: p.id, category: p.category, zone: p.zone, x: p.x, y: p.y, name: p.name.read() })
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

#[cfg(test)]
mod tests {
    use super::*;

    const SILKSONG: u32 = 1_030_300;

    /// Règles d'écriture d'une carte, pour tous les jeux.
    #[test]
    fn cartes_bien_ecrites() {
        for (appid, raw) in FILES {
            let file: File = serde_json::from_str(raw).unwrap_or_else(|e| panic!("{appid} : {e}"));
            assert!(file.checked.len() == 10 && file.credit.contains('©') && file.width > 0 && file.height > 0, "{appid}");
            assert!(file.note.as_ref().is_none_or(|n| !n.fr.is_empty() && !n.en.is_empty()), "{appid}");
            let inside = |v: f64| (0.0..=1.0).contains(&v);
            let text = |t: &Text, at: &str| {
                for s in [&t.fr, &t.en] {
                    assert!(!s.trim().is_empty() && s.chars().count() <= 80 && !s.contains('\u{2014}'), "{appid} {at} : {s}");
                }
            };
            let categories: HashSet<&str> = file.categories.iter().map(|c| c.key.as_str()).collect();
            assert_eq!(categories.len(), file.categories.len(), "{appid} : catégorie en double");
            for c in &file.categories {
                text(&c.name, &c.key);
                assert!(file.points.iter().any(|p| p.category == c.key), "{appid} {} : catégorie vide", c.key);
                assert!(c.achievement.as_deref().is_none_or(crate::achievement_guides::api_name_ok), "{appid} {}", c.key);
            }
            for (key, z) in &file.zones {
                text(&z.name, key);
                assert!(z.at.is_none_or(|[x, y]| inside(x) && inside(y)), "{appid} {key} : hors de la carte");
                assert!(file.points.iter().any(|p| p.zone == *key), "{appid} {key} : zone vide");
            }
            let mut seen = HashSet::new();
            for p in &file.points {
                text(&p.name, &p.id);
                assert!(point_ok(&p.id) && seen.insert(p.id.as_str()), "{appid} {} : id en double ou mal écrit", p.id);
                assert!(categories.contains(p.category.as_str()) && file.zones.contains_key(&p.zone), "{appid} {}", p.id);
                assert!(inside(p.x) && inside(p.y), "{appid} {} : hors de la carte", p.id);
            }
            assert!(seen.len() <= MAX_FOUND, "{appid}");
        }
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
