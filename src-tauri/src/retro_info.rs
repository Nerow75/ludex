mod rdb;
pub mod wiki;

use crate::library::emulation::{EmuInfo, clean_title, systems};
use crate::library::{Game, Platform};
use crate::metadata::{self, MetaCache};
use rdb::Facts;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const FOLDER: &str = "retro-info";
const VERSION: u32 = 1;
const STALE_AFTER: u64 = 30 * 86_400;
const MAX_BODY: u64 = 24 << 20;
const MAX_CACHE: u64 = 32 << 20;
const BASE: &str = "https://raw.githubusercontent.com/libretro/libretro-database/master/rdb/";
const SHARED_SCREEN: u32 = 24;
const HANDHELDS: &[&str] = &["gb", "gbc", "gba", "nds", "n3ds", "psp", "gg", "switch", "ngp", "ngpc", "vb", "pokemini", "gw", "psvita", "wswan", "wswanc", "lynx", "supervision", "arduboy"];

pub static BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Shelf {
    version: u32,
    checked: u64,
    games: BTreeMap<String, Facts>,
}

#[derive(Default)]
struct Shelves {
    dir: PathBuf,
    systems: BTreeMap<&'static str, Shelf>,
}

static STATE: Mutex<Option<Shelves>> = Mutex::new(None);

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

pub(crate) fn key(name: &str) -> String {
    systems::compact(&clean_title(name).replace('&', " and "))
}

pub(crate) fn usable(key: &str) -> bool {
    key.len() >= 2
}

fn shelf_path(dir: &Path, system: &str) -> PathBuf {
    dir.join(FOLDER).join(format!("{system}.json"))
}

fn load(dir: &Path, system: &str) -> Shelf {
    let path = shelf_path(dir, system);
    let small = fs::metadata(&path).is_ok_and(|m| m.len() <= MAX_CACHE);
    small
        .then(|| fs::read(&path).ok())
        .flatten()
        .and_then(|b| serde_json::from_slice::<Shelf>(&b).ok())
        .filter(|s| s.version == VERSION)
        .unwrap_or_default()
}

fn with_shelf<T>(dir: &Path, system: &'static str, f: impl FnOnce(&mut Shelf) -> T) -> T {
    let mut state = STATE.lock().unwrap_or_else(|e| e.into_inner());
    let shelves = state.get_or_insert_with(Shelves::default);
    if shelves.dir != dir {
        *shelves = Shelves { dir: dir.to_path_buf(), systems: BTreeMap::new() };
    }
    f(shelves.systems.entry(system).or_insert_with(|| load(dir, system)))
}

