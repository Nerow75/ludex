use super::files::{bad_id, exe_in, existing_dir, folder_name, installed, no_dir, no_exe, valid_id};
use super::{Game, Launch, Platform, local};

pub(super) const KEY: &str = r"SOFTWARE\WOW6432Node\Perfect World Entertainment\Core";

#[derive(Debug, Default)]
struct Entry {
    id: String,
    dir: String,
    launcher: String,
    client: String,
}

fn title(folder: &str) -> String {
    let short = folder.rsplit_once('_').filter(|(name, lang)| !name.is_empty() && lang.len() == 2).map_or(folder, |(name, _)| name);
    local::pretty_folder(short)
}

fn build(entry: &Entry) -> Result<Game, &'static str> {
    if !valid_id(&entry.id) {
        return Err(bad_id());
    }
    let dir = existing_dir(&entry.dir).ok_or(no_dir())?;
    let launcher = exe_in(&dir, &entry.launcher);
    let via_launcher = launcher.is_some();
    let exe = launcher.or_else(|| exe_in(&dir, &entry.client)).ok_or(no_exe())?;
    let mut game = installed(Platform::Arc, &entry.id, &title(&folder_name(&dir)), &dir, Launch::Exec { path: exe, args: Vec::new() });
    game.via_launcher = via_launcher;
    Ok(game)
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    #[cfg(windows)]
    {
        use super::reg;
        let Some(core) = reg::hklm(KEY) else { return Ok(None) };
        let entries = reg::children(&core).into_iter().filter_map(|(id, key)| {
            let s = |value: &str| reg::string(&key, value).unwrap_or_default();
            let dir = reg::string(&key, "INSTALL_PATH")?;
            Some(Entry { id, dir, launcher: s("LAUNCHER_PATH"), client: s("CLIENT_PATH") })
        });
        Ok(Some(super::files::collect(entries.map(|e| (folder_name(std::path::Path::new(&e.dir)), build(&e))))))
    }
    #[cfg(not(windows))]
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    #[test]
    fn prefers_the_launcher_of_the_game() {
        let root = temp("arc");
        let dir = root.join("Star Trek Online_en");
        write(&dir.join("Star Trek Online.exe"), "");
        write(&dir.join("Live").join("GameClient.exe"), "");
        let at = |parts: &[&str]| parts.iter().fold(dir.clone(), |p, s| p.join(s)).to_string_lossy().into_owned();
        let entry = |launcher: String| Entry { id: "1000en".into(), dir: format!("{}/", at(&[])), launcher, client: at(&["Live", "GameClient.exe"]) };
        let game = build(&entry(at(&["Star Trek Online.exe"]))).unwrap();
        assert_eq!((game.id.as_str(), game.title.as_str(), game.launch_label.as_str()), ("arc:1000en", "Star Trek Online", "Star Trek Online.exe"));
        assert!(game.via_launcher);
        let direct = build(&entry(String::new())).unwrap();
        assert_eq!(direct.launch_label, "GameClient.exe");
        assert!(!direct.via_launcher);
        assert_eq!(build(&Entry { id: "1".into(), ..Entry::default() }).unwrap_err(), no_dir());
        let _ = std::fs::remove_dir_all(&root);
    }
}
