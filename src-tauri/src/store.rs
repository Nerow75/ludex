//! Préférences de l'utilisateur, gardées dans un fichier JSON du dossier de données de l'app :
//! favoris, jeux masqués ou ré-affichés, date du dernier lancement depuis Ludex, temps de jeu
//! mesuré par Ludex, jeux ajoutés à la main, exécutables et titres choisis par l'utilisateur,
//! progression (statut, note), collections perso, et réglages de l'application (zone de
//! notification, lancement avec Windows, copie des sauvegardes).

use crate::collections::{self, Collection, SmartRules, Status};
use crate::covers::{CustomArt, Kind, Picked};
use crate::library::manual::{self, Custom, ManualGame};
use crate::library::{Game, Platform, PlaytimeSource};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct UserData {
    pub favorites: BTreeSet<String>,
    /// Jeux masqués par l'utilisateur.
    pub hidden: BTreeSet<String>,
    /// Outils (masqués par défaut) que l'utilisateur a choisi d'afficher.
    pub shown: BTreeSet<String>,
    /// Dernier lancement connu de Ludex (depuis Ludex, ou partie suivie hors de Ludex), en secondes Unix.
    pub launched: BTreeMap<String, u64>,
    /// Temps de jeu mesuré par Ludex, en secondes, pour les jeux dont le launcher ne compte rien.
    pub playtime: BTreeMap<String, u64>,
    /// Jeux ajoutés à la main (« Autres »).
    pub manual: Vec<ManualGame>,
    /// Exécutable choisi à la place de celui détecté, par id (jeux « Autres » détectés).
    pub exes: BTreeMap<String, PathBuf>,
    /// Titre choisi par l'utilisateur, par id (jeux détectés ; un jeu manuel garde le sien).
    pub titles: BTreeMap<String, String>,
    /// Alias de recherche, par id (`corrections.rs` : nettoyés, 8 au plus).
    #[serde(deserialize_with = "alias_lists")]
    pub aliases: BTreeMap<String, Vec<String>>,
    /// Genres choisis à la place de ceux de Steam, par id (genres de `metadata::GENRES`, 3 au plus).
    #[serde(deserialize_with = "genre_lists")]
    pub genres: BTreeMap<String, Vec<String>>,
    /// Jaquette et image de fond choisies par l'utilisateur, par id (`covers.rs`). Gardées même
    /// si le jeu quitte la bibliothèque : il les retrouve en revenant.
    pub covers: BTreeMap<String, CustomArt>,
    /// Réglages de l'application (zone de notification, lancement avec Windows).
    pub settings: Settings,
    /// Progression choisie par l'utilisateur, par id de jeu.
    #[serde(deserialize_with = "known_statuses")]
    pub status: BTreeMap<String, Status>,
    /// Note perso, par id de jeu (nettoyée, `collections::MAX_NOTE` caractères au plus).
    pub notes: BTreeMap<String, String>,
    #[serde(deserialize_with = "crate::review::read_map", skip_serializing_if = "BTreeMap::is_empty")]
    pub reviews: BTreeMap<String, crate::review::Review>,
    #[serde(deserialize_with = "crate::resume::read_map", skip_serializing_if = "BTreeMap::is_empty")]
    pub resume: BTreeMap<String, crate::resume::Notebook>,
    /// Collections de l'utilisateur, dans l'ordre de création.
    pub collections: Vec<Collection>,
    /// Options de lancement par id de jeu, déjà validées (`launch_args.rs`).
    pub launch_args: BTreeMap<String, String>,
    #[serde(deserialize_with = "crate::screen::read_map", skip_serializing_if = "BTreeMap::is_empty")]
    pub screens: BTreeMap<String, crate::screen::ScreenPrefs>,
    /// Liste de souhaits (`wishlist.rs`) : jeux de la boutique Steam suivis, dans l'ordre d'ajout.
    #[serde(deserialize_with = "crate::wishlist::read_list")]
    pub wishlist: Vec<crate::wishlist::Wish>,
    #[serde(deserialize_with = "crate::discover::read_skipped", skip_serializing_if = "Vec::is_empty")]
    pub not_for_me: Vec<u32>,
    /// Jeux « Autres » déplacés par Ludex (`game_move.rs`) : id tiré du nouveau dossier → id
    /// d'origine, que le jeu garde (temps, collections, sauvegardes… restent attachés).
    pub moved_ids: BTreeMap<String, String>,
    #[serde(deserialize_with = "todo_lists", skip_serializing_if = "BTreeMap::is_empty")]
    pub achievement_todo: BTreeMap<String, Vec<String>>,
    #[serde(deserialize_with = "crate::achievement_marks::read_marks", skip_serializing_if = "BTreeMap::is_empty")]
    pub achievement_marks: BTreeMap<String, crate::achievement_marks::Marks>,
    #[serde(deserialize_with = "crate::achievement_marks::read_goals", skip_serializing_if = "BTreeMap::is_empty")]
    pub achievement_goals: BTreeMap<String, Vec<crate::achievement_marks::Goal>>,
    /// Points cochés sur la carte d'un jeu (`game_maps.rs`), par id de jeu.
    #[serde(deserialize_with = "crate::game_maps::read_found", skip_serializing_if = "BTreeMap::is_empty")]
    pub map_found: BTreeMap<String, crate::game_maps::Found>,
    #[serde(deserialize_with = "hunted_game", skip_serializing_if = "Option::is_none")]
    pub hunt: Option<String>,
    #[serde(deserialize_with = "version_prefs", skip_serializing_if = "BTreeMap::is_empty")]
    pub versions: BTreeMap<String, VersionPref>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct VersionPref {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub link: Option<String>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub separate: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub preferred: bool,
}

const MAX_LINK: usize = 32;

impl VersionPref {
    pub fn clean(mut self) -> Self {
        self.link = self.link.filter(|l| valid_link(l));
        self
    }

    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }
}

