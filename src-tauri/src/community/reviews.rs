use super::client::{self, Client, Failure, GameReviews, Key, MemberReviews, PlayerReview, Queue, ReviewDecision, ReviewReason, ReviewText, Subject, Visibility};
use super::guides::{lang, nameless, subject};
use super::{State, reason_text};
use crate::collections::Status;
use crate::library::Game;
use crate::{AppState, blocking, find_game, lock};
use tauri::{AppHandle, Manager};

pub(super) fn text_of(game: &Game, audience: Visibility, share_time: bool) -> Option<ReviewText> {
    let review = game.review.as_ref()?;
    Some(ReviewText {
        audience,
        overall: review.global()?,
        scores: review.scores.clone(),
        body: review.text.clone(),
        spoiler: review.spoiler.clone(),
        lang: lang(),
        minutes: game.playtime_minutes.filter(|_| share_time),
        finished: game.status == Some(Status::Done),
    })
}

fn same_game(a: (Option<i32>, &str), b: &Subject) -> bool {
    match (a.0, b.steam) {
        (Some(one), Some(other)) => one == other,
        _ => a.1 == b.title_key,
    }
}

pub(super) fn place(reviews: &mut [PlayerReview], games: &[Game]) {
    if reviews.is_empty() {
        return;
    }
    let known: Vec<(Subject, &Game)> = games.iter().filter(|g| !g.is_tool && !g.hidden).filter_map(|g| Some((subject(g, None)?, g))).collect();
    for r in reviews {
        let same = || known.iter().filter(|(s, _)| same_game((r.steam, &r.title_key), s));
        r.game_id = same().find(|(s, _)| s.steam.is_some() && s.steam == r.steam).or_else(|| same().next()).map(|(_, g)| g.id.clone());
    }
}

fn placed(app: &AppHandle, mut reviews: Vec<PlayerReview>) -> Result<Vec<PlayerReview>, String> {
    let games = lock(&app.state::<AppState>().games)?.clone();
    place(&mut reviews, &games);
    Ok(reviews)
}

fn with<T: Send + 'static>(app: AppHandle, review: String, act: impl FnOnce(&Client, &Key, &str) -> Result<T, Failure> + Send + 'static) -> impl Future<Output = Result<T, String>> {
    blocking(move || {
        if !client::valid_id(&review) {
            return Err(Failure::Refused("review_not_found".into()).message());
        }
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        Ok(act(client, &key, &review)?)
    })
}

#[tauri::command]
pub async fn hub_game_reviews(app: AppHandle, id: String) -> Result<GameReviews, String> {
    blocking(move || {
        let game = find_game(&app.state::<AppState>(), &id)?;
        let state = app.state::<State>();
        let key = lock(&state.key)?.clone();
        Ok(state.client()?.game_reviews(key.as_ref(), &subject(&game, None).ok_or_else(nameless)?)?)
    })
    .await
}

#[tauri::command]
pub async fn hub_friend_reviews(app: AppHandle) -> Result<Vec<PlayerReview>, String> {
    blocking(move || {
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        placed(&app, client.friend_reviews(&key)?)
    })
    .await
}

#[tauri::command]
pub async fn hub_member_reviews(app: AppHandle, member: Option<String>) -> Result<MemberReviews, String> {
    blocking(move || {
        if let Some(id) = &member {
            super::known(id)?;
        }
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        let mut found = client.member_reviews(&key, member.as_deref())?;
        found.reviews = placed(&app, found.reviews)?;
        Ok(found)
    })
    .await
}

#[tauri::command]
pub async fn hub_my_review(app: AppHandle, id: String) -> Result<Option<PlayerReview>, String> {
    blocking(move || {
        let game = find_game(&app.state::<AppState>(), &id)?;
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        let about = subject(&game, None).ok_or_else(nameless)?;
        let mine = client.member_reviews(&key, None)?.reviews;
        Ok(mine.into_iter().filter(|r| same_game((r.steam, &r.title_key), &about)).max_by_key(|r| r.steam == about.steam))
    })
    .await
}

#[tauri::command]
pub async fn hub_publish_review(app: AppHandle, id: String, audience: Visibility) -> Result<PlayerReview, String> {
    blocking(move || {
        let game = find_game(&app.state::<AppState>(), &id)?;
        let state = app.state::<State>();
        let (client, key) = state.session()?;
        let share_time = lock(&state.snapshot)?.as_ref().is_some_and(|s| s.me.share_time);
        let text = text_of(&game, audience, share_time).ok_or_else(|| tr!("Donne d'abord une note à ce jeu.", "Rate this game first."))?;
        Ok(client.save_review(&key, &subject(&game, None).ok_or_else(nameless)?, &text)?)
    })
    .await
}

#[tauri::command]
pub async fn hub_withdraw_review(app: AppHandle, review: String) -> Result<(), String> {
    with(app, review, |client, key, review| client.delete_review(key, review)).await
}

#[tauri::command]
pub async fn hub_vote_review(app: AppHandle, review: String, useful: bool) -> Result<PlayerReview, String> {
    with(app, review, move |client, key, review| client.vote_review(key, review, useful)).await
}

#[tauri::command]
pub async fn hub_report_review(app: AppHandle, review: String, reason: ReviewReason, detail: Option<String>) -> Result<(), String> {
    with(app, review, move |client, key, review| client.report_review(key, review, reason, reason_text(detail).as_deref())).await
}

#[tauri::command]
pub async fn hub_moderate_review(app: AppHandle, review: String, decision: ReviewDecision, reason: Option<String>) -> Result<Queue, String> {
    with(app, review, move |client, key, review| {
        client.moderate_review(key, review, decision, reason_text(reason).as_deref())?;
        client.queue(key)
    })
    .await
}
