use super::files::{self, installed, json, local_data, native, program_files, roaming, slug, subdirs};
use super::{Game, Launch, Platform, art_url};
use serde::Deserialize;
use std::path::{Path, PathBuf};

#[derive(Deserialize, Default)]
#[serde(default)]
struct AtInstance {
    launcher: AtLauncher,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct AtLauncher {
    name: Option<String>,
}

pub(super) fn prism_root() -> PathBuf {
    roaming().join("PrismLauncher")
}

pub(super) fn at_root() -> PathBuf {
    roaming().join("ATLauncher")
}

pub(super) fn official_exe() -> PathBuf {
    let [_, x86] = program_files();
    x86.join("Minecraft Launcher").join("MinecraftLauncher.exe")
}

fn prism_exe() -> Option<PathBuf> {
    let usual = [local_data().join("Programs"), program_files()[0].clone()].map(|d| d.join("PrismLauncher").join("prismlauncher.exe"));
    usual.into_iter().find(|p| p.is_file())
}

fn unescape(raw: &str) -> String {
    let raw = raw.trim();
    let raw = raw.strip_prefix('"').and_then(|r| r.strip_suffix('"')).unwrap_or(raw);
    let mut out = String::new();
    let mut chars = raw.chars().peekable();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match chars.next() {
            Some('x') => {
                let mut code = String::new();
                while code.len() < 4 && let Some(h) = chars.next_if(char::is_ascii_hexdigit) {
                    code.push(h);
                }
                out.extend(u32::from_str_radix(&code, 16).ok().and_then(char::from_u32));
            }
            Some('n' | 'r' | 't') => out.push(' '),
            Some(other) => out.push(other),
            None => {}
        }
    }
    out
}

fn setting(ini: &str, key: &str) -> Option<String> {
    ini.lines().filter_map(|l| l.split_once('=')).find(|(k, _)| k.trim() == key).map(|(_, v)| unescape(v)).filter(|v| !v.is_empty())
}

fn title(name: &str) -> String {
    if name.to_lowercase().contains("minecraft") { name.to_string() } else { format!("Minecraft: {name}") }
}

fn instances_dir(root: &Path) -> PathBuf {
    let chosen = files::text(&root.join("prismlauncher.cfg")).ok().and_then(|ini| setting(&ini, "InstanceDir"));
    root.join(native(chosen.as_deref().unwrap_or("instances")))
}

fn instance(prefix: &str, name: &str, dir: &Path, exe: &Path, target: &str) -> Result<Game, &'static str> {
    if target.starts_with('-') {
        return Err(files::bad_id());
    }
    let launch = Launch::Exec { path: exe.to_path_buf(), args: vec!["--launch".into(), target.to_string()] };
    let mut game = installed(Platform::Minecraft, &format!("{prefix}-{}", slug(&files::folder_name(dir))), &title(name), dir, launch);
    game.via_launcher = true;
    game.local_art.icon = Some(exe.to_path_buf());
    game.icon_url = Some(art_url(&game, "icon"));
    Ok(game)
}

fn prism(root: &Path, exe: Option<&Path>) -> Vec<(String, Result<Game, &'static str>)> {
    let known = subdirs(&instances_dir(root)).into_iter().filter_map(|dir| Some((files::text(&dir.join("instance.cfg")).ok()?, dir)));
    known
        .map(|(ini, dir)| {
            let folder = files::folder_name(&dir);
            let name = setting(&ini, "name").unwrap_or_else(|| folder.clone());
            let Some(exe) = exe else { return (name, Err(tr_str!("Prism Launcher introuvable", "Prism Launcher not found"))) };
            let built = instance("prism", &name, &dir, exe, &folder).map(|mut game| {
                let number = |key: &str| setting(&ini, key).and_then(|v| v.parse::<u64>().ok()).unwrap_or(0);
                game.launcher_tracks_playtime = true;
                let (minutes, last) = (number("totalTimePlayed") / 60, number("lastLaunchTime") / 1000);
                if minutes > 0 || last > 0 {
                    game.set_launcher_playtime(minutes, Some(last));
                }
                game
            });
            (name, built)
        })
        .collect()
}

