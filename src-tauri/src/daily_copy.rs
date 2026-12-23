//! Copie automatique des données perso de Ludex : une par jour, les 7 dernières gardées.
//!
//! Même archive que l'export (`transfer.rs`), donc relue et vérifiée par le même code :
//! `<données>/exports/auto-AAAA-MM-JJ.zip`, date locale. Faite peu après le démarrage, puis vérifiée
//! toutes les heures : Ludex reste souvent ouvert plusieurs jours dans la zone de notification.
//! Un profil vide n'est jamais copié : des préférences perdues ne doivent pas chasser les bonnes copies.
//!
//! Restauration : le front n'envoie qu'un jour (`AAAA-MM-JJ`), cherché parmi les copies présentes.
//! L'archive passe ensuite par l'import en attente (aperçu, puis fusion ou remplacement).

use crate::history::PastSession;
use crate::player_card::{self, Saved};
use crate::store::UserData;
use crate::transfer::{self, ImportPreview};
use crate::{AppState, blocking, lock, notify, wait_scan};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Manager};

const PREFIX: &str = "auto-";
const SUFFIX: &str = ".zip";
const KEEP: usize = 7;
/// Laisse le démarrage se faire avant de lire et d'écrire les jaquettes perso.
const FIRST: Duration = Duration::from_secs(20);
const TICK: Duration = Duration::from_secs(3600);

fn valid_day(day: &str) -> bool {
    day.len() == 10 && chrono::NaiveDate::parse_from_str(day, "%Y-%m-%d").is_ok_and(|d| d.to_string() == day)
}

fn file_of(dir: &Path, day: &str) -> PathBuf {
    dir.join(format!("{PREFIX}{day}{SUFFIX}"))
}

/// Jours des copies présentes, la plus récente d'abord. Tout autre fichier est ignoré.
fn days(dir: &Path) -> Vec<String> {
    let mut list: Vec<String> = fs::read_dir(dir)
        .map(|it| {
            it.filter_map(Result::ok)
                .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
                .filter_map(|e| Some(e.file_name().to_str()?.strip_prefix(PREFIX)?.strip_suffix(SUFFIX)?.to_string()))
                .filter(|day| valid_day(day))
                .collect()
        })
        .unwrap_or_default();
    list.sort_by(|a, b| b.cmp(a));
    list
}

/// Retire les copies au-delà des `KEEP` plus récentes, jamais celle de `today` (horloge reculée).
fn rotate(dir: &Path, today: &str) {
    for day in days(dir).iter().skip(KEEP).filter(|d| *d != today) {
        if let Err(e) = fs::remove_file(file_of(dir, day)) {
            log::warn!("Ancienne copie automatique non supprimée : {e}");
        }
    }
}

/// Écrit la copie de `today`, puis retire les plus anciennes. Faux : rien à copier.
fn copy(dir: &Path, today: &str, data: &UserData, sessions: &[PastSession], friends: &Saved, images_root: &Path, version: &str) -> Result<bool, String> {
    if !data.has_content() && sessions.is_empty() && friends.is_empty() {
        return Ok(false);
    }
    fs::create_dir_all(dir).map_err(|e| tr!("Écriture impossible : {e}", "Couldn't write the file: {e}"))?;
    transfer::write_file(&file_of(dir, today), data, sessions, friends, images_root, version)?;
    rotate(dir, today);
    Ok(true)
}

fn run(app: &AppHandle) -> Result<(), String> {
    let Some(state) = app.try_state::<AppState>() else { return Ok(()) };
    let dir = transfer::copies_dir(&state.data_dir);
    let today = notify::today();
    if file_of(&dir, &today).exists() {
        return Ok(());
    }
    let (data, sessions, friends, root) = {
        // Ni pendant un import ni pendant un scan : préférences et historique du même moment.
        let _scanning = wait_scan(&state);
        let data = lock(&state.data)?.clone();
        let root = lock(&state.images)?.root().to_path_buf();
        (data, state.tracker.sessions(), app.state::<player_card::State>().saved()?, root)
    };
    copy(&dir, &today, &data, &sessions, &friends, &root, &app.package_info().version.to_string()).map(|_| ())
}

/// Copie du jour en arrière-plan. Un échec va au journal et la copie est retentée une heure après.
pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(FIRST);
        loop {
            if let Err(e) = run(&app) {
                log::warn!("Copie automatique des données impossible : {e}");
            }
            std::thread::sleep(TICK);
        }
    });
}

