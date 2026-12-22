use super::files::{self, Program, bad_id, existing_dir, programs, valid_id};
use super::{Game, Launch, Platform};

const CLIENT: &str = "Gameforge Client";

fn is_game(program: &Program) -> bool {
    program.uninstaller.to_ascii_lowercase().contains("gfclient") && program.key.starts_with('{') && program.key.ends_with('}')
}

fn title(name: &str, region: Option<&str>) -> String {
    let words = name.split_whitespace().filter(|w| region.is_none_or(|r| w.trim_matches(['(', ')', '[', ']']) != r));
    words.collect::<Vec<_>>().join(" ")
}

fn build(program: &Program) -> Result<Game, &'static str> {
    let key = program.key.trim_matches(['{', '}']);
    let (id, region) = key.split_once('.').map_or((key, None), |(id, region)| (id, Some(region)));
    if !valid_id(id) || region.is_some_and(|r| !valid_id(r)) {
        return Err(bad_id());
    }
    let uri = match region {
        Some(region) => format!("gfclient://view?game={id}&region={region}"),
        None => format!("gfclient://view?game={id}"),
    };
    let title = title(&program.name, region);
    if title.is_empty() {
        return Err(tr_str!("Jeu sans nom", "Game without a name"));
    }
    let mut game = Game::new(Platform::Gameforge, key, &title, Launch::Uri(uri));
    game.install_dir = existing_dir(&program.dir).map(|d| d.to_string_lossy().into_owned());
    Ok(game)
}

fn scan_in(programs: &[Program]) -> Option<Vec<Game>> {
    let games: Vec<&Program> = programs.iter().filter(|p| is_game(p)).collect();
    if games.is_empty() && !programs.iter().any(|p| p.name.eq_ignore_ascii_case(CLIENT)) {
        return None;
    }
    Some(files::collect(games.into_iter().map(|p| (p.name.clone(), build(p)))))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    Ok(scan_in(&programs()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_the_game_page_of_the_client() {
        let program = |key: &str, name: &str, uninstaller: &str| Program { key: key.into(), name: name.into(), uninstaller: uninstaller.into(), ..Program::default() };
        let programs = [
            program("{d3b2a0c1}_is1", "Gameforge Client", r"C:\GameforgeClient\unins000.exe"),
            program("{dd4e22d6-00d1.fr-FR}", "Metin2 fr-FR", r#""C:\GameforgeClient\gfclient.exe" uninstall"#),
            program("{a&region=x}", "Piège", "gfclient.exe"),
            program("{autre}", "Autre", "msiexec.exe"),
        ];
        let games = scan_in(&programs).unwrap();
        assert_eq!(games.len(), 1);
        assert_eq!((games[0].id.as_str(), games[0].title.as_str()), ("gameforge:dd4e22d6-00d1.fr-FR", "Metin2"));
        assert_eq!(games[0].launch_label, "gfclient://view?game=dd4e22d6-00d1&region=fr-FR");
        assert_eq!(scan_in(&programs[..1]).unwrap().len(), 0);
        assert!(scan_in(&programs[3..]).is_none());
    }
}
