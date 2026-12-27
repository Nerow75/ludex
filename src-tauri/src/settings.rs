//! Écran Paramètres : réglages de `settings` dans `user-data.json`, appliqués ici quand c'est Rust
//! qui s'en sert (thème des fenêtres, raccourci global, lancement avec Windows, zone de
//! notification, launchers lus au scan). Le front n'envoie que des valeurs fermées (thème,
//! launcher), des booléens et le texte d'un raccourci, validé ici ; jamais de chemin.
//!
//! Chaque changement, d'ici ou du menu de la zone de notification, est annoncé par l'événement
//! `settings-changed` : la page ouverte et la fenêtre de recherche rapide (thème) suivent.

use crate::country;
use crate::i18n::{self, Lang, Language};
use crate::library::{Platform, ScanResult};
use crate::store::{Accent, Settings, Theme};
use crate::{AppState, blocking, lock, quick, refresh_tray, save_and_rescan, saves_root, update_settings, wait_scan};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, Runtime};

/// Événement `settings-changed` : réglages complets, après tout changement.
pub const EVENT: &str = "settings-changed";

/// Dépôt public de Ludex, ouvert par « À propos » (`open_repository`). Seul endroit de l'adresse :
/// le front n'envoie rien, la commande ouvre toujours celle-ci.
pub const REPOSITORY: &str = "https://github.com/Nerow75/ludex";

const SUPPORT: &str = "https://ko-fi.com/nerow";

/// Au-delà, le texte d'un raccourci est refusé avant toute lecture.
const MAX_SHORTCUT: usize = 64;

/// Réglages tels que la page les affiche.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsInfo {
    theme: Theme,
    /// Couleur d'accent de l'interface.
    accent: Accent,
    /// Langue choisie (`system` : celle de Windows).
    language: Language,
    /// Langue effective (celle de Windows résolue), pour le front.
    language_resolved: Lang,
    country: country::Choice,
    country_resolved: &'static str,
    countries: Vec<&'static str>,
    prices_compared: bool,
    /// Raccourci au format du plugin (« Alt+Space »), vide si désactivé.
    quick_shortcut: String,
    /// Le même, lisible (« Alt+Espace », « Désactivé »).
    quick_shortcut_label: String,
    launch_at_startup: bool,
    keep_in_tray: bool,
    /// Dossier des copies de sauvegardes, en texte (affichage seulement).
    saves_dir: String,
    auto_saves: bool,
    /// Écran de lancement au clic sur Jouer.
    launch_screen: bool,
    /// Extrait vidéo derrière le jeu choisi.
    video_clips: bool,
    ask_resume: bool,
    disabled_sources: Vec<Platform>,
    /// Jeux masqués par l'utilisateur (les outils masqués d'office n'y sont pas).
    hidden_games: usize,
    version: String,
    /// Versions bêta proposées en mise à jour : choix de l'utilisateur, sinon canal de la version installée.
    beta_updates: bool,
    /// Notifications Windows activées, par type.
    notifications: crate::notify::Prefs,
    /// Windows a coupé les notifications de Ludex (ou toutes) : Ludex ne change pas ce réglage.
    notifications_blocked: bool,
    /// Statut Discord des parties lancées depuis Ludex.
    discord_presence: bool,
    /// Statut Discord sans le nom du jeu.
    discord_hide_name: bool,
    /// Faux tant que cette version de Ludex n'a pas d'identifiant d'application Discord.
    discord_available: bool,
    /// Thèmes perso (`custom_theme.rs`).
    custom_themes: Vec<crate::custom_theme::CustomTheme>,
    /// Thème perso appliqué (seulement un id de la liste), `null` : le thème de base.
    custom_theme: Option<String>,
    /// Fond animé du mode canapé.
    couch_backdrop: crate::custom_theme::CouchBackdrop,
    couch_fullscreen: bool,
    text_size: crate::accessibility::TextSize,
    motion: crate::accessibility::Motion,
    editions: Option<crate::editions::Editions>,
    watch_giveaways: bool,
    watch_prices: bool,
    show_keyshops: bool,
    discover: bool,
}

