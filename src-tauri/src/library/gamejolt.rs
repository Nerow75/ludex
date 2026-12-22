use super::files::{bad_id, collect, exe_in, existing_dir, inside, installed, json, local_data, no_dir, no_exe, valid_id};
use super::{Game, Launch, Platform, local};
use serde::Deserialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Deserialize, Default)]
#[serde(default)]
struct Table {
    objects: BTreeMap<String, Value>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Package {
    game_id: Option<u64>,
    title: Option<String>,
    install_dir: Option<String>,
    install_state: Option<Value>,
    launch_options: Vec<LaunchOption>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct LaunchOption {
    os: Option<String>,
    executable_path: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Manifest {
    game_info: GameInfo,
    launch_options: ManifestLaunch,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct GameInfo {
    dir: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ManifestLaunch {
    executable: Option<String>,
}

pub(super) fn root_dir() -> PathBuf {
    local_data().join("game-jolt-client").join("User Data").join("Default")
}

pub(super) fn packages_file(root: &Path) -> PathBuf {
    root.join("packages.wttf")
}

fn windows_executable(options: &[LaunchOption]) -> Option<&str> {
    let of = |os: &str| options.iter().find(|o| o.os.as_deref() == Some(os)).and_then(|o| o.executable_path.as_deref());
    of("windows_64").or_else(|| of("windows"))
}

fn build(id: &str, package: &Package, title: &str) -> Result<Game, &'static str> {
    if !valid_id(id) {
        return Err(bad_id());
    }
    if package.install_state.as_ref().is_some_and(|s| !s.is_null()) {
        return Err(tr_str!("Installation pas terminée", "Installation not finished"));
    }
    let dir = package.install_dir.as_deref().and_then(existing_dir).ok_or(no_dir())?;
    let manifest: Manifest = json(&dir.join(".manifest")).unwrap_or_default();
    let data = manifest.game_info.dir.as_deref().and_then(|d| inside(&dir, d)).filter(|d| d.is_dir()).unwrap_or_else(|| dir.clone());
    let exe = manifest
        .launch_options
        .executable
        .as_deref()
        .or_else(|| windows_executable(&package.launch_options))
        .and_then(|e| exe_in(&data, e))
        .or_else(|| local::main_exe(&data))
        .ok_or(no_exe())?;
    Ok(installed(Platform::Gamejolt, id, title, &dir, Launch::Exec { path: exe, args: Vec::new() }))
}

fn scan_in(root: &Path) -> Result<Option<Vec<Game>>, String> {
    if !root.is_dir() {
        return Ok(None);
    }
    let file = packages_file(root);
    if !file.is_file() {
        return Ok(Some(Vec::new()));
    }
    let packages: Table = json(&file).map_err(|e| tr!("Fichier de l'appli Game Jolt illisible : {e}", "Can't read the Game Jolt app file: {e}"))?;
    let games: Table = json(&root.join("games.wttf")).unwrap_or_default();
    let found = packages.objects.into_iter().filter_map(|(id, value)| {
        let package: Package = serde_json::from_value(value).ok()?;
        let known = package.game_id.and_then(|g| games.objects.get(&g.to_string())).and_then(|g| g.get("title")?.as_str());
        let title = known.or(package.title.as_deref()).unwrap_or_default().to_string();
        let built = build(&id, &package, &title);
        Some((title, built))
    });
    Ok(Some(collect(found)))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    scan_in(&root_dir())
}

#[cfg(test)]
mod tests {
    use super::super::files::{quoted, temp, write};
    use super::*;

    #[test]
    fn reads_installed_packages() {
        let root = temp("gamejolt");
        let fnaf = root.join("Games").join("fnaf-1");
        write(&fnaf.join("data").join("FNaF.exe"), "");
        write(&fnaf.join(".manifest"), r#"{"version":2,"gameInfo":{"dir":"data","uid":"1-2"},"launchOptions":{"executable":"FNaF.exe"},"os":"windows"}"#);
        let old = root.join("Games").join("ancien-2");
        write(&old.join("win").join("jeu64.exe"), "");
        write(
            &packages_file(&root),
            &format!(
                r#"{{"version":2,"objects":{{
                    "10":{{"id":10,"game_id":1,"title":"Version complète","install_dir":{},"install_state":null,"launch_options":[]}},
                    "20":{{"id":20,"game_id":2,"title":"Ancien","install_dir":{},"launch_options":[{{"os":"linux","executable_path":"jeu"}},{{"os":"windows_64","executable_path":"win/jeu64.exe"}}]}},
                    "30":{{"id":30,"game_id":3,"title":"En cours","install_dir":{},"install_state":1}}}}}}"#,
                quoted(&fnaf),
                quoted(&old),
                quoted(&old)
            ),
        );
        write(&root.join("games.wttf"), r#"{"version":2,"objects":{"1":{"id":1,"title":"Five Nights"}}}"#);
        let games = scan_in(&root).unwrap().unwrap();
        let seen: Vec<_> = games.iter().map(|g| (g.id.as_str(), g.title.as_str(), g.launch_label.as_str())).collect();
        assert_eq!(seen, [("gamejolt:10", "Five Nights", "FNaF.exe"), ("gamejolt:20", "Ancien", "jeu64.exe")]);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn app_absent_empty_or_damaged() {
        let root = temp("gamejolt-vide");
        assert!(scan_in(&root.join("absent")).unwrap().is_none());
        assert_eq!(scan_in(&root).unwrap().unwrap().len(), 0);
        write(&packages_file(&root), "{");
        assert!(scan_in(&root).unwrap_err().starts_with("Fichier de l'appli Game Jolt illisible"));
        let _ = std::fs::remove_dir_all(&root);
    }
}
