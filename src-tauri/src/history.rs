//! Historique des sessions de jeu et sessions en cours, dans le dossier de données de l'app.
//!
//! - `sessions.json` : sessions terminées, une par ligne, `{ gameId, start, secs, launcher }`
//!   (`start` en secondes Unix, `secs` en secondes de jeu, `launcher` = le temps de référence est
//!   celui de Steam ou GOG Galaxy : la session n'est jamais ajoutée à leur chiffre). Réécrit en
//!   entier à la fin de chaque session (tmp + rename).
//! - `session-en-cours.json` : sessions encore ouvertes, réécrit à chaque relevé qui les change,
//!   supprimé quand plus rien ne tourne. Sert à reprendre le suivi au redémarrage de Ludex.
//!
//! Taille gardée raisonnable : au-delà de `MAX_SESSIONS`, la moitié la plus ancienne est fusionnée
//! par jeu et par jour (le total par mois et les jours joués restent exacts), puis les plus
//! anciennes sont retirées si cela ne suffit pas. Une session pèse environ 80 octets.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

/// Nombre de sessions gardées : plusieurs années de jeu, quelques centaines de Ko.
const MAX_SESSIONS: usize = 5000;
const DAY: u64 = 86_400;
pub const LATEST: u64 = 4_102_444_800;
const MAX_SECS: u64 = 366 * DAY;

/// Session terminée.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PastSession {
    pub game_id: String,
    /// Premier relevé où le jeu tournait, en secondes Unix.
    pub start: u64,
    /// Durée de jeu mesurée, en secondes.
    pub secs: u64,
    /// Temps de référence compté par le launcher (Steam, GOG Galaxy) : jamais cumulé par Ludex.
    #[serde(default)]
    pub launcher: bool,
    /// Entrée qui regroupe plusieurs sessions d'un même jour (`compact`) : durée totale exacte,
    /// mais ni heure de début ni durée d'une session.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub merged: bool,
}

/// Session en cours, telle qu'enregistrée pour une reprise après redémarrage.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenSession {
    pub game_id: String,
    /// Dossiers surveillés, reconstruits depuis l'état au lancement (jamais venus du front).
    pub roots: Vec<String>,
    /// Faux pour Steam et GOG Galaxy : session suivie, jamais cumulée.
    pub record: bool,
    /// Premier relevé où le jeu tournait (secondes Unix).
    pub start: u64,
    /// Dernier relevé et son résultat.
    pub last_poll: u64,
    pub last_poll_seen: bool,
    /// Dernier relevé où le jeu tournait.
    pub last_seen: u64,
    /// Secondes de jeu mesurées, et secondes déjà ajoutées au cumul.
    pub played: u64,
    pub credited: u64,
    /// Processus lancé par Ludex (jeu d'émulateur), absent sinon et dans les fichiers d'avant.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pid: Option<u32>,
    /// Jeu ouvert hors de Ludex : reconnaissance plus stricte de ses processus (`session/outside.rs`).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub outside: bool,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct HistoryFile {
    version: u32,
    sessions: Vec<PastSession>,
}

/// Historique en mémoire, partagé entre le fil des sessions (qui écrit) et les commandes (qui lisent).
pub type SharedHistory = Arc<Mutex<Vec<PastSession>>>;

/// Écrit dans un fichier temporaire puis le renomme : jamais de fichier à moitié écrit.
fn write_atomic(path: &Path, text: &str) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| tr!("Dossier de données inaccessible : {e}", "Data folder unreachable: {e}"))?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, text).map_err(|e| tr!("Enregistrement impossible : {e}", "Couldn't save: {e}"))?;
    fs::rename(&tmp, path).map_err(|e| tr!("Enregistrement impossible : {e}", "Couldn't save: {e}"))
}

/// Une session par ligne : lisible et comparable à l'œil.
fn to_lines(sessions: &[PastSession]) -> String {
    let lines: Vec<String> = sessions.iter().filter_map(|s| serde_json::to_string(s).ok()).collect();
    format!("{{\"version\":1,\"sessions\":[\n{}\n]}}\n", lines.join(",\n"))
}

