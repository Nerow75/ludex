use super::files::{self, bad_id, existing_dir, inside, installed, json, local_data, no_dir, valid_id};
use super::{Game, Launch, Platform, local};
use serde::Deserialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Deserialize, Default)]
#[serde(default)]
struct Storage {
    #[serde(rename = "InstalledGames")]
    games: BTreeMap<String, Entry>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Entry {
    #[serde(rename = "Id")]
    id: Option<Value>,
    #[serde(rename = "InstallationPath")]
    path: Option<String>,
    #[serde(rename = "InsalledGames", alias = "InstalledGames")]
    versions: BTreeMap<String, String>,
}

pub(super) fn root_dir() -> PathBuf {
    let base = local_data();
    let direct = base.join("PlariumPlay");
    if direct.is_dir() { direct } else { base.join("Plarium").join("PlariumPlay") }
}

pub(super) fn storage(root: &Path) -> PathBuf {
    root.join("gamestorage.gsfn")
}

fn unity_name(exe: &Path) -> Option<String> {
    let data = format!("{}_Data", exe.file_stem()?.to_string_lossy());
    let info = files::text(&exe.with_file_name(data).join("app.info")).ok()?;
    info.lines().nth(1).map(|l| l.trim().to_string()).filter(|l| !l.is_empty())
}

fn build(root: &Path, key: &str, entry: &Entry) -> Result<Game, &'static str> {
    let id = match &entry.id {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => key.to_string(),
    };
    if !valid_id(&id) {
        return Err(bad_id());
    }
    let base = entry.path.as_deref().and_then(existing_dir).ok_or(no_dir())?;
    let (name, dir) = entry
        .versions
        .iter()
        .find_map(|(name, version)| Some((name, inside(&inside(&base, name)?, version).filter(|d| d.is_dir())?)))
        .ok_or(no_dir())?;
    let client = root.join("PlariumPlay.exe");
    if !client.is_file() {
        return Err(tr_str!("Plarium Play introuvable", "Plarium Play not found"));
    }
    let title = local::main_exe(&dir).and_then(|exe| unity_name(&exe)).unwrap_or_else(|| local::pretty_folder(name));
    let launch = Launch::Exec { path: client, args: vec![format!("-gameid={id}"), "-tray-start".into()] };
    let mut game = installed(Platform::Plarium, &id, &title, &dir, launch);
    game.via_launcher = true;
    Ok(game)
}

fn scan_in(root: &Path) -> Result<Option<Vec<Game>>, String> {
    if !root.is_dir() {
        return Ok(None);
    }
    let file = storage(root);
    if !file.is_file() {
        return Ok(Some(Vec::new()));
    }
    let storage: Storage = json(&file).map_err(|e| tr!("Fichier de Plarium Play illisible : {e}", "Can't read the Plarium Play file: {e}"))?;
    let found = storage.games.iter().map(|(key, e)| (e.versions.keys().next().unwrap_or(key).clone(), build(root, key, e)));
    Ok(Some(files::collect(found)))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    scan_in(&root_dir())
}

#[cfg(test)]
mod tests {
    use super::super::files::{quoted, temp, write};
    use super::*;

    #[test]
    fn launches_through_plarium_play() {
        let root = temp("plarium");
        let base = root.join("StandAloneApps").join("raid");
        let dir = base.join("raid-shadow-legends").join("336");
        write(&root.join("PlariumPlay.exe"), "");
        write(&dir.join("Raid.exe"), "");
        write(&dir.join("Raid_Data").join("app.info"), "Plarium\nRaid: Shadow Legends");
        write(
            &storage(&root),
            &format!(
                r#"{{"InstalledGames":{{"101":{{"Id":101,"InstallationPath":{},"InsalledGames":{{"raid-shadow-legends":"336"}},"IntegrationType":1}},
                    "102":{{"Id":102,"InstallationPath":{},"InsalledGames":{{"..":".."}}}}}}}}"#,
                quoted(&base),
                quoted(&base)
            ),
        );
        let games = scan_in(&root).unwrap().unwrap();
        assert_eq!(games.len(), 1);
        assert_eq!((games[0].id.as_str(), games[0].title.as_str()), ("plarium:101", "Raid: Shadow Legends"));
        assert_eq!(games[0].launch_label, "PlariumPlay.exe -gameid=101 -tray-start");
        assert_eq!(games[0].install_dir.as_deref(), dir.to_str());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn app_absent_empty_or_damaged() {
        let root = temp("plarium-vide");
        assert!(scan_in(&root.join("absent")).unwrap().is_none());
        assert_eq!(scan_in(&root).unwrap().unwrap().len(), 0);
        write(&storage(&root), "{");
        assert!(scan_in(&root).unwrap_err().starts_with("Fichier de Plarium Play illisible"));
        let _ = std::fs::remove_dir_all(&root);
    }
}
