use super::files::{bad_id, collect, exe_in, existing_dir, inside, installed, json, no_dir, no_exe, roaming, valid_id};
use super::{Game, Launch, Platform, local};
use serde::Deserialize;
use serde_json::Value;
use std::path::{Path, PathBuf};

#[derive(Deserialize, Default)]
#[serde(default)]
struct Entry {
    path: Vec<String>,
    target: Target,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Target {
    item_data: Item,
    game_data: Option<Data>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Item {
    name: Option<String>,
    slugged_name: Option<String>,
    id_key_name: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Data {
    exe_path: Option<String>,
    args: Option<String>,
}

pub(super) fn root_dir() -> PathBuf {
    roaming().join("IGClient")
}

pub(super) fn installed_file(root: &Path) -> PathBuf {
    root.join("storage").join("installed.json")
}

fn build(entry: &Entry) -> Result<Game, &'static str> {
    let item = &entry.target.item_data;
    let folder = item.slugged_name.as_deref().unwrap_or_default();
    let id = item.id_key_name.as_deref().filter(|i| !i.is_empty()).unwrap_or(folder);
    if !valid_id(id) {
        return Err(bad_id());
    }
    let dir = entry
        .path
        .iter()
        .rev()
        .filter_map(|p| existing_dir(p))
        .find_map(|base| inside(&base, folder).filter(|d| d.is_dir()))
        .ok_or(no_dir())?;
    let data = entry.target.game_data.as_ref();
    let declared = data.and_then(|d| d.exe_path.as_deref()).and_then(|e| exe_in(&dir, e));
    let args = match &declared {
        Some(_) => data.and_then(|d| d.args.as_deref()).and_then(|a| crate::launch_args::split(a).ok()).unwrap_or_default(),
        None => Vec::new(),
    };
    let exe = declared.or_else(|| local::main_exe(&dir)).ok_or(no_exe())?;
    Ok(installed(Platform::Indiegala, id, item.name.as_deref().unwrap_or_default(), &dir, Launch::Exec { path: exe, args }))
}

fn scan_in(root: &Path) -> Result<Option<Vec<Game>>, String> {
    if !root.is_dir() {
        return Ok(None);
    }
    let file = installed_file(root);
    if !file.is_file() {
        return Ok(Some(Vec::new()));
    }
    let list: Vec<Value> = json(&file).map_err(|e| tr!("Fichier de l'appli IndieGala illisible : {e}", "Can't read the IndieGala Client file: {e}"))?;
    let entries = list.into_iter().filter_map(|v| serde_json::from_value::<Entry>(v).ok());
    Ok(Some(collect(entries.map(|e| (e.target.item_data.name.clone().unwrap_or_default(), build(&e))))))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    scan_in(&root_dir())
}

#[cfg(test)]
mod tests {
    use super::super::files::{quoted, temp, write};
    use super::*;

    #[test]
    fn reads_installed_games() {
        let root = temp("indiegala");
        let base = root.join("jeux");
        write(&base.join("die-young").join("DieYoung.exe"), "");
        write(&base.join("deviné").join("jeu.exe"), "");
        write(
            &installed_file(&root),
            &format!(
                r#"[{{"target":{{"item_data":{{"name":"Die Young","slugged_name":"die-young","id_key_name":"die_young_key","dev_id":"x"}},"game_data":{{"exe_path":"DieYoung.exe","args":"-windowed \"mode facile\"","rating":{{"avg_rating":4}}}}}},"path":[{base}],"needsUpdate":false}},
                    {{"target":{{"item_data":{{"name":"Deviné","slugged_name":"deviné","id_key_name":"devine"}},"game_data":{{"exe_path":""}}}},"path":[{base}]}},
                    {{"target":{{"item_data":{{"name":"Piège","slugged_name":"..","id_key_name":"piege"}},"game_data":{{}}}},"path":[{base}]}},
                    {{"target":{{"item_data":{{"name":"Sans nom","slugged_name":"","id_key_name":"vide"}},"game_data":{{}}}},"path":[{base}]}}]"#,
                base = quoted(&base)
            ),
        );
        let games = scan_in(&root).unwrap().unwrap();
        assert_eq!(games.iter().map(|g| g.id.as_str()).collect::<Vec<_>>(), ["indiegala:die_young_key", "indiegala:devine"]);
        assert_eq!(games[0].launch_label, "DieYoung.exe -windowed mode facile");
        assert_eq!(games[1].launch_label, "jeu.exe");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn app_absent_empty_or_damaged() {
        let root = temp("indiegala-vide");
        assert!(scan_in(&root.join("absent")).unwrap().is_none());
        assert_eq!(scan_in(&root).unwrap().unwrap().len(), 0);
        write(&installed_file(&root), "[");
        assert!(scan_in(&root).unwrap_err().starts_with("Fichier de l'appli IndieGala illisible"));
        let _ = std::fs::remove_dir_all(&root);
    }
}