/// Garde l'historique sous `max` sessions : fusion par jeu et par jour (UTC) de la moitié la plus
/// ancienne, puis retrait des plus anciennes si besoin. Les sessions récentes restent intactes.
fn compact(sessions: &mut Vec<PastSession>, max: usize) {
    if sessions.len() <= max {
        return;
    }
    sessions.sort_by_key(|s| s.start);
    let old: Vec<PastSession> = sessions.drain(..sessions.len() / 2).collect();
    let mut merged: Vec<PastSession> = Vec::new();
    let mut index: HashMap<(String, u64, bool), usize> = HashMap::new();
    for s in old {
        let key = (s.game_id.clone(), s.start / DAY, s.launcher);
        match index.get(&key) {
            Some(&i) => {
                merged[i].secs = merged[i].secs.saturating_add(s.secs);
                merged[i].merged = true;
            }
            None => {
                index.insert(key, merged.len());
                merged.push(s);
            }
        }
    }
    merged.append(sessions);
    let excess = merged.len().saturating_sub(max);
    merged.drain(..excess);
    *sessions = merged;
}

/// Garde l'historique sous `MAX_SESSIONS` sessions (import de données).
pub fn compact_to_max(sessions: &mut Vec<PastSession>) {
    compact(sessions, MAX_SESSIONS);
}

/// Réécrit `sessions.json` du dossier de données (import de données ; appelé par le fil des
/// sessions ou sous le verrou de l'historique partagé, jamais en même temps qu'un `record`).
pub fn write_history(dir: &Path, sessions: &[PastSession]) -> Result<(), String> {
    write_atomic(&dir.join("sessions.json"), &to_lines(sessions))
}

/// Fichiers d'historique et de sessions en cours. Seul le fil des sessions écrit.
pub struct Journal {
    history_path: PathBuf,
    open_path: PathBuf,
    history: SharedHistory,
    /// Dernier contenu écrit dans `session-en-cours.json`, pour ne réécrire que les changements.
    open_written: Option<String>,
}

impl Journal {
    pub fn open(dir: &Path) -> Self {
        let history_path = dir.join("sessions.json");
        let mut sessions = crate::store::load_or_keep::<HistoryFile>(&history_path).sessions;
        sessions.retain(|s| s.start <= LATEST && s.secs <= MAX_SECS);
        Journal {
            history_path,
            open_path: dir.join("session-en-cours.json"),
            history: Arc::new(Mutex::new(sessions)),
            open_written: None,
        }
    }

    pub fn shared(&self) -> SharedHistory {
        self.history.clone()
    }

    /// Sessions restées ouvertes à la fermeture (ou au plantage) précédente de Ludex.
    pub fn load_open(&self) -> Vec<OpenSession> {
        fs::read_to_string(&self.open_path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default()
    }

    /// Enregistre les sessions en cours ; supprime le fichier quand il n'y en a plus.
    pub fn save_open(&mut self, open: &[OpenSession]) {
        let text = if open.is_empty() { String::new() } else { serde_json::to_string_pretty(open).unwrap_or_default() };
        if self.open_written.as_deref() == Some(text.as_str()) {
            return;
        }
        let result = if text.is_empty() {
            match fs::remove_file(&self.open_path) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(tr!("Suppression impossible : {e}", "Couldn't delete: {e}")),
                _ => Ok(()),
            }
        } else {
            write_atomic(&self.open_path, &text)
        };
        match result {
            Ok(()) => self.open_written = Some(text),
            Err(e) => log::error!("Session en cours non enregistrée : {e}"),
        }
    }

    /// Ajoute des sessions terminées. Une session déjà présente (même jeu, même début) n'est pas
    /// ajoutée deux fois : cas d'un arrêt entre l'écriture de l'historique et celle des sessions en cours.
    pub fn record(&self, finished: Vec<PastSession>) {
        if finished.is_empty() {
            return;
        }
        let Ok(mut sessions) = self.history.lock() else { return };
        let mut added = false;
        for s in finished {
            if !sessions.iter().any(|known| known.game_id == s.game_id && known.start == s.start) {
                sessions.push(s);
                added = true;
            }
        }
        if !added {
            return;
        }
        compact(&mut sessions, MAX_SESSIONS);
        if let Err(e) = write_atomic(&self.history_path, &to_lines(&sessions)) {
            log::error!("Historique non enregistré : {e}");
        }
    }
}

