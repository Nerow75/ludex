//! Mises à jour de Ludex (plugin `tauri-plugin-updater`). Tout se passe ici : le front n'a aucune
//! permission du plugin, il reçoit `update-available` et appelle `install_update`, sans argument.
//! Le manifeste `latest.json` est lu à l'adresse de `tauri.conf.json` (`plugins.updater`) et
//! l'installeur téléchargé n'est lancé que si sa signature correspond à la clé publique de ce fichier.
//!
//! Canal bêta : cette adresse est celle de la dernière release stable, GitHub en exclut les
//! préversions. Qui suit les bêtas passe donc d'abord par la liste des releases (`newest_release`),
//! puis lit le `latest.json` de la plus récente, stable ou non. Une version stable ne le fait jamais
//! sans que l'utilisateur l'ait demandé (`follows_beta`).

use crate::settings::REPOSITORY;
use crate::{AppState, blocking, lock, update_settings};
use semver::Version;
use serde::{Deserialize, Serialize};
use std::io::Read;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

/// Première vérification quelques secondes après l'ouverture : le scan passe d'abord.
const FIRST_CHECK: Duration = Duration::from_secs(8);
/// Ludex peut rester ouvert des jours : nouvelle vérification tant que rien n'est trouvé.
const RECHECK: Duration = Duration::from_secs(12 * 60 * 60);

const UPDATE_EVENT: &str = "update-available";

/// Releases du dépôt `REPOSITORY`, les plus récentes d'abord. Lue seulement par le canal bêta.
const RELEASES_API: &str = "https://api.github.com/repos/Nerow75/ludex/releases?per_page=30";
/// Manifeste joint à chaque release par `release.yml`.
const MANIFEST: &str = "latest.json";
const LIST_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_LIST: u64 = 4 << 20;

/// Mise à jour trouvée, en attente de l'accord de l'utilisateur.
#[derive(Default)]
pub struct PendingUpdate {
    update: Mutex<Option<Update>>,
    installing: AtomicBool,
}

/// Événement `update-available` et réponse de `available_update`.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    version: String,
    current_version: String,
    notes: Option<String>,
}

impl UpdateInfo {
    fn of(u: &Update) -> Self {
        UpdateInfo { version: u.version.clone(), current_version: u.current_version.clone(), notes: u.body.clone() }
    }
}

/// Vérifie en tâche de fond, puis prévient le front. Silencieux en cas d'échec (hors ligne, pas
/// encore de release, adresse à compléter) : un message en console, rien à l'écran.
/// Désactivé en dev (`tauri dev`) : l'appli n'y est pas installée.
pub fn spawn_check(app: AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    std::thread::spawn(move || {
        std::thread::sleep(FIRST_CHECK);
        loop {
            // Mise à jour déjà trouvée : elle attend l'utilisateur. Le fil continue quand même, car
            // quitter le canal bêta peut la retirer.
            if pending_version(&app).is_none() {
                tauri::async_runtime::block_on(check_and_announce(&app));
            }
            std::thread::sleep(RECHECK);
        }
    });
}

/// Vérification sans demande de l'utilisateur : annonce une version pas encore annoncée.
async fn check_and_announce(app: &AppHandle) {
    let known = pending_version(app);
    match check(app).await {
        Ok(Some(info)) if known.as_ref() != Some(&info.version) => {
            // Ludex caché ou en arrière-plan : notification Windows en plus du toast.
            crate::notify_user(app, crate::notify::update_note(&info.version));
            let _ = app.emit(UPDATE_EVENT, info);
        }
        Ok(_) => {}
        Err(e) => log::warn!("Vérification des mises à jour impossible : {e}"),
    }
}

fn pending_version(app: &AppHandle) -> Option<String> {
    app.try_state::<PendingUpdate>()?.update.lock().ok()?.as_ref().map(|u| u.version.clone())
}

