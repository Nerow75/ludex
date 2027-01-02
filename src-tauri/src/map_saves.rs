//! La carte interactive se coche avec la sauvegarde du jeu : Ludex la lit, ne l'écrit jamais, et
//! n'enregistre pas ce qu'il y trouve. Le front n'envoie que l'id du jeu et la clé d'une partie
//! de la liste faite ici.

mod animal_well;
mod bloodstained;
mod cassette_beasts;
mod celeste;
mod elden_ring;
mod ender_lilies;
mod far_cry_primal;
mod gta;
mod hogwarts;
mod just_cause;
mod kraken;
mod ori;
mod palworld;
mod planet_crafter;
mod rain_world;
mod sekiro;
mod tunic;
mod unity;
mod unreal;
mod wobbly_life;

use crate::saves::Env;
use crate::{blocking, AppState};
use serde::Serialize;
use std::cmp::Reverse;
use std::collections::{BTreeMap, HashMap, HashSet};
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
    Roaming,
    /// `userdata` de Steam : un dossier par compte.
    Steam,
    /// Dossier d'Ubisoft Connect, où les jeux Ubisoft rangent leurs sauvegardes même lancés par Steam.
    Ubisoft,
    Documents,
    /// Dossier où le jeu est installé.
    Game,
}

#[derive(Clone, Copy, PartialEq)]
enum Naming {
    /// `user1.dat` à `user4.dat`.
    Numbered,
    /// `GameSlot_0.sav` à `GameSlot_9.sav` : le jeu compte à partir de 1.
    GameSlot,
    /// Ce début, un numéro, cette fin. Le premier numéro est celui de la première partie.
    Counted(&'static str, &'static str, u32),
    /// `sav`, puis `sav2` et `sav3` : le premier n'a pas de numéro.
    Bare(&'static str),
    /// `HL-00-12.sav` : personnage, puis emplacement. Seul le plus récent de chaque personnage compte.
    PerCharacter,
    /// Tout fichier de cette extension, le nom du fichier servant de nom. Les réglages du jeu sont écartés.
    Any(&'static str),
    /// Ce fichier seulement. Dans Palworld, celui du joueur qui a créé le monde : les autres sont ses invités.
    Only(&'static str),
    /// Le jeu écrit à tour de rôle dans plusieurs fichiers de cette extension : seul le plus récent compte.
    Latest(&'static str),
    /// `001030636861~001031322806.tunic` : la partie, puis une copie de plus à chaque sauvegarde. Seule la plus récente compte.
    PerRun(&'static str),
    /// Ce fichier, dans un dossier par partie : `SaveSlot_1/PlayerData_1.sav`. Le numéro est celui du dossier.
    InSlot(&'static str, &'static str),
}

/// Nom de la partie, lu dans un autre fichier que la sauvegarde.
type Title = fn(&[u8]) -> Option<String>;

/// Chaque personnage d'un fichier, avec le numéro de sa place.
type Party = Vec<(u32, Box<dyn Progress>)>;

enum Read {
    One(fn(&[u8]) -> Option<Box<dyn Progress>>),
    /// Plusieurs personnages dans un même fichier.
    Many(fn(&[u8]) -> Option<Party>),
}

struct Source {
    /// Appid de la carte.
    map: u32,
    links: &'static str,
    base: Base,
    folders: &'static [&'static str],
    /// Niveaux de dossiers à parcourir avant les sauvegardes : un par compte, puis un par monde.
    levels: u8,
    /// Dossiers possibles après ces niveaux.
    inner: &'static [&'static str],
    naming: Naming,
    read: Read,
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
        inner: &[""],
        naming: Naming::Numbered,
        read: Read::One(unity::read),
        title: None,
    },
    Source {
        map: 1_030_300,
        links: include_str!("map_saves/1030300.json"),
        base: Base::LocalLow,
        folders: &["Team Cherry", "Hollow Knight Silksong"],
        levels: 1,
        inner: &[""],
        naming: Naming::Numbered,
        read: Read::One(unity::read),
        title: None,
    },
    Source {
        map: 990_080,
        links: include_str!("map_saves/990080.json"),
        base: Base::Local,
        folders: &["Hogwarts Legacy", "Saved", "SaveGames"],
        levels: 1,
        inner: &[""],
        naming: Naming::PerCharacter,
        read: Read::One(hogwarts::read),
        title: None,
    },
    Source {
        map: 813_630,
        links: include_str!("map_saves/813630.json"),
        base: Base::Local,
        folders: &["Supraland", "Saved", "SaveGames"],
        levels: 0,
        inner: &[""],
        naming: Naming::Any(".sav"),
        read: Read::One(unreal::read),
        title: None,
    },
    Source {
        map: 1_522_870,
        links: include_str!("map_saves/1522870.json"),
        base: Base::Local,
        folders: &["SupralandSIU", "Saved", "SaveGames"],
        levels: 0,
        inner: &[""],
        naming: Naming::Any(".sav"),
        read: Read::One(unreal::read),
        title: None,
    },
    Source {
        map: 1_369_630,
        links: include_str!("map_saves/1369630.json"),
        base: Base::Local,
        folders: &["EnderLilies", "Saved", "SaveGames"],
        levels: 0,
        inner: &[""],
        naming: Naming::GameSlot,
        read: Read::One(ender_lilies::read),
        title: None,
    },
    Source {
        map: 8_190,
        links: include_str!("map_saves/8190.json"),
        base: Base::Steam,
        folders: &["userdata"],
        levels: 1,
        inner: &["8190/remote"],
        naming: Naming::Any(".sav"),
        read: Read::One(just_cause::read),
        title: None,
    },
    Source {
        map: 1_623_730,
        links: include_str!("map_saves/1623730.json"),
        base: Base::Local,
        folders: &["Pal", "Saved", "SaveGames"],
        levels: 2,
        inner: &["Players"],
        naming: Naming::Only("00000000000000000000000000000001.sav"),
        read: Read::One(palworld::read),
        title: Some(("LevelMeta.sav", palworld::world)),
    },
    Source {
        map: 1_284_190,
        links: include_str!("map_saves/1284190.json"),
        base: Base::LocalLow,
        folders: &["MijuGames", "Planet Crafter"],
        levels: 0,
        inner: &[""],
        naming: Naming::Any(".json"),
        read: Read::One(planet_crafter::read),
        title: None,
    },
    Source {
        map: 371_660,
        links: include_str!("map_saves/371660.json"),
        base: Base::Ubisoft,
        folders: &["savegames"],
        levels: 1,
        // Version Ubisoft Connect, puis version Steam.
        inner: &["2010", "2029"],
        naming: Naming::Latest(".save"),
        read: Read::One(far_cry_primal::read),
        title: None,
    },
    Source {
        map: 1_245_620,
        links: include_str!("map_saves/1245620.json"),
        base: Base::Roaming,
        folders: &["EldenRing"],
        levels: 1,
        inner: &[""],
        naming: Naming::Only("ER0000.sl2"),
        read: Read::Many(elden_ring::read),
        title: None,
    },
    Source {
        map: 312_520,
        links: include_str!("map_saves/312520.json"),
        base: Base::LocalLow,
        folders: &["Videocult", "Rain World"],
        levels: 0,
        inner: &[""],
        naming: Naming::Bare("sav"),
        read: Read::One(rain_world::read),
        title: None,
    },
    Source {
        map: 504_230,
        links: include_str!("map_saves/504230.json"),
        base: Base::Game,
        folders: &["Saves"],
        levels: 0,
        inner: &[""],
        naming: Naming::Counted("", ".celeste", 0),
        read: Read::One(celeste::read),
        title: None,
    },
    Source {
        map: 1_057_090,
        links: include_str!("map_saves/1057090.json"),
        base: Base::Local,
        folders: &["Ori and the Will of The Wisps"],
        levels: 0,
        inner: &[""],
        naming: Naming::Counted("saveFile", ".uberstate", 0),
        read: Read::One(ori::read),
        title: None,
    },
    Source {
        map: 1_546_970,
        links: include_str!("map_saves/1546970.json"),
        base: Base::Documents,
        folders: &["Rockstar Games", "GTA III Definitive Edition", "Profiles"],
        levels: 1,
        inner: &[""],
        naming: Naming::Counted("GTA3sf", ".sav", 1),
        read: Read::One(gta::three),
        title: None,
    },
    Source {
        map: 1_546_990,
        links: include_str!("map_saves/1546990.json"),
        base: Base::Documents,
        folders: &["Rockstar Games", "GTA Vice City Definitive Edition", "Profiles"],
        levels: 1,
        inner: &[""],
        naming: Naming::Counted("GTAVCsf", ".sav", 1),
        read: Read::One(gta::vice),
        title: None,
    },
    Source {
        map: 1_547_000,
        links: include_str!("map_saves/1547000.json"),
        base: Base::Documents,
        folders: &["Rockstar Games", "GTA San Andreas Definitive Edition", "Profiles"],
        levels: 1,
        inner: &[""],
        naming: Naming::Counted("GTASAsf", ".sav", 1),
        read: Read::One(gta::san),
        title: None,
    },
    Source {
        map: 553_420,
        links: include_str!("map_saves/553420.json"),
        base: Base::LocalLow,
        folders: &["Andrew Shouldice", "Secret Legend", "SAVES"],
        levels: 0,
        inner: &[""],
        naming: Naming::PerRun(".tunic"),
        read: Read::One(tunic::read),
        title: None,
    },
    Source {
        map: 813_230,
        links: include_str!("map_saves/813230.json"),
        base: Base::LocalLow,
        folders: &["Billy Basso", "Animal Well"],
        levels: 0,
        inner: &[""],
        naming: Naming::Only("AnimalWell.sav"),
        read: Read::Many(animal_well::read),
        title: None,
    },
    Source {
        map: 1_321_440,
        links: include_str!("map_saves/1321440.json"),
        base: Base::Roaming,
        folders: &["CassetteBeasts"],
        levels: 0,
        inner: &[""],
        naming: Naming::Any(".gcpf"),
        read: Read::One(cassette_beasts::read),
        title: None,
    },
    Source {
        map: 692_850,
        links: include_str!("map_saves/692850.json"),
        base: Base::Local,
        folders: &["BloodstainedRotN", "Saved", "SaveGames"],
        levels: 0,
        inner: &[""],
        naming: Naming::Counted("Story_Slot", ".sav", 0),
        read: Read::One(bloodstained::read),
        title: None,
    },
    Source {
        map: 1_211_020,
        links: include_str!("map_saves/1211020.json"),
        base: Base::LocalLow,
        folders: &["RubberBandGames", "Wobbly Life", "Save"],
        levels: 3,
        inner: &[""],
        naming: Naming::InSlot("SaveSlot_", "PlayerData_1.sav"),
        read: Read::One(wobbly_life::read),
        title: None,
    },
    Source {
        map: 814_380,
        links: include_str!("map_saves/814380.json"),
        base: Base::Roaming,
        folders: &["Sekiro"],
        levels: 1,
        inner: &[""],
        naming: Naming::Only("S0000.sl2"),
        read: Read::Many(sekiro::read),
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

fn name_of(naming: Naming, folder: &str, file: &str) -> Option<Name> {
    match naming {
        Naming::Numbered => {
            let number = file.strip_prefix("user")?.strip_suffix(".dat")?.parse().ok().filter(|n| (1..=4).contains(n))?;
            Some(Name { group: file.into(), number: Some(number), label: None })
        }
        Naming::GameSlot => {
            let slot: u32 = file.strip_prefix("GameSlot_")?.strip_suffix(".sav")?.parse().ok().filter(|n| *n <= 9)?;
            Some(Name { group: file.into(), number: Some(slot + 1), label: None })
        }
        Naming::Counted(start, end, first) => {
            let digits = file.strip_prefix(start)?.strip_suffix(end)?;
            let slot: u32 = digits.parse().ok().filter(|n: &u32| (first..=99).contains(n) && n.to_string() == digits)?;
            Some(Name { group: file.into(), number: Some(slot - first + 1), label: None })
        }
        Naming::Bare(start) => {
            let number = match file.strip_prefix(start)? {
                "" => 1,
                digits => digits.parse().ok().filter(|n: &u32| (2..=9).contains(n) && n.to_string() == digits)?,
            };
            Some(Name { group: file.into(), number: Some(number), label: None })
        }
        Naming::PerCharacter => {
            let (who, slot) = file.strip_prefix("HL-")?.strip_suffix(".sav")?.split_once('-')?;
            let digits = |s: &str| !s.is_empty() && s.len() <= 4 && s.bytes().all(|b| b.is_ascii_digit());
            (digits(who) && digits(slot)).then(|| Name { group: who.into(), number: who.parse().ok().map(|n: u32| n + 1), label: None })
        }
        Naming::Only(only) => (file == only).then(|| Name { group: file.into(), number: Some(1), label: None }),
        Naming::InSlot(start, only) => {
            let slot = folder.rsplit('/').next()?.strip_prefix(start)?.parse().ok().filter(|n| (1..=99).contains(n))?;
            (file == only).then(|| Name { group: file.into(), number: Some(slot), label: None })
        }
        Naming::Latest(end) => file.ends_with(end).then(|| Name { group: end.into(), number: Some(1), label: None }),
        Naming::PerRun(end) => {
            let stem = file.strip_suffix(end)?;
            let run = stem.split_once('~').map_or(stem, |(run, _)| run);
            (!run.is_empty()).then(|| Name { group: run.into(), number: None, label: None })
        }
        Naming::Any(end) => {
            let stem = file.strip_suffix(end).filter(|s| !s.is_empty())?;
            // `file1.json.gz.gcpf`, chez Godot.
            let stem = stem.split_once(".json").map_or(stem, |(name, _)| name);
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
        Base::Roaming => &env.app_data,
        Base::Steam => &env.steam_root,
        Base::Ubisoft => &env.ubisoft_root,
        Base::Documents => &env.documents,
        Base::Game => &env.game,
    };
    let Some(dir) = base.as_ref().map(|b| source.folders.iter().fold(b.clone(), |dir, part| dir.join(part))) else { return Vec::new() };
    let mut folders = vec![(String::new(), dir)];
    for _ in 0..source.levels {
        let below = |(name, dir): (String, PathBuf)| entries(&dir, true).into_iter().map(move |(f, path)| (if name.is_empty() { f } else { format!("{name}/{f}") }, path));
        folders = folders.into_iter().flat_map(below).take(MAX_FOLDERS).collect();
    }
    let mut all: Vec<Candidate> = Vec::new();
    let folders = folders.iter().flat_map(|(folder, dir)| source.inner.iter().map(move |inner| (folder, if inner.is_empty() { dir.clone() } else { dir.join(inner) })));
    for (folder, dir) in folders {
        for (file, path) in entries(&dir, false) {
            let Some(name) = name_of(source.naming, folder, &file) else { continue };
            let Ok(meta) = fs::metadata(&path) else { continue };
            let Ok(modified) = meta.modified() else { continue };
            if meta.len() == 0 || meta.len() > MAX_FILE {
                continue;
            }
            all.push(Candidate { key: key_of(folder, &name.group), path, name, stamp: Stamp { modified, size: meta.len() } });
        }
    }
    all.sort_by(|a, b| (Reverse(a.stamp.modified), &a.path).cmp(&(Reverse(b.stamp.modified), &b.path)));
    let mut seen = std::collections::HashSet::new();
    all.retain(|c| seen.insert(c.key.clone()));
    all.truncate(MAX_SLOTS);
    all
}

/// Une partie lue. `place` : son numéro dans un fichier qui en garde plusieurs.
struct Reading {
    place: Option<u32>,
    details: Details,
    found: Vec<String>,
}

fn read(source: &Source, path: &Path) -> Option<Vec<Reading>> {
    let raw = fs::read(path).ok()?;
    let saves = match source.read {
        Read::One(read) => vec![(None, read(&raw)?)],
        Read::Many(read) => read(&raw)?.into_iter().map(|(place, save)| (Some(place), save)).collect(),
    };
    let links = source.links();
    let title = source.title.and_then(|(file, title)| {
        let beside = path.parent()?.parent()?.join(file);
        let small = fs::metadata(&beside).is_ok_and(|m| m.is_file() && m.len() < MAX_TITLE);
        title(&small.then(|| fs::read(&beside).ok()).flatten()?)
    });
    let reading = |(place, save): (Option<u32>, Box<dyn Progress>)| {
        let mut details = save.details();
        details.name = title.clone().or(details.name);
        Reading { place, details, found: links.iter().filter(|(_, any)| any.iter().any(|key| save.has(key))).map(|(point, _)| point.clone()).collect() }
    };
    Some(saves.into_iter().map(reading).collect())
}

/// Dernière lecture de chaque fichier : la carte redemande souvent, le fichier change peu.
type Readings = Option<Arc<Vec<Reading>>>;
type Cache = HashMap<PathBuf, (Stamp, Readings)>;
static CACHE: Mutex<Option<Cache>> = Mutex::new(None);

/// Un fichier pris en pleine écriture par le jeu ne s'ouvre pas : la lecture d'avant reste.
fn cached(cache: &mut Cache, source: &Source, c: &Candidate) -> Readings {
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
    let files: Vec<(Candidate, Readings)> = candidates(source, env)
        .into_iter()
        .map(|c| {
            let readings = cached(cache, source, &c);
            (c, readings)
        })
        .filter(|(c, readings)| readings.is_some() || c.name.label.is_none())
        .collect();
    let all: Vec<(SlotView, Option<&Reading>)> = files
        .iter()
        .flat_map(|(c, readings)| match readings {
            Some(all) => all.iter().map(Some).collect(),
            None => vec![None],
        }
        .into_iter()
        .map(move |r| (slot_of(c, r), r)))
        .collect();
    let (slot, found) = all
        .iter()
        .find(|(s, _)| Some(s.key.as_str()) == wanted)
        .or_else(|| all.iter().find(|(_, r)| r.is_some()))
        .or_else(|| all.first())
        .map(|(s, r)| (s.key.clone(), r.map(|r| r.found.clone()).unwrap_or_default()))?;
    Some(SaveView { slots: all.into_iter().map(|(s, _)| s).collect(), slot, found })
}

fn slot_of(c: &Candidate, reading: Option<&Reading>) -> SlotView {
    let details = reading.map(|r| r.details.clone()).unwrap_or_default();
    let place = reading.and_then(|r| r.place);
    SlotView {
        key: place.map_or_else(|| c.key.clone(), |p| key_of(&c.key, &p.to_string())),
        number: place.map(|p| p + 1).or(c.name.number),
        name: details.name.or_else(|| c.name.label.clone()),
        modified: c.stamp.modified.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64),
        minutes: details.minutes,
        percent: details.percent,
        readable: reading.is_some(),
    }
}

/// Les points que la sauvegarde peut cocher ; `None` : Ludex ne lit pas celle de ce jeu.
pub fn linked(map: u32) -> Option<HashSet<String>> {
    SOURCES.iter().find(|s| s.map == map).map(|s| s.links().into_keys().collect())
}

/// Ce que le joueur doit savoir avant de compter sur sa sauvegarde.
pub fn limit(map: u32) -> Option<String> {
    Some(match map {
        1_546_970 | 1_546_990 | 1_547_000 => tr!("Definitive Edition seulement", "Definitive Edition only"),
        814_380 | 1_245_620 => tr!("En New Game +, seule la partie en cours compte", "In New Game+, only the current run counts"),
        1_623_730 => tr!("Mondes créés sur ce PC, pas ceux d'un serveur", "Worlds created on this PC, not those on a server"),
        1_211_020 => tr!("Premier joueur seulement", "First player only"),
        1_284_190 => tr!("Une caisse se coche une fois vidée", "A crate is ticked once emptied"),
        312_520 => tr!("Une perle se coche une fois lue par un itérateur", "A pearl is ticked once an iterator has read it"),
        _ => return None,
    })
}

/// Un jeu dont la carte se coche avec la sauvegarde. `by_hand` : les sortes qui restent à cocher.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveGame {
    map: u32,
    title: String,
    owned: bool,
    by_hand: Vec<String>,
    limit: Option<String>,
}

fn save_games(owned: &HashSet<u32>) -> Vec<SaveGame> {
    let mut games: Vec<SaveGame> = SOURCES
        .iter()
        .filter_map(|s| {
            let (title, by_hand) = crate::game_maps::read_from_save(s.map, &linked(s.map)?)?;
            Some(SaveGame { map: s.map, title, owned: owned.contains(&s.map), by_hand, limit: limit(s.map) })
        })
        .collect();
    games.sort_by_cached_key(|g| g.title.to_lowercase());
    games
}

#[tauri::command]
pub async fn map_save_games(app: AppHandle) -> Result<Vec<SaveGame>, String> {
    blocking(move || {
        let owned = crate::lock(&app.state::<AppState>().games)?.iter().filter_map(crate::achievement_lists::source_of).map(crate::game_maps::map_of).collect();
        Ok(save_games(&owned))
    })
    .await
}

/// `None` : Ludex ne sait pas lire les sauvegardes de ce jeu, ou il n'y en a pas sur ce PC.
#[tauri::command]
pub async fn map_save(app: AppHandle, id: String, slot: Option<String>) -> Result<Option<SaveView>, String> {
    blocking(move || {
        let game = crate::find_game(&app.state::<AppState>(), &id)?;
        let map = crate::achievement_lists::source_of(&game).map(crate::game_maps::map_of);
        let Some(source) = SOURCES.iter().find(|s| Some(s.map) == map) else { return Ok(None) };
        let mut cache = CACHE.lock().unwrap_or_else(|e| e.into_inner());
        let env = Env { game: game.install_dir.map(PathBuf::from), ..Env::system() };
        Ok(view(source, &env, cache.get_or_insert_default(), slot.as_deref()))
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
            Env { local_low: Some(self.0.clone()), local_app_data: Some(self.0.clone()), steam_root: Some(self.0.clone()), ubisoft_root: Some(self.0.clone()), app_data: Some(self.0.clone()), documents: Some(self.0.clone()), game: Some(self.0.clone()), ..Env::default() }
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
    const BY_HAND: &[(u32, &[&str])] = &[(8_190, &["place", "bridge", "base"]), (1_546_970, &["jump", "bribe"]), (1_546_990, &["store", "bandit"]), (1_623_730, &["skilltree"]), (553_420, &["shop"]), (813_230, &["telephone"]), (1_321_440, &["altar"]), (1_211_020, &["job", "race"]), (692_850, &["hpup", "mpup", "ammoup", "chest", "wall"]), (371_660, &["animal", "hunt"]), (1_245_620, &["landmark", "shrine", "dungeon", "cave", "tunnel", "evergaol", "cross"])];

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
    fn la_liste_des_jeux_lus_dit_ce_qui_reste_a_cocher() {
        let games = save_games(&HashSet::from([1_030_300, 2_050_650]));
        assert_eq!(games.len(), SOURCES.len());
        assert!(games.iter().all(|g| !g.title.is_empty() && !g.title.contains('©')));
        assert!(games.is_sorted_by_key(|g| g.title.to_lowercase()));
        assert_eq!(games.iter().filter(|g| g.owned).map(|g| g.title.as_str()).collect::<Vec<_>>(), ["Hollow Knight: Silksong"]);
        let of = |map| games.iter().find(|g| g.map == map).unwrap();
        assert_eq!((of(1_030_300).by_hand.len(), of(692_850).by_hand.len(), of(1_211_020).by_hand.len()), (0, 5, 2));
        assert!(of(1_546_970).limit.is_some() && of(1_030_300).limit.is_none());
        assert!(linked(crate::achievement_lists::GTA_VI).is_none());
    }

    #[test]
    fn seuls_les_noms_du_jeu_sont_lus() {
        let named = |naming, file| name_of(naming, "", file);
        let number = |naming, file| named(naming, file).and_then(|n| n.number);
        assert_eq!(number(Naming::Numbered, "user2.dat"), Some(2));
        for no in ["user0.dat", "user5.dat", "user1_1.5.78.dat", "user1.dat.bak1", "shared.dat", "userx.dat"] {
            assert_eq!(named(Naming::Numbered, no), None, "{no}");
        }
        assert_eq!(number(Naming::GameSlot, "GameSlot_0.sav"), Some(1));
        for no in ["GameSlot_10.sav", "GameSlot_.sav", "GameSlot_0.sav.bak", "Config.sav"] {
            assert_eq!(named(Naming::GameSlot, no), None, "{no}");
        }
        assert_eq!((number(Naming::Bare("sav"), "sav"), number(Naming::Bare("sav"), "sav3")), (Some(1), Some(3)));
        for no in ["sav1", "sav02", "sav.bak", "save", "online_sav", "exp1"] {
            assert_eq!(named(Naming::Bare("sav"), no), None, "{no}");
        }
        let run = |file| named(Naming::PerRun(".tunic"), file).map(|n| n.group);
        assert_eq!(run("001030636861~001031322806.tunic"), run("001030636861.tunic"));
        assert_eq!(run("001030636861.tunic").as_deref(), Some("001030636861"));
        for no in ["~001031322806.tunic", ".tunic", "steam_autocloud.vdf", "001030636861~1.tunic.bak"] {
            assert_eq!(run(no), None, "{no}");
        }
        assert_eq!(number(Naming::PerCharacter, "HL-01-12.sav"), Some(2));
        for no in ["HL-01.sav", "HL-a-1.sav", "HL--1.sav", "SavedUserOptions.sav", "HL-00-00.sav.bak"] {
            assert_eq!(named(Naming::PerCharacter, no), None, "{no}");
        }
        assert_eq!(named(Naming::Any(".sav"), "Partie.sav").and_then(|n| n.label).as_deref(), Some("Partie"));
        assert_eq!(named(Naming::Any(".sav"), ".sav"), None);
        let slot = |folder, file| name_of(Naming::InSlot("SaveSlot_", "PlayerData_1.sav"), folder, file).and_then(|n| n.number);
        assert_eq!(slot("7656/GameSaves/SaveSlot_3", "PlayerData_1.sav"), Some(3));
        for (folder, file) in [("7656/GameSaves/SaveSlot_3", "PlayerData_2.sav"), ("7656/GameSaves/SaveSlot_0", "PlayerData_1.sav"), ("7656/Settings/Copie", "PlayerData_1.sav"), ("", "PlayerData_1.sav")] {
            assert_eq!(slot(folder, file), None, "{folder}/{file}");
        }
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

    #[test]
    fn far_cry_primal_ne_montre_que_sa_derniere_sauvegarde() {
        let (dir, mut cache) = (Dir::new("primal"), Cache::new());
        dir.write("savegames/compte/2029/1.save", &far_cry_primal::tests::save(10), 50);
        dir.write("savegames/compte/2029/2.save", &far_cry_primal::tests::save(2_094_127_311_518_461_332), 5);
        dir.write("savegames/compte/635/1.save", b"un autre jeu", 1);
        let seen = view(source(371_660), &dir.env(), &mut cache, None).unwrap();
        assert_eq!(seen.slots.iter().map(|s| (s.percent, s.readable)).collect::<Vec<_>>(), [(Some(41), true)]);
        assert_eq!(seen.found.len(), 1, "une main de la vraie carte");
    }

    #[test]
    fn chaque_personnage_d_elden_ring_est_une_partie() {
        let (dir, mut cache) = (Dir::new("elden"), Cache::new());
        let s = source(1_245_620);
        let (point, any) = s.links().into_iter().next().unwrap();
        dir.write("EldenRing/76561190000000000/ER0000.sl2", &elden_ring::tests::save(&[("Ada", 90, &[any[0].parse().unwrap()]), ("Élan", 600, &[])]), 5);
        let seen = view(s, &dir.env(), &mut cache, None).unwrap();
        assert_eq!(seen.slots.iter().map(|s| (s.number, s.name.as_deref(), s.minutes)).collect::<Vec<_>>(), [(Some(2), Some("Élan"), Some(600)), (Some(1), Some("Ada"), Some(90))]);
        assert!(seen.found.is_empty());
        let ada = view(s, &dir.env(), &mut cache, Some(&seen.slots[1].key)).unwrap();
        assert_eq!((ada.slot, ada.found), (seen.slots[1].key.clone(), vec![point]));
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
