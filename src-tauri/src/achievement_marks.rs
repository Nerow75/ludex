use crate::achievement_guides::{api_name_ok, MAX_TODO};
use crate::achievement_lists::{self as lists, Item};
use crate::library::manual::clean_text;
use crate::library::{Achievement, AchievementStore, Achievements, Game, SteamStats};
use crate::store::UserData;
use crate::{blocking, collections, lock, AppState};
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::time::SystemTime;
use tauri::{AppHandle, Emitter, Manager};

pub const GOAL_PREFIX: &str = "ludex:";
pub const MAX_NOTE: usize = 500;
pub const MAX_GOAL: usize = 120;
pub const MAX_GOALS: usize = 200;

fn now() -> u64 {
    SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Mark {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub done_at: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub missable: bool,
}

pub type Marks = BTreeMap<String, Mark>;

impl Mark {
    fn cleaned(mut self) -> Option<Mark> {
        self.note = self.note.and_then(|n| clean_text(&n, MAX_NOTE));
        (self != Mark::default()).then_some(self)
    }

    fn merge(&mut self, other: Mark) {
        self.done_at = self.done_at.or(other.done_at);
        self.missable |= other.missable;
        if self.note.is_none() {
            self.note = other.note;
        }
    }
}

pub fn clean_marks(marks: Marks) -> Marks {
    marks.into_iter().filter(|(k, _)| api_name_ok(k)).filter_map(|(k, m)| Some((k, m.cleaned()?))).take(MAX_TODO).collect()
}

pub fn merge_marks(mine: &mut Marks, theirs: Marks) {
    for (key, mark) in theirs {
        mine.entry(key).or_default().merge(mark);
    }
    *mine = clean_marks(std::mem::take(mine));
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Goal {
    pub key: String,
    pub name: String,
}

impl Goal {
    pub fn new(raw: &str) -> Option<Goal> {
        let name = clean_text(raw, MAX_GOAL)?;
        let hash = name.to_lowercase().bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3));
        Some(Goal { key: format!("{GOAL_PREFIX}{hash:016x}"), name })
    }

    fn view(&self, done: bool) -> Achievement {
        Achievement {
            store: AchievementStore::Manual,
            api_name: self.key.clone(),
            name: self.name.clone(),
            description: None,
            icon: None,
            icon_gray: None,
            hidden: false,
            unlocked: done,
            unlocked_at: None,
            global_percent: None,
        }
    }
}

pub fn clean_goals(goals: &[Goal]) -> Vec<Goal> {
    let mut seen = HashSet::new();
    goals.iter().filter_map(|g| Goal::new(&g.name)).filter(|g| seen.insert(g.key.clone())).take(MAX_GOALS).collect()
}

fn lenient<'de, D: Deserializer<'de>, T: serde::de::DeserializeOwned>(d: D) -> Result<BTreeMap<String, T>, D::Error> {
    let raw = BTreeMap::<String, serde_json::Value>::deserialize(d)?;
    Ok(raw.into_iter().filter_map(|(k, v)| Some((k, serde_json::from_value(v).ok()?))).collect())
}

pub fn read_marks<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, Marks>, D::Error> {
    let raw = lenient::<D, BTreeMap<String, serde_json::Value>>(d)?;
    Ok(raw
        .into_iter()
        .map(|(id, marks)| (id, clean_marks(marks.into_iter().filter_map(|(k, v)| Some((k, serde_json::from_value(v).ok()?))).collect())))
        .filter(|(_, marks)| !marks.is_empty())
        .collect())
}

pub fn read_goals<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, Vec<Goal>>, D::Error> {
    Ok(lenient::<D, Vec<Goal>>(d)?.into_iter().map(|(id, goals)| (id, clean_goals(&goals))).filter(|(_, goals)| !goals.is_empty()).collect())
}

fn is_done(marks: Option<&Marks>, key: &str) -> bool {
    marks.and_then(|m| m.get(key)).is_some_and(|m| m.done_at.is_some())
}

pub fn build(appid: u32, items: &[Item], goals: &[Goal], marks: Option<&Marks>) -> Vec<Achievement> {
    goals
        .iter()
        .map(|g| g.view(is_done(marks, &g.key)))
        .chain(items.iter().map(|i| i.view(appid, is_done(marks, &i.key), false)))
        .collect()
}

pub fn summary(list: Vec<Achievement>) -> Option<Achievements> {
    let unlocked = list.iter().filter(|a| a.unlocked).count() as u32;
    (unlocked > 0).then(|| Achievements { store: AchievementStore::Manual, unlocked, total: list.len() as u32, manual: list, ..Default::default() })
}

fn by_hand(game: &Game) -> bool {
    game.achievements.as_ref().is_none_or(|a| a.store == AchievementStore::Manual)
}

