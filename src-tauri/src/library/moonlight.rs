use super::files::{self, bad_id, program_files, valid_id};
use super::{Game, Launch, Platform};
use std::path::{Path, PathBuf};

pub(super) const KEY: &str = r"Software\Moonlight Game Streaming Project\Moonlight\hosts";
const NOT_GAMES: [&str; 3] = ["desktop", "steam big picture", "virtual desktop"];

#[derive(Debug, Default)]
struct App {
    host: String,
    id: String,
    name: String,
    hidden: bool,
}

pub(super) fn client() -> Option<PathBuf> {
    program_files().map(|d| d.join("Moonlight Game Streaming").join("Moonlight.exe")).into_iter().find(|p| p.is_file())
}

fn build(client: &Path, app: &App) -> Result<Game, &'static str> {
    if !valid_id(&app.host) || !valid_id(&app.id) || app.name.starts_with('-') || app.name.chars().any(char::is_control) {
        return Err(bad_id());
    }
    if NOT_GAMES.contains(&app.name.trim().to_lowercase().as_str()) {
        return Err(tr_str!("Bureau à distance, pas un jeu", "Remote desktop, not a game"));
    }
    let args = vec!["stream".into(), app.host.clone(), app.name.clone()];
    let mut game = Game::new(Platform::Moonlight, &format!("{}-{}", app.host, app.id), &app.name, Launch::Exec { path: client.to_path_buf(), args });
    game.via_launcher = true;
    Ok(game)
}

fn scan_in(client: &Path, apps: &[App]) -> Vec<Game> {
    files::collect(apps.iter().filter(|a| !a.hidden && !a.name.trim().is_empty()).map(|a| (a.name.clone(), build(client, a))))
}

#[cfg(windows)]
fn apps() -> Vec<App> {
    use super::reg;
    let Some(hosts) = reg::hkcu(KEY) else { return Vec::new() };
    let mut found = Vec::new();
    for (_, host) in reg::children(&hosts) {
        let Some(uuid) = reg::string(&host, "uuid") else { continue };
        let Ok(list) = host.open_subkey("apps") else { continue };
        for (_, app) in reg::children(&list) {
            let id = app.get_value::<u32, _>("id").map(|n| n.to_string()).ok().or_else(|| reg::string(&app, "id")).unwrap_or_default();
            let hidden = reg::string(&app, "hidden").is_some_and(|v| v == "true") || app.get_value::<u32, _>("hidden").is_ok_and(|v| v != 0);
            found.push(App { host: uuid.clone(), id, name: reg::string(&app, "name").unwrap_or_default(), hidden });
        }
    }
    found
}

#[cfg(not(windows))]
fn apps() -> Vec<App> {
    Vec::new()
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    Ok(client().map(|client| scan_in(&client, &apps())))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn streams_each_game_of_the_other_pc() {
        let app = |id: &str, name: &str, hidden: bool| App { host: "5CDF-01".into(), id: id.into(), name: name.into(), hidden };
        let list = [app("881448767", "Desktop", false), app("1093255277", "Hades II", false), app("7", "Caché", true), app("8", "--quit-after", false), app("9", "", false)];
        let games = scan_in(Path::new("Moonlight.exe"), &list);
        assert_eq!(games.len(), 1);
        assert_eq!((games[0].id.as_str(), games[0].title.as_str()), ("moonlight:5CDF-01-1093255277", "Hades II"));
        assert_eq!(games[0].launch_label, "Moonlight.exe stream 5CDF-01 Hades II");
        assert!(games[0].via_launcher && games[0].install_dir.is_none());
    }
}
