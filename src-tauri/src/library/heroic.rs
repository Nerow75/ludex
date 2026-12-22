use super::files::{bad_id, collect, existing_dir, installed, json, no_dir, roaming, valid_id};
use super::{Game, Launch, Platform, skip};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

#[derive(Clone, Copy)]
enum Runner {
    Legendary,
    Gog,
    Nile,
    Sideload,
}

impl Runner {
    fn id(self) -> &'static str {
        match self {
            Runner::Legendary => "legendary",
            Runner::Gog => "gog",
            Runner::Nile => "nile",
            Runner::Sideload => "sideload",
        }
    }

    fn label(self) -> &'static str {
        match self {
            Runner::Legendary => "Heroic (Epic Games)",
            Runner::Gog => "Heroic (GOG)",
            Runner::Nile => "Heroic (Amazon Games)",
            Runner::Sideload => tr_str!("Heroic (jeux ajoutés à la main)", "Heroic (games added by hand)"),
        }
    }
}

struct Entry {
    runner: Runner,
    app: String,
    title: String,
    dir: String,
    size: Option<u64>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct EpicGame {
    app_name: Option<String>,
    title: Option<String>,
    install_path: Option<String>,
    install_size: Option<u64>,
    is_dlc: Option<bool>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct GogInstalled {
    installed: Vec<GogGame>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct GogGame {
    #[serde(rename = "appName")]
    app_name: Option<String>,
    install_path: Option<String>,
    is_dlc: Option<bool>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Library {
    #[serde(alias = "library")]
    games: Vec<LibraryGame>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct LibraryGame {
    app_name: Option<String>,
    title: Option<String>,
    is_installed: Option<bool>,
    folder_name: Option<String>,
    install: Option<LibraryInstall>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct LibraryInstall {
    install_path: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Played {
    #[serde(rename = "lastPlayed")]
    last: Option<String>,
    #[serde(rename = "totalPlayed")]
    minutes: Option<f64>,
}

pub(super) fn root_dir() -> PathBuf {
    roaming().join("heroic")
}

fn read<T: DeserializeOwned + Default>(path: &Path, runner: Runner) -> T {
    if !path.is_file() {
        return T::default();
    }
    json(path).unwrap_or_else(|e| {
        skip(runner.label(), tr_str!("Fichier de Heroic illisible", "Heroic file unreadable"));
        log::warn!("Fichier de Heroic illisible ({}) : {e}", runner.id());
        T::default()
    })
}

fn epic(root: &Path, shared: Option<&Path>) -> Vec<Entry> {
    let own = root.join("legendaryConfig").join("legendary").join("installed.json");
    let file = if own.is_file() { own } else { shared.map(|d| d.join("installed.json")).unwrap_or(own) };
    let games: BTreeMap<String, EpicGame> = read(&file, Runner::Legendary);
    games
        .into_iter()
        .filter(|(_, g)| g.is_dlc != Some(true))
        .map(|(key, g)| Entry {
            runner: Runner::Legendary,
            app: g.app_name.unwrap_or(key),
            title: g.title.unwrap_or_default(),
            dir: g.install_path.unwrap_or_default(),
            size: g.install_size,
        })
        .collect()
}

fn gog(root: &Path) -> Vec<Entry> {
    let installed: GogInstalled = read(&root.join("gog_store").join("installed.json"), Runner::Gog);
    if installed.installed.is_empty() {
        return Vec::new();
    }
    let recent = root.join("store_cache").join("gog_library.json");
    let library = if recent.is_file() { recent } else { root.join("gog_store").join("library.json") };
    let titles: HashMap<String, String> =
        read::<Library>(&library, Runner::Gog).games.into_iter().filter_map(|g| Some((g.app_name?, g.title?))).collect();
    installed
        .installed
        .into_iter()
        .filter(|g| g.is_dlc != Some(true))
        .map(|g| {
            let app = g.app_name.unwrap_or_default();
            Entry { runner: Runner::Gog, title: titles.get(&app).cloned().unwrap_or_default(), app, dir: g.install_path.unwrap_or_default(), size: None }
        })
        .filter(|e| e.app != "gog-redist")
        .collect()
}

fn library(path: &Path, runner: Runner) -> Vec<Entry> {
    read::<Library>(path, runner)
        .games
        .into_iter()
        .filter_map(|g| {
            let dir = match runner {
                Runner::Sideload => g.folder_name,
                _ => g.install.and_then(|i| i.install_path),
            };
            let present = g.is_installed.unwrap_or(dir.is_some());
            present.then(|| Entry { runner, app: g.app_name.unwrap_or_default(), title: g.title.unwrap_or_default(), dir: dir.unwrap_or_default(), size: None })
        })
        .collect()
}

fn build(entry: &Entry, played: &BTreeMap<String, Played>) -> Result<Game, &'static str> {
    if !valid_id(&entry.app) {
        return Err(bad_id());
    }
    let dir = existing_dir(&entry.dir).ok_or(no_dir())?;
    let runner = entry.runner.id();
    let uri = format!("heroic://launch?appName={}&runner={runner}", entry.app);
    let mut game = installed(Platform::Heroic, &format!("{runner}-{}", entry.app), &entry.title, &dir, Launch::Uri(uri));
    game.size_on_disk = entry.size.filter(|&s| s > 0);
    game.launcher_tracks_playtime = true;
    if let Some(time) = played.get(&entry.app) {
        let minutes = time.minutes.filter(|m| m.is_finite() && *m > 0.0).map_or(0, |m| m as u64);
        game.set_launcher_playtime(minutes, time.last.as_deref().and_then(super::gog::parse_datetime));
    }
    Ok(game)
}

fn scan_in(root: &Path, shared: Option<&Path>) -> Option<Vec<Game>> {
    if !root.is_dir() {
        return None;
    }
    let mut entries = epic(root, shared);
    entries.extend(gog(root));
    entries.extend(library(&root.join("store_cache").join("nile_library.json"), Runner::Nile));
    entries.extend(library(&root.join("sideload_apps").join("library.json"), Runner::Sideload));
    let played: BTreeMap<String, Played> = json(&root.join("store").join("timestamp.json")).unwrap_or_default();
    Some(collect(entries.iter().map(|e| (if e.title.is_empty() { e.app.clone() } else { e.title.clone() }, build(e, &played)))))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    let shared = dirs::home_dir().map(|h| h.join(".config").join("legendary"));
    Ok(scan_in(&root_dir(), shared.as_deref()))
}

#[cfg(test)]
mod tests {
    use super::super::files::{quoted, temp, write};
    use super::*;

    #[test]
    fn reads_every_store() {
        let root = temp("heroic");
        let games = root.join("jeux");
        for name in ["Fall Guys", "Bread", "Metal Slug", "Maison"] {
            std::fs::create_dir_all(games.join(name)).unwrap();
        }
        let dir = |name: &str| quoted(&games.join(name));
        write(
            &root.join("legendaryConfig").join("legendary").join("installed.json"),
            &format!(
                r#"{{"Sugar":{{"app_name":"Sugar","title":"Fall Guys","install_path":{},"install_size":6528000000,"is_dlc":false,"save_path":null}},
                     "Dlc":{{"app_name":"Dlc","title":"Extension","install_path":{},"is_dlc":true}},
                     "Parti":{{"app_name":"Parti","title":"Parti","install_path":"/absent/parti"}}}}"#,
                dir("Fall Guys"),
                dir("Fall Guys")
            ),
        );
        write(
            &root.join("gog_store").join("installed.json"),
            &format!(
                r#"{{"installed":[{{"platform":"windows","install_path":{},"install_size":"205.58 MiB","is_dlc":false,"version":null,"appName":"1122367125"}},
                    {{"install_path":{},"appName":"gog-redist"}}]}}"#,
                dir("Bread"),
                dir("Bread")
            ),
        );
        write(&root.join("store_cache").join("gog_library.json"), r#"{"games":[{"app_name":"1122367125","title":"Bread & Fred","is_installed":false}]}"#);
        write(
            &root.join("store_cache").join("nile_library.json"),
            &format!(
                r#"{{"library":[{{"app_name":"amzn1.adg.product.a9660e7a","title":"Metal Slug","is_installed":true,"install":{{"install_path":{},"install_size":"67 MiB"}}}},
                    {{"app_name":"amzn1.adg.product.autre","title":"Pas installé","is_installed":false,"install":{{}}}}]}}"#,
                dir("Metal Slug")
            ),
        );
        write(
            &root.join("sideload_apps").join("library.json"),
            &format!(
                r#"{{"games":[{{"runner":"sideload","app_name":"7Wyx5mVRMznq9NMsrvSfPi","title":"Jeu maison","is_installed":true,"folder_name":{},"install":{{"executable":"x.exe","platform":"Windows"}}}},
                    {{"app_name":"a&b","title":"Piège","is_installed":true,"folder_name":{}}}]}}"#,
                dir("Maison"),
                dir("Maison")
            ),
        );
        write(&root.join("store").join("timestamp.json"), r#"{"Sugar":{"firstPlayed":"2026-01-01T10:00:00.000Z","lastPlayed":"2024-02-29T12:00:00.000Z","totalPlayed":95}}"#);

        let found = scan_in(&root, None).unwrap();
        let ids: Vec<&str> = found.iter().map(|g| g.id.as_str()).collect();
        assert_eq!(ids, ["heroic:legendary-Sugar", "heroic:gog-1122367125", "heroic:nile-amzn1.adg.product.a9660e7a", "heroic:sideload-7Wyx5mVRMznq9NMsrvSfPi"]);
        let first = &found[0];
        assert_eq!(first.launch_label, "heroic://launch?appName=Sugar&runner=legendary");
        assert_eq!((first.playtime_minutes, first.last_played), (Some(95), Some(1_709_208_000)));
        assert_eq!(first.size_on_disk, Some(6_528_000_000));
        assert!(first.launcher_tracks_playtime);
        assert_eq!(found[1].title, "Bread & Fred");
        assert_eq!(found[1].playtime_minutes, None);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn missing_or_damaged_files_do_not_stop_the_others() {
        let root = temp("heroic-abime");
        assert!(scan_in(&root.join("absent"), None).is_none());
        assert_eq!(scan_in(&root, None).unwrap().len(), 0);
        write(&root.join("gog_store").join("installed.json"), "{coupé");
        let shared = root.join("partage");
        write(&shared.join("installed.json"), &format!(r#"{{"A":{{"title":"Alan Wake","install_path":{}}}}}"#, quoted(&shared)));
        let found = scan_in(&root, Some(&shared)).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].id, "heroic:legendary-A");
        let _ = std::fs::remove_dir_all(&root);
    }
}
