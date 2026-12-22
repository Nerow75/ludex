use super::files::{bad_id, existing_dir, installed, no_dir, valid_id};
use super::{Game, Launch, Platform, local};

pub(super) const ROOTS: [&str; 2] = [r"Software\Cognosphere\HYP", r"Software\miHoYo\HYP"];

#[derive(Debug, Default)]
struct Entry {
    biz: String,
    dir: String,
    launcher: Option<String>,
}

fn title(biz: &str) -> Option<&'static str> {
    Some(match biz.split('_').next()? {
        "hk4e" => "Genshin Impact",
        "hkrpg" => "Honkai: Star Rail",
        "nap" => "Zenless Zone Zero",
        "bh3" => "Honkai Impact 3rd",
        "hyg" => "Petit Planet",
        _ => return None,
    })
}

fn build(entry: &Entry) -> Result<Game, &'static str> {
    if !valid_id(&entry.biz) {
        return Err(bad_id());
    }
    let dir = existing_dir(&entry.dir).ok_or(no_dir())?;
    let launcher = entry.launcher.as_deref().and_then(existing_dir).map(|d| d.join("launcher.exe")).filter(|p| p.is_file());
    let via_launcher = launcher.is_some();
    let launch = match launcher {
        Some(path) => Launch::Exec { path, args: vec![format!("--game={}", entry.biz)] },
        None => Launch::Exec {
            path: local::main_exe(&dir).ok_or(tr_str!("Ni HoYoPlay ni l'exécutable du jeu trouvés", "Neither HoYoPlay nor the game executable found"))?,
            args: Vec::new(),
        },
    };
    let mut game = installed(Platform::Hoyoplay, &entry.biz, title(&entry.biz).unwrap_or_default(), &dir, launch);
    game.via_launcher = via_launcher;
    Ok(game)
}

#[cfg(windows)]
fn walk(key: &winreg::RegKey, launcher: Option<String>, depth: usize, out: &mut Vec<Entry>) {
    use super::reg;
    let launcher = reg::string(key, "InstallPath").or(launcher);
    for (name, child) in reg::children(key) {
        if let Some(dir) = reg::string(&child, "GameInstallPath") {
            out.push(Entry { biz: reg::string(&child, "GameBiz").unwrap_or(name), dir, launcher: launcher.clone() });
        } else if depth > 0 {
            walk(&child, launcher.clone(), depth - 1, out);
        }
    }
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    #[cfg(windows)]
    {
        let keys: Vec<_> = ROOTS.iter().filter_map(|r| super::reg::hkcu(r)).collect();
        if keys.is_empty() {
            return Ok(None);
        }
        let mut entries = Vec::new();
        keys.iter().for_each(|k| walk(k, None, 3, &mut entries));
        Ok(Some(super::files::collect(entries.iter().map(|e| (title(&e.biz).unwrap_or(&e.biz).to_string(), build(e))))))
    }
    #[cfg(not(windows))]
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    #[test]
    fn launches_through_hoyoplay() {
        let root = temp("hoyoplay");
        let app = root.join("HoYoPlay");
        let dir = app.join("games").join("Genshin Impact game");
        write(&app.join("launcher.exe"), "");
        write(&dir.join("GenshinImpact.exe"), "");
        let entry = |biz: &str, launcher: bool| Entry {
            biz: biz.into(),
            dir: dir.to_string_lossy().into_owned(),
            launcher: launcher.then(|| app.to_string_lossy().into_owned()),
        };
        let game = build(&entry("hk4e_global", true)).unwrap();
        assert_eq!((game.id.as_str(), game.title.as_str()), ("hoyoplay:hk4e_global", "Genshin Impact"));
        assert_eq!(game.launch_label, "launcher.exe --game=hk4e_global");
        assert!(game.via_launcher);

        let alone = build(&entry("hk4e_cn", false)).unwrap();
        assert_eq!(alone.launch_label, "GenshinImpact.exe");
        assert!(!alone.via_launcher);

        assert_eq!(build(&entry("abc_global", true)).unwrap().title, "Genshin Impact game");
        assert!(build(&entry("a b", true)).is_err());
        assert_eq!(build(&Entry { biz: "nap_global".into(), ..Entry::default() }).unwrap_err(), no_dir());
        let _ = std::fs::remove_dir_all(&root);
    }
}
