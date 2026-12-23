use crate::collections::Status;
use crate::library::manual::clean_text;
use crate::library::{Game, Platform};
use crate::transfer::Mode;
use crate::{AppState, blocking, lock, store};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::HashSet;
use std::fs;
use std::hash::{BuildHasher, Hasher, RandomState};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const FORMAT: &str = "ludex-card";
const FORMAT_VERSION: u32 = 1;
const FILE: &str = "friends.json";
const MAX_BYTES: u64 = 4 * 1024 * 1024;
const MAX_GAMES: usize = 10_000;
const MAX_FRIENDS: usize = 100;
const MAX_NAME: usize = 30;
const MAX_TITLE: usize = 120;
const MAX_MINUTES: u64 = 60 * 24 * 366 * 40;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct CardOptions {
    playtime: bool,
    progress: bool,
    achievements: bool,
    unlisted: bool,
}

impl Default for CardOptions {
    fn default() -> Self {
        CardOptions { playtime: true, progress: true, achievements: true, unlisted: false }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardGame {
    title: String,
    #[serde(default, deserialize_with = "known", skip_serializing_if = "Option::is_none")]
    platform: Option<Platform>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    steam: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    minutes: Option<u64>,
    #[serde(default, deserialize_with = "known", skip_serializing_if = "Option::is_none")]
    status: Option<Status>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    favorite: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    achievements: Option<(u32, u32)>,
}

fn known<'de, D: Deserializer<'de>, T: DeserializeOwned>(d: D) -> Result<Option<T>, D::Error> {
    Ok(serde_json::from_value(serde_json::Value::deserialize(d)?).ok())
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Card {
    format: String,
    format_version: u32,
    owner: String,
    name: String,
    created: u64,
    games: Vec<CardGame>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Avatar {
    #[default]
    Mint,
    Ginger,
    Night,
    Snow,
    Rose,
    Violet,
    Sky,
    Gold,
    Photo,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Saved {
    owner: String,
    name: String,
    options: CardOptions,
    #[serde(deserialize_with = "known", skip_serializing_if = "Option::is_none")]
    avatar: Option<Avatar>,
    friends: Vec<Card>,
}

impl Saved {
    pub fn is_empty(&self) -> bool {
        self.name.is_empty() && self.avatar.is_none() && self.friends.is_empty()
    }

    pub fn count(&self) -> usize {
        self.friends.len()
    }

    pub fn cleaned(mut self) -> Self {
        let mut seen = HashSet::new();
        self.name = clean_name(&self.name).unwrap_or_default();
        self.friends = std::mem::take(&mut self.friends).into_iter().filter_map(|c| clean(c, u64::MAX)).filter(|c| seen.insert(c.owner.clone())).take(MAX_FRIENDS).collect();
        self
    }
}

pub fn combine(mine: &Saved, theirs: Saved, mode: Mode) -> Saved {
    let mut out = mine.clone();
    let named = !theirs.name.is_empty() && valid_owner(&theirs.owner);
    if named && (mode == Mode::Replace || mine.name.is_empty()) {
        out.owner = theirs.owner;
        out.name = theirs.name;
        out.options = theirs.options;
        out.avatar = theirs.avatar.filter(|&a| a != Avatar::Photo).or(mine.avatar);
    }
    if mode == Mode::Replace {
        out.friends.clear();
    }
    let owner = out.owner.clone();
    out.friends.retain(|f| f.owner != owner);
    for card in theirs.friends {
        let _ = insert(&mut out, card);
    }
    out
}

pub struct State {
    path: PathBuf,
    saved: Mutex<Saved>,
    removed: Mutex<Option<Card>>,
}

impl State {
    pub fn load(dir: &Path) -> Self {
        let path = dir.join(FILE);
        let mut saved = store::load_or_keep::<Saved>(&path).cleaned();
        if !valid_owner(&saved.owner) {
            saved.owner = new_owner();
        }
        State { path, saved: Mutex::new(saved), removed: Mutex::default() }
    }

    pub fn saved(&self) -> Result<Saved, String> {
        Ok(lock(&self.saved)?.clone())
    }

    pub fn profile(&self) -> Result<(String, Avatar), String> {
        let saved = lock(&self.saved)?;
        Ok((saved.name.clone(), saved.avatar.unwrap_or_default()))
    }

    pub fn set_profile(&self, name: &str, avatar: Avatar) -> Result<(String, Avatar), String> {
        let saved = self.change(|s| {
            s.name = clean_name(name).unwrap_or_default();
            s.avatar = Some(avatar);
            Ok(())
        })?;
        Ok((saved.name, avatar))
    }

    pub fn import(&self, theirs: Saved, mode: Mode) -> Result<(), String> {
        self.change(|s| {
            *s = combine(s, theirs, mode);
            Ok(())
        })
        .map(|_| ())
    }

    fn change(&self, edit: impl FnOnce(&mut Saved) -> Result<(), String>) -> Result<Saved, String> {
        let mut saved = lock(&self.saved)?;
        let mut next = saved.clone();
        edit(&mut next)?;
        let text = serde_json::to_string(&next).map_err(|e| e.to_string())?;
        write(&self.path, &text)?;
        *saved = next.clone();
        Ok(next)
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendGame {
    title: String,
    platform: Option<Platform>,
    minutes: Option<u64>,
    status: Option<Status>,
    favorite: bool,
    achievements: Option<(u32, u32)>,
    mine: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Friend {
    id: String,
    name: String,
    created: u64,
    games: Vec<FriendGame>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Friends {
    name: String,
    options: CardOptions,
    friends: Vec<Friend>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Added {
    id: String,
    updated: bool,
    view: Friends,
}

fn new_owner() -> String {
    let part = || RandomState::new().build_hasher().finish();
    format!("{:016x}{:016x}", part(), part())
}

fn valid_owner(owner: &str) -> bool {
    owner.len() == 32 && owner.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn clean_name(raw: &str) -> Option<String> {
    clean_text(raw, MAX_NAME)
}

fn clean_game(g: CardGame) -> Option<CardGame> {
    Some(CardGame {
        title: clean_text(&g.title, MAX_TITLE)?,
        platform: g.platform,
        steam: g.steam.filter(|&id| id > 0),
        minutes: g.minutes.map(|m| m.min(MAX_MINUTES)),
        status: g.status,
        favorite: g.favorite,
        achievements: g.achievements.filter(|&(unlocked, total)| total > 0 && unlocked <= total),
    })
}

fn clean(card: Card, now: u64) -> Option<Card> {
    if !valid_owner(&card.owner) {
        return None;
    }
    Some(Card {
        format: FORMAT.into(),
        format_version: FORMAT_VERSION,
        name: clean_name(&card.name)?,
        created: card.created.min(now),
        games: card.games.into_iter().filter_map(clean_game).take(MAX_GAMES).collect(),
        owner: card.owner,
    })
}

fn build(games: &[Game], owner: &str, name: &str, options: CardOptions, now: u64) -> Card {
    let mut list: Vec<CardGame> = games
        .iter()
        .filter(|g| !g.hidden && !g.is_tool)
        .filter(|g| options.unlisted || !matches!(g.platform, Platform::Other | Platform::Emulation))
        .filter_map(|g| {
            clean_game(CardGame {
                title: g.title.clone(),
                platform: Some(g.platform),
                steam: g.steam_appid,
                minutes: g.playtime_minutes.filter(|_| options.playtime),
                status: g.status.filter(|_| options.progress),
                favorite: g.favorite && options.progress,
                achievements: g.achievements.as_ref().filter(|_| options.achievements).map(|a| (a.unlocked, a.total)),
            })
        })
        .take(MAX_GAMES)
        .collect();
    list.sort_by_key(|g| g.title.to_lowercase());
    Card { format: FORMAT.into(), format_version: FORMAT_VERSION, owner: owner.into(), name: name.into(), created: now, games: list }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawCard {
    format: String,
    format_version: u32,
    owner: String,
    name: String,
    created: u64,
    games: Vec<serde_json::Value>,
}

fn parse(bytes: &[u8], now: u64) -> Result<Card, String> {
    let not_card = || tr!("Ce fichier n'est pas une carte joueur de Ludex.", "This file isn't a Ludex player card.");
    let raw: RawCard = serde_json::from_slice(bytes).map_err(|_| not_card())?;
    if raw.format != FORMAT || raw.format_version == 0 {
        return Err(not_card());
    }
    if raw.format_version > FORMAT_VERSION {
        return Err(tr!(
            "Cette carte vient d'une version plus récente de Ludex : mets Ludex à jour pour l'ouvrir.",
            "This card comes from a newer version of Ludex: update Ludex to open it."
        ));
    }
    let card = Card {
        format: raw.format,
        format_version: raw.format_version,
        owner: raw.owner,
        name: raw.name,
        created: raw.created,
        games: raw.games.into_iter().take(MAX_GAMES).filter_map(|g| serde_json::from_value(g).ok()).collect(),
    };
    clean(card, now).ok_or_else(not_card)
}

fn read(path: &Path, now: u64) -> Result<Card, String> {
    let unreadable = |e: std::io::Error| tr!("Fichier illisible : {e}", "Unreadable file: {e}");
    let mut bytes = Vec::new();
    fs::File::open(path).map_err(unreadable)?.take(MAX_BYTES + 1).read_to_end(&mut bytes).map_err(unreadable)?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(tr!("Fichier trop lourd pour une carte joueur.", "File too large for a player card."));
    }
    parse(&bytes, now)
}

fn write(path: &Path, text: &str) -> Result<(), String> {
    let tmp = path.with_extension("json.tmp");
    let result = store::write_synced(&tmp, text.as_bytes()).and_then(|_| fs::rename(&tmp, path));
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result.map_err(|e| tr!("Écriture impossible : {e}", "Couldn't write the file: {e}"))
}

fn file_name(name: &str) -> String {
    let slug: String = name.to_lowercase().chars().map(|c| if c.is_alphanumeric() { c } else { '-' }).collect();
    let slug = slug.split('-').filter(|w| !w.is_empty()).collect::<Vec<_>>().join("-");
    if slug.is_empty() { "ludex-carte.json".into() } else { format!("ludex-carte-{slug}.json") }
}

fn insert(saved: &mut Saved, card: Card) -> Result<bool, String> {
    if card.owner == saved.owner {
        return Err(tr!("C'est ta propre carte : envoie-la à un ami.", "This is your own card: send it to a friend."));
    }
    if let Some(known) = saved.friends.iter_mut().find(|f| f.owner == card.owner) {
        if known.created > card.created {
            return Err(tr!("Tu as déjà une carte plus récente de {}.", "You already have a newer card from {}.", known.name));
        }
        *known = card;
        return Ok(true);
    }
    if saved.friends.len() >= MAX_FRIENDS {
        return Err(tr!("Liste pleine : {MAX_FRIENDS} amis au plus.", "List full: {MAX_FRIENDS} friends at most."));
    }
    saved.friends.push(card);
    Ok(false)
}

fn view(saved: &Saved, games: &[Game]) -> Friends {
    let mine = |appid: Option<u32>| -> Vec<String> {
        let Some(appid) = appid else { return Vec::new() };
        games.iter().filter(|g| g.steam_appid == Some(appid)).map(|g| g.id.clone()).collect()
    };
    Friends {
        name: saved.name.clone(),
        options: saved.options,
        friends: saved
            .friends
            .iter()
            .map(|c| Friend {
                id: c.owner.clone(),
                name: c.name.clone(),
                created: c.created,
                games: c
                    .games
                    .iter()
                    .map(|g| FriendGame {
                        title: g.title.clone(),
                        platform: g.platform,
                        minutes: g.minutes,
                        status: g.status,
                        favorite: g.favorite,
                        achievements: g.achievements,
                        mine: mine(g.steam),
                    })
                    .collect(),
            })
            .collect(),
    }
}

fn shown(app: &AppHandle, saved: &Saved) -> Result<Friends, String> {
    Ok(view(saved, &lock(&app.state::<AppState>().games)?))
}

fn filter() -> &'static str {
    tr_str!("Carte joueur", "Player card")
}

#[tauri::command]
pub async fn friends(app: AppHandle) -> Result<Friends, String> {
    blocking(move || {
        let saved = lock(&app.state::<State>().saved)?.clone();
        shown(&app, &saved)
    })
    .await
}

#[tauri::command]
pub async fn save_player_card(window: WebviewWindow, name: String, options: CardOptions) -> Result<Option<String>, String> {
    blocking(move || {
        let app = window.app_handle();
        let name = clean_name(&name).ok_or_else(|| tr!("Choisis un pseudo.", "Choose a nickname."))?;
        let picked = window
            .dialog()
            .file()
            .set_title(tr!("Enregistrer ma carte joueur", "Save my player card"))
            .add_filter(filter(), &["json"])
            .set_file_name(file_name(&name))
            .set_parent(&window)
            .blocking_save_file()
            .and_then(|f| f.into_path().ok());
        let Some(mut path) = picked else { return Ok(None) };
        if !path.is_absolute() {
            return Err(tr!("Chemin invalide.", "Invalid path."));
        }
        if !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("json")) {
            let mut text = path.into_os_string();
            text.push(".json");
            path = PathBuf::from(text);
        }
        let saved = app.state::<State>().change(|s| {
            s.name = name;
            s.options = options;
            Ok(())
        })?;
        let card = build(&lock(&app.state::<AppState>().games)?, &saved.owner, &saved.name, options, crate::notify::now());
        write(&path, &serde_json::to_string_pretty(&card).map_err(|e| e.to_string())?)?;
        Ok(Some(path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()))
    })
    .await
}

#[tauri::command]
pub async fn add_friend(window: WebviewWindow) -> Result<Option<Added>, String> {
    blocking(move || {
        let app = window.app_handle();
        let picked = window
            .dialog()
            .file()
            .set_title(tr!("Ouvrir la carte d'un ami", "Open a friend's card"))
            .add_filter(filter(), &["json"])
            .set_parent(&window)
            .blocking_pick_file()
            .and_then(|f| f.into_path().ok());
        let Some(path) = picked else { return Ok(None) };
        let card = read(&path, crate::notify::now())?;
        let id = card.owner.clone();
        let mut updated = false;
        let saved = app.state::<State>().change(|s| {
            updated = insert(s, card)?;
            Ok(())
        })?;
        Ok(Some(Added { id, updated, view: shown(app, &saved)? }))
    })
    .await
}

#[tauri::command]
pub async fn remove_friend(app: AppHandle, id: String) -> Result<Friends, String> {
    blocking(move || {
        let state = app.state::<State>();
        let mut gone = None;
        let saved = state.change(|s| {
            let at = s.friends.iter().position(|f| f.owner == id).ok_or_else(|| tr!("Cet ami n'est plus dans la liste.", "This friend is no longer in the list."))?;
            gone = Some(s.friends.remove(at));
            Ok(())
        })?;
        *lock(&state.removed)? = gone;
        shown(&app, &saved)
    })
    .await
}

#[tauri::command]
pub async fn restore_friend(app: AppHandle) -> Result<Friends, String> {
    blocking(move || {
        let state = app.state::<State>();
        let card = lock(&state.removed)?.take();
        let saved = match card {
            Some(card) => state.change(|s| insert(s, card).map(|_| ()))?,
            None => lock(&state.saved)?.clone(),
        };
        shown(&app, &saved)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{AchievementStore, Achievements, Launch};

    const NOW: u64 = 1_797_000_000;
    const ANA: &str = "0123456789abcdef0123456789abcdef";
    const BOB: &str = "fedcba9876543210fedcba9876543210";
    const ALL: CardOptions = CardOptions { playtime: true, progress: true, achievements: true, unlisted: true };
    const BARE: CardOptions = CardOptions { playtime: false, progress: false, achievements: false, unlisted: false };

    fn game(platform: Platform, id: &str, title: &str) -> Game {
        Game::new(platform, id, title, Launch::Uri("steam://run/1".into()))
    }

    fn library() -> Vec<Game> {
        let mut hades = game(Platform::Epic, "Min", "Hades");
        hades.steam_appid = Some(1145360);
        hades.playtime_minutes = Some(300);
        hades.favorite = true;
        hades.status = Some(Status::Done);
        hades.achievements = Some(Achievements { store: AchievementStore::Steam, unlocked: 12, total: 49, last_unlocked: Some(5), unlock_times: vec![5], ..Default::default() });
        hades.install_dir = Some("C:\\Users\\Ana\\Jeux\\Hades".into());
        hades.note = Some("secret".into());
        let mut hidden = game(Platform::Steam, "7", "Jeu masqué");
        hidden.hidden = true;
        let mut tool = game(Platform::Steam, "8", "Outil");
        tool.is_tool = true;
        vec![hades, hidden, tool, game(Platform::Other, "x", "Build perso"), game(Platform::Emulation, "y", "Metroid Fusion")]
    }

    fn card(owner: &str, created: u64) -> Card {
        build(&library(), owner, "Ana", ALL, created)
    }

    fn titles(card: &Card) -> Vec<&str> {
        card.games.iter().map(|g| g.title.as_str()).collect()
    }

    #[test]
    fn card_never_holds_hidden_games_tools_paths_or_notes() {
        let made = card(ANA, NOW);
        assert_eq!(titles(&made), ["Build perso", "Hades", "Metroid Fusion"]);
        let text = serde_json::to_string(&made).unwrap();
        for private in ["masqué", "Outil", "Users", "secret", "unlock", "epic:"] {
            assert!(!text.contains(private), "{private}");
        }
    }

    #[test]
    fn options_leave_out_what_was_not_chosen() {
        let made = build(&library(), ANA, "Ana", BARE, NOW);
        assert_eq!(titles(&made), ["Hades"]);
        let g = &made.games[0];
        assert_eq!((g.minutes, g.status, g.favorite, g.achievements), (None, None, false, None));
        let full = &card(ANA, NOW).games[1];
        assert_eq!((full.minutes, full.status, full.favorite, full.achievements), (Some(300), Some(Status::Done), true, Some((12, 49))));
    }

    #[test]
    fn unlisted_games_are_left_out_by_default() {
        let read: CardOptions = serde_json::from_str("{}").unwrap();
        assert_eq!(read, CardOptions::default());
        assert!(!read.unlisted);
    }

    #[test]
    fn written_card_reads_back_the_same() {
        let made = card(ANA, NOW);
        assert_eq!(parse(serde_json::to_string_pretty(&made).unwrap().as_bytes(), NOW).unwrap(), made);
    }

    #[test]
    fn foreign_and_newer_files_are_refused() {
        assert!(parse(b"{}", NOW).is_err());
        assert!(parse(b"not json", NOW).is_err());
        let mut value = serde_json::to_value(card(ANA, NOW)).unwrap();
        value["formatVersion"] = 2.into();
        assert!(parse(value.to_string().as_bytes(), NOW).unwrap_err().contains("plus récente"));
        value["formatVersion"] = 1.into();
        value["owner"] = "../../etc".into();
        assert!(parse(value.to_string().as_bytes(), NOW).is_err());
    }

    #[test]
    fn odd_values_are_cleaned_without_losing_the_card() {
        let text = format!(
            r#"{{"format":"ludex-card","formatVersion":1,"owner":"{ANA}","name":" A\u202en\na ","created":{},"games":[
                {{"title":"Futur","platform":"nouveau-launcher","minutes":18446744073709551615}},
                {{"title":"   "}},
                {{"title":"Triche","platform":"steam","steam":0,"achievements":[9,3]}},
                42]}}"#,
            NOW + 90
        );
        let read = parse(text.as_bytes(), NOW).unwrap();
        assert_eq!((read.name.as_str(), read.created), ("An a", NOW));
        assert_eq!(titles(&read), ["Futur", "Triche"]);
        assert_eq!((read.games[0].platform, read.games[0].minutes), (None, Some(MAX_MINUTES)));
        assert_eq!((read.games[1].steam, read.games[1].achievements), (None, None));
    }

    #[test]
    fn newer_card_replaces_the_old_one_of_the_same_friend() {
        let mut saved = Saved { owner: BOB.into(), ..Saved::default() };
        assert_eq!(insert(&mut saved, card(ANA, NOW)), Ok(false));
        assert_eq!(insert(&mut saved, card(ANA, NOW + 10)), Ok(true));
        assert!(insert(&mut saved, card(ANA, NOW)).is_err());
        assert!(insert(&mut saved, card(BOB, NOW)).is_err());
        assert_eq!((saved.friends.len(), saved.friends[0].created), (1, NOW + 10));
    }

    #[test]
    fn friend_games_point_to_the_same_steam_game_here() {
        let saved = Saved { owner: BOB.into(), friends: vec![card(ANA, NOW)], ..Saved::default() };
        let mut mine = game(Platform::Steam, "1145360", "Hadès");
        mine.steam_appid = Some(1145360);
        let seen = view(&saved, &[mine, game(Platform::Steam, "9", "Autre")]);
        assert_eq!(seen.friends[0].games[1].mine, ["steam:1145360"]);
        assert!(seen.friends[0].games[0].mine.is_empty());
    }

    #[test]
    fn state_keeps_friends_and_identity_between_two_starts() {
        let dir = std::env::temp_dir().join(format!("ludex-cartes-{}", new_owner()));
        fs::create_dir_all(&dir).unwrap();
        let first = State::load(&dir);
        first.change(|s| insert(s, card(ANA, NOW)).map(|_| ())).unwrap();
        let owner = lock(&first.saved).unwrap().owner.clone();
        let again = State::load(&dir);
        let saved = lock(&again.saved).unwrap().clone();
        assert_eq!((saved.owner, saved.friends.len()), (owner, 1));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn import_brings_back_friends_and_identity() {
        const NEW: &str = "00000000000000000000000000000001";
        let theirs = Saved { owner: ANA.into(), name: "Ana".into(), options: BARE, avatar: Some(Avatar::Rose), friends: vec![card(BOB, NOW)] };
        let fresh = Saved { owner: NEW.into(), ..Saved::default() };
        for mode in [Mode::Merge, Mode::Replace] {
            assert_eq!(combine(&fresh, theirs.clone(), mode), theirs, "nouveau PC");
        }

        let mine = Saved { owner: NEW.into(), name: "Moi".into(), options: ALL, avatar: Some(Avatar::Gold), friends: vec![card(BOB, NOW + 10), card(ANA, NOW)] };
        let merged = combine(&mine, theirs.clone(), Mode::Merge);
        assert_eq!((merged.owner.as_str(), merged.name.as_str(), merged.options), (NEW, "Moi", ALL));
        assert_eq!(merged.friends, mine.friends, "la carte la plus récente reste");
        assert_eq!(combine(&mine, theirs.clone(), Mode::Replace), theirs);

        let pictured = Saved { avatar: Some(Avatar::Photo), ..theirs.clone() };
        assert_eq!(combine(&mine, pictured.clone(), Mode::Replace).avatar, Some(Avatar::Gold), "la photo reste sur l'autre PC");
        assert_eq!(combine(&fresh, pictured, Mode::Replace).avatar, None);

        let anonymous = Saved { name: String::new(), ..theirs };
        let replaced = combine(&mine, anonymous, Mode::Replace);
        assert_eq!((replaced.owner.as_str(), replaced.name.as_str(), replaced.friends.len()), (NEW, "Moi", 1));
    }

    #[test]
    fn a_saved_list_from_a_newer_version_stays_readable() {
        let mut value = serde_json::to_value(Saved { owner: BOB.into(), friends: vec![card(ANA, NOW), card(ANA, NOW)], ..Saved::default() }).unwrap();
        value["friends"][0]["games"][0]["platform"] = "nouveau-launcher".into();
        value["friends"][0]["games"][0]["status"] = "nouveau-statut".into();
        let read = serde_json::from_value::<Saved>(value).unwrap().cleaned();
        assert_eq!(read.count(), 1);
        assert_eq!((read.friends[0].games.len(), read.friends[0].games[0].platform, read.friends[0].games[0].status), (3, None, None));
    }

    #[test]
    fn the_profile_picture_is_kept_apart_from_the_card() {
        let saved = Saved { owner: BOB.into(), name: "Bob".into(), avatar: Some(Avatar::Violet), ..Saved::default() };
        let text = serde_json::to_string(&saved).unwrap();
        assert!(text.contains(r#""avatar":"violet""#));
        assert_eq!(serde_json::from_str::<Saved>(&text).unwrap().avatar, Some(Avatar::Violet));
        assert_eq!(serde_json::from_str::<Saved>(r#"{"avatar":"licorne"}"#).unwrap().avatar, None);
        assert!(!serde_json::to_string(&build(&[], BOB, "Bob", ALL, NOW)).unwrap().contains("avatar"));
        assert!(!Saved { avatar: Some(Avatar::Mint), ..Saved::default() }.is_empty());
    }

    #[test]
    fn file_names_and_owner_ids_are_safe() {
        assert_eq!(file_name("Néo / 42"), "ludex-carte-néo-42.json");
        assert_eq!(file_name("../.."), "ludex-carte.json");
        assert!(valid_owner(&new_owner()));
        assert_ne!(new_owner(), new_owner());
    }
}