fn active_theme(s: &Settings) -> Option<crate::custom_theme::CustomTheme> {
    crate::custom_theme::active(s).cloned().or_else(|| crate::editions::active(s))
}

fn info<R: Runtime>(app: &AppHandle<R>) -> Result<SettingsInfo, String> {
    let state = app.state::<AppState>();
    let saves_dir = saves_root(&state).display().to_string();
    let launch_at_startup = crate::autostart_enabled(app);
    let notifications_blocked = app.try_state::<crate::notify::Notifier>().is_some_and(|n| n.blocked());
    let data = lock(&state.data)?;
    let s: &Settings = &data.settings;
    Ok(SettingsInfo {
        theme: s.theme,
        accent: s.accent,
        language: s.language,
        language_resolved: i18n::current(),
        country: s.country,
        country_resolved: country::current().code,
        countries: country::codes(),
        prices_compared: crate::ggdeals::covers(country::current()),
        quick_shortcut: s.quick_shortcut.clone(),
        quick_shortcut_label: quick::label(&s.quick_shortcut),
        launch_at_startup,
        keep_in_tray: s.keep_in_tray,
        saves_dir,
        auto_saves: s.auto_saves,
        launch_screen: s.launch_screen,
        video_clips: s.video_clips,
        ask_resume: s.ask_resume,
        disabled_sources: s.disabled_sources.clone(),
        hidden_games: data.hidden.len(),
        version: app.package_info().version.to_string(),
        beta_updates: crate::update::follows_beta(s.beta_updates, &app.package_info().version),
        notifications: s.notifications,
        notifications_blocked,
        discord_presence: s.discord_presence,
        discord_hide_name: s.discord_hide_name,
        discord_available: crate::discord::available(),
        custom_themes: s.custom_themes.clone(),
        custom_theme: active_theme(s).map(|t| t.id),
        editions: crate::editions::info(),
        couch_backdrop: s.couch_backdrop,
        couch_fullscreen: s.couch_fullscreen,
        text_size: s.text_size,
        motion: s.motion,
        watch_giveaways: s.watch_giveaways,
        watch_prices: s.watch_prices,
        show_keyshops: s.show_keyshops,
        discover: s.discover,
    })
}

/// Annonce les réglages à toutes les fenêtres et les renvoie.
pub fn publish<R: Runtime>(app: &AppHandle<R>) -> Result<SettingsInfo, String> {
    let info = info(app)?;
    let _ = app.emit(EVENT, info.clone());
    Ok(info)
}

pub fn window_theme(theme: Theme) -> Option<tauri::Theme> {
    match theme {
        Theme::Dark
        | Theme::Oled
        | Theme::Contrast
        | Theme::Dusk
        | Theme::Phosphor
        | Theme::Abyss
        | Theme::Ember
        | Theme::Grove
        | Theme::Arcade
        | Theme::Velvet => Some(tauri::Theme::Dark),
        Theme::Light | Theme::Mist | Theme::Sorbet | Theme::Lagoon | Theme::Citrus | Theme::Cartridge => Some(tauri::Theme::Light),
        Theme::System => None,
    }
}

/// Thème des fenêtres natives d'après les réglages : celui du thème perso appliqué (sombre ou
/// clair selon son fond), sinon celui du thème de base.
pub fn settings_window_theme(s: &Settings) -> Option<tauri::Theme> {
    match active_theme(s) {
        Some(t) if crate::custom_theme::is_dark(&t.bg) => Some(tauri::Theme::Dark),
        Some(_) => Some(tauri::Theme::Light),
        None => window_theme(s.theme),
    }
}

/// Thème des réglages, pour une fenêtre créée après le démarrage (recherche rapide).
pub fn current_window_theme<R: Runtime>(app: &AppHandle<R>) -> Option<tauri::Theme> {
    let settings = app.try_state::<AppState>().and_then(|s| lock(&s.data).ok().map(|d| d.settings.clone())).unwrap_or_default();
    settings_window_theme(&settings)
}

