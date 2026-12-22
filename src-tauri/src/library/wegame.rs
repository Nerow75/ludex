use super::files::{self, bad_id, existing_dir, folder_name, installed, no_dir, no_exe, valid_id};
use super::{Game, Launch, Platform, local};
use std::path::Path;

pub(super) const GAMES: &str = r"Software\Rail";
pub(super) const CLIENT: &str = r"Software\Tencent\WeGame";

#[derive(Debug, Default)]
struct Entry {
    key: String,
    name: String,
    dir: String,
}

fn numbered(folder: &str) -> Option<(&str, &str)> {
    let (name, rest) = folder.rsplit_once('(')?;
    let id = rest.strip_suffix(')')?;
    (!id.is_empty() && id.len() <= 10 && id.bytes().all(|b| b.is_ascii_digit())).then(|| (name.trim(), id))
}

fn build(entry: &Entry) -> Result<Game, &'static str> {
    let dir = existing_dir(&entry.dir).ok_or(no_dir())?;
    let folder = folder_name(&dir);
    let number = numbered(&folder);
    let id = number.map_or(entry.key.as_str(), |(_, id)| id);
    if !valid_id(id) {
        return Err(bad_id());
    }
    let title = Some(entry.name.clone()).filter(|n| !n.is_empty()).or_else(|| number.map(|(name, _)| name.to_string())).unwrap_or_default();
    let launch = match number {
        Some((_, id)) => Launch::Uri(format!("wegame://action=StartFor&game_id={id}")),
        None => Launch::Exec { path: local::main_exe(&dir).ok_or(no_exe())?, args: Vec::new() },
    };
    Ok(installed(Platform::Wegame, id, &title, &dir, launch))
}

fn scan_in(entries: &[Entry]) -> Vec<Game> {
    let named = |e: &Entry| if e.name.is_empty() { folder_name(Path::new(&e.dir)) } else { e.name.clone() };
    files::collect(entries.iter().map(|e| (named(e), build(e))))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    #[cfg(windows)]
    {
        use super::reg;
        let Some(root) = reg::hkcu(GAMES) else { return Ok(reg::hkcu(CLIENT).is_some().then(Vec::new)) };
        let entries: Vec<Entry> = reg::children(&root)
            .into_iter()
            .filter_map(|(key, values)| {
                let dir = reg::string(&values, "InstallPath")?;
                let name = reg::string(&values, "DisplayName").or_else(|| reg::string(&values, "Name")).unwrap_or_default();
                Some(Entry { key, name, dir })
            })
            .collect();
        Ok(Some(scan_in(&entries)))
    }
    #[cfg(not(windows))]
    {
        let _ = scan_in;
        Ok(None)
    }
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    #[test]
    fn the_folder_number_starts_the_game_in_wegame() {
        let root = temp("wegame");
        let dir = root.join("rail_apps").join("鸣潮(2002137)");
        let plain = root.join("Jeu");
        write(&dir.join("Client.exe"), "");
        write(&plain.join("Jeu.exe"), "");
        let entry = |key: &str, name: &str, dir: &Path| Entry { key: key.into(), name: name.into(), dir: dir.to_string_lossy().into_owned() };
        let games = scan_in(&[entry("WutheringWaves", "", &dir), entry("Jeu", "Mon jeu", &plain), entry("a b", "", &plain), entry("Perdu", "", &root.join("absent"))]);
        assert_eq!(games.iter().map(|g| (g.id.as_str(), g.title.as_str(), g.launch_label.as_str())).collect::<Vec<_>>(), [
            ("wegame:2002137", "鸣潮", "wegame://action=StartFor&game_id=2002137"),
            ("wegame:Jeu", "Mon jeu", "Jeu.exe"),
        ]);
        assert_eq!(numbered("Jeu (abc)"), None);
        assert_eq!(numbered("Jeu ()"), None);
        assert_eq!(numbered("Jeu"), None);
        let _ = std::fs::remove_dir_all(&root);
    }
}
