use super::{Game, Launch, Platform};
use serde::de::DeserializeOwned;
use std::collections::HashSet;
use std::path::{Component, MAIN_SEPARATOR_STR, Path, PathBuf};

const MAX_FILE: u64 = 64 * 1024 * 1024;

fn env_dir(name: &str) -> PathBuf {
    std::env::var_os(name).map(PathBuf::from).unwrap_or_default()
}

pub fn roaming() -> PathBuf {
    env_dir("APPDATA")
}

pub fn local_data() -> PathBuf {
    env_dir("LOCALAPPDATA")
}

pub fn program_files() -> [PathBuf; 2] {
    [env_dir("ProgramFiles"), env_dir("ProgramFiles(x86)")]
}

pub fn no_dir() -> &'static str {
    tr_str!("Dossier d'installation introuvable", "Install folder not found")
}

pub fn no_exe() -> &'static str {
    tr_str!("Aucun exécutable de jeu dans le dossier", "No game executable in the folder")
}

pub fn bad_id() -> &'static str {
    tr_str!("Identifiant illisible", "Unreadable ID")
}

pub fn text(path: &Path) -> Result<String, String> {
    let size = path.metadata().map_err(|e| e.to_string())?.len();
    if size > MAX_FILE {
        return Err(tr!("fichier trop gros", "file too large"));
    }
    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(text.strip_prefix('\u{FEFF}').unwrap_or(&text).to_string())
}

pub fn json<T: DeserializeOwned>(path: &Path) -> Result<T, String> {
    serde_json::from_str(&text(path)?).map_err(|e| e.to_string())
}

pub fn native(raw: &str) -> String {
    raw.trim().trim_matches('"').replace(['/', '\\'], MAIN_SEPARATOR_STR)
}

pub fn existing_dir(raw: &str) -> Option<PathBuf> {
    let native = native(raw);
    let dir = PathBuf::from(native.trim_end_matches(MAIN_SEPARATOR_STR));
    let named = dir.components().any(|c| matches!(c, Component::Normal(_)));
    let climbs = dir.components().any(|c| matches!(c, Component::ParentDir));
    (dir.is_absolute() && named && !climbs && dir.is_dir()).then_some(dir)
}

pub fn inside(dir: &Path, raw: &str) -> Option<PathBuf> {
    let native = native(raw);
    let given = Path::new(&native);
    let relative = match given.strip_prefix(dir) {
        Ok(rest) => rest.to_path_buf(),
        Err(_) => PathBuf::from(native.trim_start_matches(MAIN_SEPARATOR_STR)),
    };
    let plain = relative.components().all(|c| matches!(c, Component::Normal(_)));
    (plain && relative.components().next().is_some()).then(|| dir.join(relative))
}

pub fn exe_in(dir: &Path, raw: &str) -> Option<PathBuf> {
    inside(dir, raw).filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")) && p.is_file())
}

pub fn folder_name(dir: &Path) -> String {
    dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

pub fn subdirs(dir: &Path) -> Vec<PathBuf> {
    let mut list: Vec<PathBuf> =
        std::fs::read_dir(dir).map(|it| it.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect()).unwrap_or_default();
    list.sort();
    list
}

pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 128 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}

pub fn slug(name: &str) -> String {
    let mut out = String::new();
    for c in name.chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c.to_ascii_lowercase());
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    let short: String = out.trim_matches('-').chars().take(60).collect();
    if short == name { short } else { format!("{short}-{:08x}", crate::images::fnv(name) as u32) }
}

pub fn installed(platform: Platform, id: &str, title: &str, dir: &Path, launch: Launch) -> Game {
    let folder = folder_name(dir);
    let title = if title.trim().is_empty() { super::local::pretty_folder(&folder) } else { title.to_string() };
    let mut game = Game::new(platform, id, &title, launch);
    game.install_dir = Some(dir.to_string_lossy().into_owned());
    game
}

#[derive(Clone, Debug, Default)]
pub struct Program {
    pub key: String,
    pub name: String,
    pub dir: String,
    pub icon: String,
    pub uninstaller: String,
}

pub fn programs() -> Vec<Program> {
    #[cfg(windows)]
    {
        use super::reg;
        let paths = [r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall", r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"];
        let roots = paths.iter().filter_map(|p| reg::hklm(p)).chain(reg::hkcu(paths[0]));
        roots
            .flat_map(|root| reg::children(&root))
            .map(|(key, values)| {
                let s = |name: &str| reg::string(&values, name);
                Program {
                    key,
                    name: s("DisplayName").unwrap_or_default(),
                    dir: s("InstallLocation").or_else(|| s("InstallPath")).unwrap_or_default(),
                    icon: s("DisplayIcon").unwrap_or_default(),
                    uninstaller: s("UninstallString").unwrap_or_default(),
                }
            })
            .collect()
    }
    #[cfg(not(windows))]
    Vec::new()
}