pub fn in_showcase(game: &Game) -> bool {
    game.achievements.as_ref().is_some_and(|a| a.store != AchievementStore::Manual || a.manual.iter().any(|a| !a.api_name.starts_with(GOAL_PREFIX)))
}

fn compose(data: &UserData, game: &Game, items: &[Item]) -> Vec<Achievement> {
    let goals = data.achievement_goals.get(&game.id).map_or(&[][..], Vec::as_slice);
    build(lists::source_of(game).unwrap_or(0), items, goals, data.achievement_marks.get(&game.id))
}

fn known_items(game: &Game) -> Vec<Item> {
    lists::source_of(game).map(lists::known).unwrap_or_default()
}

pub fn apply(games: &mut [Game], data: &UserData) {
    for game in games.iter_mut().filter(|g| by_hand(g)) {
        let marked = data.achievement_marks.get(&game.id).is_some_and(|m| m.values().any(|m| m.done_at.is_some()));
        game.achievements = if marked { summary(compose(data, game, &known_items(game))) } else { None };
    }
}

pub fn list_of(state: &AppState, game: &Game) -> Result<Vec<Achievement>, String> {
    if by_hand(game) {
        return Ok(compose(&*lock(&state.data)?, game, &known_items(game)));
    }
    let steam = SteamStats::locate();
    Ok(crate::showcase::details_of(game, steam.as_ref(), &*lock(&state.global)?).unwrap_or_default())
}

pub fn read_list(app: &AppHandle, state: &AppState, game: &Game) -> Result<Vec<Achievement>, String> {
    let fetched = lists::source_of(game).map_or(Ok(Vec::new()), lists::read);
    let list = list_of(state, game)?;
    if list.is_empty() {
        fetched?;
    }
    publish(app, state, &game.id)?;
    Ok(list)
}

fn publish(app: &AppHandle, state: &AppState, id: &str) -> Result<(), String> {
    let game = crate::find_game(state, id)?;
    if !by_hand(&game) {
        return Ok(());
    }
    let mut fresh = [game];
    apply(&mut fresh, &*lock(&state.data)?);
    let [Game { achievements, .. }] = fresh;
    let changed = match lock(&state.games)?.iter_mut().find(|g| g.id == id) {
        Some(g) if by_hand(g) && g.achievements != achievements => {
            g.achievements = achievements.clone();
            true
        }
        _ => false,
    };
    if changed {
        let _ = app.emit(crate::gog_achievements::EVENT, serde_json::json!({ "id": id, "achievements": achievements }));
    }
    Ok(())
}

fn not_listed() -> String {
    tr!("Ce succès n'est pas dans la liste de ce jeu.", "This achievement isn't in this game's list.")
}

fn check_listed(state: &AppState, game: &Game, achievement: &str) -> Result<(), String> {
    let listed = api_name_ok(achievement) && list_of(state, game)?.iter().any(|a| a.api_name == achievement);
    if listed { Ok(()) } else { Err(not_listed()) }
}

fn change(app: &AppHandle, id: &str, achievement: &str, edit: impl FnOnce(&Game, &mut Mark) -> Result<(), String>) -> Result<Marks, String> {
    let state = app.state::<AppState>();
    let game = crate::find_game(&state, id)?;
    check_listed(&state, &game, achievement)?;
    let marks = lock(&state.data)?.change(&state.data_path, |data| {
        let mut marks = data.achievement_marks.get(&game.id).cloned().unwrap_or_default();
        edit(&game, marks.entry(achievement.to_string()).or_default())?;
        let marks = clean_marks(marks);
        data.set_achievement_marks(&game.id, marks.clone());
        Ok(marks)
    })?;
    publish(app, &state, id)?;
    Ok(marks)
}

#[tauri::command]
pub async fn achievement_marks(app: AppHandle, id: String) -> Result<Marks, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let game = crate::find_game(&state, &id)?;
        Ok(lock(&state.data)?.achievement_marks.get(&game.id).cloned().unwrap_or_default())
    })
    .await
}

#[tauri::command]
pub async fn set_achievement_done(app: AppHandle, id: String, achievement: String, value: bool) -> Result<Marks, String> {
    blocking(move || {
        change(&app, &id, &achievement, |game, mark| {
            if !by_hand(game) {
                return Err(tr!("La boutique de ce jeu tient déjà le compte de ses succès.", "This game's store already keeps track of its achievements."));
            }
            mark.done_at = value.then(|| mark.done_at.unwrap_or_else(now));
            Ok(())
        })
    })
    .await
}

#[tauri::command]
pub async fn set_achievement_note(app: AppHandle, id: String, achievement: String, note: String) -> Result<Marks, String> {
    blocking(move || {
        collections::check_input(&note)?;
        change(&app, &id, &achievement, |_, mark| {
            mark.note = clean_text(&note, MAX_NOTE);
            Ok(())
        })
    })
    .await
}

