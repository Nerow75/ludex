//! « Quoi de neuf » : notes de la version installée, montrées une fois après une mise à jour. Le
//! texte est celui de `docs/releases/<x.y.z>.md`, embarqué à la compilation : rien à télécharger,
//! et les notes sont toujours celles de l'exécutable qui tourne. Un fichier absent arrête la
//! compilation. La dernière version vue est `settings.whatsNewSeen` de `user-data.json`.

use crate::store::Settings;
use crate::welcome::Welcome;
use crate::{AppState, lock, settings};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager};

const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Markdown en deux parties, `## Français` puis `## English` (découpé par `releaseNotes.ts`).
const NOTES: &str = include_str!(concat!(
    "../../docs/releases/",
    env!("CARGO_PKG_VERSION_MAJOR"),
    ".",
    env!("CARGO_PKG_VERSION_MINOR"),
    ".",
    env!("CARGO_PKG_VERSION_PATCH"),
    ".md"
));

pub struct WhatsNew {
    /// Les notes restent à montrer.
    due: AtomicBool,
}

impl WhatsNew {
    /// À appeler au démarrage, juste après `Welcome::detect`, qui sait si l'utilisateur est nouveau.
    pub fn detect(state: &AppState, welcome: &Welcome) -> Self {
        let Ok(mut data) = state.data.lock() else { return WhatsNew { due: AtomicBool::new(false) } };
        let new_user = welcome.pending();
        let due = is_due(data.settings.whats_new_seen.as_deref(), VERSION, new_user);
        // Première installation : rien n'est « nouveau », seules les versions suivantes le seront.
        if new_user && !welcome.forced() && mark_seen(&mut data.settings, VERSION)
            && let Err(e) = data.save(&state.data_path)
        {
            log::error!("Version vue non enregistrée : {e}");
        }
        WhatsNew { due: AtomicBool::new(due) }
    }
}

/// `x.y.z` d'une version, sans son suffixe : les bêtas d'un même numéro partagent leurs notes.
fn number(version: &str) -> Option<[u64; 3]> {
    let parts: Vec<u64> = version.split(['-', '+']).next()?.split('.').map(|p| p.parse().ok()).collect::<Option<_>>()?;
    parts.try_into().ok()
}

/// Notes à montrer : numéro plus haut que le dernier vu, ou version finale après une bêta du même
/// numéro (les notes ont grandi entre-temps). Rien de vu chez un habitué : il vient d'une version
/// d'avant cet écran.
fn is_due(seen: Option<&str>, current: &str, new_user: bool) -> bool {
    let (last, now) = (seen.and_then(number), number(current));
    let finished = now.is_some() && now == last && seen.is_some_and(|v| v.contains('-')) && !current.contains('-');
    !new_user && (now > last || finished)
}

/// Retient `current`, sans jamais redescendre (retour à une version plus ancienne). Vrai si changé.
fn mark_seen(settings: &mut Settings, current: &str) -> bool {
    let newer = is_due(settings.whats_new_seen.as_deref(), current, false);
    if newer {
        settings.whats_new_seen = Some(current.to_string());
    }
    newer
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhatsNewInfo {
    version: &'static str,
    /// Markdown complet, dans les deux langues.
    notes: &'static str,
    /// À montrer sans être demandé (première ouverture après une mise à jour).
    due: bool,
}

#[tauri::command]
pub fn whats_new(app: AppHandle) -> WhatsNewInfo {
    WhatsNewInfo { version: VERSION, notes: NOTES, due: app.state::<WhatsNew>().due.load(Ordering::SeqCst) }
}

/// Panneau fermé : ces notes ne reviendront plus d'elles-mêmes.
#[tauri::command]
pub fn whats_new_done(app: AppHandle) -> Result<(), String> {
    app.state::<WhatsNew>().due.store(false, Ordering::SeqCst);
    let state = app.state::<AppState>();
    let mut data = lock(&state.data)?;
    if mark_seen(&mut data.settings, VERSION) { data.save(&state.data_path) } else { Ok(()) }
}

/// Ouvre la page GitHub de la version installée. Sans argument : l'adresse est reconstruite ici.
#[tauri::command]
pub fn open_release_page(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(format!("{}/releases/tag/v{VERSION}", settings::REPOSITORY), None::<&str>)
        .map_err(|e| tr!("Impossible d'ouvrir le navigateur : {e}", "Can't open the browser: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn due_once_per_version_number() {
        assert!(is_due(Some("0.2.0"), "0.3.0", false));
        assert!(is_due(Some("0.9.0"), "0.10.0", false));
        assert!(!is_due(Some("0.3.0"), "0.3.0", false));
        assert!(!is_due(Some("0.3.0-beta.1"), "0.3.0-beta.2", false));
        assert!(is_due(Some("0.3.0-beta.2"), "0.3.0", false));
        assert!(!is_due(Some("0.3.0"), "0.3.0-beta.2", false));
        assert!(is_due(Some("0.3.0"), "0.4.0-beta.1", false));
        // Retour à une version plus ancienne.
        assert!(!is_due(Some("0.4.0"), "0.3.0", false));
    }

    #[test]
    fn users_from_before_the_screen_see_it_but_not_new_ones() {
        assert!(is_due(None, "0.3.0", false));
        assert!(is_due(Some("illisible"), "0.3.0", false));
        assert!(!is_due(None, "0.3.0", true));
    }

    #[test]
    fn seen_version_never_goes_down() {
        let mut s = Settings::default();
        assert!(mark_seen(&mut s, "0.3.0-beta.1"));
        assert!(mark_seen(&mut s, "0.3.0"));
        assert!(!mark_seen(&mut s, "0.3.0-beta.2"));
        assert!(mark_seen(&mut s, "0.4.0"));
        assert!(!mark_seen(&mut s, "0.3.0"));
        assert_eq!(s.whats_new_seen.as_deref(), Some("0.4.0"));
    }

    #[test]
    fn embedded_notes_have_both_languages() {
        assert!(number(VERSION).is_some());
        let titles: Vec<&str> = NOTES.lines().filter(|l| l.starts_with("## ")).map(str::trim_end).collect();
        assert_eq!(titles, ["## Français", "## English"]);
        assert_eq!(NOTES.split("## English").filter(|part| part.contains("\n- ")).count(), 2);
    }
}