async fn check(app: &AppHandle) -> Result<Option<UpdateInfo>, String> {
    let found = if on_beta_channel(app) { check_beta(app).await? } else { check_stable(app).await? };
    let Some(update) = found else { return Ok(None) };
    let info = UpdateInfo::of(&update);
    if let Some(pending) = app.try_state::<PendingUpdate>()
        && let Ok(mut slot) = pending.update.lock()
    {
        // Canal bêta quitté pendant la recherche : une préversion n'est plus proposée.
        if is_prerelease(&update.version) && !on_beta_channel(app) {
            return Ok(None);
        }
        *slot = Some(update);
    }
    Ok(Some(info))
}

/// Dernière release stable, à l'adresse de `tauri.conf.json`.
async fn check_stable(app: &AppHandle) -> Result<Option<Update>, String> {
    app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())
}

/// Release la plus récente, préversions comprises. Liste illisible (GitHub limite le nombre de
/// requêtes par adresse IP) : une version stable plus récente reste proposée, sinon l'erreur remonte.
async fn check_beta(app: &AppHandle) -> Result<Option<Update>, String> {
    let newest = match blocking(|| newest_release(RELEASES_API)).await {
        Ok(newest) => newest,
        Err(e) => {
            return match check_stable(app).await {
                Ok(Some(update)) => Ok(Some(update)),
                _ => Err(e),
            };
        }
    };
    let Some(version) = newest.filter(|v| *v > app.package_info().version) else { return Ok(None) };
    let url = url::Url::parse(&manifest_url(&version)).map_err(|e| e.to_string())?;
    let updater = app.updater_builder().endpoints(vec![url]).and_then(|b| b.build()).map_err(|e| e.to_string())?;
    updater.check().await.map_err(|e| e.to_string())
}

/// Canal suivi : le choix de l'utilisateur, sinon celui de la version installée (une bêta suit les
/// bêtas, une version stable les versions stables).
pub fn follows_beta(choice: Option<bool>, installed: &Version) -> bool {
    choice.unwrap_or(!installed.pre.is_empty())
}

fn on_beta_channel(app: &AppHandle) -> bool {
    let choice = app.try_state::<AppState>().and_then(|s| lock(&s.data).ok().and_then(|d| d.settings.beta_updates));
    follows_beta(choice, &app.package_info().version)
}

pub fn shown(version: &str) -> &str {
    version.strip_suffix(".0").filter(|v| v.split('.').count() == 2 && !v.contains('-')).unwrap_or(version)
}

fn is_prerelease(version: &str) -> bool {
    Version::parse(version).is_ok_and(|v| !v.pre.is_empty())
}

/// Release telle que GitHub la décrit (seulement ce qui sert ici).
#[derive(Deserialize)]
struct Release {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    assets: Vec<Asset>,
}

#[derive(Deserialize)]
struct Asset {
    name: String,
}

fn newest_release(url: &str) -> Result<Option<Version>, String> {
    let response = crate::net::agent(LIST_TIMEOUT).get(url).set("Accept", "application/vnd.github+json").call().map_err(|e| match e {
        ureq::Error::Status(code, _) => tr!("réponse {code} de GitHub", "GitHub answered {code}"),
        ureq::Error::Transport(t) => t.to_string(),
    })?;
    let response = crate::net::checked(response, &[])?;
    let mut body = Vec::new();
    response.into_reader().take(MAX_LIST).read_to_end(&mut body).map_err(|e| e.to_string())?;
    let list: Vec<Release> = serde_json::from_slice(&body).map_err(|_| tr!("réponse illisible de GitHub", "unreadable GitHub response"))?;
    Ok(newest(&list))
}

/// Version la plus haute (ordre SemVer : 0.3.0-beta.2 < 0.3.0) parmi les releases installables :
/// tag `v<version>` exact, publiée, manifeste déjà en ligne (il arrive après la release).
fn newest(list: &[Release]) -> Option<Version> {
    list.iter()
        .filter(|r| !r.draft && r.assets.iter().any(|a| a.name == MANIFEST))
        .filter_map(|r| Version::parse(r.tag_name.strip_prefix('v')?).ok())
        .filter(|v| v.build.is_empty())
        .max()
}

