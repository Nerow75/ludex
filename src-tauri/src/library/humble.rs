use super::files::{bad_id, collect, exe_in, existing_dir, installed, json, no_dir, roaming, valid_id};
use super::{Game, Launch, Platform};
use serde::Deserialize;
use serde_json::Value;
use std::path::{Path, PathBuf};

#[derive(Deserialize, Default)]
#[serde(default)]
struct Config {
    #[serde(rename = "game-collection-4")]
    games: Vec<Value>,
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Entry {
    machine_name: Option<String>,
    download_machine_name: Option<String>,
    gamekey: Option<String>,
    game_name: Option<String>,
    status: Option<String>,
    file_path: Option<String>,
    executable_path: Option<String>,
}

pub(super) fn root_dir() -> PathBuf {
    roaming().join("Humble App")
}

pub(super) fn config(root: &Path) -> PathBuf {
    root.join("config.json")
}

fn build(entry: &Entry) -> Result<Game, &'static str> {
    let id = [&entry.download_machine_name, &entry.gamekey, &entry.machine_name]
        .into_iter()
        .flatten()
        .find(|i| !i.is_empty())
        .filter(|i| valid_id(i))
        .ok_or(bad_id())?;
    let dir = entry.file_path.as_deref().and_then(existing_dir).ok_or(no_dir())?;
    let exe = entry.executable_path.as_deref().and_then(|e| exe_in(&dir, e));
    let launch = match exe {
        Some(path) => Launch::Exec { path, args: Vec::new() },
        None => Launch::Uri(format!("humble://launch/{id}")),
    };
    Ok(installed(Platform::Humble, id, entry.game_name.as_deref().unwrap_or_default(), &dir, launch))
}

fn scan_in(root: &Path) -> Result<Option<Vec<Game>>, String> {
    if !root.is_dir() {
        return Ok(None);
    }
    let file = config(root);
    if !file.is_file() {
        return Ok(Some(Vec::new()));
    }
    let config: Config = json(&file).map_err(|e| tr!("Fichier de l'appli Humble illisible : {e}", "Can't read the Humble App file: {e}"))?;
    let present = config
        .games
        .into_iter()
        .filter_map(|v| serde_json::from_value::<Entry>(v).ok())
        .filter(|e| matches!(e.status.as_deref(), Some("downloaded" | "installed")));
    Ok(Some(collect(present.map(|e| (e.game_name.clone().unwrap_or_default(), build(&e))))))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    scan_in(&root_dir())
}

#[cfg(test)]
mod tests {
    use super::super::files::{quoted, temp, write};
    use super::*;

    #[test]
    fn reads_downloaded_games() {
        let root = temp("humble");
        let hat = root.join("jeux").join("A Hat");
        write(&hat.join("bin").join("hat.exe"), "");
        let config = format!(
            r#"{{"settings":{{"downloadLocation":"C:\\Humble"}},"user":{{"owns_active_content":true}},"game-collection-4":[
                {{"machineName":"hat_collection","downloadMachineName":"hat_windows","gameName":"A Hat","status":"downloaded","filePath":{dir},"executablePath":"bin/hat.exe","lastPlayed":1700000000}},
                {{"machineName":"sans_exe","downloadMachineName":"","gamekey":"AbC123","gameName":"Sans exécutable","status":"installed","filePath":{dir},"executablePath":null}},
                {{"machineName":"ailleurs","gameName":"Pas là","status":"available","filePath":null}},
                {{"machineName":"parti","gameName":"Parti","status":"installed","filePath":"/absent"}},
                "illisible"]}}"#,
            dir = quoted(&hat)
        );
        write(&root.join("config.json"), &config);
        let games = scan_in(&root).unwrap().unwrap();
        assert_eq!(games.iter().map(|g| g.id.as_str()).collect::<Vec<_>>(), ["humble:hat_windows", "humble:AbC123"]);
        assert_eq!(games[0].launch_label, "hat.exe");
        assert_eq!(games[1].launch_label, "humble://launch/AbC123");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn app_absent_empty_or_damaged() {
        let root = temp("humble-vide");
        assert!(scan_in(&root.join("absent")).unwrap().is_none());
        assert_eq!(scan_in(&root).unwrap().unwrap().len(), 0);
        write(&root.join("config.json"), "{");
        assert!(scan_in(&root).unwrap_err().starts_with("Fichier de l'appli Humble illisible"));
        let _ = std::fs::remove_dir_all(&root);
    }
}
