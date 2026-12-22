use super::files::{self, local_data, roaming, valid_id};
use super::{Game, Launch, Platform, lnk, program_data};
use std::path::{Path, PathBuf};

const CLIENTS: [&str; 2] = ["geforcenow.exe", "geforcenowstreamer.exe"];

pub(super) fn root_dir() -> PathBuf {
    local_data().join("NVIDIA Corporation").join("GeForceNOW")
}

pub(super) fn shortcut_dirs() -> Vec<PathBuf> {
    let games = |base: &Path| files::start_menu(base).join("NVIDIA Corporation").join("Games");
    let desktop = std::env::var_os("USERPROFILE").map(|home| PathBuf::from(home).join("Desktop"));
    [games(&roaming()), games(&program_data())].into_iter().chain(desktop).collect()
}

fn title(stem: &str) -> String {
    match stem.strip_suffix("GeForce NOW").map(str::trim_end) {
        Some(rest) => rest.rsplit_once(' ').map_or(rest, |(name, _)| name).trim().to_string(),
        None => stem.trim().to_string(),
    }
}

fn route(args: &str) -> Option<(String, String)> {
    let (_, query) = args.split_once("--url-route=")?;
    let query = query.trim_start_matches(['"', '\'', '#', '?']).split(['"', '\'', ' ']).next()?;
    let value = |name: &str| query.split('&').find_map(|pair| pair.strip_prefix(name)?.strip_prefix('=')).filter(|v| valid_id(v));
    let id = value("cmsId").filter(|id| id.bytes().all(|b| b.is_ascii_digit()))?;
    let mut route = format!("--url-route=#?cmsId={id}&launchSource=External");
    for name in ["shortName", "parentGameId"] {
        if let Some(value) = value(name) {
            route.push_str(&format!("&{name}={value}"));
        }
    }
    Some((id.to_string(), route))
}

fn from_shortcut(stem: &str, shortcut: &lnk::Shortcut) -> Option<Result<Game, &'static str>> {
    let client = PathBuf::from(files::native(&shortcut.target.to_string_lossy()));
    let name = client.file_name()?.to_str()?.to_ascii_lowercase();
    if !CLIENTS.contains(&name.as_str()) {
        return None;
    }
    let (id, route) = route(&shortcut.args)?;
    if !client.is_file() {
        return Some(Err(tr_str!("GeForce NOW introuvable", "GeForce NOW not found")));
    }
    let mut game = Game::new(Platform::Geforcenow, &id, &title(stem), Launch::Exec { path: client, args: vec![route] });
    game.via_launcher = true;
    Some(Ok(game))
}

fn scan_in(root: &Path, dirs: &[PathBuf]) -> Option<Vec<Game>> {
    let found: Vec<_> = dirs
        .iter()
        .flat_map(|dir| files::shortcuts(dir))
        .filter_map(|path| {
            let stem = path.file_stem()?.to_string_lossy().into_owned();
            let game = from_shortcut(&stem, &lnk::read(&path)?)?;
            Some((title(&stem), game))
        })
        .collect();
    if found.is_empty() && !root.is_dir() {
        return None;
    }
    let mut seen = std::collections::HashSet::new();
    let once = found.into_iter().filter(|(_, game)| game.as_ref().map_or(true, |g| seen.insert(g.id.clone())));
    Some(files::collect(once.collect::<Vec<_>>()))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    Ok(scan_in(&root_dir(), &shortcut_dirs()))
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    #[test]
    fn keeps_the_game_of_a_streaming_shortcut() {
        let root = temp("geforce-now");
        let client = root.join("CEF").join("GeForceNOW.exe");
        write(&client, "");
        let shortcut = |target: &Path, args: &str| lnk::Shortcut { target: target.to_path_buf(), args: args.into() };
        let args = r##"--url-route="#?cmsId=100885011&launchSource=External&shortName=cyberpunk_2077_gog&parentGameId=a1b2-c3""##;
        let game = from_shortcut("Cyberpunk 2077 on GeForce NOW", &shortcut(&client, args)).unwrap().unwrap();
        assert_eq!((game.id.as_str(), game.title.as_str()), ("geforcenow:100885011", "Cyberpunk 2077"));
        assert_eq!(game.launch_label, "GeForceNOW.exe --url-route=#?cmsId=100885011&launchSource=External&shortName=cyberpunk_2077_gog&parentGameId=a1b2-c3");
        assert_eq!(game.install_dir, None);
        assert!(from_shortcut("Autre", &shortcut(&root.join("calc.exe"), args)).is_none());
        assert!(from_shortcut("GeForce NOW", &shortcut(&client, "")).is_none());
        assert!(from_shortcut("Perdu", &shortcut(&root.join("GeForceNOW.exe"), args)).unwrap().is_err());
        assert!(scan_in(&root.join("absent"), std::slice::from_ref(&root)).is_none());
        assert_eq!(scan_in(&root, &[]).unwrap().len(), 0);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn rebuilds_the_route_from_known_fields_only() {
        assert_eq!(route("--url-route=#?cmsId=12&evil=1&shortName=a/b").unwrap().1, "--url-route=#?cmsId=12&launchSource=External");
        assert_eq!(route("--url-route=#?cmsId=abc"), None);
        assert_eq!(route("--other"), None);
        assert_eq!(title("Fortnite sur GeForce NOW"), "Fortnite");
        assert_eq!(title("Control bei GeForce NOW"), "Control");
        assert_eq!(title("Hades"), "Hades");
    }
}