/// Applique le thème des réglages (perso compris) à toutes les fenêtres ouvertes.
pub fn apply_theme<R: Runtime>(app: &AppHandle<R>, settings: &Settings) {
    let theme = settings_window_theme(settings);
    for window in app.webview_windows().values() {
        if let Err(e) = window.set_theme(theme) {
            log::warn!("Thème de la fenêtre « {} » non appliqué : {e}", window.label());
        }
    }
}

#[tauri::command]
pub fn settings(app: AppHandle) -> Result<SettingsInfo, String> {
    info(&app)
}

#[tauri::command]
pub fn set_theme(app: AppHandle, theme: Theme) -> Result<SettingsInfo, String> {
    // Choisir un thème de base quitte le thème perso (gardé dans la liste).
    update_settings(&app, |s| {
        s.theme = theme;
        s.custom_theme = None;
    });
    let current = lock(&app.state::<AppState>().data)?.settings.clone();
    apply_theme(&app, &current);
    publish(&app)
}

/// Couleur d'accent : rien à appliquer côté Rust (aucune couleur native), les fenêtres suivent
/// par `settings-changed`.
#[tauri::command]
pub fn set_accent(app: AppHandle, accent: Accent) -> Result<SettingsInfo, String> {
    update_settings(&app, |s| s.accent = accent);
    publish(&app)
}

/// Applique la langue des réglages à Rust (textes, menu de la zone de notification, caches des
/// fiches et des configurations requises, propres à une langue). Vrai si elle a changé.
pub fn apply_language<R: Runtime>(app: &AppHandle<R>) -> bool {
    let Some(state) = app.try_state::<AppState>() else { return false };
    let Ok(language) = lock(&state.data).map(|d| d.settings.language) else { return false };
    let lang = i18n::resolve(language);
    if lang == i18n::current() {
        return false;
    }
    i18n::set(lang);
    crate::reload_language_caches(&state);
    refresh_tray(app, true);
    true
}

/// Langue de l'interface, appliquée tout de suite : réglages publiés (les fenêtres suivent), puis
/// rescan (textes calculés au scan, tags et descriptions dans la nouvelle langue) ; la
/// bibliothèque relue est renvoyée.
#[tauri::command]
pub async fn set_language(app: AppHandle, language: Language) -> Result<ScanResult, String> {
    update_settings(&app, |s| s.language = language);
    apply_language(&app);
    publish(&app)?;
    let handle = app.clone();
    blocking(move || {
        let state = handle.state::<AppState>();
        let scanning = wait_scan(&state);
        let ((), scan) = save_and_rescan(&handle, &state, scanning, |_| ())?;
        Ok(scan)
    })
    .await
}

/// Nouveau raccourci de la recherche rapide, enregistré tout de suite. Vide : désactivé.
#[tauri::command]
pub fn set_quick_shortcut(app: AppHandle, text: String) -> Result<SettingsInfo, String> {
    if text.len() > MAX_SHORTCUT {
        return Err(tr!("Raccourci trop long.", "Shortcut too long."));
    }
    let text = text.trim().to_string();
    let previous = lock(&app.state::<AppState>().data)?.settings.quick_shortcut.clone();
    quick::replace(&app, &text, &previous)?;
    update_settings(&app, |s| s.quick_shortcut = text);
    publish(&app)
}

/// Saisie d'un raccourci en cours (`true`) ou finie (`false`) : le raccourci actuel est coupé
/// pendant la saisie, puis remis.
#[tauri::command]
pub fn pause_quick_shortcut(app: AppHandle, paused: bool) -> Result<(), String> {
    if paused {
        quick::pause(&app);
    } else {
        let text = lock(&app.state::<AppState>().data)?.settings.quick_shortcut.clone();
        quick::resume(&app, &text);
    }
    Ok(())
}

/// Lancement avec Windows (même réglage que la case du menu de la zone de notification).
#[tauri::command]
pub fn set_launch_at_startup(app: AppHandle, value: bool) -> Result<SettingsInfo, String> {
    let result = crate::set_autostart(&app, value);
    refresh_tray(&app, true);
    let info = publish(&app)?;
    result.map(|()| info)
}

