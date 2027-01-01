//! La carte interactive se coche avec la sauvegarde du jeu : Ludex la lit, ne l'écrit jamais, et
//! n'enregistre pas ce qu'il y trouve. Le front n'envoie que l'id du jeu et la clé d'une partie
//! de la liste faite ici.

mod ender_lilies;
mod hogwarts;
mod just_cause;
mod kraken;
mod palworld;
mod planet_crafter;
mod unity;
mod unreal;

use crate::saves::Env;
use crate::{blocking, AppState};
use serde::Serialize;
use std::cmp::Reverse;
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const MAX_FILE: u64 = 64 << 20;
const MAX_TITLE: u64 = 1 << 20;
const MAX_FOLDERS: usize = 50;
const MAX_SLOTS: usize = 30;

/// Ce qu'une sauvegarde dit de la partie, pour la reconnaître dans la liste.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Details {
    name: Option<String>,
    minutes: Option<u64>,
    percent: Option<u32>,
}

/// Une sauvegarde ouverte. `key` : une condition des fichiers de `map_saves/`.
pub trait Progress {
    fn has(&self, key: &str) -> bool;
    fn details(&self) -> Details;
}

#[derive(Clone, Copy)]
enum Base {
    Local,
    LocalLow,
    /// `userdata` de Steam : un dossier par compte.
    Steam,
}

#[derive(Clone, Copy, PartialEq)]
enum Naming {
    /// `user1.dat` à `user4.dat`.
    Numbered,
    /// `GameSlot_0.sav` à `GameSlot_9.sav` : le jeu compte à partir de 1.
    GameSlot,
    /// `HL-00-12.sav` : personnage, puis emplacement. Seul le plus récent de chaque personnage compte.
    PerCharacter,
    /// Tout fichier de cette extension, le nom du fichier servant de nom. Les réglages du jeu sont écartés.
    Any(&'static str),
    /// Le fichier du joueur qui a créé le monde : les autres sont ses invités.
    Host,
}

/// Nom de la partie, lu dans un autre fichier que la sauvegarde.
type Title = fn(&[u8]) -> Option<String>;

struct Source {
    /// Appid de la carte.
    map: u32,
    links: &'static str,
    base: Base,
    folders: &'static [&'static str],
    /// Niveaux de dossiers à parcourir avant les sauvegardes : un par compte, puis un par monde.
    levels: u8,
    /// Dossiers fixes après ces niveaux.
    inner: &'static [&'static str],
    naming: Naming,
    read: fn(&[u8]) -> Option<Box<dyn Progress>>,
    /// Fichier qui donne ce nom, un dossier au-dessus des sauvegardes.
    title: Option<(&'static str, Title)>,
}

const SOURCES: &[Source] = &[
    Source {
        map: 367_520,
        links: include_str!("map_saves/367520.json"),
        base: Base::LocalLow,
        folders: &["Team Cherry", "Hollow Knight"],
        levels: 0,
        inner: &[],
        naming: Naming::Numbered,
        read: unity::read,
        title: None,
    },
    Source {
        map: 1_030_300,
        links: include_str!("map_saves/1030300.json"),
        base: Base::LocalLow,
        folders: &["Team Cherry", "Hollow Knight Silksong"],
        levels: 1,
        inner: &[],
        naming: Naming::Numbered,
        read: unity::read,
        title: None,
    },
    Source {
        map: 990_080,
        links: include_str!("map_saves/990080.json"),
        base: Base::Local,
        folders: &["Hogwarts Legacy", "Saved", "SaveGames"],
        levels: 1,
        inner: &[],
        naming: Naming::PerCharacter,
        read: hogwarts::read,
        title: None,
    },
    Source {
        map: 813_630,
        links: include_str!("map_saves/813630.json"),
        base: Base::Local,
        folders: &["Supraland", "Saved", "SaveGames"],
        levels: 0,
        inner: &[],
        naming: Naming::Any(".sav"),
        read: unreal::read,
        title: None,
    },
    Source {
        map: 1_522_870,
        links: include_str!("map_saves/1522870.json"),
        base: Base::Local,
        folders: &["SupralandSIU", "Saved", "SaveGames"],
        levels: 0,
        inner: &[],
        naming: Naming::Any(".sav"),
        read: unreal::read,
        title: None,
    },
    Source {
        map: 1_369_630,
        links: include_str!("map_saves/1369630.json"),
        base: Base::Local,
        folders: &["EnderLilies", "Saved", "SaveGames"],
        levels: 0,
        inner: &[],
        naming: Naming::GameSlot,
        read: ender_lilies::read,
        title: None,
    },
    Source {
        map: 8_190,
        links: include_str!("map_saves/8190.json"),
        base: Base::Steam,
        folders: &["userdata"],
        levels: 1,
        inner: &["8190", "remote"],
        naming: Naming::Any(".sav"),
        read: just_cause::read,
        title: None,
    },
    Source {
        map: 1_623_730,
        links: include_str!("map_saves/1623730.json"),
        base: Base::Local,
        folders: &["Pal", "Saved", "SaveGames"],
        levels: 2,
        inner: &["Players"],
        naming: Naming::Host,
        read: palworld::read,
        title: Some(("LevelMeta.sav", palworld::world)),
    },
    Source {
        map: 1_284_190,
        links: include_str!("map_saves/1284190.json"),
        base: Base::LocalLow,
        folders: &["MijuGames", "Planet Crafter"],
        levels: 0,
        inner: &[],
        naming: Naming::Any(".json"),
        read: planet_crafter::read,
        title: None,
    },
];