/// Adresse construite depuis la version relue, jamais depuis un texte venu de GitHub.
fn manifest_url(version: &Version) -> String {
    format!("{REPOSITORY}/releases/download/v{version}/{MANIFEST}")
}

/// Choix du canal (Paramètres). Quitter le canal bêta retire une préversion en attente ; dans les
/// deux sens, une recherche part tout de suite.
#[tauri::command]
pub fn set_beta_updates(app: AppHandle, value: bool) -> Result<crate::settings::SettingsInfo, String> {
    update_settings(&app, |s| s.beta_updates = Some(value));
    if !value
        && let Some(pending) = app.try_state::<PendingUpdate>()
        && let Ok(mut slot) = pending.update.lock()
    {
        slot.take_if(|u| is_prerelease(&u.version));
    }
    if !cfg!(debug_assertions) {
        let handle = app.clone();
        tauri::async_runtime::spawn(async move { check_and_announce(&handle).await });
    }
    crate::settings::publish(&app)
}

/// Mise à jour déjà trouvée, pour la retrouver après un rechargement de l'interface.
#[tauri::command]
pub fn available_update(state: State<'_, PendingUpdate>) -> Option<UpdateInfo> {
    state.update.lock().ok()?.as_ref().map(UpdateInfo::of)
}

/// Recherche demandée depuis les Paramètres. Trouvée : gardée et annoncée comme celle du fond
/// (`update-available` : toast et bouton de la barre du haut). `None` : Ludex est à jour.
#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    if cfg!(debug_assertions) {
        return Err(tr!("La recherche de mises à jour est coupée en développement.", "Update checks are off in development."));
    }
    let found = check(&app).await.map_err(|e| tr!("Recherche impossible : {e}", "Couldn't check for updates: {e}"))?;
    if let Some(info) = &found {
        let _ = app.emit(UPDATE_EVENT, info.clone());
    }
    Ok(found)
}

