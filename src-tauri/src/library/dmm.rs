use super::files::{self, bad_id, existing_dir, installed, json, no_dir, roaming, valid_id};
use super::{Game, Launch, Platform};
use serde::Deserialize;
use std::path::{Path, PathBuf};

#[derive(Deserialize, Default)]
#[serde(default)]
struct Config {
    contents: Vec<Entry>,
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Entry {
    product_id: String,
    game_type: String,
    detail: Detail,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Detail {
    installed: Option<bool>,
    path: Option<String>,
}

pub(super) fn root_dir() -> PathBuf {
    roaming().join("dmmgameplayer5")
}

pub(super) fn config(root: &Path) -> PathBuf {
    root.join("dmmgame.cnf")
}

fn build(entry: &Entry) -> Result<Game, &'static str> {
    if !valid_id(&entry.product_id) || !valid_id(&entry.game_type) {
        return Err(bad_id());
    }
    let dir = entry.detail.path.as_deref().and_then(existing_dir).ok_or(no_dir())?;
    let kind = if entry.game_type.to_ascii_uppercase().ends_with("MAIN") { "main" } else { "cl" };
    let uri = format!("dmmgameplayer://play/{}/{}/{kind}/win", entry.game_type, entry.product_id);
    let title = files::exe_title(&dir).unwrap_or_default();
    Ok(installed(Platform::Dmm, &entry.product_id, &title, &dir, Launch::Uri(uri)))
}

fn scan_in(root: &Path) -> Result<Option<Vec<Game>>, String> {
    if !root.is_dir() {
        return Ok(None);
    }
    let file = config(root);
    if !file.is_file() {
        return Ok(Some(Vec::new()));
    }
    let config: Config = json(&file).map_err(|e| tr!("Fichier de DMM Game Player illisible : {e}", "Can't read the DMM Game Player file: {e}"))?;
    let here = config.contents.iter().filter(|e| e.detail.installed != Some(false));
    Ok(Some(files::collect(here.map(|e| (e.product_id.clone(), build(e))))))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    scan_in(&root_dir())
}

#[cfg(test)]
mod tests {
    use super::super::files::{quoted, temp, write};
    use super::*;

    #[test]
    fn launches_through_dmm_game_player() {
        let root = temp("dmm");
        let dir = root.join("Umamusume");
        write(&dir.join("umamusume.exe"), "");
        write(&dir.join("umamusume_Data").join("app.info"), "Cygames\n馬娘");
        let entry = |id: &str, kind: &str, installed: bool, dir: &Path| format!(r#"{{"productId":"{id}","gameType":"{kind}","detail":{{"installed":{installed},"path":{}}}}}"#, quoted(dir));
        let entries = [entry("umamusume", "GCL", true, &dir), entry("roman", "AMAIN", true, &dir), entry("retire", "GCL", false, &dir), entry("a/b", "GCL", true, &dir), entry("perdu", "GCL", true, &root.join("absent"))];
        write(&config(&root), &format!(r#"{{"contents":[{}]}}"#, entries.join(",")));
        let games = scan_in(&root).unwrap().unwrap();
        assert_eq!(games.iter().map(|g| (g.id.as_str(), g.launch_label.as_str())).collect::<Vec<_>>(), [
            ("dmm:umamusume", "dmmgameplayer://play/GCL/umamusume/cl/win"),
            ("dmm:roman", "dmmgameplayer://play/AMAIN/roman/main/win"),
        ]);
        assert_eq!(games[0].title, "馬娘");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn app_absent_empty_or_damaged() {
        let root = temp("dmm-vide");
        assert!(scan_in(&root.join("absent")).unwrap().is_none());
        assert_eq!(scan_in(&root).unwrap().unwrap().len(), 0);
        write(&config(&root), "{");
        assert!(scan_in(&root).unwrap_err().starts_with("Fichier de DMM Game Player illisible"));
        let _ = std::fs::remove_dir_all(&root);
    }
}