/// Fermer la fenêtre la cache dans la zone de notification (même réglage que la case du menu).
#[tauri::command]
pub fn set_keep_in_tray(app: AppHandle, value: bool) -> Result<SettingsInfo, String> {
    update_settings(&app, |s| s.keep_in_tray = value);
    refresh_tray(&app, true);
    publish(&app)
}

/// Active ou coupe l'écran de lancement montré au clic sur Jouer.
#[tauri::command]
pub fn set_launch_screen(app: AppHandle, value: bool) -> Result<SettingsInfo, String> {
    update_settings(&app, |s| s.launch_screen = value);
    publish(&app)
}

/// Active ou coupe les extraits vidéo. Coupés, ceux déjà gardés sont supprimés : ils ne servent plus.
#[tauri::command]
pub async fn set_video_clips(app: AppHandle, value: bool) -> Result<SettingsInfo, String> {
    update_settings(&app, |s| s.video_clips = value);
    if !value {
        let app = app.clone();
        // Hors du fil de l'interface : un extrait peut être en cours de téléchargement.
        tauri::async_runtime::spawn_blocking(move || {
            let state = app.state::<AppState>();
            let _gate = state.clips_lock.lock().unwrap_or_else(|e| e.into_inner());
            // Réglage remis entre-temps : les extraits restent.
            if lock(&state.data).is_ok_and(|d| d.settings.video_clips) || crate::relocate::unavailable(&state) {
                return;
            }
            if let Err(e) = lock(&state.clips).and_then(|mut c| c.clear()) {
                log::warn!("Extraits vidéo non supprimés : {e}");
            }
        });
    }
    publish(&app)
}

#[tauri::command]
pub fn set_ask_resume(app: AppHandle, value: bool) -> Result<SettingsInfo, String> {
    update_settings(&app, |s| s.ask_resume = value);
    publish(&app)
}

