use super::files::{bad_id, folder_name, inside, installed, json, local_data, no_dir, program_files, roaming, subdirs, valid_id};
use super::minecraft::title;
use super::{Game, Launch, Platform, art_url, gog};
use rusqlite::{Connection, OpenFlags};
use serde::Deserialize;
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::time::Duration;

type Found = Vec<(String, Result<Game, &'static str>)>;

const MINECRAFT: u32 = 432;

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct CurseInstance {
    guid: Option<String>,
    name: Option<String>,
    #[serde(rename = "gameTypeID")]
    game: Option<u32>,
    last_played: Option<String>,
}

pub(super) fn curse_root() -> PathBuf {
    let settings = json::<Value>(&roaming().join("CurseForge").join("storage.json")).unwrap_or_default();
    chosen_root(&settings).unwrap_or_else(|| {
        let home = std::env::var_os("USERPROFILE").map(PathBuf::from).unwrap_or_default();
        home.join("curseforge").join("minecraft")
    })
}

fn chosen_root(settings: &Value) -> Option<PathBuf> {
    let minecraft = settings.get("minecraft-settings")?;
    let parsed = minecraft.as_str().and_then(|raw| serde_json::from_str::<Value>(raw).ok());
    super::files::existing_dir(parsed.as_ref().unwrap_or(minecraft).get("minecraftRoot")?.as_str()?)
}

pub(super) fn modrinth_root() -> PathBuf {
    let current = roaming().join("ModrinthApp");
    let old = roaming().join("com.modrinth.theseus");
    if !current.is_dir() && old.is_dir() { old } else { current }
}

fn app_icon(places: &[PathBuf]) -> Option<PathBuf> {
    places.iter().find(|p| p.is_file()).cloned()
}

fn with_icon(mut game: Game, icon: Option<&PathBuf>) -> Game {
    if let Some(icon) = icon {
        game.local_art.icon = Some(icon.clone());
        game.icon_url = Some(art_url(&game, "icon"));
    }
    game
}

pub(super) fn curseforge(root: &Path) -> Found {
    let icon = app_icon(&[local_data().join("Programs").join("CurseForge Windows").join("CurseForge.exe")]);
    let known = subdirs(&root.join("Instances")).into_iter().filter_map(|dir| Some((json::<CurseInstance>(&dir.join("minecraftinstance.json")).ok()?, dir)));
    known
        .filter(|(data, _)| data.game.is_none_or(|g| g == MINECRAFT))
        .map(|(data, dir)| {
            let name = data.name.filter(|n| !n.trim().is_empty()).unwrap_or_else(|| folder_name(&dir));
            let guid = data.guid.filter(|g| valid_id(g)).ok_or(bad_id());
            let built = guid.map(|guid| {
                let uri = format!("curseforge://launch-game?instanceId={guid}&gameId={MINECRAFT}");
                let mut game = installed(Platform::Minecraft, &format!("curseforge-{guid}"), &title(&name), &dir, Launch::Uri(uri));
                game.last_played = data.last_played.as_deref().and_then(gog::parse_datetime).filter(|&t| t > 0);
                with_icon(game, icon.as_ref())
            });
            (name, built)
        })
        .collect()
}

struct Profile {
    id: String,
    path: String,
    name: String,
    last_played: i64,
    seconds: i64,
}

fn read(db: &Path) -> rusqlite::Result<(Option<String>, Option<Vec<Profile>>)> {
    let conn = Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    conn.busy_timeout(Duration::from_millis(500))?;
    let custom = conn.query_row("SELECT custom_dir FROM settings LIMIT 1", [], |r| r.get::<_, Option<String>>(0)).ok().flatten();
    if !conn.table_exists(None, "instances")? {
        return Ok((custom, None));
    }
    let mut stmt = conn.prepare("SELECT id, path, name, last_played, submitted_time_played + recent_time_played FROM instances")?;
    let rows = stmt.query_map([], |r| {
        Ok(Profile {
            id: r.get(0)?,
            path: r.get(1)?,
            name: r.get(2)?,
            last_played: r.get::<_, Option<i64>>(3)?.unwrap_or(0),
            seconds: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
        })
    })?;
    Ok((custom, Some(rows.collect::<rusqlite::Result<_>>()?)))
}

fn profile(profiles: &Path, data: &Profile, icon: Option<&PathBuf>) -> Result<Game, &'static str> {
    if !valid_id(&data.id) {
        return Err(bad_id());
    }
    let dir = inside(profiles, &data.path).filter(|d| d.is_dir()).ok_or(no_dir())?;
    let name = if data.name.trim().is_empty() { folder_name(&dir) } else { data.name.clone() };
    let uri = format!("modrinth://launch/instance/{}", data.id);
    let mut game = installed(Platform::Minecraft, &format!("modrinth-{}", data.id), &title(&name), &dir, Launch::Uri(uri));
    game.launcher_tracks_playtime = true;
    let (minutes, last) = (u64::try_from(data.seconds).unwrap_or(0) / 60, u64::try_from(data.last_played).unwrap_or(0));
    if minutes > 0 || last > 0 {
        game.set_launcher_playtime(minutes, Some(last));
    }
    Ok(with_icon(game, icon))
}

