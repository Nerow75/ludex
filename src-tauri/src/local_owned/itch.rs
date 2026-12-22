use super::{modified, open_database, Listing, Owned, Reading};
use crate::library::itch::{root_dir, NOT_GAMES};
use std::path::{Path, PathBuf};

const PLATFORMS: [&str; 3] = ["windows", "linux", "osx"];

fn database(root: &Path) -> PathBuf {
    root.join("db").join("butler.db")
}

fn games(db: &Path) -> rusqlite::Result<Vec<Owned>> {
    let conn = open_database(db)?;
    let columns: Vec<String> = conn.prepare("SELECT name FROM pragma_table_info('games')")?.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    let known = PLATFORMS.iter().all(|p| columns.iter().any(|c| c == p));
    let platforms = if known { "COALESCE(g.windows, ''), COALESCE(g.linux, '') || COALESCE(g.osx, '')" } else { "'', ''" };
    let mut stmt = conn.prepare(&format!(
        "SELECT DISTINCT g.id, g.title, COALESCE(g.classification, ''), {platforms} FROM download_keys k JOIN games g ON g.id = k.game_id"
    ))?;
    let rows = stmt.query_map([], |r| {
        Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?))
    })?;
    let rows: Vec<_> = rows.collect::<rusqlite::Result<_>>()?;
    Ok(rows
        .into_iter()
        .filter(|(id, _, class, windows, others)| {
            let playable = !NOT_GAMES.contains(&class.as_str()) && class != "tool" && class != "game_mod";
            *id > 0 && playable && (!windows.is_empty() || others.is_empty())
        })
        .filter_map(|(id, title, ..)| Some(Owned { id: id.to_string(), alias: None, title: crate::library::manual::clean_text(&title?, 120)? }))
        .collect())
}

pub fn read_in(root: &Path) -> Reading {
    if !root.is_dir() {
        return Reading::Absent;
    }
    let db = database(root);
    if !db.is_file() {
        return Reading::NoList;
    }
    match games(&db) {
        Ok(games) => Reading::List(Listing { games, elsewhere: 0, updated: modified(&db) }),
        Err(e) => {
            log::warn!("Jeux possédés d'itch.io illisibles : {e}");
            Reading::Unreadable
        }
    }
}

pub fn read() -> Reading {
    read_in(&root_dir())
}

pub fn install_uri(id: &str) -> Option<String> {
    let id: i64 = id.parse().ok().filter(|id| *id > 0)?;
    Some(format!("itch://install?game_id={id}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    fn root(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ludex-itch-owned-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("db")).unwrap();
        dir
    }

    fn titles(root: &Path) -> Vec<String> {
        let Reading::List(list) = read_in(root) else { panic!("liste attendue") };
        list.games.into_iter().map(|g| g.title).collect()
    }

    #[test]
    fn reads_games_with_a_download_key() {
        let root = root("cles");
        let conn = Connection::open(database(&root)).unwrap();
        conn.execute_batch(
            "CREATE TABLE download_keys (id INTEGER, game_id INTEGER, owner_id INTEGER, created_at TEXT, updated_at TEXT);
             CREATE TABLE games (id INTEGER, title TEXT, classification TEXT, windows TEXT, linux TEXT, osx TEXT);
             INSERT INTO games VALUES (1, 'Celeste', 'game', 'all', '', 'all'), (2, 'Jeu Mac', 'game', '', '', 'all'), (3, 'Jeu web', 'game', '', '', ''),
                                      (4, 'Musique', 'soundtrack', 'all', '', ''), (5, 'Pas à moi', 'game', 'all', '', ''), (6, 'Outil', 'tool', 'all', '', ''),
                                      (7, NULL, 'game', 'all', '', '');
             INSERT INTO download_keys (id, game_id, owner_id) VALUES (10, 1, 1), (11, 1, 2), (12, 2, 1), (13, 3, 1), (14, 4, 1), (15, 6, 1), (16, 7, 1), (17, 99, 1);",
        )
        .unwrap();
        drop(conn);
        assert_eq!(titles(&root), ["Celeste", "Jeu web"]);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn accepts_a_database_without_platforms() {
        let root = root("sans-plateformes");
        assert!(matches!(read_in(&root), Reading::NoList));
        assert!(matches!(read_in(&root.join("absent")), Reading::Absent));
        let conn = Connection::open(database(&root)).unwrap();
        conn.execute_batch("CREATE TABLE games (id INTEGER, title TEXT, classification TEXT);").unwrap();
        assert!(matches!(read_in(&root), Reading::Unreadable));
        conn.execute_batch("CREATE TABLE download_keys (id INTEGER, game_id INTEGER); INSERT INTO games VALUES (1, 'Celeste', NULL); INSERT INTO download_keys VALUES (1, 1);").unwrap();
        drop(conn);
        assert_eq!(titles(&root), ["Celeste"]);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn address_takes_numbers_only() {
        assert_eq!(install_uri("3141").as_deref(), Some("itch://install?game_id=3141"));
        assert!(install_uri("3&launch").is_none() && install_uri("0").is_none() && install_uri("-4").is_none());
    }
}
