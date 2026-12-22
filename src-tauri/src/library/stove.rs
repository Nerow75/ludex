use super::files::{self, Program, bad_id, existing_dir, folder_name, icon_file, installed, json, local_data, no_dir, no_exe, programs, subdirs, valid_id};
use super::{Game, Launch, Platform, program_data};
use serde::Deserialize;
use std::path::{Path, PathBuf};

const CLIENT: &str = "StoveLauncher";

#[derive(Deserialize, Default)]
#[serde(default)]
struct Config {
    #[serde(rename = "defaultPath")]
    games: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Manifest {
    game_id: Option<String>,
    game_title: Option<String>,
}

pub(super) fn root_dir() -> PathBuf {
    program_data().join("Smilegate").join("STOVE")
}

pub(super) fn config() -> PathBuf {
    local_data().join("STOVE").join("Config").join("ClientConfig.json")
}

fn games_dir(config: &Path) -> PathBuf {
    let chosen = json::<Config>(config).ok().and_then(|c| c.games).and_then(|raw| existing_dir(&raw));
    chosen.unwrap_or_else(|| program_data().join("Smilegate").join("Games"))
}

fn manifest(dir: &Path) -> Option<Manifest> {
    let list = std::fs::read_dir(dir.join("combinedata_manifest")).ok()?;
    let mut files: Vec<PathBuf> = list.flatten().map(|e| e.path()).collect();
    files.sort();
    let named = |p: &PathBuf| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with("GameManifest_") && n.ends_with(".upf"));
    files.iter().filter(|p| named(p)).find_map(|p| json::<Manifest>(p).ok().filter(|m| m.game_id.is_some()))
}

fn from_manifest(dir: &Path, data: &Manifest) -> Result<Game, &'static str> {
    let id = data.game_id.as_deref().filter(|id| valid_id(id)).ok_or(bad_id())?;
    let title = data.game_title.clone().filter(|t| !t.trim().is_empty()).or_else(|| files::exe_title(dir)).unwrap_or_default();
    Ok(installed(Platform::Stove, id, &title, dir, Launch::Uri(format!("sgup://run/{id}"))))
}

fn from_program(program: &Program) -> Result<Game, &'static str> {
    let id = program.key.get(..10).filter(|p| p.eq_ignore_ascii_case("Stove App ")).map_or(program.key.as_str(), |p| &program.key[p.len()..]);
    let id = files::slug(id.trim());
    let exe = icon_file(&program.icon);
    let dir = exe.parent().and_then(|d| existing_dir(&d.to_string_lossy())).ok_or(no_dir())?;
    let exe = files::exe_in(&dir, &exe.to_string_lossy()).ok_or(no_exe())?;
    Ok(installed(Platform::Stove, &format!("app-{id}"), &program.name, &dir, Launch::Exec { path: exe, args: Vec::new() }))
}

fn scan_in(games: &Path, present: bool, programs: &[Program]) -> Option<Vec<Game>> {
    let ours = |p: &&Program| p.key.get(..5).is_some_and(|k| k.eq_ignore_ascii_case("stove"));
    let client = programs.iter().any(|p| p.key.eq_ignore_ascii_case(CLIENT));
    let entries: Vec<&Program> = programs.iter().filter(ours).filter(|p| !p.key.eq_ignore_ascii_case(CLIENT)).collect();
    if !present && !client && entries.is_empty() {
        return None;
    }
    let known: Vec<(PathBuf, Manifest)> = subdirs(games).into_iter().filter_map(|dir| Some((dir.clone(), manifest(&dir)?))).collect();
    let mut found: Vec<_> = known.iter().map(|(dir, m)| (m.game_title.clone().unwrap_or_else(|| folder_name(dir)), from_manifest(dir, m))).collect();
    let listed = |p: &Program| known.iter().any(|(dir, _)| icon_file(&p.icon).starts_with(dir));
    found.extend(entries.into_iter().filter(|p| !listed(p)).map(|p| (p.name.clone(), from_program(p))));
    Some(files::collect(found))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    let config = config();
    Ok(scan_in(&games_dir(&config), root_dir().is_dir() || config.is_file(), &programs()))
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    #[test]
    fn reads_manifests_then_installed_programs() {
        let root = temp("stove");
        let games = root.join("Games");
        let chaos = games.join("ChaosZeroNightmare");
        write(&chaos.join("combinedata_manifest").join("GameManifest_STOVE_CHAOSZERO.upf"), r#"{"game_id":"STOVE_CHAOSZERO","game_title":"Chaos Zero Nightmare","local_version":57}"#);
        write(&games.join("piege").join("combinedata_manifest").join("GameManifest_x.upf"), r#"{"game_id":"a/b","game_title":"Piège"}"#);
        write(&games.join("abime").join("combinedata_manifest").join("GameManifest_x.upf"), "{");
        let exe = root.join("Indie").join("indie.exe");
        write(&exe, "");
        write(&chaos.join("czn.exe"), "");
        let program = |key: &str, name: &str, icon: &Path| Program { key: key.into(), name: name.into(), icon: format!("\"{}\",0", icon.to_string_lossy()), ..Program::default() };
        let programs = [
            program("StoveLauncher", "STOVE", &root.join("STOVE.exe")),
            program("Stove App 1234", "Petit Jeu", &exe),
            program("Stove App 9", "Chaos Zero Nightmare", &chaos.join("czn.exe")),
            program("Stove App 10", "Disparu", &root.join("absent").join("x.exe")),
            program("Steam App 10", "Counter-Strike", &exe),
        ];
        let list = scan_in(&games, true, &programs).unwrap();
        assert_eq!(list.iter().map(|g| (g.id.as_str(), g.title.as_str())).collect::<Vec<_>>(), [("stove:STOVE_CHAOSZERO", "Chaos Zero Nightmare"), ("stove:app-1234", "Petit Jeu")]);
        assert_eq!(list[0].launch_label, "sgup://run/STOVE_CHAOSZERO");
        assert_eq!(list[1].launch_label, "indie.exe");
        assert!(scan_in(&root.join("absent"), false, &programs[4..]).is_none());
        assert_eq!(scan_in(&root.join("absent"), false, &programs[..1]).unwrap().len(), 0);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn follows_the_folder_chosen_in_the_client() {
        let root = temp("stove-dossier");
        let config = root.join("ClientConfig.json");
        write(&config, &format!(r#"{{"defaultPath":{}}}"#, files::quoted(&root)));
        assert_eq!(games_dir(&config), root);
        assert!(games_dir(&root.join("absent.json")).ends_with("Games"));
        let _ = std::fs::remove_dir_all(&root);
    }
}
