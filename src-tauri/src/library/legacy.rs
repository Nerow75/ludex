use super::files::{bad_id, exe_in, existing_dir, installed, no_dir, no_exe, roaming, valid_id};
use super::{Game, Launch, Platform, local};
use std::path::PathBuf;

pub(super) const KEY: &str = r"Software\Legacy Games";

#[derive(Debug, Default)]
struct Entry {
    id: String,
    title: String,
    dir: String,
    exe: String,
}

pub(super) fn root_dir() -> PathBuf {
    roaming().join("legacy-games-launcher")
}

fn build(entry: &Entry) -> Result<Game, &'static str> {
    if !valid_id(&entry.id) {
        return Err(bad_id());
    }
    let dir = existing_dir(&entry.dir).ok_or(no_dir())?;
    let exe = exe_in(&dir, &entry.exe).or_else(|| local::main_exe(&dir)).ok_or(no_exe())?;
    Ok(installed(Platform::Legacy, &entry.id, &entry.title, &dir, Launch::Exec { path: exe, args: Vec::new() }))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    #[cfg(windows)]
    {
        use super::reg;
        let Some(root) = reg::hkcu(KEY) else { return Ok(root_dir().is_dir().then(Vec::new)) };
        let entries = reg::children(&root).into_iter().filter_map(|(name, key)| {
            let s = |value: &str| reg::string(&key, value);
            let dir = s("InstDir")?;
            Some(Entry { id: s("InstallerUUID").unwrap_or_else(|| super::files::slug(&name)), title: s("ProductName").unwrap_or(name), dir, exe: s("GameExe").unwrap_or_default() })
        });
        Ok(Some(super::files::collect(entries.map(|e| (e.title.clone(), build(&e))))))
    }
    #[cfg(not(windows))]
    Ok(root_dir().is_dir().then(Vec::new))
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    #[test]
    fn builds_from_the_registry_key() {
        let root = temp("legacy");
        let dir = root.join("Azada");
        write(&dir.join("Azada.exe"), "");
        let entry = |id: &str, exe: &str, dir: &str| Entry { id: id.into(), title: "Azada".into(), dir: dir.into(), exe: exe.into() };
        let path = dir.to_string_lossy();
        let game = build(&entry("da414c81-a9fd", "Azada.exe", &path)).unwrap();
        assert_eq!((game.id.as_str(), game.launch_label.as_str()), ("legacy:da414c81-a9fd", "Azada.exe"));
        assert_eq!(build(&entry("a", "disparu.exe", &path)).unwrap().launch_label, "Azada.exe");
        assert_eq!(build(&entry("a", "Azada.exe", "/absent")).unwrap_err(), no_dir());
        assert_eq!(build(&entry("a/b", "Azada.exe", &path)).unwrap_err(), bad_id());
        let _ = std::fs::remove_dir_all(&root);
    }
}
