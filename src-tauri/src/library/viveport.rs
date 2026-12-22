use super::files::{self, bad_id, existing_dir, installed, json, local_data, no_dir, valid_id};
use super::{Game, Launch, Platform};
use serde::Deserialize;
use std::path::{Path, PathBuf};

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct App {
    app_id: Option<String>,
    title: Option<String>,
    path: Option<String>,
}

pub(super) fn root_dir() -> PathBuf {
    local_data().join("HTC").join("Viveport")
}

pub(super) fn installed_file(root: &Path) -> PathBuf {
    root.join("installed_apps.json")
}

fn build(app: &App) -> Result<Game, &'static str> {
    let id = app.app_id.as_deref().filter(|id| valid_id(id)).ok_or(bad_id())?;
    let dir = app.path.as_deref().and_then(existing_dir).ok_or(no_dir())?;
    Ok(installed(Platform::Viveport, id, app.title.as_deref().unwrap_or_default(), &dir, Launch::Uri(format!("vive://runapp/{id}"))))
}

fn scan_in(root: &Path) -> Result<Option<Vec<Game>>, String> {
    if !root.is_dir() {
        return Ok(None);
    }
    let file = installed_file(root);
    if !file.is_file() {
        return Ok(Some(Vec::new()));
    }
    let apps: Vec<App> = json(&file).map_err(|e| tr!("Fichier de Viveport illisible : {e}", "Can't read the Viveport file: {e}"))?;
    let known = apps.iter().filter(|a| a.app_id.is_some());
    Ok(Some(files::collect(known.map(|a| (a.title.clone().unwrap_or_default(), build(a))))))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    scan_in(&root_dir())
}

#[cfg(test)]
mod tests {
    use super::super::files::{quoted, temp, write};
    use super::*;

    #[test]
    fn launches_through_viveport() {
        let root = temp("viveport");
        let dir = root.join("ViveApps").join("ec53df");
        write(&dir.join("sansar.exe"), "");
        let path = quoted(&dir);
        write(
            &installed_file(&root),
            &format!(r#"[{{"appId":"ec53df3b-a2d6","title":"Sansar","path":{path},"uri":"file:///C:/Windows/calc.exe"}},{{"appId":"x/y","title":"Piège","path":{path}}},{{"title":"Sans id"}}]"#),
        );
        let games = scan_in(&root).unwrap().unwrap();
        assert_eq!(games.iter().map(|g| (g.id.as_str(), g.launch_label.as_str())).collect::<Vec<_>>(), [("viveport:ec53df3b-a2d6", "vive://runapp/ec53df3b-a2d6")]);
        write(&installed_file(&root), "{}");
        assert!(scan_in(&root).is_err());
        assert!(scan_in(&root.join("absent")).unwrap().is_none());
        let _ = std::fs::remove_dir_all(&root);
    }
}