#[tauri::command]
pub async fn set_achievement_missable(app: AppHandle, id: String, achievement: String, value: bool) -> Result<Marks, String> {
    blocking(move || {
        change(&app, &id, &achievement, |_, mark| {
            mark.missable = value;
            Ok(())
        })
    })
    .await
}

pub fn revealed(state: &AppState, game: &Game, achievement: &str) -> Result<Achievement, String> {
    let current = list_of(state, game)?.into_iter().find(|a| a.api_name == achievement).ok_or_else(not_listed)?;
    if !current.hidden || current.unlocked {
        return Ok(current);
    }
    let from_steam = || {
        let appid = lists::source_of(game)?;
        let find = |items: Vec<Item>| items.into_iter().find(|i| i.key == achievement);
        let item = find(lists::known(appid)).or_else(|| lists::read(appid).ok().and_then(find))?;
        Some(item.view(appid, false, true))
    };
    let open = match current.store {
        AchievementStore::Gog => crate::gog_achievements::revealed(game, achievement),
        AchievementStore::Epic => crate::epic_achievements::revealed(game, achievement),
        AchievementStore::Steam => {
            let local = SteamStats::locate().and_then(|s| s.revealed(&game.platform_id, achievement));
            match local {
                Some(a) if a.description.is_some() => Some(a),
                local => from_steam().or(local),
            }
        }
        AchievementStore::Manual => from_steam(),
    };
    let open = open.ok_or_else(|| tr!("Détails de ce succès introuvables.", "This achievement's details weren't found."))?;
    Ok(Achievement { store: current.store, global_percent: current.global_percent.or(open.global_percent), ..open })
}

#[tauri::command]
pub async fn reveal_achievement(app: AppHandle, id: String, achievement: String) -> Result<Achievement, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let game = crate::find_game(&state, &id)?;
        if !api_name_ok(&achievement) {
            return Err(not_listed());
        }
        revealed(&state, &game, &achievement)
    })
    .await
}

fn change_goals(app: &AppHandle, id: &str, edit: impl FnOnce(&mut Vec<Goal>) -> Result<Option<String>, String>) -> Result<Vec<Achievement>, String> {
    let state = app.state::<AppState>();
    let game = crate::find_game(&state, id)?;
    if !by_hand(&game) {
        return Err(tr!("La boutique de ce jeu tient déjà le compte de ses succès.", "This game's store already keeps track of its achievements."));
    }
    lock(&state.data)?.change(&state.data_path, |data| {
        let mut goals = data.achievement_goals.get(&game.id).cloned().unwrap_or_default();
        let gone = edit(&mut goals)?;
        data.set_achievement_goals(&game.id, goals);
        if let Some(key) = gone {
            let mut marks = data.achievement_marks.get(&game.id).cloned().unwrap_or_default();
            marks.remove(&key);
            data.set_achievement_marks(&game.id, marks);
        }
        Ok(())
    })?;
    publish(app, &state, id)?;
    let mut list = list_of(&state, &game)?;
    crate::showcase::sort_for_display(&mut list);
    Ok(list)
}

#[tauri::command]
pub async fn add_achievement_goal(app: AppHandle, id: String, name: String) -> Result<Vec<Achievement>, String> {
    blocking(move || {
        collections::check_input(&name)?;
        let goal = Goal::new(&name).ok_or_else(|| tr!("Écris d'abord ton objectif.", "Write your goal first."))?;
        change_goals(&app, &id, |goals| {
            if goals.iter().any(|g| g.key == goal.key) {
                return Err(tr!("Cet objectif existe déjà.", "This goal already exists."));
            }
            if goals.len() >= MAX_GOALS {
                return Err(tr!("Pas plus de {MAX_GOALS} objectifs par jeu.", "No more than {MAX_GOALS} goals per game."));
            }
            goals.push(goal);
            Ok(None)
        })
    })
    .await
}