pub fn valid_link(link: &str) -> bool {
    link.len() <= MAX_LINK
        && link.strip_prefix("v-").is_some_and(|r| !r.is_empty() && r.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

fn version_prefs<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, VersionPref>, D::Error> {
    let raw = BTreeMap::<String, serde_json::Value>::deserialize(d)?;
    Ok(raw
        .into_iter()
        .filter_map(|(id, v)| {
            let pref = serde_json::from_value::<VersionPref>(v).ok()?.clean();
            (!pref.is_empty()).then_some((id, pref))
        })
        .collect())
}

fn hunted_game<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    Ok(serde_json::Value::deserialize(d)?.as_str().filter(|id| !id.is_empty()).map(str::to_string))
}

pub fn clean_todo(list: &[String]) -> Vec<String> {
    let mut seen = BTreeSet::new();
    list.iter()
        .filter(|a| crate::achievement_guides::api_name_ok(a) && seen.insert(a.as_str()))
        .take(crate::achievement_guides::MAX_TODO)
        .cloned()
        .collect()
}

fn todo_lists<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, Vec<String>>, D::Error> {
    let raw = BTreeMap::<String, serde_json::Value>::deserialize(d)?;
    Ok(raw
        .into_iter()
        .filter_map(|(id, v)| {
            let list = clean_todo(&serde_json::from_value::<Vec<String>>(v).ok()?);
            (!list.is_empty()).then_some((id, list))
        })
        .collect())
}

/// Statuts relus en ignorant une valeur inconnue (fichier d'une version future) : sinon le
/// fichier entier serait illisible, donc remplacé par des préférences vides au prochain
/// enregistrement.
fn known_statuses<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, Status>, D::Error> {
    let raw = BTreeMap::<String, serde_json::Value>::deserialize(d)?;
    Ok(raw.into_iter().filter_map(|(id, v)| Some((id, serde_json::from_value(v).ok()?))).collect())
}

/// Alias relus et renettoyés (fichier modifié à la main) ; une entrée illisible est ignorée.
fn alias_lists<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, Vec<String>>, D::Error> {
    let raw = BTreeMap::<String, serde_json::Value>::deserialize(d)?;
    Ok(raw
        .into_iter()
        .filter_map(|(id, v)| {
            let list: Vec<String> = serde_json::from_value(v).ok()?;
            let list = crate::corrections::clean_alias_list(list.iter().map(String::as_str));
            (!list.is_empty()).then_some((id, list))
        })
        .collect())
}

/// Genres relus en écartant ceux qu'une version future aurait ajoutés à la liste.
fn genre_lists<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, Vec<String>>, D::Error> {
    let raw = BTreeMap::<String, serde_json::Value>::deserialize(d)?;
    Ok(raw
        .into_iter()
        .filter_map(|(id, v)| {
            let list = crate::corrections::known_genres(&serde_json::from_value::<Vec<String>>(v).ok()?);
            (!list.is_empty()).then_some((id, list))
        })
        .collect())
}

/// Réglages de l'application, modifiés depuis le menu de la zone de notification.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    /// Fermer la fenêtre la cache dans la zone de notification au lieu de quitter : le suivi des
    /// parties continue. Actif par défaut, « Quitter » du menu quitte vraiment.
    pub keep_in_tray: bool,
    /// Dernier choix « Lancer avec Windows ». L'entrée du registre fait foi, ce champ la reflète.
    pub launch_at_startup: bool,
    /// L'explication « Ludex tourne encore » a déjà été montrée à la première fermeture.
    pub tray_hint_shown: bool,
    /// Dossier des copies de sauvegardes, choisi avec le sélecteur natif. `None` : `Documents\Ludex\Sauvegardes`.
    pub saves_dir: Option<PathBuf>,
    /// Dossier des données lourdes (« D:\Ludex ») : cache des images et index des sauvegardes dans
    /// `Cache`, copies de sauvegardes dans `Sauvegardes` (`relocate.rs`). `None` : `%APPDATA%` et
    /// `Documents\Ludex\Sauvegardes`. Propre à ce PC (jamais repris d'un import).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data_dir: Option<PathBuf>,
    /// Copie des sauvegardes à la fin de chaque partie (une minute au moins). Active par défaut.
    pub auto_saves: bool,
    /// Raccourci clavier global qui ouvre la recherche rapide (`quick.rs`), au format du plugin
    /// (« Alt+Space », « Ctrl+Shift+L »). Vide : désactivé. Modifiable plus tard par un écran Paramètres.
    pub quick_shortcut: String,
    /// Mode canapé ouvert en vrai plein écran (F11 le quitte et y revient). Faux par défaut : le mode
    /// occupe la fenêtre agrandie, car certains écrans VRR (Samsung Odyssey G9) clignotent dès qu'une
    /// appli passe en plein écran. Se change dans les réglages du mode canapé.
    pub couch_fullscreen: bool,
    /// Écran de lancement « cinéma » montré au clic sur Jouer (image du jeu, logo, état de la
    /// partie). Actif par défaut ; coupé, un simple toast comme avant. Préférence de l'utilisateur :
    /// suit l'export.
    pub launch_screen: bool,
    /// Extrait vidéo joué derrière le jeu sur lequel on s'arrête (`clips.rs`). Actif par défaut.
    pub video_clips: bool,
    pub ask_resume: bool,
    /// Écran de premier lancement déjà vu. `None` : fichier d'avant ce réglage, tranché au
    /// démarrage par `welcome.rs` (un habitué ne le voit pas).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub welcome_shown: Option<bool>,
    #[serde(deserialize_with = "or_default", skip_serializing_if = "Option::is_none")]
    pub scan_allowed: Option<bool>,
    /// Versions bêta proposées en mise à jour (`update.rs`). `None` : pas de choix, le canal suit la
    /// version installée. Propre à ce PC (jamais repris d'un import).
    #[serde(deserialize_with = "or_default", skip_serializing_if = "Option::is_none")]
    pub beta_updates: Option<bool>,
    /// Dernière version dont les nouveautés ont été vues (`whats_new.rs`). `None` : aucune.
    #[serde(deserialize_with = "or_default", skip_serializing_if = "Option::is_none")]
    pub whats_new_seen: Option<String>,
    /// Thème de l'interface (écran Paramètres). Valeur inconnue : thème par défaut, sans perdre le reste.
    #[serde(deserialize_with = "or_default")]
    pub theme: Theme,
    /// Couleur d'accent de l'interface (écran Paramètres). Valeur inconnue : turquoise, sans perdre le reste.
    #[serde(deserialize_with = "or_default")]
    pub accent: Accent,
    /// Langue de l'interface (`i18n.rs`) : `system` (celle de Windows), `fr` ou `en`. Valeur
    /// inconnue : `system`, sans perdre le reste. Préférence de l'utilisateur : suit l'export.
    #[serde(deserialize_with = "or_default")]
    pub language: crate::i18n::Language,
    #[serde(deserialize_with = "or_default")]
    pub country: crate::country::Choice,
    /// Launchers dont les jeux sont écartés du scan (écran Paramètres). Valeur inconnue ignorée.
    #[serde(deserialize_with = "known_platforms")]
    pub disabled_sources: Vec<Platform>,
    /// Notifications Windows activées, par type (`notify.rs`). Type inconnu ignoré.
    pub notifications: crate::notify::Prefs,
    /// Statut Discord des parties lancées depuis Ludex (`discord.rs`). Faux par défaut : montrer
    /// à ses amis ce qu'on joue est un choix. Suit l'export.
    #[serde(deserialize_with = "or_default")]
    pub discord_presence: bool,
    /// Statut Discord sans le nom du jeu, ni son launcher, ni son image (« En jeu »).
    #[serde(deserialize_with = "or_default")]
    pub discord_hide_name: bool,
    /// Émulation (`library/emulation`) : dossiers de ROMs choisis (propres à ce PC) et émulateur
    /// choisi par console. Relu nettoyé : chemin invalide, console ou émulateur inconnu écartés.
    #[serde(deserialize_with = "emulation_prefs")]
    pub emulation: crate::library::emulation::Prefs,
    #[serde(deserialize_with = "game_dirs")]
    pub game_dirs: Vec<PathBuf>,
    /// Thèmes perso (`custom_theme.rs`) : couleurs `#RRGGBB` revérifiées à la relecture. Suivent l'export.
    #[serde(deserialize_with = "crate::custom_theme::read_list", skip_serializing_if = "Vec::is_empty")]
    pub custom_themes: Vec<crate::custom_theme::CustomTheme>,
    /// Thème perso appliqué (id de `custom_themes`), par-dessus `theme`. `None` : le thème de base.
    #[serde(deserialize_with = "or_default", skip_serializing_if = "Option::is_none")]
    pub custom_theme: Option<String>,
    /// Fond animé du mode canapé. Valeur inconnue : fixe, sans perdre le reste. Suit l'export.
    #[serde(deserialize_with = "or_default")]
    pub couch_backdrop: crate::custom_theme::CouchBackdrop,
    #[serde(deserialize_with = "or_default")]
    pub text_size: crate::accessibility::TextSize,
    #[serde(deserialize_with = "or_default")]
    pub motion: crate::accessibility::Motion,
    #[serde(deserialize_with = "or_on")]
    pub watch_giveaways: bool,
    #[serde(deserialize_with = "or_on")]
    pub watch_prices: bool,
    #[serde(deserialize_with = "or_on")]
    pub show_keyshops: bool,
    #[serde(deserialize_with = "or_default")]
    pub discover: bool,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    Dark,
    Light,
    System,
    Oled,
    Contrast,
    Dusk,
    Phosphor,
    Mist,
    Abyss,
    Ember,
    Grove,
    Arcade,
    Velvet,
    Sorbet,
    Lagoon,
    Citrus,
    Cartridge,
}

/// Couleur d'accent de l'interface (focus, boutons, barres, pastilles cochées) : turquoise par
/// défaut, celui du logo. Les valeurs de chaque accent dans chaque thème sont dans `tokens.css`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Accent {
    #[default]
    Turquoise,
    Blue,
    Violet,
    Pink,
    Green,
}

/// Valeur relue en gardant la valeur par défaut si elle est illisible (fichier d'une version future).
pub(crate) fn or_default<'de, D: Deserializer<'de>, T: Default + serde::de::DeserializeOwned>(d: D) -> Result<T, D::Error> {
    let raw = serde_json::Value::deserialize(d)?;
    Ok(serde_json::from_value(raw).unwrap_or_default())
}

fn or_on<'de, D: Deserializer<'de>>(d: D) -> Result<bool, D::Error> {
    Ok(serde_json::Value::deserialize(d)?.as_bool().unwrap_or(true))
}

/// Réglages de l'émulation relus et nettoyés (illisibles = vides).
fn emulation_prefs<'de, D: Deserializer<'de>>(d: D) -> Result<crate::library::emulation::Prefs, D::Error> {
    let prefs: crate::library::emulation::Prefs = or_default(d)?;
    Ok(prefs.clean())
}

fn game_dirs<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<PathBuf>, D::Error> {
    Ok(crate::library::folders::clean(or_default(d)?))
}

/// Launchers relus sans doublon, en ignorant ceux qu'une version future aurait ajoutés.
fn known_platforms<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<Platform>, D::Error> {
    let raw = Vec::<serde_json::Value>::deserialize(d).unwrap_or_default();
    let mut list: Vec<Platform> = Vec::new();
    for p in raw.into_iter().filter_map(|v| serde_json::from_value(v).ok()) {
        if !list.contains(&p) {
            list.push(p);
        }
    }
    Ok(list)
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            keep_in_tray: true,
            launch_at_startup: false,
            tray_hint_shown: false,
            saves_dir: None,
            data_dir: None,
            auto_saves: true,
            quick_shortcut: crate::quick::DEFAULT_SHORTCUT.to_string(),
            couch_fullscreen: false,
            launch_screen: true,
            video_clips: true,
            ask_resume: true,
            welcome_shown: None,
            scan_allowed: None,
            beta_updates: None,
            whats_new_seen: None,
            theme: Theme::Dark,
            accent: Accent::Turquoise,
            language: crate::i18n::Language::System,
            country: crate::country::Choice::System,
            disabled_sources: Vec::new(),
            notifications: crate::notify::Prefs::default(),
            discord_presence: false,
            discord_hide_name: false,
            emulation: crate::library::emulation::Prefs::default(),
            game_dirs: Vec::new(),
            custom_themes: Vec::new(),
            custom_theme: None,
            couch_backdrop: crate::custom_theme::CouchBackdrop::Still,
            text_size: crate::accessibility::TextSize::P100,
            motion: crate::accessibility::Motion::System,
            watch_giveaways: true,
            watch_prices: true,
            show_keyshops: true,
            discover: false,
        }
    }
}

