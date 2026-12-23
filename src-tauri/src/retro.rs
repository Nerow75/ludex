use crate::history::PastSession;
use crate::library::Game;
use crate::recap::{self, GameStat, Period, Recap, Zone, local_day, pieces, to_date, unique};
use crate::steam_owned::SteamOwned;
use crate::story::{self, Rare};
use crate::{AppState, blocking, lock, unlock_times};
use chrono::Datelike;
use serde::Serialize;
use std::collections::{BTreeSet, HashMap, HashSet};
use tauri::{AppHandle, Manager};

const COVERS: &str = "https://cdn.cloudflare.steamstatic.com/steam/apps";

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Month {
    pub secs: u64,
    pub days: usize,
    pub achievements: usize,
    pub top: Option<GameStat>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Perfect {
    pub game_id: String,
    pub completed_at: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gone {
    pub game_id: String,
    pub title: String,
    pub cover_url: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Retro {
    pub recap: Recap,
    pub counted_from: Option<String>,
    pub months: Vec<Month>,
    pub hour_secs: [u64; 24],
    pub played_days: usize,
    pub perfect: Vec<Perfect>,
    pub rarest: Option<Rare>,
    pub gone: Vec<Gone>,
    pub left_out: bool,
}

fn seconds(utc: u64) -> i64 {
    i64::try_from(utc).unwrap_or(i64::MAX / 2)
}

pub fn compute(sessions: &[PastSession], games: &[Game], skipped: &HashSet<String>, now: u64, back: u32, zone: &impl Zone) -> Retro {
    let counted: Vec<PastSession> = sessions.iter().filter(|s| !skipped.contains(&s.game_id)).cloned().collect();
    let shown: Vec<Game> = games.iter().filter(|g| !skipped.contains(&g.id)).cloned().collect();
    let unlocks = unlock_times(&shown);
    let mut recap = recap::compute_all(&counted, &unlocks, now, Period::Year, back, zone);
    let (first, last) = recap::span(Period::Year, now, back, zone);
    let inside = |utc: u64| (first..=last).contains(&local_day(seconds(utc), zone));

    recap.history_sessions = sessions.len();
    recap.history_since = unique(sessions).iter().map(|s| s.start).min();
    let since = recap.history_since.map(|s| local_day(seconds(s), zone));
    let counted_from = since.filter(|&day| day <= last).map(|day| to_date(day.max(first)).to_string());

    let mut months = vec![Month::default(); 12];
    let mut hour_secs = [0u64; 24];
    let mut days: BTreeSet<i64> = BTreeSet::new();
    let mut per_month: Vec<HashMap<&str, (u64, usize)>> = vec![HashMap::new(); 12];
    for s in unique(&counted) {
        let mut touched: BTreeSet<usize> = BTreeSet::new();
        pieces(s, zone, |day, hour, secs| {
            if !(first..=last).contains(&day) {
                return;
            }
            let m = to_date(day).month0() as usize;
            months[m].secs += secs;
            per_month[m].entry(&s.game_id).or_default().0 += secs;
            touched.insert(m);
            if let Some(slot) = hour.and_then(|h| usize::try_from(h).ok()).and_then(|h| hour_secs.get_mut(h)) {
                *slot += secs;
            }
            days.insert(day);
        });
        for m in touched {
            per_month[m].entry(&s.game_id).or_default().1 += 1;
        }
    }
    for &day in &days {
        months[to_date(day).month0() as usize].days += 1;
    }
    for (month, played) in months.iter_mut().zip(per_month) {
        month.top = played
            .into_iter()
            .max_by(|(a, x), (b, y)| x.cmp(y).then_with(|| b.cmp(a)))
            .map(|(id, (secs, sessions))| GameStat { game_id: id.to_string(), secs, sessions });
    }
    for &at in unlocks.iter().flat_map(|(_, times)| times).filter(|&&at| inside(at)) {
        months[to_date(local_day(seconds(at), zone)).month0() as usize].achievements += 1;
    }

    let mut perfect: Vec<Perfect> = shown
        .iter()
        .filter_map(|g| {
            let a = g.achievements.as_ref().filter(|a| a.total > 0 && a.unlocked >= a.total)?;
            let completed_at = a.unlock_times.iter().copied().max().or(a.last_unlocked).filter(|&at| inside(at))?;
            Some(Perfect { game_id: g.id.clone(), completed_at })
        })
        .collect();
    perfect.sort_by(|a, b| b.completed_at.cmp(&a.completed_at).then_with(|| a.game_id.cmp(&b.game_id)));

    let left_out = sessions.iter().any(|s| skipped.contains(&s.game_id) && inside(s.start));
    Retro { recap, counted_from, months, hour_secs, played_days: days.len(), perfect, rarest: None, gone: Vec::new(), left_out }
}

fn missing_appids(retro: &Retro, games: &[Game]) -> Vec<u32> {
    let known: HashSet<&str> = games.iter().map(|g| g.id.as_str()).collect();
    retro.recap.top.iter().filter(|g| !known.contains(g.game_id.as_str())).filter_map(|g| g.game_id.strip_prefix("steam:")?.parse().ok()).collect()
}

#[tauri::command]
pub async fn retro(app: AppHandle, back: Option<u32>) -> Result<Retro, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        let back = back.unwrap_or(0);
        let games = lock(&state.games)?.clone();
        let mut skipped: HashSet<String> = lock(&state.data)?.hidden.iter().cloned().collect();
        skipped.extend(games.iter().filter(|g| g.hidden || g.is_tool).map(|g| g.id.clone()));
        let mut retro = compute(&state.tracker.sessions(), &games, &skipped, now, back, &recap::LocalZone);
        let shown: Vec<Game> = games.iter().filter(|g| !skipped.contains(&g.id)).cloned().collect();
        retro.rarest = story::rarest_among(&state, &shown, recap::span(Period::Year, now, back, &recap::LocalZone))?;
        let missing = missing_appids(&retro, &games);
        if !missing.is_empty() {
            let mut names = app.state::<SteamOwned>().names(&missing);
            retro.gone = missing
                .iter()
                .filter_map(|id| Some(Gone { game_id: format!("steam:{id}"), title: names.remove(id)?, cover_url: format!("{COVERS}/{id}/library_600x900_2x.jpg") }))
                .collect();
        }
        Ok(retro)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{Achievements, Launch, Platform};
    use chrono::NaiveDate;

    struct Paris;
    impl Zone for Paris {
        fn offset(&self, _: i64) -> i64 {
            3_600
        }
    }

    fn at(y: i32, m: u32, d: u32, h: u32) -> u64 {
        (NaiveDate::from_ymd_opt(y, m, d).unwrap().and_hms_opt(h, 0, 0).unwrap().and_utc().timestamp() - 3_600) as u64
    }

    fn past(id: &str, start: u64, hours: u64) -> PastSession {
        PastSession { game_id: id.into(), start, secs: hours * 3_600, launcher: false, merged: false }
    }

    fn game(id: u32, unlocked: u32, total: u32, times: &[u64]) -> Game {
        let mut g = Game::new(Platform::Steam, &id.to_string(), &format!("Jeu {id}"), Launch::Uri(String::new()));
        g.achievements = Some(Achievements { unlocked, total, unlock_times: times.to_vec(), ..Default::default() });
        g
    }

    fn now() -> u64 {
        at(2026, 12, 23, 10)
    }

    fn none() -> HashSet<String> {
        HashSet::new()
    }

    #[test]
    fn mois_heures_et_jours_de_l_annee() {
        let sessions = [
            past("steam:1", at(2026, 1, 31, 23), 2),
            past("steam:2", at(2026, 2, 10, 20), 3),
            past("steam:1", at(2026, 2, 11, 20), 1),
            past("steam:1", at(2025, 12, 31, 22), 4),
        ];
        let r = compute(&sessions, &[], &none(), now(), 0, &Paris);
        assert_eq!((r.months[0].secs, r.months[0].days), (3 * 3_600, 2));
        assert_eq!((r.months[1].secs, r.months[1].days), (5 * 3_600, 3));
        assert_eq!(r.months[1].top, Some(GameStat { game_id: "steam:2".into(), secs: 3 * 3_600, sessions: 1 }));
        assert_eq!(r.months[2], Month::default());
        assert_eq!((r.hour_secs[0], r.hour_secs[1], r.hour_secs[20], r.hour_secs[23]), (2 * 3_600, 3_600, 2 * 3_600, 3_600));
        assert_eq!(r.played_days, 5);
        assert_eq!(r.recap.total_secs, 8 * 3_600);
        assert_eq!(r.counted_from.as_deref(), Some("2026-01-01"));
        let before = compute(&sessions, &[], &none(), now(), 1, &Paris);
        assert_eq!((before.recap.total_secs, before.counted_from.as_deref()), (2 * 3_600, Some("2025-12-31")));
        assert_eq!(compute(&sessions, &[], &none(), now(), 2, &Paris).counted_from, None);
    }

    #[test]
    fn debut_du_comptage_en_cours_d_annee() {
        let r = compute(&[past("steam:1", at(2026, 11, 18, 21), 2)], &[], &none(), now(), 0, &Paris);
        assert_eq!(r.counted_from.as_deref(), Some("2026-11-18"));
        assert_eq!(compute(&[], &[], &none(), now(), 0, &Paris).counted_from, None);
    }

    #[test]
    fn tous_les_jeux_sont_gardes_dans_le_classement() {
        let sessions: Vec<_> = (1..=9u32).map(|i| past(&format!("steam:{i}"), at(2026, 5, i, 20), u64::from(i))).collect();
        let r = compute(&sessions, &[], &none(), now(), 0, &Paris);
        assert_eq!((r.recap.top.len(), r.recap.top[0].game_id.as_str()), (9, "steam:9"));
        assert_eq!(missing_appids(&r, &[game(9, 0, 0, &[])]), [8, 7, 6, 5, 4, 3, 2, 1]);
    }

    #[test]
    fn jeux_masques_absents_partout() {
        let sessions = [past("steam:1", at(2026, 3, 1, 20), 2), past("steam:2", at(2026, 4, 1, 20), 5)];
        let games = [game(1, 1, 5, &[at(2026, 3, 1, 21)]), game(2, 2, 2, &[at(2026, 4, 1, 21), at(2026, 4, 1, 22)])];
        let r = compute(&sessions, &games, &HashSet::from(["steam:2".to_string()]), now(), 0, &Paris);
        assert_eq!((r.recap.total_secs, r.recap.games, r.recap.achievements), (2 * 3_600, 1, 1));
        assert!(r.left_out && r.perfect.is_empty() && r.months[3] == Month::default());
        assert!(!compute(&sessions, &games, &none(), now(), 0, &Paris).left_out);
    }

    #[test]
    fn succes_par_mois_et_jeux_termines_dans_l_annee() {
        let games = [
            game(1, 2, 2, &[at(2025, 12, 1, 10), at(2026, 6, 3, 10)]),
            game(2, 2, 2, &[at(2025, 11, 1, 10), at(2025, 12, 1, 10)]),
            game(3, 1, 4, &[at(2026, 6, 9, 10)]),
            game(4, 1, 1, &[at(2026, 8, 9, 10)]),
        ];
        let r = compute(&[], &games, &none(), now(), 0, &Paris);
        assert_eq!((r.months[5].achievements, r.months[7].achievements, r.recap.achievements), (2, 1, 3));
        assert_eq!(r.perfect.iter().map(|p| p.game_id.as_str()).collect::<Vec<_>>(), ["steam:4", "steam:1"]);
    }
}