pub fn icon_file(raw: &str) -> PathBuf {
    let raw = raw.trim();
    let file = match raw.rsplit_once(',') {
        Some((file, index)) if index.trim().parse::<i32>().is_ok() => file,
        _ => raw,
    };
    PathBuf::from(native(file))
}

pub fn unity_name(exe: &Path) -> Option<String> {
    let data = format!("{}_Data", exe.file_stem()?.to_string_lossy());
    let info = text(&exe.with_file_name(data).join("app.info")).ok()?;
    info.lines().nth(1).map(|l| l.trim().to_string()).filter(|l| !l.is_empty())
}

pub fn start_menu(base: &Path) -> PathBuf {
    base.join("Microsoft").join("Windows").join("Start Menu").join("Programs")
}

pub fn shortcuts(dir: &Path) -> Vec<PathBuf> {
    let mut list: Vec<PathBuf> = std::fs::read_dir(dir).map(|it| it.flatten().map(|e| e.path()).filter(|p| super::lnk::is_shortcut(p)).collect()).unwrap_or_default();
    list.sort();
    list
}

pub fn exe_title(dir: &Path) -> Option<String> {
    let exe = super::local::main_exe(dir)?;
    super::local::product_name(&exe).or_else(|| unity_name(&exe))
}

pub fn collect(found: impl IntoIterator<Item = (String, Result<Game, &'static str>)>) -> Vec<Game> {
    let mut seen = HashSet::new();
    let mut games = Vec::new();
    for (title, built) in found {
        match built {
            Ok(game) if seen.insert(game.id.clone()) => games.push(game),
            Ok(_) => super::skip(&title, tr_str!("Même jeu déjà vu dans un autre dossier", "Same game already found in another folder")),
            Err(reason) => super::skip(&title, reason),
        }
    }
    games
}

#[cfg(test)]
pub fn temp(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("ludex-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

#[cfg(test)]
pub fn write(path: &Path, content: &str) {
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, content).unwrap();
}

#[cfg(test)]
pub fn quoted(path: &Path) -> String {
    serde_json::to_string(&path.to_string_lossy()).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_paths_inside_the_game_folder() {
        let root = temp("files");
        let dir = root.join("jeu");
        write(&dir.join("bin").join("jeu.exe"), "");
        write(&root.join("dehors.exe"), "");
        let expected = Some(dir.join("bin").join("jeu.exe"));
        assert_eq!(exe_in(&dir, "bin/jeu.exe"), expected);
        assert_eq!(exe_in(&dir, r"\bin\jeu.exe"), expected);
        assert_eq!(exe_in(&dir, &dir.join("bin").join("jeu.exe").to_string_lossy()), expected);
        assert_eq!(exe_in(&dir, "../dehors.exe"), None);
        assert_eq!(exe_in(&dir, &root.join("dehors.exe").to_string_lossy()), None);
        assert_eq!(exe_in(&dir, "bin"), None);
        assert_eq!(exe_in(&dir, ""), None);
        assert_eq!(existing_dir(&format!("{}/", dir.to_string_lossy())), Some(dir.clone()));
        assert_eq!(existing_dir(&format!("{}/../jeu", dir.to_string_lossy())), None);
        assert_eq!(existing_dir("jeu"), None);
        assert_eq!(existing_dir(""), None);
        assert_eq!(existing_dir("/"), None);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn reads_the_file_behind_an_icon() {
        let sep = MAIN_SEPARATOR_STR;
        assert_eq!(icon_file("\"C:/Jeux/a.exe\",0"), PathBuf::from(format!("C:{sep}Jeux{sep}a.exe")));
        assert_eq!(icon_file("C:/Jeux, etc/a.exe"), PathBuf::from(format!("C:{sep}Jeux, etc{sep}a.exe")));
        assert_eq!(icon_file("C:/a.exe,-101"), PathBuf::from(format!("C:{sep}a.exe")));
    }

    #[test]
    fn slugs_never_collide() {
        assert_eq!(slug("skyblock"), "skyblock");
        assert!(slug("1.20.1").starts_with("1-20-1-"));
        assert_ne!(slug("1.20.1"), slug("1.20-1"));
        assert_ne!(slug("ゲーム"), slug("遊び"));
        assert!(valid_id(&slug("Été à la mer !")));
    }

    #[test]
    fn reads_json_with_a_byte_order_mark() {
        let root = temp("bom");
        let file = root.join("a.json");
        write(&file, "\u{FEFF}[1,2]");
        assert_eq!(json::<Vec<u8>>(&file).unwrap(), [1, 2]);
        assert!(json::<Vec<u8>>(&root.join("absent.json")).is_err());
        let _ = std::fs::remove_dir_all(&root);
    }
}