/// Jours des copies automatiques (`AAAA-MM-JJ`), la plus récente d'abord.
#[tauri::command]
pub async fn data_copies(app: AppHandle) -> Result<Vec<String>, String> {
    blocking(move || Ok(days(&transfer::copies_dir(&app.state::<AppState>().data_dir)))).await
}

/// Lit et vérifie la copie d'un jour, puis la met en attente de confirmation comme un import.
#[tauri::command]
pub async fn open_data_copy(app: AppHandle, day: String) -> Result<ImportPreview, String> {
    blocking(move || {
        let state = app.state::<AppState>();
        let dir = transfer::copies_dir(&state.data_dir);
        let day = days(&dir).into_iter().find(|d| *d == day).ok_or_else(|| tr!("Cette copie n'existe plus.", "This copy no longer exists."))?;
        transfer::open_pending(&state, &file_of(&dir, &day))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ludex-test-daily-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn with_favorite() -> UserData {
        let mut data = UserData::default();
        data.set_favorite("steam:730", true);
        data
    }

    #[test]
    fn keeps_the_last_seven_days() {
        let root = temp_dir("rotate");
        let dir = root.join("exports");
        for d in 1..=9 {
            assert!(copy(&dir, &format!("2026-12-{d:02}"), &with_favorite(), &[], &Saved::default(), &root, "0.3.0").unwrap());
        }
        let left = days(&dir);
        assert_eq!(left.len(), KEEP);
        assert_eq!(left.first().unwrap(), "2026-12-09");
        assert_eq!(left.last().unwrap(), "2026-12-03");
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn a_copy_reads_back_like_an_export() {
        let root = temp_dir("read");
        copy(&root, "2026-12-21", &with_favorite(), &[], &Saved::default(), &root, "0.3.0").unwrap();
        let (_, preview) = transfer::open_archive(&file_of(&root, "2026-12-21")).unwrap();
        let preview = serde_json::to_value(preview).unwrap();
        assert_eq!(preview["file"], "auto-2026-12-21.zip");
        assert_eq!(preview["ludexVersion"], "0.3.0");
        assert_eq!(preview["summary"]["favorites"], 1);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn an_empty_profile_never_replaces_a_copy() {
        let root = temp_dir("empty");
        copy(&root, "2026-12-20", &with_favorite(), &[], &Saved::default(), &root, "0.3.0").unwrap();
        // Préférences perdues, seule l'explication de la zone de notification a été revue.
        let mut lost = UserData::default();
        lost.settings.tray_hint_shown = true;
        assert!(!copy(&root, "2026-12-21", &lost, &[], &Saved::default(), &root, "0.3.0").unwrap());
        assert_eq!(days(&root), ["2026-12-20"]);
        // L'historique seul mérite une copie.
        let session = PastSession { game_id: "steam:730".into(), start: 1, secs: 60, launcher: false, merged: false };
        assert!(copy(&root, "2026-12-21", &lost, &[session], &Saved::default(), &root, "0.3.0").unwrap());
        let friend: Saved = serde_json::from_value(serde_json::json!({ "name": "Ana" })).unwrap();
        assert!(copy(&root, "2026-12-22", &lost, &[], &friend, &root, "0.3.0").unwrap());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn other_files_are_neither_listed_nor_removed() {
        let root = temp_dir("others");
        let others = ["avant-import-2026-12-01_10-00-00.zip", "auto-2026-13-01.zip", "auto-2026-1-1.zip", "auto-notes.zip", "auto-2026-12-01.zip.tmp"];
        for name in others {
            fs::write(root.join(name), b"x").unwrap();
        }
        fs::create_dir(root.join("auto-2026-12-02.zip")).unwrap();
        assert!(days(&root).is_empty());
        for d in 10..=20 {
            copy(&root, &format!("2026-12-{d}"), &with_favorite(), &[], &Saved::default(), &root, "0.3.0").unwrap();
        }
        assert!(others.iter().all(|name| root.join(name).exists()));
        assert!(days(&root.join("absent")).is_empty());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn a_clock_set_back_keeps_the_copy_of_the_day() {
        let root = temp_dir("clock");
        for d in 1..=7 {
            copy(&root, &format!("2030-01-{d:02}"), &with_favorite(), &[], &Saved::default(), &root, "0.3.0").unwrap();
        }
        copy(&root, "2026-12-21", &with_favorite(), &[], &Saved::default(), &root, "0.3.0").unwrap();
        assert!(days(&root).contains(&"2026-12-21".to_string()));
        let _ = fs::remove_dir_all(root);
    }
}
