use crate::library::manual::clean_text;
use crate::library::Game;
use crate::session::{self, Phase};
use crate::{blocking, find_game, lock, update_data, AppState};
use keeper::{Device, Entered, Keeper, Outcome, Owner, Role};
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, Runtime};

mod guard;
mod keeper;
#[cfg(windows)]
mod windows;

const RESTORE_ARG: &str = "--remettre-ecran";
const PROBLEM_EVENT: &str = "screen-problem";
const RATES: std::ops::RangeInclusive<u32> = 24..=1000;
const MAX_OUTPUT_ID: usize = 200;
const MAX_OUTPUT_NAME: usize = 120;
const EARLY_EXIT: Duration = Duration::from_secs(30);

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Output {
    pub id: String,
    pub name: String,
}

impl Output {
    pub fn clean(self) -> Option<Self> {
        let id_ok = !self.id.is_empty() && self.id.len() <= MAX_OUTPUT_ID && self.id.bytes().all(|b| b.is_ascii_graphic());
        let name = clean_text(&self.name, MAX_OUTPUT_NAME)?;
        id_ok.then_some(Output { name, id: self.id })
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ScreenPrefs {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hdr: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rate: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output: Option<Output>,
}

impl ScreenPrefs {
    pub fn clean(self) -> Self {
        ScreenPrefs { hdr: self.hdr, rate: self.rate.filter(|hz| RATES.contains(hz)), output: self.output.and_then(Output::clean) }
    }

    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }
}

pub fn read_map<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, ScreenPrefs>, D::Error> {
    let raw = BTreeMap::<String, serde_json::Value>::deserialize(d)?;
    Ok(raw.into_iter().map(|(id, v)| (id, read_prefs(&v))).filter(|(_, p)| !p.is_empty()).collect())
}

fn read_prefs(value: &serde_json::Value) -> ScreenPrefs {
    ScreenPrefs {
        hdr: value.get("hdr").and_then(|v| v.as_bool()),
        rate: value.get("rate").and_then(|v| u32::try_from(v.as_u64()?).ok()),
        output: value.get("output").and_then(|v| Output::deserialize(v).ok()),
    }
    .clean()
}

#[cfg_attr(not(any(windows, test)), allow(dead_code))]
fn playable_rates(found: impl Iterator<Item = u32>, now: u32) -> Vec<u32> {
    let all: std::collections::BTreeSet<u32> = found.filter(|hz| RATES.contains(hz)).collect();
    all.iter().copied().filter(|hz| *hz == now || !all.contains(&(hz + 1))).collect()
}

#[cfg(windows)]
fn this_pc() -> Box<dyn Device> {
    Box::new(windows::ThisPc)
}

#[cfg(windows)]
use windows::wait_for_process;

#[cfg(not(windows))]
fn this_pc() -> Box<dyn Device> {
    Box::new(NoScreen)
}

#[cfg(not(windows))]
fn wait_for_process(_: u32) {}

#[cfg(not(windows))]
struct NoScreen;

#[cfg(not(windows))]
impl Device for NoScreen {
    fn display(&self, _: Option<&str>) -> Option<keeper::Display> {
        None
    }
    fn set_hdr(&self, _: &str, _: bool) -> Result<(), String> {
        Err(String::new())
    }
    fn set_rate(&self, _: &str, _: keeper::RateChange) -> Result<(), String> {
        Err(String::new())
    }
    fn outputs(&self) -> Vec<Output> {
        Vec::new()
    }
    fn output(&self, _: Role) -> Option<String> {
        None
    }
    fn set_output(&self, _: Role, _: &str) -> Result<(), String> {
        Err(String::new())
    }
    fn at_next_logon(&self, _: bool) {}
}

pub struct Screen {
    keeper: Arc<Keeper>,
    guard: Mutex<Option<Child>>,
    paused: Mutex<HashSet<String>>,
}

impl Screen {
    pub fn start(dir: &Path) -> Self {
        let keeper = Arc::new(Keeper::new(dir, this_pc()));
        if keeper.pending() {
            let keeper = keeper.clone();
            std::thread::spawn(move || guard::recover(&keeper));
        }
        Screen { keeper, guard: Mutex::default(), paused: Mutex::default() }
    }

    fn enter(&self, game: &Game, prefs: &ScreenPrefs) -> Result<Entered, String> {
        let owner = Owner { game_id: game.id.clone(), launched: session::unix_now(), roots: session::roots_for(game) };
        let mut guard = lock(&self.guard)?;
        if !guard.as_mut().is_some_and(|child| matches!(child.try_wait(), Ok(None))) {
            *guard = spawn_guard().inspect_err(|e| log::warn!("Gardien de l'écran non démarré : {e}")).ok();
        }
        let entered = self.keeper.enter(owner, prefs);
        self.dismiss(&mut guard);
        entered
    }

