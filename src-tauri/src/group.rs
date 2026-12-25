use crate::collections::Status;
use crate::library::Game;
use crate::store::UserData;
use serde::Deserialize;

pub const MAX_CHANGES: usize = 20_000;

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Edit {
    Favorite { value: bool },
    Hidden { value: bool },
    Status { value: Option<Status> },
    Collection { collection: String, value: bool },
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct Change {
    pub id: String,
    pub edit: Edit,
}

pub fn apply(data: &mut UserData, games: &[Game], changes: &[Change]) -> Result<(), String> {
    if changes.len() > MAX_CHANGES {
        return Err(tr!("Trop de jeux à la fois.", "Too many games at once."));
    }
    let known: std::collections::HashMap<&str, &Game> = games.iter().map(|g| (g.id.as_str(), g)).collect();
    for Change { id, edit } in changes {
        let game = known.get(id.as_str()).copied();
        match edit {
            Edit::Collection { collection, value: false } => data.set_in_collection(collection, id, false)?,
            Edit::Collection { collection, value: true } => data.set_in_collection(collection, &found(game)?.id, true)?,
            Edit::Favorite { value } => data.set_favorite(&found(game)?.id, *value),
            Edit::Hidden { value } => data.set_hidden(found(game)?, *value),
            Edit::Status { value } => data.set_status(&found(game)?.id, *value),
        }
    }
    Ok(())
}

fn found(game: Option<&Game>) -> Result<&Game, String> {
    game.ok_or_else(crate::not_in_library)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{Launch, Platform};

    fn games(ids: &[&str]) -> Vec<Game> {
        ids.iter().map(|id| Game::new(Platform::Steam, id, "Jeu", Launch::Uri(String::new()))).collect()
    }

    fn change(id: &str, edit: Edit) -> Change {
        Change { id: id.to_string(), edit }
    }

    #[test]
    fn every_game_takes_its_own_value() {
        let games = games(&["1", "2"]);
        let mut data = UserData::default();
        let id = data.create_collection("Soirées", 1).unwrap();
        let changes = [
            change(&games[0].id, Edit::Favorite { value: true }),
            change(&games[0].id, Edit::Status { value: Some(Status::Done) }),
            change(&games[1].id, Edit::Status { value: Some(Status::Todo) }),
            change(&games[1].id, Edit::Hidden { value: true }),
            change(&games[1].id, Edit::Collection { collection: id.clone(), value: true }),
        ];
        apply(&mut data, &games, &changes).unwrap();
        assert!(data.favorites.contains(&games[0].id) && !data.favorites.contains(&games[1].id));
        assert_eq!(data.status.get(&games[0].id), Some(&Status::Done));
        assert_eq!(data.status.get(&games[1].id), Some(&Status::Todo));
        assert!(data.hidden.contains(&games[1].id));
        assert_eq!(data.collections[0].games, [games[1].id.clone()]);
    }

    #[test]
    fn an_unknown_game_refuses_the_whole_group() {
        let games = games(&["1"]);
        let file = std::env::temp_dir().join(format!("ludex-group-{}.json", std::process::id()));
        let mut data = UserData::default();
        let changes = [change(&games[0].id, Edit::Favorite { value: true }), change("steam:absent", Edit::Favorite { value: true })];
        assert!(data.change(&file, |d| apply(d, &games, &changes)).is_err());
        assert!(data.favorites.is_empty());
        assert!(!file.exists());
    }

    #[test]
    fn a_game_gone_from_the_library_still_leaves_a_collection() {
        let games = games(&["1"]);
        let mut data = UserData::default();
        let id = data.create_collection("Soirées", 1).unwrap();
        data.set_in_collection(&id, "steam:absent", true).unwrap();
        apply(&mut data, &games, &[change("steam:absent", Edit::Collection { collection: id, value: false })]).unwrap();
        assert!(data.collections[0].games.is_empty());
    }

    #[test]
    fn the_interface_sends_only_ids_and_closed_values() {
        let read = |text: &str| serde_json::from_str::<Change>(text);
        assert_eq!(read(r#"{"id":"steam:1","edit":{"kind":"status","value":"done"}}"#).unwrap(), change("steam:1", Edit::Status { value: Some(Status::Done) }));
        assert_eq!(read(r#"{"id":"steam:1","edit":{"kind":"status","value":null}}"#).unwrap(), change("steam:1", Edit::Status { value: None }));
        assert!(read(r#"{"id":"steam:1","edit":{"kind":"status","value":"path"}}"#).is_err());
        assert!(read(r#"{"id":"steam:1","edit":{"kind":"launch","value":"x"}}"#).is_err());
    }

    #[test]
    fn a_group_too_large_is_refused() {
        let changes = vec![change("steam:1", Edit::Favorite { value: true }); MAX_CHANGES + 1];
        assert!(apply(&mut UserData::default(), &games(&["1"]), &changes).is_err());
    }
}
