use super::ea::{blocks, text};
use super::files::{self, bad_id, exe_in, existing_dir, installed, no_exe, valid_id};
use super::{Game, Launch, Platform, local, program_data};
use std::path::{Path, PathBuf};

const INFO: &str = "game_info.xml";

pub(super) fn root_dir() -> PathBuf {
    program_data().join("Wargaming.net").join("GameCenter")
}

fn listed(apps: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = Vec::new();
    let mut folders = vec![(apps.to_path_buf(), 0)];
    while let Some((dir, depth)) = folders.pop() {
        for entry in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            let path = entry.path();
            if path.is_file() {
                files.push(path);
            } else if depth < 2 {
                folders.push((path, depth + 1));
            }
        }
    }
    files.sort();
    files.iter().filter_map(|f| files::text(f).ok()).filter_map(|t| existing_dir(t.lines().next()?)).collect()
}

fn executable(xml: &str) -> Option<String> {
    let mut first = None;
    for section in xml.split("<executable").skip(1) {
        let Some((tag, rest)) = section.split_once('>') else { continue };
        let value = rest.split('<').next().unwrap_or_default().trim();
        if !value.to_ascii_lowercase().ends_with(".exe") {
            continue;
        }
        if tag.contains("\"x64\"") {
            return Some(value.to_string());
        }
        first.get_or_insert_with(|| value.to_string());
    }
    first
}

fn build(dir: &Path) -> Result<Game, &'static str> {
    let info = files::text(&dir.join(INFO)).map_err(|_| tr_str!("Fiche du jeu illisible", "Game record unreadable"))?;
    let info = blocks(&info, "game").first().map(|b| b.to_string()).unwrap_or_default();
    if text(&info, "installed", None).as_deref() == Some("false") {
        return Err(tr_str!("Installation pas terminée", "Installation not finished"));
    }
    let metadata = files::text(&dir.join("game_metadata").join("metadata.xml")).unwrap_or_default();
    let section = blocks(&metadata, "predefined_section").first().map(|b| b.to_string()).unwrap_or_default();
    let id = text(&info, "id", None).or_else(|| text(&section, "app_id", None)).filter(|i| valid_id(i)).ok_or(bad_id())?;
    let exe = executable(&section).and_then(|e| exe_in(dir, &e)).or_else(|| local::main_exe(dir)).ok_or(no_exe())?;
    let title = text(&section, "name", None).unwrap_or_default();
    Ok(installed(Platform::Wargaming, &id, &title, dir, Launch::Exec { path: exe, args: Vec::new() }))
}

fn scan_in(root: &Path, declared: &[PathBuf]) -> Option<Vec<Game>> {
    let mut dirs = listed(&root.join("apps"));
    dirs.extend(declared.iter().cloned());
    dirs.retain(|d| d.join(INFO).is_file());
    let mut seen = std::collections::HashSet::new();
    dirs.retain(|d| seen.insert(super::dir_key(&d.to_string_lossy())));
    if dirs.is_empty() && !root.is_dir() {
        return None;
    }
    Some(files::collect(dirs.iter().map(|d| (files::folder_name(d), build(d)))))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    Ok(scan_in(&root_dir(), &local::uninstall_locations()))
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    const METADATA: &str = r#"<?xml version="1.0"?><protocol name="metadata" version="6.9"><predefined_section>
        <app_id>WOT.EU.PRODUCTION</app_id><name>World of Tanks</name><fs_name>World_of_Tanks_EU</fs_name>
        <executables><executable arch="x86">WoTLauncher.exe</executable><executable arch="x64" emul="wgc">win64/WorldOfTanks.exe</executable></executables>
        </predefined_section></protocol>"#;

    fn info(id: &str, installed: &str) -> String {
        format!(r#"<?xml version="1.0"?><protocol name="game_info" version="2.6"><game><id>{id}</id><installed>{installed}</installed><localization>fr</localization></game></protocol>"#)
    }

    #[test]
    fn reads_the_games_of_the_game_center() {
        let root = temp("wargaming");
        let tanks = root.join("Games").join("World_of_Tanks_EU");
        write(&tanks.join(INFO), &info("WOT.EU.PRODUCTION", "true"));
        write(&tanks.join("game_metadata").join("metadata.xml"), METADATA);
        write(&tanks.join("win64").join("WorldOfTanks.exe"), "");
        write(&tanks.join("WoTLauncher.exe"), "");
        let ships = root.join("Games").join("World_of_Warships_EU");
        write(&ships.join(INFO), &info("WOWS.WW.PRODUCTION", "true"));
        write(&ships.join("WorldOfWarships.exe"), "");
        let pending = root.join("Games").join("World_of_Warplanes");
        write(&pending.join(INFO), &info("WOWP.EU.PRODUCTION", "false"));
        let app = root.join("GameCenter");
        write(&app.join("apps").join("wot").join("wot.eu.production"), &format!("{}\r\n", tanks.to_string_lossy()));
        write(&app.join("apps").join("perdu").join("x"), "/absent/dossier");

        let games = scan_in(&app, &[tanks.clone(), ships, pending]).unwrap();
        let ids: Vec<&str> = games.iter().map(|g| g.id.as_str()).collect();
        assert_eq!(ids, ["wargaming:WOT.EU.PRODUCTION", "wargaming:WOWS.WW.PRODUCTION"]);
        assert_eq!((games[0].title.as_str(), games[0].launch_label.as_str()), ("World of Tanks", "WorldOfTanks.exe"));
        assert_eq!((games[1].title.as_str(), games[1].launch_label.as_str()), ("World of Warships EU", "WorldOfWarships.exe"));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn reads_repeated_executables_elements() {
        assert_eq!(executable(r#"<executables arch="x86">a.exe</executables><executables arch="x64">b.exe</executables>"#).as_deref(), Some("b.exe"));
        assert_eq!(executable("<executables>\n<executable>a.exe</executable></executables>").as_deref(), Some("a.exe"));
        assert_eq!(executable("<executables></executables>"), None);
    }

    #[test]
    fn absent_without_game_center_or_game() {
        let root = temp("wargaming-absent");
        assert!(scan_in(&root.join("rien"), std::slice::from_ref(&root)).is_none());
        assert_eq!(scan_in(&root, &[]).unwrap().len(), 0);
        let _ = std::fs::remove_dir_all(&root);
    }
}