fn save(dir: &Path, system: &str, shelf: &Shelf) -> Result<(), String> {
    let path = shelf_path(dir, system);
    fs::create_dir_all(dir.join(FOLDER)).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_vec(shelf).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

fn emulated(game: &Game) -> Option<&EmuInfo> {
    (game.platform == Platform::Emulation && game.steam_appid.is_none()).then_some(())?;
    game.emulation.as_ref()
}

pub fn has_emulated(games: &[Game]) -> bool {
    games.iter().any(|g| emulated(g).is_some())
}

fn keys(info: &EmuInfo, title: &str) -> Vec<String> {
    let mut keys = vec![key(&info.stem), key(title)];
    keys.retain(|k| usable(k));
    keys.dedup();
    keys
}

fn known(info: &EmuInfo, title: &str, dir: &Path) -> Option<Facts> {
    let keys = keys(info, title);
    with_shelf(dir, info.system, |s| keys.iter().find_map(|k| s.games.get(k).cloned()))
}

fn noon(year: u16, month: Option<u8>) -> Option<u64> {
    let day = chrono::NaiveDate::from_ymd_opt(i32::from(year), u32::from(month.unwrap_or(1)), 1)?;
    u64::try_from(day.and_hms_opt(12, 0, 0)?.and_utc().timestamp()).ok()
}

fn details(info: &EmuInfo, facts: &Facts, page: Option<&wiki::Page>, meta: &MetaCache) -> metadata::Details {
    let together = facts.players.is_some_and(|p| p > 1) && !HANDHELDS.contains(&info.system);
    let article = page.and_then(wiki::Page::article);
    let details = meta.describe(metadata::Item {
        tags: rdb::tags(&facts.genres),
        players: if together { vec![SHARED_SCREEN] } else { Vec::new() },
        developers: facts.developers.clone(),
        publishers: facts.publishers.clone(),
        release_date: facts.year.and_then(|y| noon(y, facts.month)),
        description: article.map(|(_, a)| a.text.clone()),
        ..metadata::Item::default()
    });
    metadata::Details {
        wiki: article.map(|(lang, a)| metadata::WikiPage { lang, title: a.title.clone() }),
        other_title: page.and_then(|p| p.name.clone()),
        ..details
    }
}

pub fn apply(game: &mut Game, dir: &Path, meta: &MetaCache) {
    let Some(info) = emulated(game) else { return };
    let page = wiki::known(info, &game.title, dir).filter(|p| p.name.is_some());
    let facts = known(info, &game.title, dir);
    if page.is_none() && facts.is_none() {
        return;
    }
    let facts = facts.unwrap_or_default().or(page.as_ref().map(|p| &p.facts));
    game.details = Some(details(info, &facts, page.as_ref(), meta));
}

#[derive(Debug)]
enum Failure {
    Refused(String),
    Down(String),
}

pub struct Work {
    systems: Vec<&'static systems::System>,
}

pub fn start(games: &[Game], dir: &Path) -> Option<Work> {
    let now = now();
    let mut wanted: Vec<&'static systems::System> = Vec::new();
    for system in games.iter().filter_map(emulated).filter_map(|i| systems::find(i.system)) {
        if system.repo.is_some() && !wanted.iter().any(|w| w.id == system.id) {
            wanted.push(system);
        }
    }
    wanted.retain(|s| with_shelf(dir, s.id, |shelf| now.saturating_sub(shelf.checked) > STALE_AFTER));
    (!wanted.is_empty() && !BUSY.swap(true, Ordering::SeqCst)).then_some(Work { systems: wanted })
}

pub fn run(work: Work, dir: &Path, mut done: impl FnMut()) {
    let agent = crate::net::agent(Duration::from_secs(60));
    for (i, system) in work.systems.into_iter().enumerate() {
        if i > 0 {
            std::thread::sleep(Duration::from_secs(1));
        }
        match system.repo.map_or(Ok(BTreeMap::new()), |repo| fetch(&agent, repo)) {
            Ok(games) => {
                crate::diagnostic::ok(crate::diagnostic::Service::RetroInfo);
                let saved = with_shelf(dir, system.id, |shelf| {
                    *shelf = Shelf { version: VERSION, checked: now(), games };
                    save(dir, system.id, shelf)
                });
                if let Err(e) = saved {
                    log::warn!("Fiches libretro non enregistrées ({}) : {e}", system.id);
                }
                done();
            }
            Err(Failure::Refused(e)) => {
                crate::diagnostic::failed(crate::diagnostic::Service::RetroInfo, &e);
                log::warn!("Fiches libretro, base illisible ({}) : {e}", system.id);
            }
            Err(Failure::Down(e)) => {
                crate::diagnostic::failed(crate::diagnostic::Service::RetroInfo, &e);
                log::warn!("Fiches libretro ({}) : {e}", system.id);
                break;
            }
        }
    }
    BUSY.store(false, Ordering::SeqCst);
}

fn address(repo: &str) -> String {
    format!("{BASE}{}.rdb", repo.replace('_', "%20"))
}

fn fetch(agent: &ureq::Agent, repo: &str) -> Result<BTreeMap<String, Facts>, Failure> {
    let response = match agent.get(&address(repo)).call() {
        Ok(response) => crate::net::checked(response, &[]).map_err(Failure::Down)?,
        Err(ureq::Error::Status(404, _)) => return Ok(BTreeMap::new()),
        Err(ureq::Error::Status(code, _)) => return Err(Failure::Down(tr!("réponse {code} de GitHub", "GitHub answered {code}"))),
        Err(e) => return Err(Failure::Down(e.to_string())),
    };
    let mut body = Vec::new();
    response.into_reader().take(MAX_BODY + 1).read_to_end(&mut body).map_err(|e| Failure::Down(e.to_string()))?;
    if body.len() as u64 > MAX_BODY {
        return Err(Failure::Refused(tr!("base libretro trop volumineuse", "libretro database too large")));
    }
    rdb::parse(&body).map_err(Failure::Refused)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::Launch;
    use crate::moods::Mood;

    fn game(system: &'static str, title: &str, stem: &str) -> Game {
        let mut g = Game::new(Platform::Emulation, stem, title, Launch::Uri(String::new()));
        g.emulation = Some(EmuInfo { system, system_name: "", emulator: "", emulator_key: "", stem: stem.to_string() });
        g
    }

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ludex-retro-info-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn shelf(rows: &[&[(&str, &str)]], checked: u64) -> Shelf {
        Shelf { version: VERSION, checked, games: rdb::parse(&rdb::tests::database(rows)).unwrap() }
    }

    #[test]
    fn fills_the_sheet_of_an_emulated_game() {
        let dir = temp("sheet");
        let rows: &[&[(&str, &str)]] = &[
            &[("name", "Super Mario Kart (USA)"), ("genre", "Racing"), ("releaseyear", "1992"), ("releasemonth", "8"), ("developer", "Nintendo EAD"), ("publisher", "Nintendo"), ("users", "2")],
            &[("name", "Tom & Jerry (USA)"), ("genre", "Platform"), ("releaseyear", "1993")],
        ];
        save(&dir, "snes", &shelf(rows, now())).unwrap();
        save(&dir, "gba", &shelf(rows, now())).unwrap();
        let meta = MetaCache::default();

        let mut kart = game("snes", "Super Mario Kart", "Super Mario Kart (France)");
        apply(&mut kart, &dir, &meta);
        let d = kart.details.unwrap();
        assert_eq!(d.genres, ["Course"]);
        assert_eq!(d.moods, [Mood::Friends]);
        assert_eq!((d.developers, d.publishers), (vec!["Nintendo EAD".to_string()], vec!["Nintendo".to_string()]));
        assert_eq!(d.release_date, Some(712_670_400));

        let mut portable = game("gba", "Super Mario Kart", "Super Mario Kart");
        apply(&mut portable, &dir, &meta);
        assert!(portable.details.unwrap().moods.is_empty());

        let mut renamed = game("snes", "Tom and Jerry", "tj");
        apply(&mut renamed, &dir, &meta);
        assert_eq!(renamed.details.unwrap().release_date, noon(1993, None));

        let mut hack = game("snes", "HeartGold Kameto 1008", "HeartGold_Kameto_1008");
        apply(&mut hack, &dir, &meta);
        assert!(hack.details.is_none());

        let mut pc = Game::new(Platform::Other, "x", "Super Mario Kart", Launch::Uri(String::new()));
        apply(&mut pc, &dir, &meta);
        assert!(pc.details.is_none());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn asks_each_console_once_a_month() {
        let dir = temp("stale");
        save(&dir, "snes", &shelf(&[], now())).unwrap();
        save(&dir, "n64", &shelf(&[], now() - STALE_AFTER - 10)).unwrap();
        let games = [game("snes", "A", "A"), game("n64", "B", "B"), game("n64", "C", "C"), game("ps1", "D", "D"), game("switch", "E", "E")];
        let work = start(&games, &dir).unwrap();
        assert_eq!(work.systems.iter().map(|s| s.id).collect::<Vec<_>>(), ["n64", "ps1"]);
        assert!(start(&games, &dir).is_none());
        BUSY.store(false, Ordering::SeqCst);
        assert!(start(&games[..1], &dir).is_none());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn builds_the_database_address() {
        assert_eq!(address("Nintendo_-_Game_Boy_Advance"), format!("{BASE}Nintendo%20-%20Game%20Boy%20Advance.rdb"));
    }

    #[test]
    #[ignore]
    fn retro_info_this_pc() {
        let dir = temp("this-pc");
        fs::create_dir_all(&dir).unwrap();
        let mut games = crate::library::scan().games;
        games.retain(|g| emulated(g).is_some());
        if let Some(work) = start(&games, &dir) {
            run(work, &dir, || {});
        }
        if let Some(work) = wiki::start(&games, &dir) {
            wiki::run(work, &dir, || {});
        }
        for game in &mut games {
            apply(game, &dir, &MetaCache::default());
            println!("{} : {:#?}", game.title, game.details);
        }
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    #[ignore]
    fn retro_info_online() {
        let agent = crate::net::agent(Duration::from_secs(60));
        let mut repos: Vec<&str> = systems::SYSTEMS.iter().filter_map(|s| s.repo).collect();
        repos.sort_unstable();
        repos.dedup();
        std::thread::scope(|scope| {
            for part in repos.chunks(repos.len().div_ceil(6)) {
                let agent = &agent;
                scope.spawn(move || {
                    for repo in part {
                        let games = fetch(agent, repo).unwrap_or_else(|e| panic!("{repo} : {e:?}"));
                        let share = |f: fn(&Facts) -> bool| 100 * games.values().filter(|g| f(g)).count() / games.len().max(1);
                        println!(
                            "{repo:50} {:6} titres, genre {:3} %, année {:3} %, studio {:3} %",
                            games.len(),
                            share(|f| !rdb::tags(&f.genres).is_empty()),
                            share(|f| f.year.is_some()),
                            share(|f| !f.developers.is_empty())
                        );
                    }
                });
            }
        });
        for (repo, name) in [
            ("Nintendo_-_GameCube", "Legend of Zelda, The - The Wind Waker (Europe) (En,Fr,De,Es,It)"),
            ("Sony_-_PlayStation", "Final Fantasy VII (France) (Disc 1)"),
            ("Nintendo_-_Super_Nintendo_Entertainment_System", "Chrono Trigger (USA)"),
            ("Nintendo_-_Game_Boy_Color", "Pokemon - Version Or (France)"),
        ] {
            println!("{name} → {:?}", fetch(&agent, repo).unwrap().get(&key(name)));
        }
    }
}