/// Points de la carte, chacun avec ses conditions : une seule vraie suffit.
type Links = BTreeMap<String, Vec<String>>;

impl Source {
    fn links(&self) -> Links {
        serde_json::from_str(self.links).unwrap_or_default()
    }
}

/// `group` : deux fichiers du même groupe sont la même partie. `number` : celui que le jeu affiche.
#[derive(Debug, PartialEq)]
struct Name {
    group: String,
    number: Option<u32>,
    label: Option<String>,
}

fn name_of(naming: Naming, file: &str) -> Option<Name> {
    match naming {
        Naming::Numbered => {
            let number = file.strip_prefix("user")?.strip_suffix(".dat")?.parse().ok().filter(|n| (1..=4).contains(n))?;
            Some(Name { group: file.into(), number: Some(number), label: None })
        }
        Naming::GameSlot => {
            let slot: u32 = file.strip_prefix("GameSlot_")?.strip_suffix(".sav")?.parse().ok().filter(|n| *n <= 9)?;
            Some(Name { group: file.into(), number: Some(slot + 1), label: None })
        }
        Naming::PerCharacter => {
            let (who, slot) = file.strip_prefix("HL-")?.strip_suffix(".sav")?.split_once('-')?;
            let digits = |s: &str| !s.is_empty() && s.len() <= 4 && s.bytes().all(|b| b.is_ascii_digit());
            (digits(who) && digits(slot)).then(|| Name { group: who.into(), number: who.parse().ok().map(|n: u32| n + 1), label: None })
        }
        Naming::Host => (file == "00000000000000000000000000000001.sav").then(|| Name { group: file.into(), number: Some(1), label: None }),
        Naming::Any(end) => {
            let stem = file.strip_suffix(end).filter(|s| !s.is_empty())?;
            Some(Name { group: file.into(), number: None, label: Some(stem.into()) })
        }
    }
}

#[derive(Clone, PartialEq)]
struct Stamp {
    modified: SystemTime,
    size: u64,
}

struct Candidate {
    path: PathBuf,
    key: String,
    name: Name,
    stamp: Stamp,
}

/// Le front garde cette clé : elle ne dit rien du compte ni du chemin.
fn key_of(folder: &str, group: &str) -> String {
    let hash = ring::digest::digest(&ring::digest::SHA256, format!("{folder}/{group}").as_bytes());
    hash.as_ref().iter().take(6).map(|b| format!("{b:02x}")).collect()
}

/// Vrais fichiers et vrais dossiers seulement : un lien pourrait mener ailleurs.
fn entries(dir: &Path, folders: bool) -> Vec<(String, PathBuf)> {
    let wanted = |e: &fs::DirEntry| e.file_type().is_ok_and(|t| if folders { t.is_dir() } else { t.is_file() });
    fs::read_dir(dir).into_iter().flatten().flatten().filter(wanted).filter_map(|e| Some((e.file_name().into_string().ok()?, e.path()))).collect()
}