fn checked_secs(secs: u64, measured: u64) -> Result<u64, String> {
    if (60..=DAY.max(measured)).contains(&secs) {
        Ok(secs)
    } else {
        Err(tr!("Durée refusée : entre une minute et 24 heures.", "Duration refused: between one minute and 24 hours."))
    }
}

pub fn edit(sessions: &mut Vec<PastSession>, game_id: &str, start: u64, secs: Option<u64>, now: u64) -> Result<PastSession, String> {
    let at = sessions
        .iter()
        .position(|s| s.game_id == game_id && s.start == start)
        .ok_or_else(|| tr!("Cette session n'existe plus.", "This session no longer exists."))?;
    match secs {
        Some(secs) => {
            let before = sessions[at].clone();
            let secs = checked_secs(secs, before.secs)?;
            if secs > before.secs && start.saturating_add(secs) > now {
                return Err(tr!("Durée refusée : la session finirait dans le futur.", "Duration refused: the session would end in the future."));
            }
            sessions[at].secs = secs;
            Ok(before)
        }
        None => Ok(sessions.remove(at)),
    }
}

/// Sessions d'un jeu, la plus récente d'abord.
pub fn sessions_of(history: &SharedHistory, game_id: &str) -> Vec<PastSession> {
    let mut found: Vec<PastSession> = history
        .lock()
        .map(|all| all.iter().filter(|s| s.game_id == game_id).cloned().collect())
        .unwrap_or_default();
    found.sort_by_key(|s| std::cmp::Reverse(s.start));
    found
}

/// Dernière session de chaque jeu de l'historique, la plus récente d'abord.
pub fn last_sessions(sessions: &[PastSession]) -> Vec<PastSession> {
    let mut last: HashMap<&str, &PastSession> = HashMap::new();
    for s in sessions {
        let slot = last.entry(s.game_id.as_str()).or_insert(s);
        if s.start > slot.start {
            *slot = s;
        }
    }
    let mut found: Vec<PastSession> = last.into_values().cloned().collect();
    found.sort_by(|a, b| b.start.cmp(&a.start).then_with(|| a.game_id.cmp(&b.game_id)));
    found
}

const PACE_DAYS: u64 = 28;
const HABIT_SESSIONS: usize = 12;
const MIN_HABIT_SECS: u64 = 300;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Habit {
    pub sessions: usize,
    pub typical_secs: u64,
    pub recent_secs: u64,
    pub first_start: u64,
}

fn median(values: &mut [u64]) -> u64 {
    values.sort_unstable();
    let half = values.len() / 2;
    match values.len() {
        0 => 0,
        n if n % 2 == 1 => values[half],
        _ => (values[half - 1] + values[half]) / 2,
    }
}

