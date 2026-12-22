use super::files::{self, bad_id, json, roaming, valid_id};
use super::{Game, Launch, Platform};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Installed {
    installed_apps: BTreeMap<String, App>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct App {
    name: Option<String>,
}

pub(super) fn root_dir() -> PathBuf {
    roaming().join("NexonLauncher")
}

pub(super) fn installed_file(root: &Path) -> PathBuf {
    root.join("installed-apps.db")
}

fn build(id: &str, app: &App) -> Result<Game, &'static str> {
    if !valid_id(id) {
        return Err(bad_id());
    }
    let title = app.name.as_deref().map(str::trim).filter(|n| !n.is_empty()).ok_or(tr_str!("Jeu sans nom", "Game without a name"))?;
    Ok(Game::new(Platform::Nexon, id, title, Launch::Uri(format!("nxl://launch/{id}"))))
}

fn scan_in(root: &Path) -> Result<Option<Vec<Game>>, String> {
    if !root.is_dir() {
        return Ok(None);
    }
    let file = installed_file(root);
    if !file.is_file() {
        return Ok(Some(Vec::new()));
    }
    let list: Installed = json(&file).map_err(|e| tr!("Fichier de Nexon Launcher illisible : {e}", "Can't read the Nexon Launcher file: {e}"))?;
    Ok(Some(files::collect(list.installed_apps.iter().map(|(id, app)| (app.name.clone().unwrap_or_else(|| id.clone()), build(id, app))))))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    scan_in(&root_dir())
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    #[test]
    fn launches_through_nexon_launcher() {
        let root = temp("nexon");
        write(&installed_file(&root), r#"{"installedApps":{"10100":{"name":"MapleStory","other":1},"10200":{},"a b":{"name":"Piège"}}}"#);
        let games = scan_in(&root).unwrap().unwrap();
        assert_eq!(games.iter().map(|g| (g.id.as_str(), g.title.as_str(), g.launch_label.as_str())).collect::<Vec<_>>(), [("nexon:10100", "MapleStory", "nxl://launch/10100")]);
        assert_eq!(games[0].install_dir, None);
        write(&installed_file(&root), "[");
        assert!(scan_in(&root).is_err());
        assert!(scan_in(&root.join("absent")).unwrap().is_none());
        let _ = std::fs::remove_dir_all(&root);
    }
}