/// Une entrée par partie, de la plus récente à la plus ancienne.
fn candidates(source: &Source, env: &Env) -> Vec<Candidate> {
    let base = match source.base {
        Base::Local => &env.local_app_data,
        Base::LocalLow => &env.local_low,
        Base::Steam => &env.steam_root,
    };
    let Some(dir) = base.as_ref().map(|b| source.folders.iter().fold(b.clone(), |dir, part| dir.join(part))) else { return Vec::new() };
    let mut folders = vec![(String::new(), dir)];
    for _ in 0..source.levels {
        let below = |(name, dir): (String, PathBuf)| entries(&dir, true).into_iter().map(move |(f, path)| (if name.is_empty() { f } else { format!("{name}/{f}") }, path));
        folders = folders.into_iter().flat_map(below).take(MAX_FOLDERS).collect();
    }
    let mut all: Vec<Candidate> = Vec::new();
    for (folder, dir) in folders {
        let dir = source.inner.iter().fold(dir, |dir, part| dir.join(part));
        for (file, path) in entries(&dir, false) {
            let Some(name) = name_of(source.naming, &file) else { continue };
            let Ok(meta) = fs::metadata(&path) else { continue };
            let Ok(modified) = meta.modified() else { continue };
            if meta.len() == 0 || meta.len() > MAX_FILE {
                continue;
            }
            all.push(Candidate { key: key_of(&folder, &name.group), path, name, stamp: Stamp { modified, size: meta.len() } });
        }
    }
    all.sort_by(|a, b| (Reverse(a.stamp.modified), &a.path).cmp(&(Reverse(b.stamp.modified), &b.path)));
    let mut seen = std::collections::HashSet::new();
    all.retain(|c| seen.insert(c.key.clone()));
    all.truncate(MAX_SLOTS);
    all
}

struct Reading {
    details: Details,
    found: Vec<String>,
}

fn read(source: &Source, path: &Path) -> Option<Reading> {
    let save = (source.read)(&fs::read(path).ok()?)?;
    let mut details = save.details();
    if let Some((file, title)) = source.title {
        let beside = path.parent()?.parent()?.join(file);
        let small = fs::metadata(&beside).is_ok_and(|m| m.is_file() && m.len() < MAX_TITLE);
        details.name = small.then(|| fs::read(&beside).ok()).flatten().and_then(|raw| title(&raw)).or(details.name);
    }
    let found = source.links().into_iter().filter(|(_, any)| any.iter().any(|key| save.has(key))).map(|(point, _)| point).collect();
    Some(Reading { details, found })
}

/// Dernière lecture de chaque fichier : la carte redemande souvent, le fichier change peu.
type Cache = HashMap<PathBuf, (Stamp, Option<Arc<Reading>>)>;
static CACHE: Mutex<Option<Cache>> = Mutex::new(None);

/// Un fichier pris en pleine écriture par le jeu ne s'ouvre pas : la lecture d'avant reste.
fn cached(cache: &mut Cache, source: &Source, c: &Candidate) -> Option<Arc<Reading>> {
    let before = cache.get(&c.path);
    if let Some((_, reading)) = before.filter(|(stamp, _)| *stamp == c.stamp) {
        return reading.clone();
    }
    let reading = read(source, &c.path).map(Arc::new).or_else(|| before.and_then(|(_, r)| r.clone()));
    cache.insert(c.path.clone(), (c.stamp.clone(), reading.clone()));
    reading
}

/// `modified` en millisecondes depuis 1970. `readable` faux : Ludex n'a pas su ouvrir ce fichier.
#[derive(Debug, PartialEq, Serialize)]
pub struct SlotView {
    key: String,
    number: Option<u32>,
    name: Option<String>,
    modified: u64,
    minutes: Option<u64>,
    percent: Option<u32>,
    readable: bool,
}

/// `found` : les points ramassés dans la partie `slot`.
#[derive(Debug, PartialEq, Serialize)]
pub struct SaveView {
    slots: Vec<SlotView>,
    slot: String,
    found: Vec<String>,
}