pub fn habits(sessions: &[PastSession], now: u64) -> HashMap<String, Habit> {
    let mut by_game: HashMap<&str, Vec<&PastSession>> = HashMap::new();
    for s in crate::recap::unique(sessions) {
        if s.start <= now {
            by_game.entry(s.game_id.as_str()).or_default().push(s);
        }
    }
    by_game
        .into_iter()
        .map(|(id, mut list)| {
            list.sort_by_key(|s| std::cmp::Reverse(s.start));
            let mut lengths: Vec<u64> =
                list.iter().filter(|s| !s.merged && s.secs >= MIN_HABIT_SECS).take(HABIT_SESSIONS).map(|s| s.secs).collect();
            let since = now.saturating_sub(PACE_DAYS * DAY);
            let recent = list.iter().filter(|s| s.start >= since).fold(0u64, |sum, s| sum.saturating_add(s.secs));
            let habit = Habit {
                sessions: lengths.len(),
                typical_secs: median(&mut lengths),
                recent_secs: recent,
                first_start: list.last().map_or(0, |s| s.start),
            };
            (id.to_string(), habit)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_800_000_000;

    fn past(id: &str, start: u64, secs: u64) -> PastSession {
        PastSession { game_id: id.into(), start, secs, launcher: false, merged: false }
    }

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ludex-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn a_damaged_history_is_kept_aside_before_the_next_session() {
        let dir = temp_dir("history-damaged");
        fs::create_dir_all(&dir).unwrap();
        let cut = r#"{"version":1,"sessions":[{"gameId":"epic:Sugar","start":1000,"#;
        fs::write(dir.join("sessions.json"), cut).unwrap();
        let journal = Journal::open(&dir);
        assert!(journal.shared().lock().unwrap().is_empty());
        journal.record(vec![past("steam:730", 9000, 600)]);
        assert_eq!(Journal::open(&dir).shared().lock().unwrap().len(), 1);
        assert_eq!(fs::read_to_string(dir.join("sessions.illisible.json")).unwrap(), cut);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn records_reloads_and_ignores_duplicates() {
        let dir = temp_dir("history");
        let journal = Journal::open(&dir);
        journal.record(vec![past("epic:Sugar", 1000, 4800)]);
        journal.record(vec![past("epic:Sugar", 1000, 4800), PastSession { launcher: true, ..past("steam:730", 9000, 600) }]);

        let reloaded = Journal::open(&dir);
        let all = reloaded.shared().lock().unwrap().clone();
        assert_eq!(all.len(), 2);
        assert!(all[1].launcher);
        // Une session par ligne dans le fichier.
        let text = fs::read_to_string(dir.join("sessions.json")).unwrap();
        assert_eq!(text.lines().filter(|l| l.contains("gameId")).count(), 2);

        journal.record(vec![past("epic:Sugar", 50_000, 120)]);
        let sugar = sessions_of(&journal.shared(), "epic:Sugar");
        assert_eq!(sugar.iter().map(|s| s.start).collect::<Vec<_>>(), vec![50_000, 1000]);
        assert!(sessions_of(&journal.shared(), "steam:440").is_empty());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn open_sessions_are_saved_then_removed() {
        let dir = temp_dir("open");
        let mut journal = Journal::open(&dir);
        assert!(journal.load_open().is_empty());
        let open = OpenSession {
            game_id: "epic:Sugar".into(),
            roots: vec![r"d:\games\rocket league\".into()],
            record: true,
            start: 1000,
            last_poll: 1600,
            last_poll_seen: true,
            last_seen: 1600,
            played: 600,
            credited: 600,
            pid: None,
            outside: false,
        };
        journal.save_open(std::slice::from_ref(&open));
        assert_eq!(Journal::open(&dir).load_open(), vec![open]);
        journal.save_open(&[]);
        assert!(!dir.join("session-en-cours.json").exists());
        journal.save_open(&[]); // déjà absent : pas d'erreur
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn old_sessions_are_merged_by_day_then_dropped() {
        // 10 sessions de 10 min le même jour pour un jeu, puis 10 jours avec une session chacun.
        let mut sessions: Vec<PastSession> = (0..10).map(|i| past("epic:Sugar", i * 600, 600)).collect();
        sessions.extend((1..=10).map(|d| past("epic:Sugar", d * DAY, 60)));
        compact(&mut sessions, 15);
        // La moitié ancienne (les 10 du premier jour) devient une seule entrée de 100 min.
        assert_eq!(sessions.len(), 11);
        assert_eq!(sessions[0], PastSession { merged: true, ..past("epic:Sugar", 0, 6000) });
        assert!(!sessions[1].merged);
        assert_eq!(sessions.iter().map(|s| s.secs).sum::<u64>(), 6000 + 600);

        // Sans fusion possible (un jeu par jour), les plus anciennes sont retirées.
        let mut daily: Vec<PastSession> = (0..20).map(|d| past("epic:Sugar", d * DAY, 60)).collect();
        compact(&mut daily, 15);
        assert_eq!(daily.len(), 15);
        assert_eq!(daily[0].start, 5 * DAY);
    }

    #[test]
    fn impossible_sessions_are_left_out_when_the_history_is_read() {
        let dir = temp_dir("impossible");
        let good = past("steam:730", 1_700_000_000, 3600);
        let sessions = [good.clone(), past("steam:730", u64::MAX, 60), past("steam:730", i64::MAX as u64, 60), past("steam:730", 1_700_100_000, u64::MAX)];
        write_history(&dir, &sessions).unwrap();
        assert_eq!(*Journal::open(&dir).shared().lock().unwrap(), vec![good]);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn last_session_of_each_game_most_recent_first() {
        let sessions = vec![past("epic:Sugar", 1000, 60), past("steam:730", 5000, 60), past("epic:Sugar", 9000, 120), past("steam:440", 3000, 60)];
        let last = last_sessions(&sessions);
        assert_eq!(last, vec![past("epic:Sugar", 9000, 120), past("steam:730", 5000, 60), past("steam:440", 3000, 60)]);
    }

    #[test]
    fn launcher_sessions_are_not_merged_with_ludex_ones() {
        let mut sessions = vec![past("steam:730", 0, 60), PastSession { launcher: true, ..past("steam:730", 100, 60) }];
        sessions.extend((1..=4).map(|d| past("steam:730", d * DAY, 60)));
        compact(&mut sessions, 5);
        assert_eq!(sessions.iter().filter(|s| s.launcher).count(), 1);
    }

    #[test]
    fn a_session_is_corrected_or_removed_alone() {
        let mut all = vec![past("epic:Sugar", 1000, 40_000), past("epic:Sugar", 90_000, 600), past("riot:val", 1000, 700)];
        assert_eq!(edit(&mut all, "epic:Sugar", 1000, Some(3600), NOW).unwrap().secs, 40_000);
        assert_eq!(all[0].secs, 3600);
        assert_eq!(edit(&mut all, "epic:Sugar", 90_000, None, NOW).unwrap(), past("epic:Sugar", 90_000, 600));
        assert_eq!(all, vec![past("epic:Sugar", 1000, 3600), past("riot:val", 1000, 700)]);
        assert!(edit(&mut all, "epic:Sugar", 90_000, None, NOW).is_err());
        assert!(edit(&mut all, "steam:730", 1000, Some(600), NOW).is_err());
        assert_eq!(all.len(), 2);
    }

    #[test]
    fn impossible_lengths_are_refused() {
        let mut all = vec![past("epic:Sugar", 1000, 600), PastSession { merged: true, ..past("epic:Sugar", 90_000, 2 * DAY) }];
        for secs in [0, 59, DAY + 1, u64::MAX] {
            assert!(edit(&mut all, "epic:Sugar", 1000, Some(secs), NOW).is_err());
        }
        assert_eq!(all[0].secs, 600);
        assert!(edit(&mut all, "epic:Sugar", 90_000, Some(2 * DAY), NOW).is_ok());
    }

    #[test]
    fn a_correction_never_ends_in_the_future() {
        let mut all = vec![past("epic:Sugar", NOW - 600, 300), past("epic:Sugar", NOW + DAY, 7200)];
        assert!(edit(&mut all, "epic:Sugar", NOW - 600, Some(DAY), NOW).is_err());
        assert_eq!(all[0].secs, 300);
        assert!(edit(&mut all, "epic:Sugar", NOW - 600, Some(600), NOW).is_ok());
        assert!(edit(&mut all, "epic:Sugar", NOW + DAY, Some(3600), NOW).is_ok());
    }

    #[test]
    fn habits_ignore_aborted_and_merged_sessions() {
        let now = 100 * DAY;
        let sessions = vec![
            past("steam:1", now - 60 * DAY, 7200),
            past("steam:1", now - 3 * DAY, 2400),
            past("steam:1", now - 2 * DAY, 60),
            past("steam:1", now - DAY, 3000),
            past("steam:1", now - DAY, 3000),
            PastSession { merged: true, ..past("steam:1", now - 70 * DAY, 30_000) },
            past("steam:1", now + DAY, 9000),
        ];
        let found = habits(&sessions, now);
        assert_eq!(found["steam:1"], Habit { sessions: 3, typical_secs: 3000, recent_secs: 5460, first_start: now - 70 * DAY });
    }

    #[test]
    fn habits_follow_the_latest_sessions() {
        let now = 400 * DAY;
        let mut sessions: Vec<PastSession> = (0..20).map(|d| past("epic:Sugar", now - (100 + d) * DAY, 14_400)).collect();
        sessions.extend((1..=12).map(|d| past("epic:Sugar", now - d * DAY, if d % 2 == 0 { 1800 } else { 2400 })));
        let habit = &habits(&sessions, now)["epic:Sugar"];
        assert_eq!((habit.sessions, habit.typical_secs, habit.recent_secs), (12, 2100, 25_200));
        assert!(habits(&[], now).is_empty());
    }
}
