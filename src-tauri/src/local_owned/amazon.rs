use super::{modified, open_database, Listing, Owned, Reading};
use crate::library::amazon::root_dir;
use std::path::{Path, PathBuf};

fn products(root: &Path) -> PathBuf {
    root.join("Data").join("Games").join("Sql").join("GameProductInfo.sqlite")
}

fn entitlements(root: &Path) -> PathBuf {
    root.join("Data").join("Games").join("Sql").join("Entitlements.sqlite")
}

pub fn id_ok(id: &str) -> bool {
    !id.is_empty() && id.len() <= 128 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}

fn games(db: &Path) -> rusqlite::Result<Vec<Owned>> {
    let conn = open_database(db)?;
    let mut stmt = conn.prepare("SELECT ProductIdStr, ProductTitle FROM DbSet")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, Option<String>>(0)?, r.get::<_, Option<String>>(1)?)))?;
    let rows: Vec<_> = rows.collect::<rusqlite::Result<_>>()?;
    Ok(rows
        .into_iter()
        .filter_map(|(id, title)| {
            let id = id?.trim().to_string();
            let title = crate::library::manual::clean_text(&title?, 120)?;
            id_ok(&id).then_some(Owned { id, alias: None, title })
        })
        .collect())
}

pub fn read_in(root: &Path) -> Reading {
    if !root.is_dir() {
        return Reading::Absent;
    }
    let db = products(root);
    if !db.is_file() {
        return if entitlements(root).is_file() { Reading::Unreadable } else { Reading::NoList };
    }
    match games(&db) {
        Ok(games) => Reading::List(Listing { games, elsewhere: 0, updated: modified(&db) }),
        Err(e) => {
            log::warn!("Jeux possédés d'Amazon Games illisibles : {e}");
            Reading::Unreadable
        }
    }
}

pub fn read() -> Reading {
    read_in(&root_dir())
}

pub fn install_uri(id: &str) -> Option<String> {
    id_ok(id).then(|| format!("amazon-games://play/{id}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    fn root(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ludex-amazon-owned-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(products(&dir).parent().unwrap()).unwrap();
        dir
    }

    #[test]
    fn reads_owned_products() {
        let root = root("liste");
        let conn = Connection::open(products(&root)).unwrap();
        conn.execute_batch(
            "CREATE TABLE DbSet (ProductIdStr TEXT, ProductTitle TEXT, ProductIconUrl TEXT);
             INSERT INTO DbSet VALUES ('amzn1.adg.product.a-1', 'Fallout  76', ''), ('x/../y', 'Piège', ''), ('amzn1.b', NULL, ''), (NULL, 'Sans id', '');",
        )
        .unwrap();
        drop(conn);
        let Reading::List(list) = read_in(&root) else { panic!() };
        assert_eq!(list.games, vec![Owned { id: "amzn1.adg.product.a-1".into(), alias: None, title: "Fallout 76".into() }]);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn says_why_there_is_no_list() {
        let root = root("raisons");
        assert!(matches!(read_in(&root.join("absent")), Reading::Absent));
        assert!(matches!(read_in(&root), Reading::NoList));
        std::fs::write(entitlements(&root), b"").unwrap();
        assert!(matches!(read_in(&root), Reading::Unreadable));
        Connection::open(products(&root)).unwrap().execute_batch("CREATE TABLE Autre (x INTEGER);").unwrap();
        assert!(matches!(read_in(&root), Reading::Unreadable));
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn address_takes_safe_ids_only() {
        assert_eq!(install_uri("amzn1.a").as_deref(), Some("amazon-games://play/amzn1.a"));
        assert!(install_uri("a?b").is_none() && install_uri("").is_none() && install_uri("a/b").is_none());
    }
}