#[tauri::command]
pub async fn remove_achievement_goal(app: AppHandle, id: String, goal: String) -> Result<Vec<Achievement>, String> {
    blocking(move || {
        change_goals(&app, &id, |goals| {
            if !goals.iter().any(|g| g.key == goal) {
                return Err(not_listed());
            }
            goals.retain(|g| g.key != goal);
            Ok(Some(goal))
        })
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{Launch, Platform};

    fn mark(done: Option<u64>, note: Option<&str>, missable: bool) -> Mark {
        Mark { done_at: done, note: note.map(str::to_string), missable }
    }

    fn game(platform: Platform, id: &str) -> Game {
        Game::new(platform, id, "Hades", Launch::Uri(String::new()))
    }

    #[test]
    fn nettoie_les_marques_et_retire_les_vides() {
        let marks = Marks::from([
            ("A".into(), mark(Some(5), Some("  garder \u{200b} une  clé "), false)),
            ("VIDE".into(), mark(None, Some("   "), false)),
            ("".into(), mark(Some(1), None, false)),
        ]);
        let clean = clean_marks(marks);
        assert_eq!(clean.len(), 1);
        assert_eq!(clean["A"].note.as_deref(), Some("garder une clé"));
    }

    #[test]
    fn la_fusion_garde_mes_notes_et_reunit_les_cases() {
        let mut mine = Marks::from([("A".into(), mark(None, Some("ma note"), false))]);
        merge_marks(&mut mine, Marks::from([("A".into(), mark(Some(9), Some("autre"), true)), ("B".into(), mark(Some(3), None, false))]));
        assert_eq!(mine["A"], mark(Some(9), Some("ma note"), true));
        assert_eq!(mine["B"].done_at, Some(3));
    }

    #[test]
    fn un_objectif_garde_la_meme_cle_et_les_doublons_partent() {
        let a = Goal::new(" Finir  sans mourir ").unwrap();
        assert_eq!(a.name, "Finir sans mourir");
        assert!(a.key.starts_with(GOAL_PREFIX) && api_name_ok(&a.key));
        assert_eq!(Goal::new("finir sans MOURIR").unwrap().key, a.key);
        assert!(Goal::new("  ").is_none());
        let forged = Goal { key: "autre".into(), name: a.name.clone() };
        assert_eq!(clean_goals(&[a.clone(), forged]), vec![a], "la clé est toujours recalculée");
    }

    #[test]
    fn compte_les_objectifs_et_la_liste_empruntee() {
        let item = Item { key: "BOSS".into(), name: "Boss".into(), description: None, icon: None, icon_gray: None, hidden: false, percent: Some(12.0) };
        let goal = Goal::new("Tout explorer").unwrap();
        let marks = Marks::from([("BOSS".into(), mark(Some(1), None, false))]);
        let list = build(7, &[item], std::slice::from_ref(&goal), Some(&marks));
        assert_eq!(list.iter().map(|a| a.unlocked).collect::<Vec<_>>(), [false, true]);
        let s = summary(list).unwrap();
        assert_eq!((s.store, s.unlocked, s.total, s.last_unlocked), (AchievementStore::Manual, 1, 2, None));
        assert!(s.unlock_times.is_empty(), "une case cochée ne date pas un déblocage dans le récap");
        assert_eq!(summary(build(7, &[], &[goal], None)), None, "rien de fait : pas de progression affichée");
    }

    #[test]
    fn la_boutique_garde_la_main_sur_ses_succes() {
        let mut steam = game(Platform::Steam, "1145360");
        steam.achievements = Some(Achievements { unlocked: 3, total: 49, ..Default::default() });
        let mut epic = game(Platform::Epic, "hades");
        epic.steam_appid = Some(1145360);
        let goal = Goal::new("Tout finir").unwrap();
        let mut data = UserData::default();
        for id in [&steam.id, &epic.id] {
            data.set_achievement_goals(id, vec![goal.clone()]);
            data.set_achievement_marks(id, Marks::from([(goal.key.clone(), mark(Some(1), None, false))]));
        }
        let mut games = [steam, epic];
        apply(&mut games, &data);
        assert_eq!(games[0].achievements.as_ref().map(|a| (a.store, a.unlocked)), Some((AchievementStore::Steam, 3)));
        assert_eq!(games[1].achievements.as_ref().map(|a| (a.store, a.unlocked)), Some((AchievementStore::Manual, 1)));
        assert_eq!(games.each_ref().map(in_showcase), [true, false], "des objectifs perso seuls ne font pas un jeu à 100 %");
        data.set_achievement_marks(&games[1].id.clone(), Marks::new());
        apply(&mut games, &data);
        assert_eq!(games[1].achievements, None);
    }

    #[test]
    fn relit_les_preferences_en_ignorant_ce_qui_est_abime() {
        let raw = r#"{"achievementMarks":{"epic:a":{"A":{"doneAt":4},"B":12},"epic:b":"?"},"achievementGoals":{"epic:a":[{"key":"x","name":"Finir"}],"epic:b":[]}}"#;
        let data: UserData = serde_json::from_str(raw).unwrap();
        assert_eq!(data.achievement_marks.len(), 1);
        assert_eq!(data.achievement_marks["epic:a"].len(), 1);
        assert_eq!(data.achievement_goals["epic:a"][0].key, Goal::new("Finir").unwrap().key);
        assert!(!data.achievement_goals.contains_key("epic:b"));
    }
}
