use super::files::{self, installed, json, local_data, native, program_files, roaming, slug, subdirs};
use super::{Game, Launch, Platform, art_url, modpacks};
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

pub(super) fn title(name: &str) -> String {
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

struct Roots {
    official_exe: PathBuf,
    prism: PathBuf,
    prism_exe: Option<PathBuf>,
    at: PathBuf,
    curse: PathBuf,
    modrinth: PathBuf,
}

fn scan_in(roots: &Roots) -> Result<Option<Vec<Game>>, String> {
    let folders = [&roots.prism, &roots.at, &roots.curse, &roots.modrinth];
    if !roots.official_exe.is_file() && roots.prism_exe.is_none() && !folders.iter().any(|d| d.is_dir()) {
        return Ok(None);
    }
    let mut found: Vec<_> = official(&roots.official_exe).map(|g| (g.title.clone(), Ok(g))).into_iter().collect();
    found.extend(prism(&roots.prism, roots.prism_exe.as_deref()));
    found.extend(atlauncher(&roots.at));
    found.extend(modpacks::curseforge(&roots.curse));
    match modpacks::modrinth(&roots.modrinth) {
        Ok(list) => found.extend(list),
        Err(why) if found.is_empty() => return Err(why),
        Err(why) => super::skip("Modrinth App", &why),
    }
    Ok(Some(files::collect(found)))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    scan_in(&Roots {
        official_exe: official_exe(),
        prism: prism_root(),
        prism_exe: prism_exe(),
        at: at_root(),
        curse: modpacks::curse_root(),
        modrinth: modpacks::modrinth_root(),
    })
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

        let curse = root.join("curseforge");
        write(&curse.join("Instances").join("rlcraft").join("minecraftinstance.json"), r#"{"guid":"abc-1","name":"RLCraft","gameTypeID":432}"#);
        let modrinth = root.join("ModrinthApp");
        write(&modrinth.join("app.db"), "abîmée, mais les autres instances restent lues par Ludex");

        let roots = Roots { official_exe: official.clone(), prism: prism_root.clone(), prism_exe: Some(exe), at, curse, modrinth };
        let games = scan_in(&roots).unwrap().unwrap();
        assert_eq!(games.iter().map(|g| g.title.as_str()).collect::<Vec<_>>(), ["Minecraft", "Minecraft: Fabulously, Optimisé", "Minecraft: SkyFactory 4", "Minecraft: RLCraft"]);
        assert_eq!(games[0].id, "minecraft:launcher");
        assert_eq!(games[1].launch_label, "prismlauncher.exe --launch Fabulously Optimized");
        assert_eq!((games[1].playtime_minutes, games[1].last_played), (Some(121), Some(1_700_000_000)));
        assert_eq!(games[2].launch_label, "ATLauncher.exe --launch SkyFactory 4");
        assert_eq!(games[2].playtime_minutes, None);
        assert!(games[..3].iter().all(|g| g.via_launcher));

        let absent = || Roots {
            official_exe: root.join("a.exe"),
            prism: root.join("b"),
            prism_exe: None,
            at: root.join("c"),
            curse: root.join("d"),
            modrinth: root.join("e"),
        };
        assert!(scan_in(&absent()).unwrap().is_none());
        assert_eq!(scan_in(&Roots { prism: prism_root, ..absent() }).unwrap().unwrap().len(), 0);
        assert!(scan_in(&Roots { modrinth: roots.modrinth, ..absent() }).is_err());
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