/// Active ou désactive un type de notification Windows.
#[tauri::command]
pub fn set_notification(app: AppHandle, kind: crate::notify::Kind, value: bool) -> Result<SettingsInfo, String> {
    update_settings(&app, |s| s.notifications.set(kind, value));
    publish(&app)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StoreWatch {
    Giveaways,
    Prices,
    Keyshops,
    Discover,
}

#[tauri::command]
pub fn set_store_watch(app: AppHandle, kind: StoreWatch, value: bool) -> Result<SettingsInfo, String> {
    update_settings(&app, |s| match kind {
        StoreWatch::Giveaways => s.watch_giveaways = value,
        StoreWatch::Prices => s.watch_prices = value,
        StoreWatch::Keyshops => s.show_keyshops = value,
        StoreWatch::Discover => s.discover = value,
    });
    if kind == StoreWatch::Discover && !value {
        app.state::<crate::discover::State>().forget();
    }
    if value {
        match kind {
            StoreWatch::Giveaways => {
                crate::epic_free::resolve(app.clone());
                crate::giveaways::resolve(app.clone());
            }
            StoreWatch::Prices => crate::wishlist::resolve(app.clone()),
            StoreWatch::Keyshops | StoreWatch::Discover => {}
        }
    }
    publish(&app)
}

#[tauri::command]
pub fn set_country(app: AppHandle, country: country::Choice) -> Result<SettingsInfo, String> {
    update_settings(&app, |s| s.country = country);
    country::apply(&app);
    publish(&app)
}

/// Statut Discord : réglage enregistré puis repris par le fil `ludex-discord` (activité posée ou
/// effacée tout de suite si une partie est en cours).
#[tauri::command]
pub fn set_discord_presence(app: AppHandle, value: bool) -> Result<SettingsInfo, String> {
    update_settings(&app, |s| s.discord_presence = value);
    refresh_tray(&app, false);
    publish(&app)
}

/// Statut Discord sans le nom du jeu (« En jeu »).
#[tauri::command]
pub fn set_discord_hide_name(app: AppHandle, value: bool) -> Result<SettingsInfo, String> {
    update_settings(&app, |s| s.discord_hide_name = value);
    refresh_discord(&app);
    publish(&app)
}

/// Le fil du statut Discord relit les réglages (aussi après un import).
pub fn refresh_discord<R: Runtime>(app: &AppHandle<R>) {
    if let Some(presence) = app.try_state::<crate::discord::Presence>() {
        presence.refresh();
    }
}

/// Active ou désactive un launcher, puis rescanne : la bibliothèque relue est renvoyée.
#[tauri::command]
pub async fn set_source_enabled(app: AppHandle, platform: Platform, value: bool) -> Result<ScanResult, String> {
    let handle = app.clone();
    let scan = blocking(move || {
        let state = handle.state::<AppState>();
        let scanning = wait_scan(&state);
        let ((), scan) = save_and_rescan(&handle, &state, scanning, |data| {
            let list = &mut data.settings.disabled_sources;
            list.retain(|p| *p != platform);
            if !value {
                list.push(platform);
            }
        })?;
        Ok(scan)
    })
    .await?;
    publish(&app)?;
    Ok(scan)
}

/// Ré-affiche tous les jeux masqués par l'utilisateur ; renvoie leurs ids, pour le front.
#[tauri::command]
pub fn show_all_hidden(app: AppHandle) -> Result<Vec<String>, String> {
    let state = app.state::<AppState>();
    let ids = {
        let mut data = lock(&state.data)?;
        if data.hidden.is_empty() {
            return Ok(Vec::new());
        }
        data.change(&state.data_path, |data| Ok(data.show_all_hidden()))?
    };
    for g in lock(&state.games)?.iter_mut().filter(|g| ids.contains(&g.id)) {
        g.hidden = false;
    }
    refresh_tray(&app, false);
    publish(&app)?;
    Ok(ids)
}

/// Ouvre la page du dépôt de Ludex dans le navigateur (« À propos »). Sans argument : l'adresse
/// est la constante `REPOSITORY`, jamais une URL venue du front.
#[tauri::command]
pub fn open_repository(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(REPOSITORY, None::<&str>)
        .map_err(|e| tr!("Impossible d'ouvrir le navigateur : {e}", "Can't open the browser: {e}"))
}

#[tauri::command]
pub fn open_translation_guide(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(format!("{REPOSITORY}/blob/main/docs/TRANSLATING.md"), None::<&str>)
        .map_err(|e| tr!("Impossible d'ouvrir le navigateur : {e}", "Can't open the browser: {e}"))
}

#[tauri::command]
pub fn open_support(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(SUPPORT, None::<&str>)
        .map_err(|e| tr!("Impossible d'ouvrir le navigateur : {e}", "Can't open the browser: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repository_matches_the_update_endpoint() {
        // Les mises à jour viennent des releases du même dépôt : une seule adresse à changer.
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let endpoint = conf["plugins"]["updater"]["endpoints"][0].as_str().unwrap();
        assert!(endpoint.starts_with(&format!("{REPOSITORY}/releases/")), "{endpoint}");
        assert!(REPOSITORY.starts_with("https://github.com/") && !REPOSITORY.ends_with('/'));
    }

    #[test]
    fn support_matches_the_funding_file() {
        let handle = SUPPORT.strip_prefix("https://ko-fi.com/").unwrap();
        assert_eq!(include_str!("../../.github/FUNDING.yml").trim(), format!("ko_fi: {handle}"));
    }

    #[test]
    fn themes_map_to_window_themes() {
        assert_eq!(window_theme(Theme::Dark), Some(tauri::Theme::Dark));
        assert_eq!(window_theme(Theme::Light), Some(tauri::Theme::Light));
        assert_eq!(window_theme(Theme::System), None);
        assert_eq!(window_theme(Theme::Oled), Some(tauri::Theme::Dark));
        assert_eq!(window_theme(Theme::Contrast), Some(tauri::Theme::Dark));
        assert_eq!(window_theme(Theme::Dusk), Some(tauri::Theme::Dark));
        assert_eq!(window_theme(Theme::Phosphor), Some(tauri::Theme::Dark));
        assert_eq!(window_theme(Theme::Mist), Some(tauri::Theme::Light));
        for dark in [Theme::Abyss, Theme::Ember, Theme::Grove, Theme::Arcade, Theme::Velvet] {
            assert_eq!(window_theme(dark), Some(tauri::Theme::Dark), "{dark:?}");
        }
        for light in [Theme::Sorbet, Theme::Lagoon, Theme::Citrus, Theme::Cartridge] {
            assert_eq!(window_theme(light), Some(tauri::Theme::Light), "{light:?}");
        }
    }

    #[test]
    fn custom_theme_sets_the_window_theme_from_its_background() {
        use crate::custom_theme::{Base, CustomTheme};
        let light = CustomTheme { id: "t-1".into(), name: "Papier".into(), base: Base::Dark, bg: "#F5F0E6".into(), surface: "#EAE3D6".into(), text: "#1A1A1A".into(), accent: "#B4532A".into(), corners: Default::default(), font: Default::default() };
        let mut s = Settings { theme: Theme::Oled, custom_themes: vec![light], custom_theme: Some("t-1".into()), ..Default::default() };
        assert_eq!(settings_window_theme(&s), Some(tauri::Theme::Light));
        s.custom_themes[0].bg = "#10141A".into();
        assert_eq!(settings_window_theme(&s), Some(tauri::Theme::Dark));
        s.custom_theme = Some("t-404".into());
        assert_eq!(settings_window_theme(&s), Some(tauri::Theme::Dark)); // thème de base (OLED)
        s.custom_theme = None;
        s.theme = Theme::System;
        assert_eq!(settings_window_theme(&s), None);
    }

    #[test]
    fn info_is_sent_in_camel_case() {
        let info = SettingsInfo {
            theme: Theme::System,
            accent: Accent::Pink,
            language: Language::En,
            language_resolved: Lang::En,
            country: country::Choice::System,
            country_resolved: "BR",
            countries: vec!["BR"],
            prices_compared: true,
            quick_shortcut: "Alt+Space".into(),
            quick_shortcut_label: quick::label("Alt+Space"),
            launch_at_startup: false,
            keep_in_tray: true,
            saves_dir: String::new(),
            auto_saves: true,
            launch_screen: false,
            video_clips: true,
            ask_resume: true,
            disabled_sources: vec![Platform::Epic],
            hidden_games: 2,
            version: "0.2.0".into(),
            beta_updates: true,
            notifications: crate::notify::Prefs { news: false, ..Default::default() },
            notifications_blocked: true,
            discord_presence: true,
            discord_hide_name: false,
            discord_available: false,
            custom_themes: Vec::new(),
            custom_theme: None,
            couch_backdrop: crate::custom_theme::CouchBackdrop::Breathe,
            couch_fullscreen: true,
            text_size: crate::accessibility::TextSize::P130,
            motion: crate::accessibility::Motion::Reduced,
            watch_giveaways: true,
            watch_prices: false,
            show_keyshops: true,
            discover: false,
            editions: None,
        };
        let text = serde_json::to_string(&info).unwrap();
        for part in [r#""theme":"system""#, r#""accent":"pink""#, r#""language":"en""#, r#""languageResolved":"en""#, r#""country":"system""#, r#""countryResolved":"BR""#, r#""pricesCompared":true"#, r#""quickShortcutLabel":"Alt+Espace""#, r#""disabledSources":["epic"]"#, r#""hiddenGames":2"#, r#""betaUpdates":true"#, r#""launchScreen":false"#, r#""videoClips":true"#, r#""askResume":true"#, r#""news":false"#, r#""notificationsBlocked":true"#, r#""discordPresence":true"#, r#""discordHideName":false"#, r#""discordAvailable":false"#, r#""customThemes":[]"#, r#""customTheme":null"#, r#""couchBackdrop":"breathe""#, r#""couchFullscreen":true"#, r#""textSize":"130""#, r#""motion":"reduced""#] {
            assert!(text.contains(part), "{text}");
        }
    }
}