pub(crate) fn write_synced(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = File::create(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

fn keep_unreadable(path: &Path, bytes: &[u8]) -> io::Result<PathBuf> {
    let stem = path.file_stem().unwrap_or_default().to_string_lossy();
    let mut copy = path.with_file_name(format!("{stem}.illisible.json"));
    let mut n = 1;
    while copy.exists() {
        if fs::read(&copy).is_ok_and(|kept| kept == bytes) {
            return Ok(copy);
        }
        n += 1;
        copy = path.with_file_name(format!("{stem}.illisible-{n}.json"));
    }
    write_synced(&copy, bytes)?;
    Ok(copy)
}

pub fn load_or_keep<T: DeserializeOwned + Default>(path: &Path) -> T {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(e) => {
            if e.kind() != io::ErrorKind::NotFound {
                log::error!("{name} impossible à lire : {e}");
            }
            return T::default();
        }
    };
    if bytes.trim_ascii().is_empty() {
        return T::default();
    }
    serde_json::from_slice(&bytes).unwrap_or_else(|e| {
        let place = format!("ligne {}, colonne {}", e.line(), e.column());
        match keep_unreadable(path, &bytes) {
            Ok(copy) => log::error!("{name} illisible ({place}), copie gardée : {}", copy.display()),
            Err(e) => log::error!("{name} illisible ({place}), copie impossible : {e}"),
        }
        T::default()
    })
}

impl UserData {
    pub fn load(path: &Path) -> Self {
        load_or_keep(path)
    }

    pub fn save(&self, path: &Path) -> Result<(), String> {
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir).map_err(|e| tr!("Dossier de données inaccessible : {e}", "Data folder unreachable: {e}"))?;
        }
        let text = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        let tmp = path.with_extension("json.tmp");
        write_synced(&tmp, text.as_bytes()).map_err(|e| tr!("Enregistrement impossible : {e}", "Couldn't save: {e}"))?;
        fs::rename(&tmp, path).map_err(|e| tr!("Enregistrement impossible : {e}", "Couldn't save: {e}"))
    }

    pub fn change<R>(&mut self, path: &Path, edit: impl FnOnce(&mut UserData) -> Result<R, String>) -> Result<R, String> {
        let before = self.clone();
        let result = edit(self).and_then(|out| self.save(path).map(|()| out));
        if result.is_err() {
            *self = before;
        }
        result
    }

    /// Ludex a déjà servi : une préférence retenue, ou l'explication de la zone de notification vue.
    pub fn has_history(&self) -> bool {
        self.settings.tray_hint_shown || self.has_content()
    }

    /// Quelque chose que l'utilisateur a choisi ou que Ludex a mesuré, réglages mis à part.
    pub fn has_content(&self) -> bool {
        !(self.favorites.is_empty()
            && self.hidden.is_empty()
            && self.shown.is_empty()
            && self.launched.is_empty()
            && self.playtime.is_empty()
            && self.manual.is_empty()
            && self.exes.is_empty()
            && self.titles.is_empty()
            && self.aliases.is_empty()
            && self.genres.is_empty()
            && self.covers.is_empty()
            && self.status.is_empty()
            && self.notes.is_empty()
            && self.reviews.is_empty()
            && self.resume.is_empty()
            && self.collections.is_empty()
            && self.wishlist.is_empty()
            && self.not_for_me.is_empty()
            && self.moved_ids.is_empty()
            && self.versions.is_empty()
            && self.launch_args.is_empty()
            && self.screens.is_empty()
            && self.achievement_todo.is_empty()
            && self.achievement_marks.is_empty()
            && self.achievement_goals.is_empty()
            && self.map_found.is_empty()
            && self.hunt.is_none())
    }

    pub fn set_favorite(&mut self, id: &str, value: bool) {
        if value {
            self.favorites.insert(id.to_string());
        } else {
            self.favorites.remove(id);
        }
    }

    pub fn set_hidden(&mut self, game: &Game, value: bool) {
        let id = game.id.clone();
        self.hidden.remove(&id);
        self.shown.remove(&id);
        match (value, game.is_tool) {
            (true, false) => drop(self.hidden.insert(id)),
            (false, true) => drop(self.shown.insert(id)),
            _ => {} // état par défaut : rien à retenir
        }
    }

    /// Ré-affiche tous les jeux masqués par l'utilisateur et renvoie leurs ids. Les outils
    /// (masqués d'office) restent dans « Masqués » : ce ne sont pas des choix de l'utilisateur.
    pub fn show_all_hidden(&mut self) -> Vec<String> {
        std::mem::take(&mut self.hidden).into_iter().collect()
    }

    pub fn record_launch(&mut self, id: &str) -> u64 {
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        self.launched.insert(id.to_string(), now);
        now
    }

    /// Note une partie suivie hors de Ludex, commencée à `at` (secondes Unix). La date ne recule jamais.
    pub fn record_outside(&mut self, id: &str, at: u64) {
        let last = self.launched.entry(id.to_string()).or_insert(at);
        *last = at.max(*last);
    }

    /// Ajoute une portion de session mesurée par Ludex.
    pub fn add_playtime(&mut self, id: &str, secs: u64) {
        if secs > 0 {
            let total = self.playtime.entry(id.to_string()).or_insert(0);
            *total = total.saturating_add(secs);
        }
    }

    pub fn set_playtime(&mut self, id: &str, secs: u64) {
        self.playtime.insert(id.to_string(), secs);
    }

    pub fn correct_playtime(&mut self, id: &str, before: u64, after: u64) {
        if let Some(total) = self.playtime.get_mut(id) {
            *total = total.saturating_sub(before).saturating_add(after);
        }
    }

    /// Ajoute un jeu à la main et renvoie son id. Le même exécutable ajouté de nouveau (jeu
    /// écarté parce que son fichier avait disparu) reprend son entrée et son id.
    pub fn add_manual(&mut self, exe: PathBuf, title: String) -> String {
        let id = manual::manual_id(&exe);
        self.manual.retain(|m| m.id != id);
        self.manual.push(ManualGame { id: id.clone(), exe, title, args: Vec::new() });
        id
    }

    /// Retire un jeu ajouté à la main. Son temps de jeu et sa date de lancement restent : ajouté
    /// de nouveau depuis le même exécutable, il les retrouve.
    pub fn remove_manual(&mut self, id: &str) -> bool {
        let before = self.manual.len();
        self.manual.retain(|m| m.id != id);
        self.favorites.remove(id);
        self.hidden.remove(id);
        self.manual.len() != before
    }

    /// Nouvel exécutable : remplace celui d'un jeu manuel, ou celui détecté pour un jeu « Autres ».
    pub fn set_exe(&mut self, id: &str, exe: PathBuf) {
        match self.manual.iter_mut().find(|m| m.id == id) {
            Some(m) => m.exe = exe,
            None => drop(self.exes.insert(id.to_string(), exe)),
        }
    }

    pub fn reset_exe(&mut self, id: &str) {
        self.exes.remove(id);
    }

    /// Nouveau titre. `None` : retour au titre d'origine (détecté, ou deviné depuis l'exécutable
    /// pour un jeu manuel).
    pub fn rename(&mut self, id: &str, title: Option<String>) {
        if let Some(m) = self.manual.iter_mut().find(|m| m.id == id) {
            m.title = title.unwrap_or_else(|| manual::guess_title(&m.exe));
            return;
        }
        match title {
            Some(t) => drop(self.titles.insert(id.to_string(), t)),
            None => drop(self.titles.remove(id)),
        }
    }

    /// Alias de recherche d'un jeu, déjà nettoyés. Liste vide : alias effacés.
    pub fn set_aliases(&mut self, id: &str, aliases: Vec<String>) {
        if aliases.is_empty() {
            self.aliases.remove(id);
        } else {
            self.aliases.insert(id.to_string(), aliases);
        }
    }

    /// Genres corrigés d'un jeu, déjà vérifiés. Liste vide : retour aux genres de Steam.
    pub fn set_genres(&mut self, id: &str, genres: Vec<String>) {
        if genres.is_empty() {
            self.genres.remove(id);
        } else {
            self.genres.insert(id.to_string(), genres);
        }
    }

    /// Genres corrigés posés sur un jeu, à appeler après sa fiche (`metadata.rs`).
    pub fn correct_genres(&self, game: &mut Game) {
        crate::corrections::apply_genres(game, self.genres.get(&game.id));
    }

    /// Statut de progression d'un jeu. `None` : aucun.
    pub fn set_status(&mut self, id: &str, status: Option<Status>) {
        match status {
            Some(s) => drop(self.status.insert(id.to_string(), s)),
            None => drop(self.status.remove(id)),
        }
    }

    /// Note perso d'un jeu, déjà nettoyée. `None` : note effacée.
    pub fn set_note(&mut self, id: &str, note: Option<String>) {
        match note {
            Some(n) => drop(self.notes.insert(id.to_string(), n)),
            None => drop(self.notes.remove(id)),
        }
    }

    pub fn set_review(&mut self, id: &str, review: Option<crate::review::Review>) {
        match review {
            Some(r) => drop(self.reviews.insert(id.to_string(), r)),
            None => drop(self.reviews.remove(id)),
        }
    }

    pub fn set_resume(&mut self, id: &str, book: crate::resume::Notebook) {
        if book.is_empty() {
            self.resume.remove(id);
        } else {
            self.resume.insert(id.to_string(), book);
        }
    }

    pub fn set_achievement_todo(&mut self, id: &str, todo: Vec<String>) {
        if todo.is_empty() {
            self.achievement_todo.remove(id);
        } else {
            self.achievement_todo.insert(id.to_string(), todo);
        }
    }

    pub fn set_achievement_marks(&mut self, id: &str, marks: crate::achievement_marks::Marks) {
        if marks.is_empty() {
            self.achievement_marks.remove(id);
        } else {
            self.achievement_marks.insert(id.to_string(), marks);
        }
    }

    pub fn set_achievement_goals(&mut self, id: &str, goals: Vec<crate::achievement_marks::Goal>) {
        if goals.is_empty() {
            self.achievement_goals.remove(id);
        } else {
            self.achievement_goals.insert(id.to_string(), goals);
        }
    }

    pub fn set_map_found(&mut self, id: &str, found: crate::game_maps::Found) {
        if found.is_empty() {
            self.map_found.remove(id);
        } else {
            self.map_found.insert(id.to_string(), found);
        }
    }

    pub fn set_version(&mut self, id: &str, pref: VersionPref) {
        if pref.is_empty() {
            self.versions.remove(id);
        } else {
            self.versions.insert(id.to_string(), pref);
        }
    }

    /// Options de lancement d'un jeu, déjà validées. `None` : options effacées.
    pub fn set_launch_args(&mut self, id: &str, args: Option<String>) {
        match args {
            Some(a) => drop(self.launch_args.insert(id.to_string(), a)),
            None => drop(self.launch_args.remove(id)),
        }
    }

    pub fn set_screen(&mut self, id: &str, prefs: crate::screen::ScreenPrefs) {
        if prefs.is_empty() {
            self.screens.remove(id);
        } else {
            self.screens.insert(id.to_string(), prefs);
        }
    }

    fn collection_mut(&mut self, id: &str) -> Result<&mut Collection, String> {
        self.collections.iter_mut().find(|c| c.id == id).ok_or_else(collection_gone)
    }

    /// Nom de collection nettoyé, différent de ceux des autres collections (casse ignorée).
    fn collection_name(&self, raw: &str, except: Option<&str>) -> Result<String, String> {
        let name = collections::clean_name(raw).ok_or(tr_str!("Donne un nom à la collection.", "Give the collection a name."))?;
        let lower = name.to_lowercase();
        match self.collections.iter().find(|c| Some(c.id.as_str()) != except && c.name.to_lowercase() == lower) {
            Some(c) => Err(tr!("La collection « {} » existe déjà.", "The collection \"{}\" already exists.", c.name)),
            None => Ok(name),
        }
    }

    /// Crée une collection vide et renvoie son id, généré ici (`seed` : heure en millisecondes).
    pub fn create_collection(&mut self, raw_name: &str, seed: u64) -> Result<String, String> {
        if self.collections.len() >= collections::MAX_COLLECTIONS {
            return Err(tr!("{} collections au plus.", "{} collections at most.", collections::MAX_COLLECTIONS));
        }
        let name = self.collection_name(raw_name, None)?;
        let id = collections::new_id(&self.collections, seed);
        self.collections.push(Collection { id: id.clone(), name, games: Vec::new(), rules: None });
        Ok(id)
    }

    /// Crée une collection automatique et renvoie son id.
    pub fn create_smart_collection(&mut self, raw_name: &str, rules: SmartRules, seed: u64) -> Result<String, String> {
        let rules = usable_rules(rules)?;
        let id = self.create_collection(raw_name, seed)?;
        self.collection_mut(&id)?.rules = Some(rules);
        Ok(id)
    }

    /// Change le nom et les critères d'une collection automatique.
    pub fn update_smart_collection(&mut self, id: &str, raw_name: &str, rules: SmartRules) -> Result<(), String> {
        let rules = usable_rules(rules)?;
        let name = self.collection_name(raw_name, Some(id))?;
        let c = self.collection_mut(id)?;
        if c.rules.is_none() {
            return Err(tr!("Cette collection n'est pas automatique.", "This collection is not automatic."));
        }
        c.name = name;
        c.rules = Some(rules);
        Ok(())
    }

    pub fn rename_collection(&mut self, id: &str, raw_name: &str) -> Result<(), String> {
        let name = self.collection_name(raw_name, Some(id))?;
        self.collection_mut(id)?.name = name;
        Ok(())
    }

    pub fn delete_collection(&mut self, id: &str) -> Result<Collection, String> {
        let i = self.collections.iter().position(|c| c.id == id).ok_or_else(collection_gone)?;
        Ok(self.collections.remove(i))
    }

    /// Ajoute un jeu à une collection (à la fin, sans doublon) ou l'en retire.
    pub fn set_in_collection(&mut self, collection: &str, game: &str, value: bool) -> Result<(), String> {
        let c = self.collection_mut(collection)?;
        if c.rules.is_some() {
            return Err(tr!("Cette collection est automatique : ses critères choisissent les jeux.", "This collection is automatic: its criteria pick the games."));
        }
        let present = c.games.iter().any(|g| g == game);
        if value && !present {
            c.games.push(game.to_string());
        } else if !value {
            c.games.retain(|g| g != game);
        }
        Ok(())
    }

    /// Image perso choisie (`Some`) ou retirée (`None`). Renvoie l'ancien choix.
    pub fn set_cover(&mut self, id: &str, kind: Kind, value: Option<Picked>) -> Option<Picked> {
        let entry = self.covers.entry(id.to_string()).or_default();
        let old = entry.get(kind).cloned();
        entry.set(kind, value);
        if entry.is_empty() {
            self.covers.remove(id);
        }
        old
    }

    pub fn knows(&self, id: &str) -> bool {
        self.favorites.contains(id)
            || self.hidden.contains(id)
            || self.shown.contains(id)
            || self.launched.contains_key(id)
            || self.playtime.contains_key(id)
            || self.exes.contains_key(id)
            || self.titles.contains_key(id)
            || self.aliases.contains_key(id)
            || self.genres.contains_key(id)
            || self.covers.contains_key(id)
            || self.status.contains_key(id)
            || self.notes.contains_key(id)
            || self.reviews.contains_key(id)
            || self.resume.contains_key(id)
            || self.launch_args.contains_key(id)
            || self.screens.contains_key(id)
            || self.achievement_todo.contains_key(id)
            || self.achievement_marks.contains_key(id)
            || self.achievement_goals.contains_key(id)
            || self.map_found.contains_key(id)
            || self.hunt.as_deref() == Some(id)
            || self.versions.contains_key(id)
            || self.collections.iter().any(|c| c.games.iter().any(|g| g == id))
    }

    /// Jeux manuels et corrections de l'utilisateur, appliqués à une bibliothèque scannée.
    pub fn customize(&self, games: &mut Vec<Game>) {
        // D'abord l'id d'origine des jeux déplacés : les corrections suivantes sont rangées par id.
        crate::game_move::apply_moved(games, &self.moved_ids);
        crate::game_move::keep_other_ids(games, self);
        manual::customize(games, &Custom { manual: &self.manual, exes: &self.exes, titles: &self.titles });
    }

    /// Reporte les préférences sur un jeu détecté.
    pub fn apply(&self, game: &mut Game) {
        game.favorite = self.favorites.contains(&game.id);
        game.status = self.status.get(&game.id).copied();
        game.note = self.notes.get(&game.id).cloned();
        game.review = self.reviews.get(&game.id).cloned();
        game.resume = self.resume.get(&game.id).cloned();
        game.hunted = self.hunt.as_deref() == Some(game.id.as_str());
        game.aliases = self.aliases.get(&game.id).cloned().unwrap_or_default();
        let version = self.versions.get(&game.id).cloned().unwrap_or_default();
        game.link = version.link;
        game.separate = version.separate;
        game.preferred = version.preferred;
        // Options gardées même si le launcher les refuse aujourd'hui (Galaxy installé depuis),
        // mais ni montrées ni utilisées tant qu'il les refuse.
        game.launch_args_refusal = crate::launch_args::refusal(game).map(String::from);
        game.launch_args = if game.launch_args_refusal.is_none() { self.launch_args.get(&game.id).cloned() } else { None };
        game.hidden = if game.is_tool { !self.shown.contains(&game.id) } else { self.hidden.contains(&game.id) };
        if let Some(&ts) = self.launched.get(&game.id) {
            game.last_played = Some(game.last_played.map_or(ts, |l| l.max(ts)));
        }
        // Le chiffre du launcher prime : celui de Ludex ne s'y ajoute jamais.
        if game.playtime_source != Some(PlaytimeSource::Launcher)
            && let Some(&secs) = self.playtime.get(&game.id)
        {
            game.playtime_minutes = Some((secs + 30) / 60);
            game.playtime_source = Some(PlaytimeSource::Ludex);
        }
    }
}