pub(super) fn modrinth(root: &Path) -> Result<Found, String> {
    let db = root.join("app.db");
    if !db.is_file() {
        return Ok(Vec::new());
    }
    let (custom, list) = read(&db).map_err(|e| tr!("Base de Modrinth App illisible : {e}", "Can't read the Modrinth App database: {e}"))?;
    let profiles = custom.as_deref().and_then(super::files::existing_dir).unwrap_or_else(|| root.to_path_buf()).join("profiles");
    let Some(list) = list else {
        let old = tr_str!("Version de Modrinth App trop ancienne pour être lancée par Ludex : mets-la à jour", "This Modrinth App version is too old for Ludex to launch: update it");
        return Ok(subdirs(&profiles).iter().map(|d| (folder_name(d), Err(old))).collect());
    };
    let [x64, x86] = program_files();
    let icon = app_icon(&[local_data(), x64, x86].map(|d| d.join("Modrinth App").join("Modrinth App.exe")));
    Ok(list.iter().map(|data| (data.name.clone(), profile(&profiles, data, icon.as_ref()))).collect())
}

#[cfg(test)]
mod tests {
    use super::super::files::{collect, quoted, temp, write};
    use super::*;

    #[test]
    fn curseforge_instances_start_by_their_guid() {
        let root = temp("curseforge");
        let instance = |name: &str, content: &str| write(&root.join("Instances").join(name).join("minecraftinstance.json"), content);
        let guid = "312f70eb-3e4d-4eaa-b8b9-a62de13bd74e";
        instance("atm9", &format!("\u{FEFF}{{\"guid\":\"{guid}\",\"name\":\"All the Mods 9\",\"gameTypeID\":432,\"lastPlayed\":\"2025-10-27T18:12:38.57Z\",\"playedCount\":7}}"));
        instance("neuf", r#"{"guid":"8b961df9","name":"","gameTypeID":432,"lastPlayed":"0001-01-01T00:00:00"}"#);
        instance("piege", r#"{"guid":"x&gameId=1","name":"Piège"}"#);
        instance("autre", r#"{"guid":"abc","name":"World of Warcraft","gameTypeID":1}"#);
        instance("abime", "{");
        let games = collect(curseforge(&root));
        assert_eq!(games.iter().map(|g| g.title.as_str()).collect::<Vec<_>>(), ["Minecraft: All the Mods 9", "Minecraft: neuf"]);
        assert_eq!(games[0].id, format!("minecraft:curseforge-{guid}"));
        assert_eq!(games[0].launch_label, format!("curseforge://launch-game?instanceId={guid}&gameId=432"));
        assert_eq!((games[0].last_played, games[1].last_played), (Some(1_761_588_758), None));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn curseforge_folder_chosen_in_the_app() {
        let root = temp("curseforge-dossier");
        let folder = quoted(&root);
        let nested = serde_json::json!({ "minecraft-settings": format!(r#"{{"minecraftRoot":{folder}}}"#) });
        assert_eq!(chosen_root(&nested), Some(root.clone()));
        let direct = serde_json::json!({ "minecraft-settings": { "minecraftRoot": root.to_string_lossy() } });
        assert_eq!(chosen_root(&direct), Some(root.clone()));
        assert_eq!(chosen_root(&serde_json::json!({ "minecraft-settings": "{" })), None);
        assert_eq!(chosen_root(&Value::Null), None);
        let _ = std::fs::remove_dir_all(&root);
    }

    fn database(root: &Path, sql: &str) {
        let conn = Connection::open(root.join("app.db")).unwrap();
        conn.execute_batch(sql).unwrap();
    }

    #[test]
    fn modrinth_instances_start_by_their_id() {
        let root = temp("modrinth");
        for name in ["Fabulously Optimized", "Vide"] {
            std::fs::create_dir_all(root.join("profiles").join(name)).unwrap();
        }
        database(
            &root,
            "CREATE TABLE settings (custom_dir TEXT);
             INSERT INTO settings VALUES (NULL);
             CREATE TABLE instances (id TEXT, path TEXT, name TEXT, last_played INTEGER, submitted_time_played INTEGER, recent_time_played INTEGER);
             INSERT INTO instances VALUES ('0b7e-1', 'Fabulously Optimized', 'Fabuleux', 1700000000, 7200, 60);
             INSERT INTO instances VALUES ('0b7e-2', 'Vide', 'Vide', NULL, 0, 0);
             INSERT INTO instances VALUES ('0b7e-3', '../..', 'Dehors', NULL, 0, 0);
             INSERT INTO instances VALUES ('a?server=x', 'Vide', 'Piège', NULL, 0, 0);",
        );
        let games = collect(modrinth(&root).unwrap());
        assert_eq!(games.iter().map(|g| g.title.as_str()).collect::<Vec<_>>(), ["Minecraft: Fabuleux", "Minecraft: Vide"]);
        assert_eq!((games[0].id.as_str(), games[0].launch_label.as_str()), ("minecraft:modrinth-0b7e-1", "modrinth://launch/instance/0b7e-1"));
        assert_eq!((games[0].playtime_minutes, games[0].last_played), (Some(121), Some(1_700_000_000)));
        assert_eq!(games[1].playtime_minutes, None);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn modrinth_absent_old_or_damaged() {
        let root = temp("modrinth-vieux");
        assert_eq!(modrinth(&root).unwrap().len(), 0);
        std::fs::create_dir_all(root.join("profiles").join("Ancien")).unwrap();
        database(&root, "CREATE TABLE settings (custom_dir TEXT); CREATE TABLE profiles (path TEXT, name TEXT);");
        let found = modrinth(&root).unwrap();
        assert_eq!(found.len(), 1);
        assert!(found[0].1.is_err());
        std::fs::write(root.join("app.db"), "pas une base de données, seulement du texte assez long").unwrap();
        assert!(modrinth(&root).is_err());
        let _ = std::fs::remove_dir_all(&root);
    }
}