    fn close(&self, leave: impl FnOnce(&Keeper) -> Result<Outcome, String>) -> Result<Outcome, String> {
        let mut guard = lock(&self.guard)?;
        let outcome = leave(&self.keeper);
        self.dismiss(&mut guard);
        outcome
    }

    fn dismiss(&self, guard: &mut Option<Child>) {
        if !self.keeper.pending()
            && let Some(mut child) = guard.take()
        {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn spawn_guard() -> std::io::Result<Child> {
    let exe = std::env::current_exe()?;
    Command::new(&exe)
        .args([RESTORE_ARG, &std::process::id().to_string()])
        .current_dir(exe.parent().unwrap_or(&exe))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
}

pub fn restore_only(identifier: &str) -> bool {
    let mut args = std::env::args().skip(1);
    if args.next().as_deref() != Some(RESTORE_ARG) {
        return false;
    }
    if let Some(parent) = args.next().and_then(|pid| pid.parse().ok()) {
        wait_for_process(parent);
    }
    if let Some(dir) = crate::logfile::data_dir(identifier) {
        guard::recover(&Keeper::new(&dir, this_pc()));
    }
    true
}

fn report<R: Runtime>(app: &AppHandle<R>, problems: &[String]) {
    if problems.is_empty() {
        return;
    }
    let text = problems.join(" ");
    log::warn!("Écran et son : {text}");
    let _ = app.emit(PROBLEM_EVENT, text);
}

fn not_restored() -> String {
    tr!(
        "L'écran ou le son n'est pas revenu comme avant. Ludex réessaiera à son prochain démarrage.",
        "The display or sound didn't go back to how it was. Ludex will try again next time it starts."
    )
}

fn prefs_of<R: Runtime>(app: &AppHandle<R>, id: &str) -> Option<(Game, ScreenPrefs)> {
    let state = app.try_state::<AppState>()?;
    let prefs = lock(&state.data).ok()?.screens.get(id).cloned()?;
    let game = find_game(&state, id).ok()?;
    refusal(&game).is_none().then_some((game, prefs))
}

fn refusal(game: &Game) -> Option<String> {
    session::roots_for(game).is_empty().then(|| {
        tr!(
            "Ludex ne connaît pas le dossier de ce jeu : il ne saurait pas quand tout remettre comme avant.",
            "Ludex doesn't know this game's folder: it couldn't tell when to put everything back."
        )
    })
}

fn enter<R: Runtime>(app: &AppHandle<R>, id: &str) -> bool {
    let Some(screen) = app.try_state::<Screen>() else { return false };
    let Some((game, prefs)) = prefs_of(app, id) else { return false };
    match screen.enter(&game, &prefs) {
        Ok(entered) => {
            report(app, &entered.problems);
            entered.fresh
        }
        Err(e) => {
            report(app, &[tr!("Écran et son non modifiés : {e}", "Display and sound not changed: {e}")]);
            false
        }
    }
}

fn leave<R: Runtime>(app: &AppHandle<R>, id: &str, launched: u64) {
    let Some(screen) = app.try_state::<Screen>() else { return };
    if matches!(screen.close(|k| k.leave(id, launched)), Ok(Outcome::Partly) | Err(_)) {
        report(app, &[not_restored()]);
    }
}

fn launched<R: Runtime>(app: &AppHandle<R>, id: &str) -> Option<u64> {
    app.try_state::<Screen>()?.keeper.owners().into_iter().find(|o| o.game_id == id).map(|o| o.launched)
}

pub fn before_launch<R: Runtime>(app: &AppHandle<R>, id: &str) -> bool {
    if let Some(screen) = app.try_state::<Screen>()
        && let Ok(mut paused) = screen.paused.lock()
    {
        paused.remove(id);
    }
    enter(app, id)
}

pub fn launch_failed<R: Runtime>(app: &AppHandle<R>, id: &str) {
    if let Some(launched) = launched(app, id) {
        leave(app, id, launched);
    }
}

pub fn on_session<R: Runtime>(app: &AppHandle<R>, update: &session::Update) {
    let Some(screen) = app.try_state::<Screen>() else { return };
    let id = update.game_id.clone();
    let paused = |change: &dyn Fn(&mut HashSet<String>) -> bool| screen.paused.lock().is_ok_and(|mut set| change(&mut set));
    match update.phase {
        Phase::Ended => {
            paused(&|set| set.remove(&id));
            if let Some(launched) = launched(app, &id) {
                let app = app.clone();
                std::thread::spawn(move || leave(&app, &id, launched));
            }
        }
        Phase::Detecting if update.start.is_some() && !update.outside => {
            if let Some(launched) = launched(app, &id) {
                let app = app.clone();
                std::thread::spawn(move || leave_if_still_away(&app, &id, launched));
            }
        }
        Phase::Running if paused(&|set| set.remove(&id)) => {
            let app = app.clone();
            std::thread::spawn(move || enter(&app, &id));
        }
        _ => {}
    }
}

fn leave_if_still_away<R: Runtime>(app: &AppHandle<R>, id: &str, launched: u64) {
    std::thread::sleep(EARLY_EXIT);
    let away = app.try_state::<AppState>().is_some_and(|s| s.tracker.active().iter().any(|(g, phase)| g == id && *phase == Phase::Detecting));
    if !away || self::launched(app, id) != Some(launched) {
        return;
    }
    if let Some(screen) = app.try_state::<Screen>()
        && let Ok(mut paused) = screen.paused.lock()
    {
        paused.insert(id.to_string());
    }
    leave(app, id, launched);
}

#[derive(Serialize)]
pub struct ScreenChoices {
    prefs: ScreenPrefs,
    refusal: Option<String>,
    hdr: Option<bool>,
    rate: u32,
    rates: Vec<u32>,
    output: Option<String>,
    outputs: Vec<Output>,
    changed: bool,
}

fn choices<R: Runtime>(app: &AppHandle<R>, id: &str) -> Result<ScreenChoices, String> {
    let state = app.state::<AppState>();
    let game = find_game(&state, id)?;
    let prefs = lock(&state.data)?.screens.get(id).cloned().unwrap_or_default();
    let screen = app.state::<Screen>();
    let device = screen.keeper.device();
    let display = device.display(None);
    Ok(ScreenChoices {
        prefs,
        refusal: refusal(&game),
        hdr: display.as_ref().and_then(|d| d.hdr),
        rate: display.as_ref().map_or(0, |d| d.rate),
        rates: display.map(|d| d.rates).unwrap_or_default(),
        output: device.output(Role::Multimedia),
        outputs: device.outputs(),
        changed: screen.keeper.pending(),
    })
}

#[tauri::command]
pub async fn game_screen(app: AppHandle, id: String) -> Result<ScreenChoices, String> {
    blocking(move || choices(&app, &id)).await
}

fn picked(hdr: Option<bool>, rate: Option<u32>, output: Option<&str>, from: &ScreenChoices) -> Result<ScreenPrefs, String> {
    if let Some(why) = &from.refusal {
        return Err(why.clone());
    }
    if hdr == Some(true) && from.hdr.is_none() && from.prefs.hdr != hdr {
        return Err(tr!("L'écran principal n'a pas de HDR.", "The main display has no HDR."));
    }
    if rate.is_some_and(|hz| !from.rates.contains(&hz)) && from.prefs.rate != rate {
        return Err(tr!("Fréquence inconnue.", "Unknown refresh rate."));
    }
    let output = match output {
        None => None,
        Some(id) => {
            let known = from.outputs.iter().chain(&from.prefs.output).find(|o| o.id == id);
            Some(known.cloned().ok_or_else(|| tr!("Sortie audio inconnue.", "Unknown audio output."))?)
        }
    };
    Ok(ScreenPrefs { hdr, rate, output })
}

#[tauri::command]
pub async fn set_game_screen(app: AppHandle, id: String, hdr: Option<bool>, rate: Option<u32>, output: Option<String>) -> Result<ScreenPrefs, String> {
    blocking(move || {
        let now = choices(&app, &id)?;
        let empty = hdr.is_none() && rate.is_none() && output.is_none();
        let prefs = if empty { ScreenPrefs::default() } else { picked(hdr, rate, output.as_deref(), &now)? };
        let saved = prefs.clone();
        update_data(&app.state::<AppState>(), &id, move |data, game| data.set_screen(&game.id, prefs))?;
        Ok(saved)
    })
    .await
}

#[tauri::command]
pub async fn restore_screen(app: AppHandle) -> Result<(), String> {
    blocking(move || {
        let screen = app.state::<Screen>();
        match screen.close(Keeper::leave_all)? {
            Outcome::Partly => Err(not_restored()),
            _ => Ok(()),
        }
    })
    .await
}

#[cfg(test)]
mod tests;