/// Télécharge, vérifie et lance l'installeur de la mise à jour trouvée par Ludex. Sous Windows,
/// le plugin ferme Ludex et l'installeur NSIS le relance une fois l'installation finie.
#[tauri::command]
pub async fn install_update(app: AppHandle, state: State<'_, PendingUpdate>) -> Result<(), String> {
    let update = state
        .update
        .lock()
        .map_err(|_| tr!("État interne indisponible", "Internal state unavailable"))?
        .clone()
        .ok_or(tr_str!("Aucune mise à jour à installer.", "No update to install."))?;
    if state.installing.swap(true, Ordering::SeqCst) {
        return Err(tr!("La mise à jour est déjà en cours.", "The update is already in progress."));
    }
    let result = update.download_and_install(|_, _| {}, || {}).await;
    state.installing.store(false, Ordering::SeqCst);
    match result {
        // Atteint seulement hors Windows : il faut relancer soi-même.
        Ok(()) => app.restart(),
        Err(e) => Err(tr!("La mise à jour a échoué : {e}", "The update failed: {e}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn version(text: &str) -> Version {
        Version::parse(text).unwrap()
    }

    fn release(tag: &str, draft: bool, assets: &[&str]) -> Release {
        Release { tag_name: tag.into(), draft, assets: assets.iter().map(|n| Asset { name: n.to_string() }).collect() }
    }

    #[test]
    fn the_channel_follows_the_installed_version_until_the_user_chooses() {
        assert!(follows_beta(None, &version("0.3.0-beta.2")));
        assert!(!follows_beta(None, &version("0.3.0")));
        assert!(follows_beta(Some(true), &version("0.3.0")));
        assert!(!follows_beta(Some(false), &version("0.3.0-beta.2")));
    }

    #[test]
    fn newest_release_follows_semver_not_the_list_order() {
        let ready = [MANIFEST, "Ludex_x64-setup.exe"];
        let list = |tags: &[&str]| tags.iter().map(|t| release(t, false, &ready)).collect::<Vec<_>>();
        assert_eq!(newest(&list(&["v0.2.0", "v0.3.0-beta.2", "v0.3.0-beta.10", "v0.3.0-beta.1"])), Some(version("0.3.0-beta.10")));
        assert_eq!(newest(&list(&["v0.3.0-beta.10", "v0.3.0"])), Some(version("0.3.0")));
        assert_eq!(newest(&list(&["v0.3.0", "v0.4.0-beta.1", "v0.3.1"])), Some(version("0.4.0-beta.1")));
        assert_eq!(newest(&[]), None);
    }

    #[test]
    fn releases_that_cannot_be_installed_are_skipped() {
        let list = [
            release("v0.6.0", true, &[MANIFEST]),
            release("v0.5.0", false, &["Ludex_0.5.0_x64-setup.exe"]),
            release("0.4.9", false, &[MANIFEST]),
            release("v0.4.8+abc", false, &[MANIFEST]),
            release("v../../evil", false, &[MANIFEST]),
            release("nightly", false, &[MANIFEST]),
            release("v0.3.0-beta.1", false, &[MANIFEST]),
        ];
        assert_eq!(newest(&list), Some(version("0.3.0-beta.1")));
    }

    #[test]
    fn github_list_is_read_with_only_the_useful_fields() {
        let text = r#"[{"tag_name":"v0.3.0-beta.1","draft":false,"prerelease":true,"body":"…","assets":[{"name":"latest.json","size":1}]},{"tag_name":"v0.2.0"}]"#;
        let list: Vec<Release> = serde_json::from_str(text).unwrap();
        assert_eq!(newest(&list), Some(version("0.3.0-beta.1")));
    }

    /// Faux GitHub local qui répond une fois ; renvoie ce que le canal bêta en tire.
    fn answer(status: &str, body: &str) -> Result<Option<Version>, String> {
        use std::io::Write;
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let reply = format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut buf = [0u8; 2048];
            let _ = stream.read(&mut buf);
            let _ = stream.write_all(reply.as_bytes());
        });
        let result = newest_release(&format!("http://{addr}/"));
        server.join().unwrap();
        result
    }

    #[test]
    fn an_unreadable_list_is_an_error_not_up_to_date() {
        assert_eq!(answer("200 OK", r#"[{"tag_name":"v0.3.0","assets":[{"name":"latest.json"}]}]"#), Ok(Some(version("0.3.0"))));
        assert_eq!(answer("200 OK", "[]"), Ok(None));
        assert!(answer("200 OK", "<html>").is_err());
        assert!(answer("403 rate limit exceeded", "{}").unwrap_err().contains("403"));
        assert!(answer("302 Found", "").is_err());
    }

    #[test]
    fn beta_addresses_stay_in_the_repository() {
        assert_eq!(manifest_url(&version("0.3.0-beta.2")), "https://github.com/Nerow75/ludex/releases/download/v0.3.0-beta.2/latest.json");
        let path = REPOSITORY.strip_prefix("https://github.com/").unwrap();
        assert!(RELEASES_API.starts_with(&format!("https://api.github.com/repos/{path}/releases?")));
    }

    #[test]
    fn stable_versions_are_shown_with_two_numbers() {
        assert_eq!(["0.3.0", "0.10.0", "1.0.0"].map(shown), ["0.3", "0.10", "1.0"]);
        assert_eq!(["0.3.1", "0.3.0-beta.2", "0.3.0-beta.1.0", "0.3", ""].map(shown), ["0.3.1", "0.3.0-beta.2", "0.3.0-beta.1.0", "0.3", ""]);
    }

    #[test]
    fn only_prereleases_are_withdrawn_when_leaving_the_beta_channel() {
        assert!(is_prerelease("0.3.0-beta.2"));
        assert!(!is_prerelease("0.3.0") && !is_prerelease("illisible"));
    }

    /// Vraie liste des releases de Ludex, lecture seule.
    #[test]
    #[ignore]
    fn beta_release_this_pc() {
        let newest = newest_release(RELEASES_API).unwrap().expect("aucune release installable");
        println!("Release la plus récente, bêtas comprises : {newest}\n{}", manifest_url(&newest));
    }
}
