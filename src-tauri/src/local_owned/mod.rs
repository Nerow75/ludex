mod amazon;
mod itch;
mod ubisoft;
mod vdat;
mod wire;

use crate::art::compact;
use crate::library::{Game, Platform};
use crate::{blocking, lock, AppState};
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;
use std::time::{Duration, UNIX_EPOCH};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

pub const EVENT: &str = "local-owned";
const MAX_LOOKUPS: usize = 80;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Store {
    Ubisoft,
    Amazon,
    Itch,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Owned {
    pub id: String,
    pub alias: Option<String>,
    pub title: String,
}

#[derive(Debug)]
pub struct Listing {
    pub games: Vec<Owned>,
    pub elsewhere: usize,
    pub updated: Option<u64>,
}

#[derive(Debug)]
pub enum Reading {
    Absent,
    NoList,
    Unreadable,
    List(Listing),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Absent,
    Empty,
    Unreadable,
    Ready,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalGame {
    pub id: String,
    pub title: String,
    pub image_url: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Library {
    pub store: Store,
    pub state: State,
    pub games: Vec<LocalGame>,
    pub owned: usize,
    pub elsewhere: usize,
    pub updated: Option<u64>,
    pub launcher: bool,
}

impl Store {
    fn platform(self) -> Platform {
        match self {
            Store::Ubisoft => Platform::Ubisoft,
            Store::Amazon => Platform::Amazon,
            Store::Itch => Platform::Itch,
        }
    }

    fn scheme(self) -> &'static str {
        match self {
            Store::Ubisoft => "uplay",
            Store::Amazon => "amazon-games",
            Store::Itch => "itch",
        }
    }

    fn read(self) -> Reading {
        match self {
            Store::Ubisoft => ubisoft::read(),
            Store::Amazon => amazon::read(),
            Store::Itch => itch::read(),
        }
    }

    fn install_uri(self, id: &str) -> Option<String> {
        match self {
            Store::Ubisoft => ubisoft::install_uri(id),
            Store::Amazon => amazon::install_uri(id),
            Store::Itch => itch::install_uri(id),
        }
    }
}

fn modified(file: &Path) -> Option<u64> {
    std::fs::metadata(file).ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok().map(|d| d.as_secs())
}

fn open_database(db: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    conn.busy_timeout(Duration::from_millis(500))?;
    Ok(conn)
}

#[cfg(windows)]
fn scheme_registered(scheme: &str) -> bool {
    use winreg::enums::{HKEY_CLASSES_ROOT, KEY_READ};
    winreg::RegKey::predef(HKEY_CLASSES_ROOT).open_subkey_with_flags(scheme, KEY_READ).is_ok()
}

#[cfg(not(windows))]
fn scheme_registered(_: &str) -> bool {
    false
}

#[derive(Default)]
struct Installed {
    ids: HashSet<String>,
    titles: HashSet<String>,
}

impl Installed {
    fn of(games: &[Game], platform: Platform) -> Self {
        let on_pc = games.iter().filter(|g| g.platform != Platform::Emulation);
        Installed {
            ids: games.iter().filter(|g| g.platform == platform).map(|g| g.platform_id.clone()).collect(),
            titles: on_pc.map(|g| compact(&g.title)).filter(|t| !t.is_empty()).collect(),
        }
    }

    fn has(&self, game: &Owned) -> bool {
        self.ids.contains(&game.id) || game.alias.as_ref().is_some_and(|a| self.ids.contains(a)) || self.titles.contains(&compact(&game.title))
    }
}

fn not_installed(games: Vec<Owned>, installed: &Installed) -> Vec<Owned> {
    let (mut ids, mut titles) = (HashSet::new(), HashSet::new());
    let mut list: Vec<Owned> = games
        .into_iter()
        .filter(|g| !installed.has(g))
        .filter(|g| ids.insert(g.id.clone()) && titles.insert(g.title.to_lowercase()))
        .collect();
    list.sort_by_cached_key(|g| (g.title.to_lowercase(), g.id.clone()));
    list
}

fn installed_on(state: &AppState, platform: Platform) -> Installed {
    lock(&state.games).map(|games| Installed::of(&games, platform)).unwrap_or_default()
}

fn library_of(app: &AppHandle, store: Store) -> Library {
    let app_state = app.state::<AppState>();
    let mut view = Library { store, state: State::Ready, games: Vec::new(), owned: 0, elsewhere: 0, updated: None, launcher: scheme_registered(store.scheme()) };
    let list = match store.read() {
        Reading::List(list) => list,
        Reading::Absent => return Library { state: State::Absent, ..view },
        Reading::NoList => return Library { state: State::Empty, ..view },
        Reading::Unreadable => return Library { state: State::Unreadable, ..view },
    };
    view.owned = list.games.len();
    view.elsewhere = list.elsewhere;
    view.updated = list.updated;
    let missing = not_installed(list.games, &installed_on(&app_state, store.platform()));
    let art = lock(&app_state.art).ok();
    let image = |title: &str| art.as_ref().filter(|_| store != Store::Itch).and_then(|a| a.steam_match(title)).map(crate::wishlist::image_url);
    view.games = missing.into_iter().map(|g| LocalGame { image_url: image(&g.title), id: g.id, title: g.title }).collect();
    view
}

#[tauri::command]
pub async fn local_owned(app: AppHandle, store: Store) -> Result<Library, String> {
    blocking(move || {
        let view = library_of(&app, store);
        if store != Store::Itch {
            let titles = view.games.iter().filter(|g| g.image_url.is_none()).map(|g| g.title.clone()).collect();
            crate::resolve_owned_art(app, titles, MAX_LOOKUPS);
        }
        Ok(view)
    })
    .await
}

#[tauri::command]
pub async fn local_owned_install(app: AppHandle, store: Store, id: String) -> Result<(), String> {
    blocking(move || {
        crate::collections::check_input(&id)?;
        let name = store.platform().label();
        let view = library_of(&app, store);
        let uri = view.games.iter().find(|g| g.id == id).and_then(|g| store.install_uri(&g.id));
        let uri = uri.ok_or_else(|| tr!("Ce jeu n'est pas dans tes jeux {name} à installer.", "This game isn't in your {name} games to install."))?;
        if !view.launcher {
            return Err(tr!("{name} n'est pas installé sur ce PC.", "{name} isn't installed on this PC."));
        }
        app.opener().open_url(&uri, None::<&str>).map_err(|e| tr!("{name} n'a pas répondu : {e}", "{name} didn't respond: {e}"))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::Launch;

    fn owned(id: &str, alias: Option<&str>, title: &str) -> Owned {
        Owned { id: id.into(), alias: alias.map(String::from), title: title.into() }
    }

    #[test]
    fn drops_installed_games_and_doubles() {
        let installed = Installed { ids: ["856".to_string(), "42".to_string()].into(), titles: HashSet::new() };
        let list = not_installed(
            vec![owned("9", None, "Trackmania"), owned("856", None, "Far Cry 4"), owned("7", Some("42"), "Steep"), owned("3", Some("4"), "Anno 1800"), owned("5", None, "ANNO 1800"), owned("9", None, "Autre")],
            &installed,
        );
        assert_eq!(list.iter().map(|g| g.title.as_str()).collect::<Vec<_>>(), ["Anno 1800", "Trackmania"]);
    }

    #[test]
    fn drops_games_installed_from_another_store() {
        let game = |platform, id: &str, title: &str| Game::new(platform, id, title, Launch::Uri(String::new()));
        let library = [game(Platform::Steam, "298110", "Far Cry 4"), game(Platform::Emulation, "ps4-steep", "Steep"), game(Platform::Steam, "720", "Portal")];
        let list = not_installed(
            vec![owned("420", None, "Far Cry® 4"), owned("7", None, "Steep"), owned("720", None, "Assassin's Creed® Unity")],
            &Installed::of(&library, Platform::Ubisoft),
        );
        assert_eq!(list.iter().map(|g| g.title.as_str()).collect::<Vec<_>>(), ["Assassin's Creed® Unity", "Steep"]);
    }

    #[test]
    fn stores_are_a_closed_list() {
        assert_eq!(serde_json::from_str::<Store>("\"ubisoft\"").unwrap(), Store::Ubisoft);
        assert!(serde_json::from_str::<Store>("\"ea\"").is_err());
        assert_eq!(serde_json::to_string(&State::Unreadable).unwrap(), "\"unreadable\"");
    }

    #[test]
    #[ignore]
    fn local_owned_this_pc() {
        for store in [Store::Ubisoft, Store::Amazon, Store::Itch] {
            let start = std::time::Instant::now();
            let reading = store.read();
            println!("\n{} ({} ms, lien {} : {})", store.platform().label(), start.elapsed().as_millis(), store.scheme(), scheme_registered(store.scheme()));
            match reading {
                Reading::List(list) => {
                    println!("  {} jeux, {} rattachés à une autre boutique", list.games.len(), list.elsewhere);
                    for game in not_installed(list.games, &Installed::default()) {
                        println!("  - {} ({})", game.title, store.install_uri(&game.id).unwrap_or_default());
                    }
                }
                other => println!("  {other:?}"),
            }
        }
    }
}