fn atlauncher(root: &Path) -> Vec<(String, Result<Game, &'static str>)> {
    let exe = root.join("ATLauncher.exe");
    let known = subdirs(&root.join("instances")).into_iter().filter_map(|dir| Some((json::<AtInstance>(&dir.join("instance.json")).ok()?, dir)));
    known
        .map(|(data, dir)| {
            let name = data.launcher.name.filter(|n| !n.is_empty()).unwrap_or_else(|| files::folder_name(&dir));
            let built = if exe.is_file() { instance("atlauncher", &name, &dir, &exe, &name) } else { Err(tr_str!("ATLauncher introuvable", "ATLauncher not found")) };
            (name, built)
        })
        .collect()
}

fn official(exe: &Path) -> Option<Game> {
    let dir = exe.parent().filter(|_| exe.is_file())?;
    let mut game = installed(Platform::Minecraft, "launcher", "Minecraft", dir, Launch::Exec { path: exe.to_path_buf(), args: Vec::new() });
    game.via_launcher = true;
    Some(game)
}

fn scan_in(official_exe: &Path, prism_root: &Path, prism_exe: Option<&Path>, at_root: &Path) -> Option<Vec<Game>> {
    if !official_exe.is_file() && !prism_root.is_dir() && prism_exe.is_none() && !at_root.is_dir() {
        return None;
    }
    let mut found: Vec<_> = official(official_exe).map(|g| (g.title.clone(), Ok(g))).into_iter().collect();
    found.extend(prism(prism_root, prism_exe));
    found.extend(atlauncher(at_root));
    Some(files::collect(found))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    Ok(scan_in(&official_exe(), &prism_root(), prism_exe().as_deref(), &at_root()))
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    #[test]
    fn reads_the_instances_of_each_launcher() {
        let root = temp("minecraft");
        let (prism_root, at) = (root.join("PrismLauncher"), root.join("ATLauncher"));
        let (exe, official) = (root.join("prismlauncher.exe"), root.join("Minecraft Launcher").join("MinecraftLauncher.exe"));
        write(&exe, "");
        write(&official, "");
        write(&prism_root.join("prismlauncher.cfg"), "[General]\nInstanceDir=mondes\n");
        let cfg = |name: &str, content: &str| write(&prism_root.join("mondes").join(name).join("instance.cfg"), content);
        cfg("Fabulously Optimized", "[General]\nname=\"Fabulously, Optimis\\xe9\"\ntotalTimePlayed=7260\nlastLaunchTime=1700000000123\n");
        cfg("-dangereux", "name=Piège\n");
        std::fs::create_dir_all(prism_root.join("mondes").join(".tmp")).unwrap();
        write(&at.join("ATLauncher.exe"), "");
        write(&at.join("instances").join("SkyFactory4").join("instance.json"), r#"{"id":"1.12.2","launcher":{"name":"SkyFactory 4","pack":"SkyFactory 4"}}"#);

        let games = scan_in(&official, &prism_root, Some(&exe), &at).unwrap();
        assert_eq!(games.iter().map(|g| g.title.as_str()).collect::<Vec<_>>(), ["Minecraft", "Minecraft: Fabulously, Optimisé", "Minecraft: SkyFactory 4"]);
        assert_eq!(games[0].id, "minecraft:launcher");
        assert_eq!(games[1].launch_label, "prismlauncher.exe --launch Fabulously Optimized");
        assert_eq!((games[1].playtime_minutes, games[1].last_played), (Some(121), Some(1_700_000_000)));
        assert_eq!(games[2].launch_label, "ATLauncher.exe --launch SkyFactory 4");
        assert_eq!(games[2].playtime_minutes, None);
        assert!(games.iter().all(|g| g.via_launcher));

        assert!(scan_in(&root.join("a.exe"), &root.join("b"), None, &root.join("c")).is_none());
        assert_eq!(scan_in(&root.join("a.exe"), &prism_root, None, &root.join("c")).unwrap().len(), 0);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn reads_settings_as_qt_writes_them() {
        assert_eq!(setting("name=Mon monde", "name").as_deref(), Some("Mon monde"));
        assert_eq!(setting(r#"name="a \"b\" c""#, "name").as_deref(), Some(r#"a "b" c"#));
        assert_eq!(setting("InstanceDir=D:/Jeux/Prism", "InstanceDir").as_deref(), Some("D:/Jeux/Prism"));
        assert_eq!(setting("name=", "name"), None);
        assert_eq!(setting("lename=x", "name"), None);
    }
}
