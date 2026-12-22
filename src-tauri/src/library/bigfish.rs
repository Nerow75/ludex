use super::files::{bad_id, installed, native, no_exe, valid_id};
use super::{Game, Launch, Platform};
use std::path::PathBuf;

pub(super) const KEY: &str = r"SOFTWARE\WOW6432Node\Big Fish Games";
const CLIENT: &str = "F7315T1L1";

#[derive(Debug, Default)]
struct Entry {
    id: String,
    title: String,
    exe: String,
}

fn build(entry: &Entry) -> Result<Game, &'static str> {
    if !valid_id(&entry.id) {
        return Err(bad_id());
    }
    let exe = PathBuf::from(native(&entry.exe));
    let is_exe = exe.is_absolute() && exe.is_file() && exe.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe"));
    let dir = exe.parent().filter(|_| is_exe).map(|d| d.to_path_buf()).ok_or(no_exe())?;
    Ok(installed(Platform::Bigfish, &entry.id, &entry.title, &dir, Launch::Exec { path: exe, args: Vec::new() }))
}

fn games(entries: Vec<Entry>) -> Vec<Game> {
    super::files::collect(entries.iter().filter(|e| e.id != CLIENT).map(|e| (e.title.clone(), build(e))))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    #[cfg(windows)]
    {
        use super::reg;
        if reg::hklm(KEY).is_none() {
            return Ok(None);
        }
        let entries = reg::hklm(&format!(r"{KEY}\Persistence\GameDB"))
            .map(|db| {
                reg::children(&db)
                    .into_iter()
                    .map(|(id, key)| {
                        let recorded = || reg::hklm(&format!(r"{KEY}\Persistence\Install\{id}")).and_then(|k| reg::string(&k, ""));
                        let exe = reg::string(&key, "ExecutablePath").or_else(recorded).unwrap_or_default();
                        Entry { title: reg::string(&key, "Name").unwrap_or_default(), exe, id }
                    })
                    .collect()
            })
            .unwrap_or_default();
        Ok(Some(games(entries)))
    }
    #[cfg(not(windows))]
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    #[test]
    fn keeps_installed_games_only() {
        let root = temp("bigfish");
        let exe = root.join("Mystery Case Files").join("jeu.exe");
        write(&exe, "");
        let entry = |id: &str, exe: String| Entry { id: id.into(), title: "Mystery Case Files".into(), exe };
        let path = exe.to_string_lossy().into_owned();
        let found = games(vec![entry("F1T1L1", path.clone()), entry(CLIENT, path), entry("F2T1L1", "/absent/jeu.exe".into()), entry("F3T1L1", String::new())]);
        assert_eq!(found.len(), 1);
        assert_eq!((found[0].id.as_str(), found[0].launch_label.as_str()), ("bigfish:F1T1L1", "jeu.exe"));
        assert_eq!(found[0].install_dir.as_deref(), exe.parent().and_then(|p| p.to_str()));
        let _ = std::fs::remove_dir_all(&root);
    }
}
