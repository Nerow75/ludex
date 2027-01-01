use super::local::{self, Kind};
use super::versions::{self, Build, Rank};
use super::{dir_key, engines, is_inside, vi_builds, Game, Launch, Platform};
use std::cmp::Reverse;
use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::time::SystemTime;

pub const MAX_GAME_DIRS: usize = 50;

static CHOSEN: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

pub fn configure(dirs: &[PathBuf]) {
    *CHOSEN.lock().unwrap_or_else(|e| e.into_inner()) = dirs.to_vec();
}

pub fn chosen() -> Vec<PathBuf> {
    CHOSEN.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

fn key(path: &Path) -> String {
    dir_key(&path.to_string_lossy())
}

fn name_of(path: &Path) -> &str {
    path.file_name().and_then(|n| n.to_str()).unwrap_or("")
}

pub fn clean(dirs: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut seen = HashSet::new();
    dirs.into_iter()
        .filter(|d| d.is_absolute() && !d.components().any(|c| c == Component::ParentDir) && seen.insert(key(d)))
        .take(MAX_GAME_DIRS)
        .collect()
}

fn is_personal(dir: &Path) -> bool {
    let wide = [dirs::home_dir(), dirs::document_dir(), dirs::desktop_dir(), dirs::download_dir(), dirs::config_dir(), dirs::data_local_dir(), dirs::public_dir()];
    wide.iter().flatten().any(|w| key(w) == key(dir))
}

pub fn is_shared(dir: &Path) -> bool {
    crate::session::root_key(&dir.to_string_lossy()).is_none() || is_personal(dir)
}

pub fn check(dir: &Path, known: &[PathBuf], automatic: &[PathBuf]) -> Result<PathBuf, String> {
    let absolute = dir.is_absolute() && !dir.components().any(|c| c == Component::ParentDir);
    if !absolute || is_shared(dir) || !dir.is_dir() {
        return Err(tr!(
            "Choisis un dossier de jeux précis : ni la racine d'un disque, ni ton profil, Documents, Téléchargements ou Windows.",
            "Pick a specific game folder: not the root of a drive, your profile, Documents, Downloads or Windows."
        ));
    }
    let wanted = key(dir);
    if known.iter().chain(automatic).any(|d| key(d) == wanted) {
        return Err(tr!("Ce dossier est déjà lu par Ludex.", "Ludex already reads this folder."));
    }
    if let Some(other) = known.iter().find(|d| is_inside(&wanted, &key(d)) || is_inside(&key(d), &wanted)) {
        return Err(tr!("Ce dossier se recoupe avec {}, déjà dans la liste.", "This folder overlaps {}, already in the list.", other.display()));
    }
    if known.len() >= MAX_GAME_DIRS {
        return Err(tr!("{MAX_GAME_DIRS} dossiers au plus.", "{MAX_GAME_DIRS} folders at most."));
    }
    Ok(dir.to_path_buf())
}

fn compact(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase()
}

fn is_named_after(exe: &Path, dir: &Path) -> bool {
    let of = |text: &str| {
        let name = versions::split(text);
        compact(if name.base.is_empty() { text } else { &name.base })
    };
    let (stem, folder) = (of(exe.file_stem().and_then(|s| s.to_str()).unwrap_or("")), of(name_of(dir)));
    stem.len() >= 3 && folder.len() >= 3 && (stem.contains(&folder) || folder.contains(&stem))
}

fn own_game(dir: &Path) -> bool {
    engines::detect(dir).is_some() || local::loose_exes(dir).iter().any(|exe| is_named_after(exe, dir))
}

fn game_subdirs(dir: &Path) -> Vec<PathBuf> {
    local::subdirs(dir)
        .into_iter()
        .filter(|d| {
            let name = name_of(d).to_lowercase();
            !name.starts_with('.') && !local::NOT_GAME_DIR.contains(&name.as_str()) && !local::is_move_leftover(d)
        })
        .collect()
}

fn is_game(root: &Path) -> bool {
    if engines::detect(root).is_some() || local::kind(root) != Kind::Other || vi_builds::identify(root).is_some() || vi_builds::holds_game_files(root) {
        return true;
    }
    let exes = local::loose_exes(root);
    if exes.is_empty() {
        return false;
    }
    let inside = game_subdirs(root);
    (exes.iter().any(|exe| is_named_after(exe, root)) || (exes.len() == 1 && !inside.is_empty())) && !inside.iter().any(|d| own_game(d))
}

fn is_version_of(dir: &Path, parent: &Path) -> bool {
    let name = versions::split(name_of(dir));
    name.label.is_some() && (name.base.is_empty() || compact(&name.base) == compact(name_of(parent)))
}

fn is_category(dir: &Path) -> bool {
    if local::kind(dir) != Kind::Other || engines::detect(dir).is_some() || !local::loose_exes(dir).is_empty() {
        return false;
    }
    let inside = game_subdirs(dir);
    !inside.iter().any(|d| is_version_of(d, dir)) && inside.iter().filter(|d| own_game(d)).count() >= 2
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Content {
    pub libraries: Vec<PathBuf>,
    pub games: Vec<PathBuf>,
    pub files: Vec<PathBuf>,
}

pub fn content(root: &Path) -> Content {
    let mut out = Content::default();
    if !root.is_dir() {
        return out;
    }
    if is_game(root) {
        out.games.push(root.to_path_buf());
        return out;
    }
    let mut add = |library: &Path, games: Vec<PathBuf>| {
        out.libraries.push(library.to_path_buf());
        out.files.extend(local::loose_exes(library));
        out.games.extend(games);
    };
    let (categories, games): (Vec<PathBuf>, Vec<PathBuf>) = game_subdirs(root).into_iter().partition(|d| is_category(d));
    add(root, games);
    for category in categories {
        add(&category, game_subdirs(&category));
    }
    out
}

fn is_library(dir: &Path, roots: &[PathBuf]) -> bool {
    let wanted = key(dir);
    roots.iter().any(|root| key(root) == wanted || (is_inside(&wanted, &key(root)) && dir.parent().is_some_and(|p| key(p) == key(root)) && is_category(dir)))
}

pub fn folder_id(path: &Path) -> String {
    folder_id_in(&chosen(), path)
}

pub fn folder_id_in(roots: &[PathBuf], path: &Path) -> String {
    let Some(parent) = path.parent().filter(|p| is_library(p, roots)) else { return local::path_id(path) };
    versioned_id(parent, path)
}

pub(super) fn versioned_id(parent: &Path, path: &Path) -> String {
    let base = versions::split(&plain_name(path)).base;
    if base.is_empty() { local::path_id(parent) } else { local::path_id(&parent.join(base)) }
}

fn plain_name(path: &Path) -> String {
    let name = if path.is_file() { path.file_stem() } else { path.file_name() };
    name.map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

fn modified(path: &Path) -> Option<SystemTime> {
    path.metadata().and_then(|m| m.modified()).ok()
}

pub fn versions_in(dir: &Path) -> Vec<Build> {
    if !local::loose_exes(dir).is_empty() || engines::detect(dir).is_some() {
        return Vec::new();
    }
    let mut found: Vec<((Rank, Option<SystemTime>), bool, Build)> = game_subdirs(dir)
        .into_iter()
        .filter(|d| is_version_of(d, dir))
        .filter_map(|d| {
            let exe = local::main_exe(&d)?;
            let name = versions::split(name_of(&d));
            let build = Build { label: name.label.unwrap_or_else(|| name_of(&d).to_string()), dir: Some(d), exe };
            Some(((name.rank, modified(&build.exe)), name.sure, build))
        })
        .collect();
    if found.len() == 1 && !found[0].1 {
        return Vec::new();
    }
    found.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.2.exe.cmp(&b.2.exe)));
    found.into_iter().map(|(_, _, build)| build).collect()
}

pub fn single_file(library: &Path, exe: &Path) -> Option<Game> {
    let stem = exe.file_stem()?.to_str()?;
    let name = versions::split(stem);
    let title = local::product_name(exe).unwrap_or_else(|| local::pretty_folder(if name.sure && !name.base.is_empty() { &name.base } else { stem }));
    let mut game = Game::new(Platform::Other, &versioned_id(library, exe), &title, Launch::Exec { path: exe.to_path_buf(), args: Vec::new() });
    game.local_art.icon = Some(exe.to_path_buf());
    game.icon_url = Some(super::art_url(&game, "icon"));
    game.builds = vec![Build { label: name.label.clone().unwrap_or_else(|| stem.to_string()), dir: None, exe: exe.to_path_buf() }];
    game.version = name.label.filter(|_| name.sure);
    Some(game)
}

struct Candidate {
    game: Game,
    rank: (bool, Rank, Option<SystemTime>),
    base: String,
}

fn candidate(game: Game) -> Candidate {
    let build = game.builds.first();
    let path = build.map(|b| b.dir.clone().unwrap_or_else(|| b.exe.clone())).unwrap_or_default();
    let name = versions::split(&plain_name(&path));
    Candidate { rank: (game.install_dir.is_some(), name.rank, build.and_then(|b| modified(&b.exe))), base: name.base, game }
}

pub fn group(games: Vec<Game>) -> Vec<Game> {
    let mut order: Vec<String> = Vec::new();
    let mut groups: std::collections::HashMap<String, Vec<Candidate>> = std::collections::HashMap::new();
    for game in games {
        if !groups.contains_key(&game.id) {
            order.push(game.id.clone());
        }
        groups.entry(game.id.clone()).or_default().push(candidate(game));
    }
    order.iter().filter_map(|id| groups.remove(id)).filter_map(merge).collect()
}

fn merge(mut list: Vec<Candidate>) -> Option<Game> {
    list.sort_by_key(|c| Reverse(c.rank.clone()));
    let several = list.len() > 1;
    let mut list = list.into_iter();
    let first = list.next()?;
    let mut game = first.game;
    if several && !first.base.is_empty() {
        let from_folder = game.builds.first().is_none_or(|b| local::product_name(&b.exe).is_none());
        if from_folder {
            game.title = local::pretty_folder(&first.base);
        }
    }
    list.for_each(|other| add_builds(&mut game, other.game.builds));
    Some(game)
}

pub fn add_builds(game: &mut Game, builds: Vec<Build>) {
    for build in builds {
        if !game.builds.iter().any(|b| b.key() == build.key()) {
            game.builds.push(build);
        }
    }
    let labels: Vec<String> = game.builds.iter().map(|b| b.label.to_lowercase()).collect();
    for (i, build) in game.builds.iter_mut().enumerate() {
        let twice = labels.iter().enumerate().any(|(j, l)| i != j && *l == labels[i]);
        let place = build.dir.as_deref().unwrap_or(&build.exe).display().to_string();
        if twice && !build.label.contains(&place) {
            build.label = format!("{} ({place})", build.label);
        }
    }
    let current = match &game.launch {
        Launch::Exec { path, .. } => game.builds.iter().find(|b| b.exe == *path),
        Launch::Uri(_) => None,
    };
    if game.builds.len() > 1 {
        game.version = current.map(|b| b.label.clone());
    }
}

pub fn build_of<'a>(game: &'a Game, exe: &Path) -> Option<&'a Build> {
    let wanted = key(exe);
    game.builds
        .iter()
        .find(|b| key(&b.exe) == wanted)
        .or_else(|| game.builds.iter().find(|b| b.dir.as_deref().is_some_and(|d| is_inside(&wanted, &key(d)))))
}

