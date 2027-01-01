use super::local::{self, LAUNCHER_APPS};
use super::{emulation, engines, folders, lnk, manual, versions, vi_builds, Game, Launch};
use serde::Serialize;
use std::collections::{HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const MAX_FOLDERS: usize = 40_000;
const MAX_TIME: Duration = Duration::from_secs(20);
const MAX_FOUND: usize = 200;
const SHORTCUT_DEPTH: usize = 3;
const DRIVE_DEPTH: usize = 5;
const PERSONAL_DEPTH: usize = 5;

const SKIPPED_DIRS: &[&str] = &[
    "windows", "windows.old", "programdata", "users", "$recycle.bin", "system volume information", "recovery", "perflogs", "appdata", "node_modules",
    "steamapps", "xboxgames", "windowsapps", "epic games", "riot games", "gog galaxy", "unity", "unity hub", "unity hub editors", "onedrivetemp",
];

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Suggestion {
    pub key: String,
    pub title: String,
    pub folder: String,
    pub engine: &'static str,
    #[serde(skip)]
    pub exe: PathBuf,
    #[serde(skip)]
    pub args: String,
}

struct Place {
    dir: PathBuf,
    depth: usize,
}

pub fn search(games: &[Game]) -> Vec<Suggestion> {
    let start_menu = |base: PathBuf| base.join("Microsoft").join("Windows").join("Start Menu").join("Programs");
    let shortcuts: Vec<PathBuf> = [
        dirs::desktop_dir(),
        std::env::var_os("PUBLIC").map(|p| PathBuf::from(p).join("Desktop")),
        dirs::config_dir().map(start_menu),
        Some(start_menu(super::program_data())),
    ]
    .into_iter()
    .flatten()
    .collect();
    let personal = [dirs::download_dir(), dirs::desktop_dir(), dirs::document_dir(), dirs::home_dir()];
    let places: Vec<Place> = personal
        .into_iter()
        .flatten()
        .map(|dir| Place { dir, depth: PERSONAL_DEPTH })
        .chain(crate::drives::ready().into_iter().map(|dir| Place { dir, depth: DRIVE_DEPTH }))
        .collect();
    search_in(&shortcuts, places, games)
}

fn covered(games: &[Game], exe: &Path) -> bool {
    manual::same_exe(games, exe, None).is_some()
        || games.iter().any(|g| !g.manual && folders::holds(g, exe))
        || games.iter().filter(|g| g.manual).any(|g| g.install_dir.as_deref().is_some_and(|d| !folders::is_shared(Path::new(d)) && manual::is_in_dir(exe, d)))
}

fn is_launcher(title: &str, exe: &Path) -> bool {
    let compact = |s: &str| s.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase();
    let stem = exe.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    [compact(title), compact(stem)].iter().any(|n| LAUNCHER_APPS.contains(&n.as_str()) || n == "ludex")
}

struct Finds<'a> {
    games: &'a [Game],
    seen: HashSet<String>,
    list: Vec<Suggestion>,
}

impl Finds<'_> {
    fn add(&mut self, exe: PathBuf, title: String, engine: &'static str, args: String) {
        let key = versions::exe_key(&exe);
        let dir = manual::game_dir(&exe);
        if self.list.len() >= MAX_FOUND || covered(self.games, &exe) || is_launcher(&title, &exe) || emulation::is_emulator_dir(&dir) || !self.seen.insert(key.clone()) {
            return;
        }
        self.list.push(Suggestion { key, title, folder: dir.display().to_string(), engine, exe, args });
    }

    fn add_vi(&mut self, build: &vi_builds::Found) {
        self.add(build.start().to_path_buf(), vi_builds::TITLE.to_string(), build.name, String::new());
    }
}

fn search_in(shortcuts: &[PathBuf], places: Vec<Place>, games: &[Game]) -> Vec<Suggestion> {
    let mut finds = Finds { games, seen: HashSet::new(), list: Vec::new() };
    for dir in shortcuts {
        for file in shortcut_files(dir) {
            let Some(link) = lnk::read(&file) else { continue };
            let is_game = link.target.file_name().and_then(|n| n.to_str()).is_some_and(local::is_game_exe_name) && link.target.is_file();
            if !is_game {
                continue;
            }
            let near = [link.target.parent().map(Path::to_path_buf), Some(manual::game_dir(&link.target))];
            if let Some(build) = near.iter().flatten().find_map(|d| vi_builds::identify(d)) {
                finds.add_vi(&build);
            } else if let Some(engine) = near.iter().flatten().find_map(|d| engines::detect(d)) {
                let title = local::product_name(&link.target).or_else(|| manual::clean_title(file.file_stem()?.to_str()?));
                let title = title.unwrap_or_else(|| manual::guess_title(&link.target));
                finds.add(link.target, title, engine, link.args);
            }
        }
    }
    for (dir, engine) in engine_folders(places) {
        if let Some(build) = vi_builds::identify(&dir) {
            finds.add_vi(&build);
            continue;
        }
        if let Some(exe) = local::main_exe(&dir) {
            let title = manual::guess_title(&exe);
            finds.add(exe, title, engine, String::new());
        }
    }
    let mut list = finds.list;
    list.sort_by_cached_key(|s| (s.title.to_lowercase(), s.folder.to_lowercase()));
    list
}

