use super::client::{self, Client, Failure, Guide, GuideReason, GuideText, Queue, Subject};
use super::{State, reason_text};
use crate::achievement_guides::appid_of;
use crate::achievement_marks::{GOAL_PREFIX, list_of};
use crate::art::{compact, without_edition};
use crate::library::{Achievement, Game};
use crate::library::manual::clean_text;
use crate::{AppState, blocking, find_game, i18n, lock};
use tauri::{AppHandle, Manager};

const MAX_KEY: usize = 160;
const MAX_INPUT: usize = 16 * 1024;

pub(super) fn subject(game: &Game, achievement: Option<&Achievement>) -> Option<Subject> {
    let whole = compact(&game.title);
    let short = without_edition(&whole);
    let title_key: String = if short.is_empty() { &whole } else { short }.chars().take(MAX_KEY).collect();
    let title = clean_text(&game.title, 120)?;
    (!title_key.is_empty()).then(|| Subject {
        steam: appid_of(game).and_then(|a| i32::try_from(a).ok()),
        title_key,
        game: title,
        achievement: achievement.map(|a| a.api_name.clone()),
        achievement_name: achievement.and_then(|a| clean_text(&a.name, 120)),
    })
}

pub(super) fn nameless() -> String {
    tr!("Ce jeu n'a pas de titre utilisable en ligne.", "This game has no usable title online.")
}

pub(super) fn lang() -> String {
    i18n::current().locale().chars().take(2).collect::<String>().to_lowercase()
}

fn text_of(title: String, body: String) -> Result<GuideText, String> {
    if title.len() > MAX_INPUT || body.len() > MAX_INPUT {
        return Err(Failure::Refused("guide_body".into()).message());
    }
    Ok(GuideText { title, body, lang: lang() })
}

fn known(guide: &str) -> Result<(), String> {
    client::valid_id(guide).then_some(()).ok_or_else(|| Failure::Refused("guide_not_found".into()).message())
}

fn with<T: Send + 'static>(app: AppHandle, guide: String, act: impl FnOnce(&Client, &client::Key, &str) -> Result<T, Failure> + Send + 'static) -> impl Future<Output = Result<T, String>> {
    blocking(move || {
        known(&guide)?;
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        Ok(act(client, &key, &guide)?)
    })
}

#[tauri::command]
pub async fn hub_game_guides(app: AppHandle, id: String) -> Result<Vec<Guide>, String> {
    blocking(move || {
        let game = find_game(&app.state::<AppState>(), &id)?;
        let state = app.state::<State>();
        let key = lock(&state.key)?.clone();
        Ok(state.client()?.game_guides(key.as_ref(), &subject(&game, None).ok_or_else(nameless)?)?)
    })
    .await
}

#[tauri::command]
pub async fn hub_my_guides(app: AppHandle) -> Result<Vec<Guide>, String> {
    blocking(move || {
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        Ok(client.my_guides(&key)?)
    })
    .await
}

#[tauri::command]
pub async fn hub_write_guide(app: AppHandle, id: String, achievement: Option<String>, title: String, body: String) -> Result<Guide, String> {
    blocking(move || {
        let apps = app.state::<AppState>();
        let game = find_game(&apps, &id)?;
        let listed = match achievement.filter(|a| !a.starts_with(GOAL_PREFIX)) {
            Some(wanted) => list_of(&apps, &game)?.into_iter().find(|a| a.api_name == wanted),
            None => None,
        };
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        Ok(client.write_guide(&key, &subject(&game, listed.as_ref()).ok_or_else(nameless)?, &text_of(title, body)?)?)
    })
    .await
}

#[tauri::command]
pub async fn hub_edit_guide(app: AppHandle, guide: String, title: String, body: String) -> Result<Guide, String> {
    let text = text_of(title, body)?;
    with(app, guide, move |client, key, guide| client.edit_guide(key, guide, &text)).await
}

#[tauri::command]
pub async fn hub_delete_guide(app: AppHandle, guide: String) -> Result<(), String> {
    with(app, guide, |client, key, guide| client.delete_guide(key, guide)).await
}

#[tauri::command]
pub async fn hub_vote_guide(app: AppHandle, guide: String, useful: bool) -> Result<Guide, String> {
    with(app, guide, move |client, key, guide| client.vote_guide(key, guide, useful)).await
}

#[tauri::command]
pub async fn hub_report_guide(app: AppHandle, guide: String, reason: GuideReason, detail: Option<String>) -> Result<(), String> {
    with(app, guide, move |client, key, guide| client.report_guide(key, guide, reason, reason_text(detail).as_deref())).await
}

#[tauri::command]
pub async fn hub_moderate_guide(app: AppHandle, guide: String, remove: bool, reason: Option<String>) -> Result<Queue, String> {
    with(app, guide, move |client, key, guide| {
        client.moderate_guide(key, guide, remove, reason_text(reason).as_deref())?;
        client.queue(key)
    })
    .await
}