pub fn file_in(dir: PathBuf) -> PathBuf {
    dir.join("user-data.json")
}

/// Critères nettoyés, refusés s'il n'en reste aucun.
fn usable_rules(rules: SmartRules) -> Result<SmartRules, String> {
    let rules = rules.clean();
    if rules.is_empty() { Err(tr!("Choisis au moins un critère.", "Pick at least one criterion.")) } else { Ok(rules) }
}

/// Collection supprimée entre-temps (autre fenêtre, import).
fn collection_gone() -> String {
    tr!("Cette collection n'existe plus.", "This collection no longer exists.")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{Launch, Platform};

    fn game(id: &str, tool: bool) -> Game {
        let mut g = Game::new(Platform::Steam, id, "Jeu", Launch::Uri(String::new()));
        g.is_tool = tool;
        g
    }

    const FOLDERS: [&str; 4] = ["Éloïse d'Été", "Jean Dupont", "山田 太郎", "İbrahim Şahin"];

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ludex-store-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn files(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
        names.sort();
        names
    }

    #[test]
    fn a_change_refused_or_not_written_leaves_the_memory_as_it_was() {
        let dir = temp("change");
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("user-data.json");
        let mut data = UserData::default();
        let like = |id: &'static str| {
            move |d: &mut UserData| {
                d.set_favorite(id, true);
                Ok(())
            }
        };
        data.change(&file, like("steam:1")).unwrap();
        assert!(UserData::load(&file).favorites.contains("steam:1"));

        let refused: Result<(), String> = data.change(&file, |d| {
            d.set_favorite("steam:2", true);
            Err("non".into())
        });
        assert_eq!(refused, Err("non".into()));
        assert!(data.change(&file.join("impossible.json"), like("steam:3")).is_err());
        assert_eq!(data.favorites, BTreeSet::from(["steam:1".to_string()]));
        assert_eq!(UserData::load(&file).favorites, data.favorites);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn every_field_kept_by_game_counts_as_content() {
        assert!(!UserData::default().has_content());
        let goal = crate::achievement_marks::Goal::new("Finir sans mourir").unwrap();
        for (field, value) in [
            ("favorites", serde_json::json!(["steam:1"])),
            ("playtime", serde_json::json!({ "steam:1": 60 })),
            ("launchArgs", serde_json::json!({ "steam:1": "-windowed" })),
            ("screens", serde_json::json!({ "steam:1": { "hdr": true } })),
            ("resume", serde_json::json!({ "steam:1": { "entries": [{ "at": 5, "text": "au pont" }] } })),
            ("achievementTodo", serde_json::json!({ "steam:1": ["ACH_1"] })),
            ("achievementMarks", serde_json::json!({ "steam:1": { "ACH_1": { "doneAt": 5 } } })),
            ("achievementGoals", serde_json::json!({ "steam:1": [goal] })),
            ("mapFound", serde_json::json!({ "steam:1": ["0a1b2c3d"] })),
            ("versions", serde_json::json!({ "steam:1": { "separate": true } })),
            ("hunt", serde_json::json!("steam:1")),
        ] {
            let data: UserData = serde_json::from_value(serde_json::json!({ field: value })).unwrap();
            assert!(data.has_content(), "{field}");
            assert!(data.knows("steam:1"), "{field}");
        }
    }

    #[test]
    fn one_hunted_game_at_a_time_and_a_damaged_one_is_ignored() {
        let mut data = UserData { hunt: Some("steam:1".into()), ..UserData::default() };
        let (mut first, mut second) = (game("1", false), game("2", false));
        data.apply(&mut first);
        assert!(first.hunted);
        data.hunt = Some("steam:2".into());
        data.apply(&mut first);
        data.apply(&mut second);
        assert_eq!((first.hunted, second.hunted), (false, true));

        let read = |text: &str| serde_json::from_str::<UserData>(text).unwrap();
        assert_eq!(read(&serde_json::to_string(&data).unwrap()).hunt.as_deref(), Some("steam:2"));
        for damaged in [r#"{"favorites":["steam:1"],"hunt":12}"#, r#"{"favorites":["steam:1"],"hunt":""}"#, r#"{"favorites":["steam:1"],"hunt":null}"#] {
            let data = read(damaged);
            assert_eq!((data.hunt, data.favorites.len()), (None, 1));
        }
        assert!(!serde_json::to_string(&UserData::default()).unwrap().contains("hunt"));
    }

    #[test]
    fn preferences_survive_any_user_folder_name() {
        let root = temp("dossiers");
        for folder in FOLDERS {
            let path = root.join(folder).join("AppData").join("user-data.json");
            assert!(UserData::load(&path).favorites.is_empty());
            let mut data = UserData::default();
            data.set_favorite("steam:620", true);
            data.save(&path).unwrap();
            assert!(UserData::load(&path).favorites.contains("steam:620"), "{folder}");
            assert_eq!(files(path.parent().unwrap()), ["user-data.json"]);
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn absent_or_empty_preferences_are_defaults_without_a_copy() {
        let root = temp("vide");
        let path = root.join("user-data.json");
        assert!(!UserData::load(&path).has_history());
        assert!(!root.exists());
        fs::create_dir_all(&root).unwrap();
        fs::write(&path, "  \r\n").unwrap();
        assert!(!UserData::load(&path).has_history());
        assert_eq!(files(&root), ["user-data.json"]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn damaged_preferences_are_kept_aside_before_the_next_save() {
        let root = temp("abîmé");
        fs::create_dir_all(&root).unwrap();
        let path = root.join("user-data.json");
        let cut = br#"{"favorites":["steam:620"],"notes":{"steam:620":"Fin"#;
        let zeros = [0u8; 64];
        for damaged in [cut.as_slice(), zeros.as_slice(), cut.as_slice()] {
            fs::write(&path, damaged).unwrap();
            UserData::load(&path).save(&path).unwrap();
        }
        assert_eq!(files(&root), ["user-data.illisible-2.json", "user-data.illisible.json", "user-data.json"]);
        assert_eq!(fs::read(root.join("user-data.illisible.json")).unwrap(), cut);
        assert_eq!(fs::read(root.join("user-data.illisible-2.json")).unwrap(), zeros);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn tools_are_hidden_until_shown() {
        let mut data = UserData::default();
        let mut tool = game("431960", true);
        data.apply(&mut tool);
        assert!(tool.hidden);

        data.set_hidden(&tool, false);
        data.apply(&mut tool);
        assert!(!tool.hidden);
        assert!(data.hidden.is_empty());
    }

    #[test]
    fn games_can_be_hidden_and_favorited() {
        let mut data = UserData::default();
        let mut g = game("730", false);
        data.set_hidden(&g, true);
        data.set_favorite(&g.id, true);
        data.apply(&mut g);
        assert!(g.hidden && g.favorite);

        data.set_hidden(&g, false);
        data.apply(&mut g);
        assert!(!g.hidden);
    }

    #[test]
    fn launch_keeps_most_recent_date() {
        let mut data = UserData::default();
        let mut g = game("730", false);
        g.last_played = Some(u64::MAX);
        let ts = data.record_launch(&g.id);
        data.apply(&mut g);
        assert_eq!(g.last_played, Some(u64::MAX));

        let mut other = game("440", false);
        data.record_launch(&other.id);
        data.apply(&mut other);
        assert!(other.last_played.unwrap() >= ts);
    }

    #[test]
    fn launch_args_are_kept_and_shown_only_where_accepted() {
        let mut data = UserData::default();
        let mut steam = game("730", false);
        data.set_launch_args(&steam.id, Some("-novid".into()));
        data.apply(&mut steam);
        assert_eq!(steam.launch_args.as_deref(), Some("-novid"));
        assert_eq!(steam.launch_args_refusal, None);

        // Launcher qui refuse : options gardées dans le fichier, ni montrées ni utilisées.
        let mut epic = Game::new(Platform::Epic, "Sugar", "Rocket League", Launch::Uri(String::new()));
        data.set_launch_args(&epic.id, Some("-novid".into()));
        data.apply(&mut epic);
        assert_eq!(epic.launch_args, None);
        assert!(epic.launch_args_refusal.is_some());
        assert!(data.launch_args.contains_key("epic:Sugar"));

        let json = serde_json::to_string(&data).unwrap();
        let back: UserData = serde_json::from_str(&json).unwrap();
        assert_eq!(back.launch_args.get("steam:730").map(String::as_str), Some("-novid"));

        data.set_launch_args(&steam.id, None);
        data.apply(&mut steam);
        assert_eq!(steam.launch_args, None);
    }

    #[test]
    fn ludex_playtime_accumulates_without_overriding_launcher() {
        let mut data = UserData::default();
        data.add_playtime("epic:Sugar", 60);
        data.add_playtime("epic:Sugar", 60);
        data.add_playtime("epic:Sugar", 29);
        data.add_playtime("epic:Sugar", 0);
        assert_eq!(data.playtime.get("epic:Sugar"), Some(&149));

        let mut epic = Game::new(Platform::Epic, "Sugar", "Rocket League", Launch::Uri(String::new()));
        data.apply(&mut epic);
        assert_eq!(epic.playtime_minutes, Some(2)); // 149 s arrondies à la minute
        assert_eq!(epic.playtime_source, Some(PlaytimeSource::Ludex));
        // Appliquer de nouveau (après une autre session) met le chiffre à jour.
        data.add_playtime("epic:Sugar", 3600);
        data.apply(&mut epic);
        assert_eq!(epic.playtime_minutes, Some(62));

        // Le launcher a son propre chiffre : celui de Ludex est ignoré, jamais additionné.
        let mut steam = game("730", false);
        steam.set_launcher_playtime(6230, None);
        data.add_playtime(&steam.id, 600);
        data.apply(&mut steam);
        assert_eq!(steam.playtime_minutes, Some(6230));
        assert_eq!(steam.playtime_source, Some(PlaytimeSource::Launcher));

        // Jamais mesuré : inconnu.
        let mut other = game("440", false);
        data.apply(&mut other);
        assert_eq!(other.playtime_minutes, None);
    }

    #[test]
    fn grouping_versions_never_touches_the_other_data() {
        let mut data = UserData::default();
        data.set_favorite("epic:Min", true);
        data.set_status("steam:1145360", Some(Status::Done));
        data.set_note("epic:Min", Some("save Epic".into()));
        data.add_playtime("epic:Min", 7200);
        let before = serde_json::to_value(&data).unwrap();
        assert!(before.get("versions").is_none());

        let link = VersionPref { link: Some("v-abc".into()), ..VersionPref::default() };
        data.set_version("epic:Min", VersionPref { preferred: true, ..link.clone() });
        data.set_version("steam:1145360", link);
        let mut game = Game::new(Platform::Epic, "Min", "Hades", Launch::Uri(String::new()));
        data.apply(&mut game);
        assert_eq!((game.link.as_deref(), game.separate, game.preferred), (Some("v-abc"), false, true));
        assert_eq!(game.playtime_minutes, Some(120));

        let mut grouped = serde_json::to_value(&data).unwrap();
        grouped.as_object_mut().unwrap().remove("versions");
        assert_eq!(grouped, before);

        data.set_version("epic:Min", VersionPref::default());
        data.set_version("steam:1145360", VersionPref::default());
        assert_eq!(serde_json::to_value(&data).unwrap(), before);
    }

    #[test]
    fn unreadable_version_choices_are_ignored_alone() {
        let data: UserData = serde_json::from_str(
            r#"{"favorites":["steam:1"],"versions":{"steam:1":{"link":"v-ok1"},"steam:2":{"link":"../x","separate":true},"steam:3":{"link":"V-NON"},"steam:4":12,"steam:5":{"preferred":true,"later":1}}}"#,
        )
        .unwrap();
        assert!(data.favorites.contains("steam:1"));
        assert_eq!(data.versions.keys().collect::<Vec<_>>(), ["steam:1", "steam:2", "steam:5"]);
        assert_eq!(data.versions["steam:2"], VersionPref { separate: true, ..VersionPref::default() });
        assert!(!valid_link("v-") && !valid_link(&format!("v-{}", "a".repeat(40))));
    }

    #[test]
    fn a_corrected_session_moves_the_total() {
        let mut data = UserData::default();
        data.correct_playtime("epic:Sugar", 600, 60);
        assert!(data.playtime.is_empty());
        data.set_playtime("epic:Sugar", 10_000);
        data.correct_playtime("epic:Sugar", 9000, 1200);
        assert_eq!(data.playtime.get("epic:Sugar"), Some(&2200));
        data.correct_playtime("epic:Sugar", 9000, 0);
        assert_eq!(data.playtime.get("epic:Sugar"), Some(&0));
    }

    #[test]
    fn old_files_without_playtime_still_load() {
        let data: UserData = serde_json::from_str(r#"{"favorites":["steam:730"],"launched":{"steam:730":1}}"#).unwrap();
        assert!(data.playtime.is_empty() && data.favorites.contains("steam:730"));
    }

    #[test]
    fn manual_games_and_corrections_round_trip() {
        let path = std::env::temp_dir().join(format!("ludex-test-manual-{}.json", std::process::id()));
        let mut data = UserData::default();
        let exe = PathBuf::from(r"D:\Emu\Dolphin\Dolphin.exe");
        let id = data.add_manual(exe.clone(), "Dolphin".into());
        // Même exécutable de nouveau : même id, pas de doublon.
        assert_eq!(data.add_manual(exe.clone(), "Dolphin 2".into()), id);
        assert_eq!(data.manual.len(), 1);
        data.set_favorite(&id, true);
        data.add_playtime(&id, 600);
        data.set_exe(&id, PathBuf::from(r"D:\Emu\Dolphin\DolphinQt.exe"));
        data.set_exe("other:e-jeux-frostpunk", PathBuf::from(r"E:\Jeux\Frostpunk\bin\Frostpunk.exe"));
        data.rename(&id, Some("Wii".into()));
        data.rename("other:e-jeux-ck", Some("Crusader Kings III".into()));
        data.save(&path).unwrap();

        let mut loaded = UserData::load(&path);
        assert_eq!(loaded.manual[0].id, id); // l'id ne suit pas l'exécutable
        assert_eq!(loaded.manual[0].exe, PathBuf::from(r"D:\Emu\Dolphin\DolphinQt.exe"));
        assert_eq!(loaded.manual[0].title, "Wii");
        assert!(loaded.exes.contains_key("other:e-jeux-frostpunk") && !loaded.exes.contains_key(&id));
        assert_eq!(loaded.titles.get("other:e-jeux-ck").map(String::as_str), Some("Crusader Kings III"));

        loaded.rename("other:e-jeux-ck", None);
        assert!(loaded.titles.is_empty());
        assert!(loaded.remove_manual(&id));
        assert!(!loaded.remove_manual(&id));
        assert!(loaded.manual.is_empty() && !loaded.favorites.contains(&id));
        assert_eq!(loaded.playtime.get(&id), Some(&600)); // gardé pour un nouvel ajout
        let _ = fs::remove_file(path);
    }

    #[test]
    fn files_without_manual_games_still_load() {
        let data: UserData = serde_json::from_str(r#"{"favorites":[],"playtime":{"epic:Sugar":60}}"#).unwrap();
        assert!(data.manual.is_empty() && data.exes.is_empty() && data.titles.is_empty());
        let one: UserData = serde_json::from_str(r#"{"manual":[{"id":"other:manual-1","exe":"D:\\a.exe","title":"A"}]}"#).unwrap();
        assert!(one.manual[0].args.is_empty());
    }

    #[test]
    fn settings_default_to_tray_without_autostart() {
        let s = UserData::default().settings;
        assert!(s.keep_in_tray && !s.launch_at_startup && !s.tray_hint_shown);
        assert!(s.auto_saves && s.saves_dir.is_none() && s.data_dir.is_none() && s.welcome_shown.is_none() && s.scan_allowed.is_none());
        assert!(!s.couch_fullscreen && s.launch_screen && s.beta_updates.is_none());
        assert_eq!(s.quick_shortcut, "Alt+Space");
        assert!(!UserData::default().has_history());
        // Fichier d'avant les réglages, ou réglages incomplets : valeurs par défaut.
        let old: UserData = serde_json::from_str(r#"{"favorites":["steam:730"]}"#).unwrap();
        assert_eq!(old.settings, Settings::default());
        let partial: UserData = serde_json::from_str(r#"{"settings":{"launchAtStartup":true}}"#).unwrap();
        assert!(partial.settings.keep_in_tray && partial.settings.launch_at_startup && partial.settings.launch_screen && partial.settings.video_clips);
        assert_eq!(partial.settings.quick_shortcut, "Alt+Space");
        // Raccourci désactivé par l'utilisateur : la chaîne vide est gardée telle quelle.
        let off: UserData = serde_json::from_str(r#"{"settings":{"quickShortcut":""}}"#).unwrap();
        assert!(off.settings.quick_shortcut.is_empty());
        // Canal des mises à jour illisible : pas de choix, le reste est gardé.
        let odd: UserData = serde_json::from_str(r#"{"settings":{"betaUpdates":"nightly","launchScreen":false}}"#).unwrap();
        assert!(odd.settings.beta_updates.is_none() && !odd.settings.launch_screen);
    }

    #[test]
    fn theme_and_disabled_sources_survive_unknown_values() {
        let s = UserData::default().settings;
        assert_eq!(s.theme, Theme::Dark);
        assert!(s.disabled_sources.is_empty());
        let read: UserData = serde_json::from_str(r#"{"settings":{"theme":"system","disabledSources":["epic","riot","epic"]}}"#).unwrap();
        assert_eq!(read.settings.theme, Theme::System);
        assert_eq!(read.settings.disabled_sources, [Platform::Epic, Platform::Riot]);
        // Fichier d'une version future : le thème inconnu revient au défaut, le launcher inconnu est
        // oublié, et le reste du fichier (favoris, autres réglages) est gardé.
        let future: UserData = serde_json::from_str(
            r#"{"favorites":["steam:730"],"settings":{"theme":"sepia","disabledSources":["inconnu","gog"],"autoSaves":false,"notifications":{"promos":true,"news":false}}}"#,
        )
        .unwrap();
        assert_eq!(future.settings.theme, Theme::Dark);
        assert!(!future.settings.notifications.news && future.settings.notifications.download, "type inconnu ignoré");
        let odd: UserData = serde_json::from_str(r#"{"favorites":["a"],"settings":{"notifications":"tout"}}"#).unwrap();
        assert!(odd.favorites.contains("a") && odd.settings.notifications == crate::notify::Prefs::default());
        assert_eq!(future.settings.disabled_sources, [Platform::Gog]);
        assert!(!future.settings.auto_saves && future.favorites.contains("steam:730"));
        let text = serde_json::to_string(&read.settings).unwrap();
        assert!(text.contains(r#""theme":"system""#) && text.contains(r#""disabledSources":["epic","riot"]"#), "{text}");
        for (name, theme) in [
            ("oled", Theme::Oled),
            ("contrast", Theme::Contrast),
            ("dusk", Theme::Dusk),
            ("phosphor", Theme::Phosphor),
            ("mist", Theme::Mist),
            ("abyss", Theme::Abyss),
            ("ember", Theme::Ember),
            ("grove", Theme::Grove),
            ("arcade", Theme::Arcade),
            ("velvet", Theme::Velvet),
            ("sorbet", Theme::Sorbet),
            ("lagoon", Theme::Lagoon),
            ("citrus", Theme::Citrus),
            ("cartridge", Theme::Cartridge),
        ] {
            let read: UserData = serde_json::from_str(&format!(r#"{{"settings":{{"theme":"{name}"}}}}"#)).unwrap();
            assert_eq!(read.settings.theme, theme);
            let text = serde_json::to_string(&read.settings).unwrap();
            assert!(text.contains(&format!(r#""theme":"{name}""#)), "{text}");
        }
        let upper: UserData = serde_json::from_str(r#"{"settings":{"theme":"OLED"}}"#).unwrap();
        assert_eq!(upper.settings.theme, Theme::Dark);
        let paper: UserData = serde_json::from_str(r#"{"settings":{"theme":"paper","accent":"blue"}}"#).unwrap();
        assert_eq!((paper.settings.theme, paper.settings.accent), (Theme::Dark, Accent::Blue));
    }

    #[test]
    fn accent_survives_unknown_values() {
        assert_eq!(UserData::default().settings.accent, Accent::Turquoise);
        for (name, accent) in [
            ("turquoise", Accent::Turquoise),
            ("blue", Accent::Blue),
            ("violet", Accent::Violet),
            ("pink", Accent::Pink),
            ("green", Accent::Green),
        ] {
            let read: UserData = serde_json::from_str(&format!(r#"{{"settings":{{"accent":"{name}"}}}}"#)).unwrap();
            assert_eq!(read.settings.accent, accent);
            let text = serde_json::to_string(&read.settings).unwrap();
            assert!(text.contains(&format!(r#""accent":"{name}""#)), "{text}");
        }
        // Fichier d'une version future : accent inconnu (ou d'un autre type) = turquoise, le reste gardé.
        let future: UserData = serde_json::from_str(
            r#"{"favorites":["steam:730"],"settings":{"accent":"sepia","theme":"light","autoSaves":false}}"#,
        )
        .unwrap();
        assert_eq!(future.settings.accent, Accent::Turquoise);
        assert_eq!(future.settings.theme, Theme::Light);
        assert!(!future.settings.auto_saves && future.favorites.contains("steam:730"));
        let odd: UserData = serde_json::from_str(r#"{"settings":{"accent":3,"theme":"oled"}}"#).unwrap();
        assert_eq!((odd.settings.accent, odd.settings.theme), (Accent::Turquoise, Theme::Oled));
        let upper: UserData = serde_json::from_str(r#"{"settings":{"accent":"Blue"}}"#).unwrap();
        assert_eq!(upper.settings.accent, Accent::Turquoise);
        // Fichier d'avant ce réglage : turquoise.
        let old: UserData = serde_json::from_str(r#"{"settings":{"theme":"dark"}}"#).unwrap();
        assert_eq!(old.settings.accent, Accent::Turquoise);
    }

    #[test]
    fn stores_are_watched_unless_turned_off() {
        let old: UserData = serde_json::from_str(r#"{"settings":{"theme":"light"}}"#).unwrap();
        assert!(old.settings.watch_giveaways && old.settings.watch_prices && old.settings.show_keyshops);
        let off: UserData = serde_json::from_str(r#"{"settings":{"watchGiveaways":false,"watchPrices":"non"}}"#).unwrap();
        assert!(!off.settings.watch_giveaways && off.settings.watch_prices);
        assert!(serde_json::to_string(&off).unwrap().contains(r#""watchGiveaways":false"#));
    }

    #[test]
    fn country_survives_odd_values() {
        let read = |country: &str| serde_json::from_str::<UserData>(&format!(r#"{{"settings":{{"country":{country},"theme":"light"}}}}"#)).unwrap().settings;
        assert_eq!(serde_json::to_string(&read(r#""BR""#).country).unwrap(), r#""BR""#);
        for odd in [r#""ZZ""#, "7", "null"] {
            let settings = read(odd);
            assert_eq!((settings.country, settings.theme), (crate::country::Choice::System, Theme::Light));
        }
    }

    #[test]
    fn discord_presence_is_off_by_default_and_survives_odd_values() {
        let d = UserData::default();
        assert!(!d.settings.discord_presence && !d.settings.discord_hide_name);
        let old: UserData = serde_json::from_str(r#"{"settings":{"theme":"light"}}"#).unwrap();
        assert!(!old.settings.discord_presence);
        let on: UserData = serde_json::from_str(r#"{"settings":{"discordPresence":true,"discordHideName":true}}"#).unwrap();
        assert!(on.settings.discord_presence && on.settings.discord_hide_name);
        let text = serde_json::to_string(&on).unwrap();
        assert!(text.contains(r#""discordPresence":true"#) && text.contains(r#""discordHideName":true"#), "{text}");
        // Valeur illisible (version future) : désactivé, sans perdre le reste.
        let odd: UserData = serde_json::from_str(r#"{"favorites":["steam:730"],"settings":{"discordPresence":"oui","theme":"oled"}}"#).unwrap();
        assert!(!odd.settings.discord_presence);
        assert_eq!(odd.settings.theme, Theme::Oled);
        assert!(odd.favorites.contains("steam:730"));
    }

    #[test]
    fn show_all_hidden_keeps_tools_hidden() {
        let mut data = UserData::default();
        let tool = game("431960", true);
        data.set_hidden(&game("730", false), true);
        data.set_hidden(&game("440", false), true);
        data.set_hidden(&tool, false); // outil ré-affiché : reste ré-affiché
        assert_eq!(data.show_all_hidden(), ["steam:440", "steam:730"]);
        assert!(data.hidden.is_empty() && data.shown.contains("steam:431960"));
        assert!(data.show_all_hidden().is_empty());
    }

    #[test]
    fn status_and_note_are_applied_and_saved() {
        let path = std::env::temp_dir().join(format!("ludex-test-progress-{}.json", std::process::id()));
        let mut data = UserData::default();
        data.set_status("steam:730", Some(Status::Playing));
        data.set_status("steam:440", Some(Status::Done));
        data.set_note("steam:730", collections::clean_note("  Rang  Or \n visé "));
        data.set_review("steam:730", crate::review::Review { overall: Some(90), ..Default::default() }.clean());
        data.save(&path).unwrap();

        let mut loaded = UserData::load(&path);
        let mut g = game("730", false);
        loaded.apply(&mut g);
        assert_eq!(g.review.as_ref().and_then(|r| r.overall), Some(90));
        loaded.set_review("steam:730", None);
        assert!(loaded.reviews.is_empty());
        assert_eq!(g.status, Some(Status::Playing));
        assert_eq!(g.note.as_deref(), Some("Rang Or visé"));
        assert!(fs::read_to_string(&path).unwrap().contains(r#""steam:440": "done""#));

        loaded.set_status("steam:730", None);
        loaded.set_note("steam:730", None);
        loaded.apply(&mut g);
        assert_eq!((g.status, g.note), (None, None));
        let _ = fs::remove_file(path);
    }

    #[test]
    fn custom_covers_are_set_reset_and_saved() {
        let path = std::env::temp_dir().join(format!("ludex-test-covers-{}.json", std::process::id()));
        let mut data = UserData::default();
        let picked = |at| Picked::new("png", at);
        assert_eq!(data.set_cover("riot:valorant", Kind::Cover, Some(picked(1))), None);
        assert_eq!(data.set_cover("riot:valorant", Kind::Cover, Some(picked(2))), Some(picked(1)));
        data.set_cover("riot:valorant", Kind::Hero, Some(picked(3)));
        data.save(&path).unwrap();
        let loaded = UserData::load(&path);
        assert_eq!(loaded.covers.get("riot:valorant").and_then(|c| c.get(Kind::Hero)), Some(&picked(3)));
        // Jaquette d'origine : l'entrée disparaît quand plus rien n'est choisi.
        data.set_cover("riot:valorant", Kind::Cover, None);
        assert!(data.covers.contains_key("riot:valorant"));
        data.set_cover("riot:valorant", Kind::Hero, None);
        assert!(data.covers.is_empty());
        data.set_cover("steam:730", Kind::Hero, None);
        assert!(data.covers.is_empty());
        let _ = fs::remove_file(path);
    }

    #[test]
    fn collections_are_created_renamed_filled_and_deleted() {
        let mut data = UserData::default();
        let rpg = data.create_collection("  RPG  ", 1000).unwrap();
        assert_eq!(data.collections[0].name, "RPG");
        // Même nom (casse ignorée) ou nom vide : refusé.
        assert!(data.create_collection("rpg", 1000).unwrap_err().contains("existe déjà"));
        assert!(data.create_collection(" \u{200B} ", 1000).is_err());
        let coop = data.create_collection("Coop", 1000).unwrap();
        assert_ne!(rpg, coop); // même graine : id suivant

        data.set_in_collection(&rpg, "steam:730", true).unwrap();
        data.set_in_collection(&rpg, "steam:440", true).unwrap();
        data.set_in_collection(&rpg, "steam:730", true).unwrap();
        assert_eq!(data.collections[0].games, ["steam:730", "steam:440"]);
        data.set_in_collection(&rpg, "steam:730", false).unwrap();
        assert_eq!(data.collections[0].games, ["steam:440"]);
        assert!(data.set_in_collection("c-inconnue", "steam:730", true).is_err());

        assert!(data.rename_collection(&coop, "RPG").is_err());
        data.rename_collection(&rpg, "rpg").unwrap(); // sa propre casse : permis
        assert_eq!(data.collections[0].name, "rpg");

        let path = std::env::temp_dir().join(format!("ludex-test-collections-{}.json", std::process::id()));
        data.save(&path).unwrap();
        let mut loaded = UserData::load(&path);
        assert_eq!(loaded.collections, data.collections);
        assert_eq!(loaded.delete_collection(&rpg).unwrap().games, ["steam:440"]);
        assert!(loaded.delete_collection(&rpg).is_err());
        assert_eq!(loaded.collections.len(), 1);
        let _ = fs::remove_file(path);
    }

    #[test]
    fn smart_collections_keep_rules_instead_of_games() {
        let rules = |genre: &str| SmartRules { genres: vec![genre.into()], story_max: Some(20), ..Default::default() };
        let mut data = UserData::default();
        let id = data.create_smart_collection(" RPG courts ", rules("RPG"), 1000).unwrap();
        assert_eq!((data.collections[0].name.as_str(), &data.collections[0].rules), ("RPG courts", &Some(rules("RPG"))));
        // Sans critère, ou nom déjà pris : refusé, rien n'est créé.
        assert!(data.create_smart_collection("Vide", SmartRules::default(), 1000).is_err());
        assert!(data.create_smart_collection("rpg courts", rules("Action"), 1000).is_err());
        assert_eq!(data.collections.len(), 1);
        // Aucun jeu ne s'y range à la main.
        assert!(data.set_in_collection(&id, "steam:730", true).is_err());

        data.update_smart_collection(&id, "Action courts", rules("Action")).unwrap();
        assert_eq!((data.collections[0].name.as_str(), &data.collections[0].rules), ("Action courts", &Some(rules("Action"))));
        assert!(data.update_smart_collection(&id, "Action courts", SmartRules::default()).is_err());
        let plain = data.create_collection("Coop", 1000).unwrap();
        assert!(data.update_smart_collection(&plain, "Coop", rules("RPG")).is_err());

        let path = std::env::temp_dir().join(format!("ludex-test-smart-collections-{}.json", std::process::id()));
        data.save(&path).unwrap();
        assert_eq!(UserData::load(&path).collections, data.collections);
        let _ = fs::remove_file(path);
    }

    #[test]
    fn collections_are_limited() {
        let mut data = UserData::default();
        for i in 0..collections::MAX_COLLECTIONS {
            data.create_collection(&format!("C{i}"), 0).unwrap();
        }
        assert!(data.create_collection("Une de trop", 0).is_err());
    }

    #[test]
    fn files_without_progress_still_load() {
        let data: UserData = serde_json::from_str(r#"{"favorites":["steam:730"]}"#).unwrap();
        assert!(data.status.is_empty() && data.notes.is_empty() && data.collections.is_empty());
        // Statut inconnu (version future) : ignoré, le reste du fichier est gardé.
        let future: UserData =
            serde_json::from_str(r#"{"favorites":["steam:730"],"status":{"steam:730":"wishlist","steam:440":"done"}}"#).unwrap();
        assert!(future.favorites.contains("steam:730"));
        assert_eq!(future.status.len(), 1);
        assert_eq!(future.status.get("steam:440"), Some(&Status::Done));
    }

    #[test]
    fn save_and_load_round_trip() {
        let path = std::env::temp_dir().join(format!("ludex-test-{}.json", std::process::id()));
        let mut data = UserData::default();
        data.set_favorite("steam:730", true);
        data.add_playtime("epic:Sugar", 4200);
        data.settings.keep_in_tray = false;
        data.settings.tray_hint_shown = true;
        data.settings.saves_dir = Some(PathBuf::from(r"D:\Copies"));
        data.settings.auto_saves = false;
        data.settings.quick_shortcut = "Ctrl+Shift+L".to_string();
        data.settings.welcome_shown = Some(true);
        data.settings.scan_allowed = Some(false);
        data.settings.whats_new_seen = Some("0.3.0".to_string());
        data.settings.couch_fullscreen = true;
        data.settings.launch_screen = false;
        data.settings.beta_updates = Some(false);
        data.save(&path).unwrap();
        let loaded = UserData::load(&path);
        assert!(loaded.favorites.contains("steam:730"));
        assert_eq!(loaded.settings, data.settings);
        assert_eq!(loaded.playtime.get("epic:Sugar"), Some(&4200));
        let _ = fs::remove_file(path);
    }

    #[test]
    fn aliases_and_genres_are_kept_and_applied() {
        let mut data = UserData::default();
        data.set_aliases("steam:1938090", vec!["cod".into()]);
        data.set_genres("steam:431960", vec!["Occasionnel".into()]);
        assert!(data.has_history());
        let mut cod = game("1938090", false);
        data.apply(&mut cod);
        assert_eq!(cod.aliases, vec!["cod"]);
        let mut we = game("431960", true);
        data.correct_genres(&mut we);
        assert!(we.custom_genres);
        assert_eq!(we.details.unwrap().genres, vec!["Occasionnel"]);

        // Fichier modifié à la main ou d'une version future : renettoyé, l'inconnu écarté.
        let text = r#"{"aliases":{"a":[" cod ","COD","x\u0000y"],"b":[" "],"c":"illisible"},"genres":{"a":["RPG","Fantaisie"],"b":["Inconnu"]}}"#;
        let loaded: UserData = serde_json::from_str(text).unwrap();
        assert_eq!(loaded.aliases.get("a"), Some(&vec!["cod".to_string(), "x y".to_string()]));
        assert_eq!(loaded.aliases.len(), 1);
        assert_eq!(loaded.genres.get("a"), Some(&vec!["RPG".to_string()]));
        assert_eq!(loaded.genres.len(), 1);

        data.set_aliases("steam:1938090", Vec::new());
        data.set_genres("steam:431960", Vec::new());
        assert!(data.aliases.is_empty() && data.genres.is_empty());
    }

    #[test]
    fn a_game_played_outside_becomes_recent_without_going_back() {
        let mut data = UserData::default();
        data.record_outside("epic:Sugar", 5_000);
        data.record_outside("epic:Sugar", 3_000);
        assert_eq!(data.launched["epic:Sugar"], 5_000);
        let mut g = Game::new(Platform::Epic, "Sugar", "Rocket League", Launch::Uri(String::new()));
        data.apply(&mut g);
        assert_eq!(g.last_played, Some(5_000));
    }
}