/// Une partie demandée qui n'existe plus laisse la place à la plus récente.
fn view(source: &Source, env: &Env, cache: &mut Cache, wanted: Option<&str>) -> Option<SaveView> {
    let all: Vec<(Candidate, Option<Arc<Reading>>)> = candidates(source, env)
        .into_iter()
        .map(|c| {
            let reading = cached(cache, source, &c);
            (c, reading)
        })
        .filter(|(c, reading)| reading.is_some() || c.name.label.is_none())
        .collect();
    let (slot, reading) = all
        .iter()
        .find(|(c, _)| Some(c.key.as_str()) == wanted)
        .or_else(|| all.iter().find(|(_, r)| r.is_some()))
        .or_else(|| all.first())
        .map(|(c, r)| (c.key.clone(), r.clone()))?;
    let slots = all
        .into_iter()
        .map(|(c, reading)| {
            let details = reading.as_ref().map(|r| r.details.clone()).unwrap_or_default();
            SlotView {
                key: c.key,
                number: c.name.number,
                name: details.name.or(c.name.label),
                modified: c.stamp.modified.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64),
                minutes: details.minutes,
                percent: details.percent,
                readable: reading.is_some(),
            }
        })
        .collect();
    Some(SaveView { slots, slot, found: reading.map(|r| r.found.clone()).unwrap_or_default() })
}