fn shortcut_files(root: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    let mut stack = vec![(root.to_path_buf(), 0)];
    while let Some((dir, depth)) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            match entry.file_type() {
                Ok(t) if t.is_dir() && depth < SHORTCUT_DEPTH => stack.push((path, depth + 1)),
                Ok(t) if t.is_file() && lnk::is_shortcut(&path) => found.push(path),
                _ => {}
            }
        }
    }
    found.sort();
    found
}

fn engine_folders(places: Vec<Place>) -> Vec<(PathBuf, &'static str)> {
    let started = Instant::now();
    let roots: HashSet<String> = places.iter().map(|p| super::dir_key(&p.dir.to_string_lossy())).collect();
    let mut seen: HashSet<String> = HashSet::new();
    let mut found = Vec::new();
    let mut queue: VecDeque<Place> = places.into();
    while let Some(Place { dir, depth }) = queue.pop_front() {
        let key = super::dir_key(&dir.to_string_lossy());
        if seen.len() >= MAX_FOLDERS || started.elapsed() > MAX_TIME {
            break;
        }
        let is_root = roots.contains(&key);
        if !seen.insert(key) {
            continue;
        }
        if !is_root && let Some(engine) = engines::detect(&dir) {
            found.push((dir, engine));
            continue;
        }
        if depth == 0 {
            continue;
        }
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        let entries: Vec<_> = entries.flatten().collect();
        let hinted = !is_root && entries.iter().any(|e| vi_builds::is_hint(&e.file_name().to_string_lossy()));
        if let Some(build) = hinted.then(|| vi_builds::identify(&dir)).flatten() {
            found.push((dir, build.name));
            continue;
        }
        for entry in entries {
            let name = entry.file_name().to_string_lossy().to_lowercase();
            let is_dir = entry.file_type().is_ok_and(|t| t.is_dir());
            if is_dir && !name.starts_with('.') && !SKIPPED_DIRS.contains(&name.as_str()) && !local::NOT_GAME_DIR.contains(&name.as_str()) {
                queue.push_back(Place { dir: entry.path(), depth: depth - 1 });
            }
        }
    }
    found
}

pub fn launch_of(game: &Game) -> Option<&Path> {
    match &game.launch {
        Launch::Exec { path, .. } => Some(path),
        Launch::Uri(_) => None,
    }
}

#[cfg(test)]
mod tests {
    use super::super::folders::testing::tree;
    use super::super::Platform;
    use super::*;

    #[test]
    fn finds_unzipped_games_that_ludex_does_not_know() {
        let root = tree(
            "recherche",
            &[
                "Bureau/Jeu connu/connu.exe",
                "Bureau/Jeu connu/UnityPlayer.dll",
                "Bureau/Dehors/Jam/Mon Jeu/MonJeu.exe",
                "Bureau/Dehors/Jam/Mon Jeu/MonJeu.pck",
                "Bureau/Dehors/Jam/Mon Jeu/dedans/autre.exe",
                "Bureau/Dehors/Jam/Mon Jeu/dedans/UnityPlayer.dll",
                "Bureau/Appli/appli.exe",
                "Bureau/node_modules/x/x.exe",
                "Bureau/node_modules/x/data.win",
                "Bureau/Steam/steam.exe",
                "Bureau/Steam/steam_api.dll",
                "Bureau/un/deux/trois/quatre/cinq/six/loin.exe",
                "Bureau/un/deux/trois/quatre/cinq/six/data.win",
            ],
        );
        let desk = root.join("Bureau");
        let known = desk.join("Jeu connu");
        let mut game = Game::new(Platform::Other, "connu", "Connu", Launch::Exec { path: known.join("connu.exe"), args: Vec::new() });
        game.install_dir = Some(known.to_string_lossy().into_owned());
        let place = || vec![Place { dir: desk.clone(), depth: PERSONAL_DEPTH }];
        let found = search_in(std::slice::from_ref(&desk), place(), &[game]);
        assert_eq!(found.iter().map(|s| (s.title.as_str(), s.engine)).collect::<Vec<_>>(), [("Mon Jeu", "Godot")]);
        assert!(found[0].folder.ends_with("Mon Jeu") && found[0].exe.ends_with("MonJeu.exe"));
        assert_eq!(found[0].key, versions::exe_key(&found[0].exe));
        assert_eq!(search_in(&[], place(), &[]).len(), 2);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn finds_the_pc_builds_of_gta_vi() {
        let root = tree("recherche-vi", &["Bureau/tequila-win64/tequila-launcher.exe", "Bureau/x/Larp/series-s.cmd", "Bureau/x/Larp/bin/larp.exe", "Bureau/y/series-s.cmd"]);
        let found = search_in(&[], vec![Place { dir: root.join("Bureau"), depth: PERSONAL_DEPTH }], &[]);
        let mut names: Vec<_> = found.iter().map(|s| (s.title.as_str(), s.engine)).collect();
        names.sort();
        assert_eq!(names, [(vi_builds::TITLE, "LarpCity"), (vi_builds::TITLE, "Tequila")]);
        let _ = std::fs::remove_dir_all(&root);
    }
}