pub fn holds(game: &Game, exe: &Path) -> bool {
    game.install_dir.as_deref().is_some_and(|d| is_inside(&key(exe), &dir_key(d))) || build_of(game, exe).is_some()
}

pub fn select(game: &mut Game, exe: &Path) {
    let Some(build) = build_of(game, exe).cloned() else { return };
    let inside = game.install_dir.as_deref().is_some_and(|d| is_inside(&key(exe), &dir_key(d)));
    if !inside {
        game.install_dir = build.dir.map(|d| d.to_string_lossy().into_owned());
    }
    if game.builds.len() > 1 || game.version.is_some() {
        game.version = Some(build.label);
    }
}

#[cfg(test)]
pub mod testing {
    use std::fs;
    use std::path::PathBuf;

    pub fn tree(name: &str, files: &[&str]) -> PathBuf {
        let root = std::env::temp_dir().join(format!("ludex-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        for file in files {
            let path = file.split('/').fold(root.clone(), |p, part| p.join(part));
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, b"").unwrap();
        }
        root
    }
}

#[cfg(test)]
mod tests {
    use super::testing::tree;
    use super::*;
    use std::fs;

    fn names(root: &Path, list: &[PathBuf]) -> Vec<String> {
        list.iter().map(|p| p.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/")).collect()
    }

    fn library(root: &Path) -> Vec<Game> {
        let found = content(root);
        let mut games: Vec<Game> = found.games.iter().filter_map(|d| local::build_in(d, true)).collect();
        for lib in &found.libraries {
            games.extend(local::loose_exes(lib).iter().filter_map(|e| single_file(lib, e)));
        }
        group(games)
    }

    fn exe(game: &Game) -> PathBuf {
        let Launch::Exec { path, .. } = &game.launch else { panic!() };
        path.clone()
    }

    #[test]
    fn a_chosen_folder_is_a_library_or_a_single_game() {
        let root = tree(
            "contenu",
            &[
                "Builds/Hades/Hades.exe",
                "Builds/Celeste/bin/Celeste.exe",
                "Builds/pong.exe",
                "Builds/setup.exe",
                "Builds/Unity/Alpha Bot/UnityPlayer.dll",
                "Builds/Unity/Alpha Bot/bot.exe",
                "Builds/Unity/Racer/Racer.exe",
                "Builds/_Redist/vcredist.exe",
                "Seul/Seul.exe",
                "Seul/data/a.bin",
                "Vrac/un.exe",
                "Vrac/deux.exe",
            ],
        );
        let builds = root.join("Builds");
        let found = content(&builds);
        assert_eq!(names(&builds, &found.games), ["Celeste", "Hades", "Unity/Alpha Bot", "Unity/Racer"]);
        assert_eq!(names(&builds, &found.files), ["pong.exe"]);
        assert_eq!(names(&root, &found.libraries), ["Builds", "Builds/Unity"]);
        let alone = content(&root.join("Seul"));
        assert_eq!((names(&root, &alone.games), alone.libraries.len()), (vec!["Seul".to_string()], 0));
        let loose = content(&root.join("Vrac"));
        assert_eq!((loose.games.len(), loose.files.len()), (0, 2));
        assert_eq!(content(&root.join("absent")), Content::default());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn versions_side_by_side_are_one_game() {
        let root = tree(
            "versions",
            &["Builds/MonJeu-1.9/MonJeu.exe", "Builds/MonJeu-1.10-win64/MonJeu.exe", "Builds/MonJeu demo/MonJeu.exe", "Builds/Portal 2/portal2.exe", "Builds/snake-0.2.exe", "Builds/snake-0.3.exe"],
        );
        let games = library(&root.join("Builds"));
        let titles: Vec<(&str, usize, Option<&str>)> = games.iter().map(|g| (g.title.as_str(), g.builds.len(), g.version.as_deref())).collect();
        assert_eq!(titles, [("Mon Jeu", 3, Some("1.10-win64")), ("Portal 2", 1, None), ("snake", 2, Some("0.3"))]);
        assert!(games[0].id.ends_with("builds-monjeu"), "{}", games[0].id);
        assert!(games[0].install_dir.as_deref().unwrap().ends_with("MonJeu-1.10-win64"));
        assert_eq!(games[0].builds.iter().map(|b| b.label.as_str()).collect::<Vec<_>>(), ["1.10-win64", "1.9", "demo"]);
        assert!(games[2].install_dir.is_none());

        let id = games[0].id.clone();
        fs::remove_dir_all(root.join("Builds").join("MonJeu-1.10-win64")).unwrap();
        fs::remove_dir_all(root.join("Builds").join("MonJeu demo")).unwrap();
        let left = library(&root.join("Builds"));
        assert_eq!((left[0].id.as_str(), left[0].title.as_str(), left[0].version.as_deref()), (id.as_str(), "Mon Jeu", Some("1.9")));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn versions_inside_the_folder_of_a_game() {
        let root = tree(
            "dedans",
            &["Builds/MonJeu/1.0/MonJeu.exe", "Builds/MonJeu/1.1/MonJeu.exe", "Builds/Autre/win32/Autre.exe", "Builds/Autre/win64/Autre.exe", "Builds/Bin/win64/Bin.exe", "Builds/Dernier/1.0/Dernier.exe"],
        );
        let games = library(&root.join("Builds"));
        let of = |title: &str| games.iter().find(|g| g.title == title).unwrap();
        let mine = of("Mon Jeu");
        assert_eq!((mine.version.as_deref(), mine.builds.len()), (Some("1.1"), 2));
        assert!(mine.install_dir.as_deref().unwrap().ends_with("MonJeu"));
        assert!(exe(of("Autre")).to_string_lossy().contains("win64"));
        assert_eq!((of("Bin").version.as_deref(), of("Bin").builds.len()), (None, 1));
        assert_eq!(of("Dernier").version.as_deref(), Some("1.0"));

        let direct = library(&root.join("Builds").join("MonJeu"));
        assert_eq!(direct.len(), 1);
        assert_eq!((direct[0].title.as_str(), direct[0].version.as_deref(), direct[0].builds.len()), ("Mon Jeu", Some("1.1"), 2));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn choosing_a_version_moves_the_game_to_its_folder() {
        let root = tree("choix", &["Builds/MonJeu-1.0/MonJeu.exe", "Builds/MonJeu-1.0/MonJeuVR.exe", "Builds/MonJeu-1.1/MonJeu.exe", "Builds/Autre/Autre.exe"]);
        let builds = root.join("Builds");
        let mut game = library(&builds).into_iter().find(|g| g.title == "Mon Jeu").unwrap();
        let old = builds.join("MonJeu-1.0").join("MonJeuVR.exe");
        assert!(holds(&game, &old) && holds(&game, &builds.join("MonJeu-1.1").join("MonJeu.exe")));
        assert!(!holds(&game, &builds.join("Autre").join("Autre.exe")));
        select(&mut game, &old);
        assert_eq!(game.version.as_deref(), Some("1.0"));
        assert!(game.install_dir.as_deref().unwrap().ends_with("MonJeu-1.0"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn same_label_twice_shows_the_folder() {
        let mut game = Game::new(Platform::Other, "a", "Jeu", Launch::Exec { path: PathBuf::from("un"), args: Vec::new() });
        let build = |exe: &str| Build { label: "Jeu".into(), dir: None, exe: PathBuf::from(exe) };
        game.builds = vec![build("un")];
        add_builds(&mut game, vec![build("un"), build("deux")]);
        assert_eq!(game.builds.iter().map(|b| b.label.as_str()).collect::<Vec<_>>(), ["Jeu (un)", "Jeu (deux)"]);
        assert_eq!(game.version.as_deref(), Some("Jeu (un)"));
    }

    #[test]
    fn wide_or_known_folders_are_refused() {
        let root = tree("refus", &["Builds/a/a.exe", "Autres/b.exe"]);
        let (builds, others) = (root.join("Builds"), root.join("Autres"));
        assert_eq!(check(&builds, &[], &[]), Ok(builds.clone()));
        assert!(check(&builds, std::slice::from_ref(&builds), &[]).is_err());
        assert!(check(&builds, &[], std::slice::from_ref(&builds)).is_err());
        assert!(check(&builds.join("a"), std::slice::from_ref(&builds), &[]).is_err());
        assert!(check(&root, std::slice::from_ref(&builds), &[]).is_err());
        assert!(check(&others, std::slice::from_ref(&builds), &[]).is_ok());
        assert!(check(&root.join("absent"), &[], &[]).is_err());
        assert!(check(Path::new("relatif"), &[], &[]).is_err());
        assert!(check(&builds.join("..").join("Autres"), &[], &[]).is_err());
        if let Some(home) = dirs::home_dir() {
            assert!(check(&home, &[], &[]).is_err());
        }
        assert_eq!(clean(vec![builds.clone(), builds.clone(), PathBuf::from("relatif"), builds.join("..").join("x")]), [builds]);
        let _ = fs::remove_dir_all(&root);
    }
}