/// `None` : Ludex ne sait pas lire les sauvegardes de ce jeu, ou il n'y en a pas sur ce PC.
#[tauri::command]
pub async fn map_save(app: AppHandle, id: String, slot: Option<String>) -> Result<Option<SaveView>, String> {
    blocking(move || {
        let game = crate::find_game(&app.state::<AppState>(), &id)?;
        let map = crate::achievement_lists::source_of(&game).map(crate::game_maps::map_of);
        let Some(source) = SOURCES.iter().find(|s| Some(s.map) == map) else { return Ok(None) };
        let mut cache = CACHE.lock().unwrap_or_else(|e| e.into_inner());
        Ok(view(source, &Env::system(), cache.get_or_insert_default(), slot.as_deref()))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    struct Dir(PathBuf);

    impl Dir {
        fn new(name: &str) -> Dir {
            let dir = std::env::temp_dir().join(format!("ludex-test-map-saves-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            Dir(dir)
        }

        fn env(&self) -> Env {
            Env { local_low: Some(self.0.clone()), local_app_data: Some(self.0.clone()), steam_root: Some(self.0.clone()), ..Env::default() }
        }

        /// `age` : secondes écoulées depuis l'écriture.
        fn write(&self, path: &str, data: &[u8], age: u64) {
            let path = self.0.join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, data).unwrap();
            fs::File::options().write(true).open(&path).unwrap().set_modified(SystemTime::now() - Duration::from_secs(age)).unwrap();
        }
    }

    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn source(map: u32) -> &'static Source {
        SOURCES.iter().find(|s| s.map == map).unwrap()
    }

    fn silksong(pairs: &[(&str, &str)], seconds: u32) -> Vec<u8> {
        let list: Vec<_> = pairs.iter().map(|(scene, id)| serde_json::json!({ "SceneName": scene, "ID": id, "Value": true })).collect();
        unity::tests::seal(&serde_json::json!({ "playerData": { "playTime": seconds }, "sceneData": { "persistentBools": { "serializedList": list } } }))
    }

    /// Un point de Silksong qui se lit dans une salle, et sa condition.
    fn room_point(skip: usize) -> (String, (String, String)) {
        let (point, any) = source(1_030_300).links().into_iter().filter(|(_, any)| any.len() == 1 && !any[0].contains(':')).nth(skip).unwrap();
        let (scene, id) = any[0].split_once('/').unwrap();
        (point, (scene.into(), id.into()))
    }

    /// Sortes de points que la sauvegarde ne permet pas de cocher à coup sûr, ou qui reviennent.
    const BY_HAND: &[(u32, &[&str])] = &[(8_190, &["place", "bridge", "base"]), (1_623_730, &["skilltree"])];

    #[test]
    fn chaque_lien_vise_un_point_de_la_carte() {
        for s in SOURCES {
            let points = crate::game_maps::point_ids(s.map, BY_HAND.iter().find(|(map, _)| *map == s.map).map_or(&[], |(_, kinds)| kinds));
            let links: Links = serde_json::from_str(s.links).unwrap();
            assert!(links.len() * 10 >= points.len() * 9, "{} : {} liens pour {} points", s.map, links.len(), points.len());
            for (point, any) in links {
                assert!(points.contains(&point), "{} {point} : point inconnu", s.map);
                assert!(!any.is_empty() && any.iter().all(|k| !k.trim().is_empty()), "{} {point}", s.map);
            }
        }
    }

    #[test]
    fn seuls_les_noms_du_jeu_sont_lus() {
        let number = |naming, file| name_of(naming, file).and_then(|n| n.number);
        assert_eq!(number(Naming::Numbered, "user2.dat"), Some(2));
        for no in ["user0.dat", "user5.dat", "user1_1.5.78.dat", "user1.dat.bak1", "shared.dat", "userx.dat"] {
            assert_eq!(name_of(Naming::Numbered, no), None, "{no}");
        }
        assert_eq!(number(Naming::GameSlot, "GameSlot_0.sav"), Some(1));
        for no in ["GameSlot_10.sav", "GameSlot_.sav", "GameSlot_0.sav.bak", "Config.sav"] {
            assert_eq!(name_of(Naming::GameSlot, no), None, "{no}");
        }
        assert_eq!(number(Naming::PerCharacter, "HL-01-12.sav"), Some(2));
        for no in ["HL-01.sav", "HL-a-1.sav", "HL--1.sav", "SavedUserOptions.sav", "HL-00-00.sav.bak"] {
            assert_eq!(name_of(Naming::PerCharacter, no), None, "{no}");
        }
        assert_eq!(name_of(Naming::Any(".sav"), "Partie.sav").and_then(|n| n.label).as_deref(), Some("Partie"));
        assert_eq!(name_of(Naming::Any(".sav"), ".sav"), None);
    }

    #[test]
    fn la_partie_la_plus_recente_ou_celle_choisie() {
        let (dir, mut cache) = (Dir::new("choix"), Cache::new());
        let ((first, a), (second, b)) = (room_point(0), room_point(1));
        let root = "Team Cherry/Hollow Knight Silksong";
        dir.write(&format!("{root}/123/user1.dat"), &silksong(&[(&a.0, &a.1)], 7200), 100);
        dir.write(&format!("{root}/123/user2.dat"), &silksong(&[(&b.0, &b.1)], 60), 10);
        dir.write(&format!("{root}/123/user3.dat"), b"abime", 1);
        dir.write(&format!("{root}/user4.dat"), &silksong(&[], 1), 0);
        let s = source(1_030_300);
        let newest = view(s, &dir.env(), &mut cache, None).unwrap();
        assert_eq!(newest.slots.iter().map(|s| (s.number, s.minutes, s.readable)).collect::<Vec<_>>(), [(Some(3), None, false), (Some(2), Some(1), true), (Some(1), Some(120), true)]);
        assert_eq!(newest.found, std::slice::from_ref(&second), "la plus récente qui se lit");
        let old = newest.slots[2].key.clone();
        assert_eq!(view(s, &dir.env(), &mut cache, Some(&old)).unwrap().found, [first]);
        for unknown in ["..", "../user1.dat", "ffffffffffff"] {
            assert_eq!(view(s, &dir.env(), &mut cache, Some(unknown)).unwrap().found, std::slice::from_ref(&second), "{unknown}");
        }
        assert!(newest.slots.iter().all(|s| !s.key.contains("123")));
    }

    #[test]
    fn une_sauvegarde_en_cours_d_ecriture_garde_les_coches() {
        let (dir, mut cache) = (Dir::new("ecriture"), Cache::new());
        let (point, a) = room_point(0);
        let path = "Team Cherry/Hollow Knight Silksong/default/user1.dat";
        let raw = silksong(&[(&a.0, &a.1)], 60);
        dir.write(path, &raw, 100);
        let s = source(1_030_300);
        assert_eq!(view(s, &dir.env(), &mut cache, None).unwrap().found, std::slice::from_ref(&point));
        dir.write(path, &raw[..raw.len() / 2], 50);
        assert_eq!(view(s, &dir.env(), &mut cache, None).unwrap().found, [point]);
        dir.write(path, &silksong(&[], 90), 10);
        assert!(view(s, &dir.env(), &mut cache, None).unwrap().found.is_empty());
    }

    #[test]
    fn un_seul_fichier_par_personnage() {
        let (dir, mut cache) = (Dir::new("personnages"), Cache::new());
        let raw = hogwarts::tests::packed_save();
        for (file, age) in [("HL-00-00.sav", 30), ("HL-00-11.sav", 20), ("HL-01-00.sav", 40)] {
            dir.write(&format!("Hogwarts Legacy/Saved/SaveGames/77/{file}"), &raw, age);
        }
        let seen = view(source(990_080), &dir.env(), &mut cache, None).unwrap();
        assert_eq!(seen.slots.iter().map(|s| (s.number, s.name.as_deref())).collect::<Vec<_>>(), [(Some(1), Some("Ada Martin")), (Some(2), Some("Ada Martin"))]);
    }

    #[test]
    fn les_reglages_de_supraland_ne_sont_pas_une_partie() {
        let (dir, mut cache) = (Dir::new("supraland"), Cache::new());
        dir.write("Supraland/Saved/SaveGames/Settings.sav", &unreal::tests::start(unreal::tests::CLASS), 1);
        assert_eq!(view(source(813_630), &dir.env(), &mut cache, None), None);
        assert_eq!(view(source(367_520), &dir.env(), &mut cache, None), None, "aucune sauvegarde");
    }

    #[test]
    fn just_cause_2_se_lit_dans_le_dossier_du_compte_steam() {
        let (dir, mut cache) = (Dir::new("just-cause"), Cache::new());
        dir.write("userdata/42/8190/remote/JustCause2Save00.sav", &just_cause::tests::save(), 5);
        dir.write("userdata/42/8190/remote/JustCause2Save01.sav", b"0", 1);
        dir.write("userdata/42/620/remote/autre.sav", &just_cause::tests::save(), 1);
        let seen = view(source(8_190), &dir.env(), &mut cache, None).unwrap();
        assert_eq!(seen.slots.iter().map(|s| (s.name.as_deref(), s.percent)).collect::<Vec<_>>(), [(Some("JustCause2Save00"), Some(42))]);
        assert_eq!(seen.found.len(), 1, "une seule pièce de cette fausse partie est sur la carte");
        assert!(!seen.slots[0].key.contains("42"));
    }

    #[test]
    fn chaque_monde_de_palworld_porte_son_nom() {
        let (dir, mut cache) = (Dir::new("palworld"), Cache::new());
        let host = "Players/00000000000000000000000000000001.sav";
        for (world, name, age) in [("7/AAA", "Mon île", 10), ("7/BBB", "Entre amis", 20)] {
            dir.write(&format!("Pal/Saved/SaveGames/{world}/{host}"), &palworld::tests::player(), age);
            dir.write(&format!("Pal/Saved/SaveGames/{world}/Players/11110000000000000000000000000000.sav"), &palworld::tests::player(), 1);
            dir.write(&format!("Pal/Saved/SaveGames/{world}/LevelMeta.sav"), &palworld::tests::level_meta(name), 1);
        }
        let seen = view(source(1_623_730), &dir.env(), &mut cache, None).unwrap();
        assert_eq!(seen.slots.iter().filter_map(|s| s.name.as_deref()).collect::<Vec<_>>(), ["Mon île", "Entre amis"]);
        assert!(!seen.found.is_empty(), "les noms des vraies notes sont sur la carte");
    }

    /// Ce que Ludex lit sur ce PC, sans rien écrire.
    #[test]
    #[ignore = "relevé réel"]
    fn map_saves_this_pc() {
        for s in SOURCES {
            let total = crate::game_maps::point_ids(s.map, &[]).len();
            match view(s, &Env::system(), &mut Cache::new(), None) {
                Some(v) => println!("{} : {}/{total} points, parties {:?}", s.map, v.found.len(), v.slots),
                None => println!("{} : aucune sauvegarde", s.map),
            }
        }
    }
}
