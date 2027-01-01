//! Mesure du temps de jeu par Ludex, et état « En jeu ».
//!
//! Après un lancement depuis Ludex, un fil de surveillance relève toutes les 5 secondes les
//! processus dont l'exécutable est rangé sous le dossier du jeu. Une session dure tant qu'au
//! moins un de ces processus tourne. Le temps n'est cumulé (dans `user-data.json`) que pour les
//! jeux dont le launcher ne compte rien lui-même : Steam et GOG Galaxy gardent leur chiffre.
//!
//! Chaque session terminée (une minute au moins) va dans l'historique (`history.rs`), Steam et
//! Galaxy compris, marquée `launcher` pour ces deux-là. Les sessions en cours sont enregistrées à
//! chaque relevé : au redémarrage de Ludex, une session dont le jeu tourne encore (même processus,
//! démarré avant le dernier relevé) reprend ; sinon elle est close avec ce qui a été mesuré.
//!
//! Un jeu ouvert hors de Ludex est suivi de la même façon : entre deux parties, les processus sont
//! relevés toutes les 10 secondes et comparés aux dossiers de la bibliothèque (`outside.rs`).
//!
//! Limites assumées : le temps passé pendant que Ludex était fermé ne compte pas (écart de plus de
//! `MAX_STEP` entre deux relevés) ; un jeu d'émulateur ouvert hors de Ludex n'est pas reconnu.

use crate::history::{Journal, OpenSession, PastSession, SharedHistory};
use crate::library::{Game, Platform};
use crate::performance::{self, PcLoad, Probe, Recorder, SessionPerf, Store};
use outside::Watched;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

/// Intervalle entre deux relevés des processus.
const POLL: Duration = Duration::from_secs(5);
/// Intervalle quand aucune partie n'est suivie : un jeu ouvert hors de Ludex perd au plus cette durée.
const IDLE_POLL: Duration = Duration::from_secs(10);
/// Écart maximal entre deux relevés compté comme du jeu : au-delà, le PC était en veille.
const MAX_STEP: Duration = Duration::from_secs(20);
/// Délai pour voir apparaître le jeu après le lancement : démarrage du launcher, mise à jour, connexion.
const DETECT_TIMEOUT: Duration = Duration::from_secs(10 * 60);
/// Absence tolérée avant de clore une session tant que seul un lanceur intermédiaire a tourné
/// (PlayGTAV.exe passe la main au Rockstar Launcher, qui démarre ensuite le jeu).
const GRACE_EARLY: Duration = Duration::from_secs(5 * 60);
/// Absence tolérée une fois le jeu installé : redémarrage du jeu après un réglage, changement d'exécutable.
const GRACE: Duration = Duration::from_secs(30);
/// Les sessions plus courtes ne comptent pas : lanceur intermédiaire, plantage au démarrage.
const MIN_SESSION: Duration = Duration::from_secs(60);
/// Plafond d'une session : une mesure aberrante ne peut pas fausser le cumul.
const MAX_SESSION: Duration = Duration::from_secs(24 * 3600);
/// Enregistrement pendant la partie : fermer Ludex fait perdre au plus cette durée.
const FLUSH_EVERY: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Debug)]
struct Pace {
    poll: Duration,
    idle_poll: Duration,
    max_step: Duration,
    detect_timeout: Duration,
    grace_early: Duration,
    grace: Duration,
    min_session: Duration,
    flush_every: Duration,
}

impl Pace {
    const REAL: Pace = Pace {
        poll: POLL,
        idle_poll: IDLE_POLL,
        max_step: MAX_STEP,
        detect_timeout: DETECT_TIMEOUT,
        grace_early: GRACE_EARLY,
        grace: GRACE,
        min_session: MIN_SESSION,
        flush_every: FLUSH_EVERY,
    };
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    /// Lancé, le jeu n'est pas (ou plus) visible : launcher en cours de démarrage, lanceur intermédiaire.
    Detecting,
    /// Un processus du jeu tourne.
    Running,
    /// Session terminée, ou jeu jamais apparu.
    Ended,
}

/// Résultat d'un relevé pour une session.
#[derive(Debug, PartialEq, Eq)]
pub struct Tick {
    pub phase: Phase,
    /// Secondes de jeu à ajouter au cumul maintenant (0 si rien à enregistrer).
    pub credit_secs: u64,
}

/// Événement transmis à l'application.
#[derive(Debug)]
pub struct Update {
    pub game_id: String,
    pub phase: Phase,
    pub credit_secs: u64,
    /// Début de la partie (premier relevé où le jeu tournait, secondes Unix), `None` avant.
    pub start: Option<u64>,
    /// Session terminée et gardée dans l'historique (une minute au moins) : déclenche la copie des sauvegardes.
    pub finished: Option<PastSession>,
    /// Jeu ouvert hors de Ludex.
    pub outside: bool,
    /// Processus du jeu vu en dernier (chemin normalisé), pour savoir quel build tourne.
    pub exe: Option<String>,
}

/// Heure actuelle en secondes Unix.
pub(crate) fn unix_now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// Processus en cours : exécutable (chemin normalisé) et démarrage (secondes Unix, 0 si inconnu),
/// plus, pendant une partie, son processeur (% d'un cœur) et sa mémoire (octets, ensemble de travail).
#[derive(Clone, Debug)]
pub struct Proc {
    pub exe: String,
    pub start: u64,
    pub pid: u32,
    pub cpu: f32,
    pub memory: u64,
}

/// Chemin comparable : séparateurs Windows, minuscules, sans préfixe `\\?\`.
fn normalize(path: &str) -> String {
    let path = path.replace('/', "\\").to_lowercase();
    path.strip_prefix(r"\\?\").map(str::to_string).unwrap_or(path)
}

/// Dossier racine terminé par `\`. Refuse une racine trop large (lecteur entier, `Program Files`…)
/// qui ferait passer n'importe quel programme pour le jeu.
pub(crate) fn root_key(dir: &str) -> Option<String> {
    let dir = normalize(dir);
    let dir = dir.trim_end_matches('\\');
    let parts: Vec<&str> = dir.split('\\').filter(|p| !p.is_empty()).collect();
    const TOO_WIDE: &[&str] = &["windows", "program files", "program files (x86)", "programdata", "users", "windowsapps"];
    match parts.as_slice() {
        [] | [_] => None,
        [_, folder] if TOO_WIDE.contains(folder) => None,
        _ => Some(format!("{dir}\\")),
    }
}

fn folder_roots(dir: &str) -> Vec<String> {
    let Some(named) = root_key(dir) else { return Vec::new() };
    let real = std::fs::canonicalize(dir).ok().and_then(|p| root_key(&p.to_string_lossy())).filter(|real| *real != named);
    std::iter::once(named).chain(real).collect()
}

pub fn roots_for(game: &Game) -> Vec<String> {
    if game.platform == Platform::Emulation {
        return match &game.launch {
            crate::library::Launch::Exec { path, .. } => path.parent().map(|d| folder_roots(&d.to_string_lossy())).unwrap_or_default(),
            crate::library::Launch::Uri(_) => Vec::new(),
        };
    }
    let mut roots = game.install_dir.as_deref().map(folder_roots).unwrap_or_default();
    for build in &game.builds {
        let found = match &build.dir {
            Some(dir) => folder_roots(&dir.to_string_lossy()),
            None => vec![normalize(&build.exe.to_string_lossy())],
        };
        roots.extend(found.into_iter().filter(|r| !roots.iter().any(|known| r.starts_with(known.as_str()))).collect::<Vec<_>>());
    }
    if game.platform == Platform::Xbox
        && let Some(local) = std::env::var_os("LOCALAPPDATA")
    {
        let packages = std::path::Path::new(&local).join("Packages").join(&game.platform_id);
        roots.extend(folder_roots(&packages.to_string_lossy()));
    }
    roots
}

pub struct Session {
    pub game_id: String,
    roots: Vec<String>,
    record: bool,
    started: Instant,
    epoch: (Instant, u64),
    last_poll: Option<(Instant, bool)>,
    last_seen: Option<Instant>,
    first_seen: Option<u64>,
    resume_before: Option<u64>,
    played: Duration,
    credited: u64,
    reported: Option<Phase>,
    perf: Option<Recorder>,
    pid: Option<u32>,
    outside: bool,
    exe: Option<String>,
    pace: Pace,
}

fn close_stale(open: &OpenSession, min_session: Duration) -> (Option<PastSession>, u64) {
    let played = open.played.min(MAX_SESSION.as_secs());
    if played < min_session.as_secs() {
        return (None, 0);
    }
    let past = PastSession { game_id: open.game_id.clone(), start: open.start, secs: played, launcher: !open.record, merged: false };
    let credit = if open.record { played.saturating_sub(open.credited) } else { 0 };
    (Some(past), credit)
}

impl Session {
    pub fn new(game_id: &str, roots: Vec<String>, record: bool, now: Instant) -> Self {
        Session {
            game_id: game_id.to_string(),
            roots,
            record,
            started: now,
            epoch: (now, unix_now()),
            last_poll: None,
            last_seen: None,
            first_seen: None,
            resume_before: None,
            played: Duration::ZERO,
            credited: 0,
            reported: None,
            perf: None,
            pid: None,
            outside: false,
            exe: None,
            pace: Pace::REAL,
        }
    }

    fn with_pace(mut self, pace: Pace) -> Self {
        self.pace = pace;
        self
    }

    /// Suivi limité au processus lancé par Ludex (jeu d'émulateur).
    pub fn with_pid(mut self, pid: Option<u32>) -> Self {
        self.pid = pid;
        self
    }

    /// Partie d'un jeu ouvert hors de Ludex, déjà en cours.
    fn outside(game: &Watched, now: Instant) -> Self {
        Session { outside: true, ..Session::new(&game.game_id, game.roots.clone(), game.record, now) }
    }

    pub fn resume(open: &OpenSession, now: Instant, now_unix: u64) -> Option<Session> {
        let at = |unix: u64| now.checked_sub(Duration::from_secs(now_unix.saturating_sub(unix)));
        let last_seen = at(open.last_seen)?;
        let played = Duration::from_secs(open.played).min(MAX_SESSION);
        Some(Session {
            game_id: open.game_id.clone(),
            roots: open.roots.clone(),
            record: open.record,
            started: at(open.start).unwrap_or(last_seen),
            epoch: (now, now_unix),
            last_poll: Some((at(open.last_poll)?, open.last_poll_seen)),
            last_seen: Some(last_seen),
            first_seen: Some(open.start),
            resume_before: Some(open.last_poll),
            played,
            credited: open.credited.min(played.as_secs()),
            reported: None,
            perf: None,
            pid: open.pid,
            outside: open.outside,
            exe: None,
            pace: Pace::REAL,
        })
    }

    /// Heure Unix d'un instant de l'horloge monotone.
    fn unix(&self, at: Instant) -> u64 {
        let (origin, unix) = self.epoch;
        match at.checked_duration_since(origin) {
            Some(d) => unix + d.as_secs(),
            None => unix.saturating_sub(origin.duration_since(at).as_secs()),
        }
    }

    /// L'exécutable (chemin normalisé) appartient-il au jeu ?
    fn owns(&self, exe: &str) -> bool {
        self.roots.iter().any(|root| exe.starts_with(root.as_str()))
    }

    /// Le processus appartient-il au jeu ? Dossier du jeu, et processus lancé par Ludex s'il est
    /// connu. Jeu ouvert hors de Ludex : ses lanceurs et outils, parfois laissés ouverts, ne comptent pas.
    fn owns_proc(&self, p: &Proc) -> bool {
        if self.outside {
            return self.roots.iter().any(|root| p.exe.strip_prefix(root.as_str()).is_some_and(outside::may_be_game));
        }
        self.owns(&p.exe) && self.pid.is_none_or(|pid| pid == p.pid)
    }

    /// Un processus du jeu tourne-t-il ? Après une reprise, le premier relevé écarte les processus
    /// démarrés après le dernier relevé enregistré : ce n'est plus la même partie.
    pub fn sees(&mut self, procs: &[Proc]) -> bool {
        let before = self.resume_before.take();
        let mine: Vec<&Proc> = procs.iter().filter(|p| self.owns_proc(p) && before.is_none_or(|t| p.start == 0 || p.start <= t)).collect();
        // Le jeu plutôt que son lanceur, quand les deux tournent.
        let game = mine.iter().find(|p| self.roots.iter().any(|root| p.exe.strip_prefix(root.as_str()).is_some_and(outside::may_be_game)));
        let exe = game.or(mine.first()).map(|p| p.exe.clone());
        let seen = exe.is_some();
        self.exe = exe.or(self.exe.take());
        seen
    }

    /// État à enregistrer pour une reprise. Rien tant que le jeu n'a pas été vu.
    pub fn snapshot(&self) -> Option<OpenSession> {
        let (poll_at, poll_seen) = self.last_poll?;
        Some(OpenSession {
            game_id: self.game_id.clone(),
            roots: self.roots.clone(),
            record: self.record,
            start: self.first_seen?,
            last_poll: self.unix(poll_at),
            last_poll_seen: poll_seen,
            last_seen: self.unix(self.last_seen?),
            played: self.played.as_secs(),
            credited: self.credited,
            pid: self.pid,
            outside: self.outside,
        })
    }

    /// Ajoute un relevé des performances : processus du jeu comparés à tout le PC. Rien tant que
    /// le jeu n'a pas été vu, ou si aucun de ses processus ne tourne à ce relevé.
    pub fn measure(&mut self, procs: &[Proc], pc: &PcLoad, now: Instant) {
        let Some(start) = self.first_seen else { return };
        let mine: Vec<&Proc> = procs.iter().filter(|p| self.owns_proc(p)).collect();
        if mine.is_empty() {
            return;
        }
        let sample = performance::sample(self.unix(now), &mine, pc);
        self.perf.get_or_insert_with(|| Recorder::new(start)).add(&sample, pc.total_memory);
    }

    pub fn past(&self) -> Option<PastSession> {
        (self.played >= self.pace.min_session).then(|| PastSession {
            game_id: self.game_id.clone(),
            start: self.first_seen.unwrap_or_else(|| self.unix(self.started)),
            secs: self.played.as_secs(),
            launcher: !self.record,
            merged: false,
        })
    }

    pub fn tick(&mut self, now: Instant, seen: bool) -> Tick {
        let previous = self.last_poll.replace((now, seen));
        if seen {
            if let Some((at, true)) = previous {
                let step = now.saturating_duration_since(at);
                if step <= self.pace.max_step {
                    self.played = (self.played + step).min(MAX_SESSION);
                }
            }
            self.last_seen = Some(now);
            if self.first_seen.is_none() {
                self.first_seen = Some(self.unix(now));
            }
        }
        let installed = self.played >= self.pace.min_session;
        let phase = match self.last_seen {
            _ if seen => Phase::Running,
            // Vu juste avant hors de Ludex, déjà refermé : aucun lancement à attendre.
            None if self.outside || now.saturating_duration_since(self.started) > self.pace.detect_timeout => Phase::Ended,
            None => Phase::Detecting,
            Some(last) => {
                // Hors de Ludex, pas de lanceur intermédiaire à couvrir : le jeu sera reconnu à son arrivée.
                let grace = if installed || self.outside { self.pace.grace } else { self.pace.grace_early };
                if now.saturating_duration_since(last) > grace {
                    Phase::Ended
                } else if installed {
                    Phase::Running
                } else {
                    Phase::Detecting
                }
            }
        };

        let played = self.played.as_secs();
        let pending = played - self.credited;
        let flush = phase == Phase::Ended || pending >= self.pace.flush_every.as_secs();
        let credit_secs = if self.record && installed && flush && pending > 0 {
            self.credited = played;
            pending
        } else {
            0
        };
        Tick { phase, credit_secs }
    }
}

/// Processus en cours. `System` est gardé d'un relevé à l'autre : le chemin d'un processus
/// n'est lu qu'une fois (son heure de démarrage est lue à sa découverte). `usage` : processeur et
/// mémoire lus aussi (relevé des performances ; le processeur se mesure entre deux relevés).
pub(crate) fn list_processes(sys: &mut System, usage: bool) -> Vec<Proc> {
    let mut kind = ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet);
    if usage {
        kind = kind.with_cpu().with_memory();
    }
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
    sys.processes()
        .iter()
        .filter_map(|(pid, p)| {
            p.exe().map(|exe| Proc {
                exe: normalize(&exe.to_string_lossy()),
                start: p.start_time(),
                pid: pid.as_u32(),
                cpu: p.cpu_usage(),
                memory: p.memory(),
            })
        })
        .collect()
}

/// Relevé ponctuel des processus, sans processeur ni mémoire.
fn running_processes(system: &mut Option<System>) -> Vec<Proc> {
    if system.is_none() {
        *system = System::new().ok();
    }
    let Some(sys) = system else { return Vec::new() };
    list_processes(sys, false)
}

enum Msg {
    /// Jeu lancé depuis Ludex.
    Start(Box<Session>),
    /// Reprendre les sessions ouvertes lors de l'exécution précédente de Ludex.
    Resume,
    /// Bibliothèque relue : jeux à reconnaître quand ils sont ouverts hors de Ludex.
    Watch(Vec<Watched>),
    /// Jeu masqué ou ré-affiché.
    Hidden(String, bool),
}

fn resume_open(journal: &Journal, pace: Pace, sessions: &mut Vec<Session>, finished: &mut Vec<PastSession>, updates: &mut Vec<Update>) {
    let (now, now_unix) = (Instant::now(), unix_now());
    let boot = System::boot_time().unwrap_or(0);
    for open in journal.load_open() {
        if sessions.iter().any(|s| s.game_id == open.game_id) {
            continue;
        }
        match Session::resume(&open, now, now_unix).filter(|_| open.last_poll >= boot) {
            Some(s) => sessions.push(s.with_pace(pace)),
            None => {
                let (past, credit_secs) = close_stale(&open, pace.min_session);
                finished.extend(past.clone());
                updates.push(Update { game_id: open.game_id, phase: Phase::Ended, credit_secs, start: Some(open.start), finished: past, outside: open.outside, exe: None });
            }
        }
    }
}

/// Commence à suivre les jeux de la bibliothèque ouverts hors de Ludex. Écartés : les processus d'une
/// partie déjà suivie, et un jeu que Ludex vient de lancer (`phases`), dont la session arrive.
fn follow_outside(sessions: &mut Vec<Session>, procs: &[Proc], watched: &[Watched], phases: &Mutex<HashMap<String, Phase>>, pace: Pace) {
    let now = Instant::now();
    let found = outside::running(procs, watched, |p| sessions.iter().any(|s| s.owns_proc(p)));
    let fresh: Vec<Session> = found
        .into_iter()
        .filter(|w| !sessions.iter().any(|s| s.game_id == w.game_id) && !phases.lock().is_ok_and(|map| map.contains_key(&w.game_id)))
        .map(|w| Session::outside(w, now).with_pace(pace))
        .collect();
    sessions.extend(fresh);
}

/// Fil de surveillance des sessions. Il dort tant que la bibliothèque est vide et qu'aucun jeu n'a
/// été lancé ; sinon, entre deux parties, il cherche les jeux ouverts hors de Ludex.
pub struct Tracker {
    tx: mpsc::Sender<Msg>,
    phases: Arc<Mutex<HashMap<String, Phase>>>,
    history: SharedHistory,
    perf: Arc<Store>,
    pace: Pace,
}

impl Tracker {
    pub fn spawn(journal: Journal, perf: Arc<Store>, on_update: impl Fn(Update) + Send + 'static) -> Self {
        Self::spawn_with(journal, perf, Pace::REAL, on_update)
    }

    fn spawn_with(mut journal: Journal, perf: Arc<Store>, pace: Pace, on_update: impl Fn(Update) + Send + 'static) -> Self {
        let (tx, rx) = mpsc::channel::<Msg>();
        let phases: Arc<Mutex<HashMap<String, Phase>>> = Arc::default();
        let shared = phases.clone();
        let history = journal.shared();
        let store = perf.clone();
        let spawned = std::thread::Builder::new().name("ludex-sessions".into()).spawn(move || {
            let mut sessions: Vec<Session> = Vec::new();
            let mut watched: Vec<Watched> = Vec::new();
            let mut probe: Option<Probe> = None;
            // Processus connus entre deux parties : seuls les nouveaux sont ouverts à chaque relevé.
            let mut idle: Option<System> = None;
            loop {
                let watching = watched.iter().any(Watched::followed);
                let incoming = if sessions.is_empty() && !watching {
                    (probe, idle) = (None, None);
                    match rx.recv() {
                        Ok(m) => Some(m),
                        Err(_) => return,
                    }
                } else {
                    let wait = if sessions.is_empty() {
                        probe = None;
                        pace.idle_poll
                    } else {
                        pace.poll
                    };
                    match rx.recv_timeout(wait) {
                        Ok(m) => Some(m),
                        Err(RecvTimeoutError::Timeout) => None,
                        Err(RecvTimeoutError::Disconnected) => return,
                    }
                };
                let mut finished: Vec<PastSession> = Vec::new();
                let mut updates: Vec<Update> = Vec::new();
                match incoming {
                    Some(Msg::Start(s)) if !sessions.iter().any(|known| known.game_id == s.game_id) => sessions.push(*s),
                    Some(Msg::Resume) => resume_open(&journal, pace, &mut sessions, &mut finished, &mut updates),
                    Some(Msg::Watch(list)) => watched = list,
                    Some(Msg::Hidden(id, value)) => watched.iter_mut().filter(|w| w.game_id == id).for_each(|w| w.hidden = value),
                    _ => {}
                }

                if sessions.is_empty() && watched.iter().any(Watched::followed) {
                    follow_outside(&mut sessions, &running_processes(&mut idle), &watched, &shared, pace);
                }
                if probe.is_none() && !sessions.is_empty() {
                    idle = None;
                    probe = Probe::new();
                }
                let procs = probe.as_mut().map(Probe::processes).unwrap_or_default();
                follow_outside(&mut sessions, &procs, &watched, &shared, pace);
                let now = Instant::now();
                let before: Vec<Option<String>> = sessions.iter().map(|s| s.exe.clone()).collect();
                let seen: Vec<bool> = sessions.iter_mut().map(|s| s.sees(&procs)).collect();
                let mut before = before.into_iter();
                let pc = if seen.contains(&true) { probe.as_mut().and_then(Probe::pc) } else { None };
                let mut seen = seen.into_iter();
                let mut measured: Vec<(String, SessionPerf)> = Vec::new();
                sessions.retain_mut(|s| {
                    let seen = seen.next().unwrap_or(false);
                    let moved = before.next().is_some_and(|exe| exe.is_some() && exe != s.exe);
                    let tick = s.tick(now, seen);
                    if seen && let Some(pc) = &pc {
                        s.measure(&procs, pc, now);
                    }
                    let past = if tick.phase == Phase::Ended { s.past() } else { None };
                    if past.is_some()
                        && let Some(perf) = s.perf.take().and_then(Recorder::finish)
                    {
                        measured.push((s.game_id.clone(), perf));
                    }
                    finished.extend(past.clone());
                    if tick.credit_secs > 0 || moved || s.reported != Some(tick.phase) {
                        s.reported = Some(tick.phase);
                        if let Ok(mut map) = shared.lock() {
                            if tick.phase == Phase::Ended {
                                map.remove(&s.game_id);
                            } else {
                                map.insert(s.game_id.clone(), tick.phase);
                            }
                        }
                        updates.push(Update { game_id: s.game_id.clone(), phase: tick.phase, credit_secs: tick.credit_secs, start: s.first_seen, finished: past, outside: s.outside, exe: s.exe.clone() });
                    }
                    tick.phase != Phase::Ended
                });

                journal.record(finished);
                let open: Vec<OpenSession> = sessions.iter().filter_map(Session::snapshot).collect();
                journal.save_open(&open);
                for (id, perf) in measured {
                    if let Err(e) = store.record(&id, perf) {
                        log::error!("Performances non enregistrées : {e}");
                    }
                }
                updates.into_iter().for_each(&on_update);
            }
        });
        if let Err(e) = spawned {
            log::error!("Surveillance des sessions indisponible : {e}");
        }
        Tracker { tx, phases, history, perf, pace }
    }

    /// Reprend les sessions restées ouvertes à l'arrêt précédent de Ludex. À appeler une fois,
    /// quand l'état de l'app est en place (le cumul de temps y est enregistré).
    pub fn resume(&self) {
        let _ = self.tx.send(Msg::Resume);
    }

    /// Bibliothèque relue : ses jeux seront suivis même ouverts hors de Ludex.
    pub fn watch(&self, games: &[Game]) {
        let _ = self.tx.send(Msg::Watch(outside::watch_list(games)));
    }

    /// Jeu masqué (plus suivi hors de Ludex) ou ré-affiché. Une partie en cours va à son terme.
    pub fn set_hidden(&self, game_id: &str, value: bool) {
        let _ = self.tx.send(Msg::Hidden(game_id.to_string(), value));
    }

    /// Sessions terminées d'un jeu, la plus récente d'abord.
    pub fn history(&self, game_id: &str) -> Vec<PastSession> {
        crate::history::sessions_of(&self.history, game_id)
    }

    /// Performances des dernières sessions d'un jeu, la plus récente d'abord.
    pub fn performance(&self, game_id: &str) -> Vec<SessionPerf> {
        self.perf.sessions(game_id)
    }

    /// Toutes les sessions terminées (récap).
    pub fn sessions(&self) -> Vec<PastSession> {
        self.history.lock().map(|all| all.clone()).unwrap_or_default()
    }

    /// Remplace tout l'historique (import de données) : `write` enregistre la nouvelle liste sous le
    /// verrou de l'historique (le fil des sessions ne peut pas écrire entre-temps), puis la liste en
    /// mémoire est remplacée. Écriture refusée : rien ne change.
    pub fn replace_history(&self, sessions: Vec<PastSession>, write: impl FnOnce(&[PastSession]) -> Result<(), String>) -> Result<(), String> {
        let mut all = self.history.lock().map_err(|_| tr!("Historique indisponible.", "History unavailable."))?;
        write(&sessions)?;
        *all = sessions;
        Ok(())
    }

    pub fn edit_session(&self, game_id: &str, start: u64, secs: Option<u64>, write: impl FnOnce(&[PastSession]) -> Result<(), String>) -> Result<PastSession, String> {
        let mut all = self.history.lock().map_err(|_| tr!("Historique indisponible.", "History unavailable."))?;
        let mut next = all.clone();
        let before = crate::history::edit(&mut next, game_id, start, secs, unix_now())?;
        write(&next)?;
        *all = next;
        if secs.is_none()
            && let Err(e) = self.perf.forget(game_id, start)
        {
            log::error!("Performances de la session retirée non effacées : {e}");
        }
        Ok(before)
    }

    /// Dernière session de chaque jeu, la plus récente d'abord.
    pub fn last_sessions(&self) -> Vec<PastSession> {
        self.history.lock().map(|all| crate::history::last_sessions(&all)).unwrap_or_default()
    }

    /// Commence à suivre un jeu qui vient d'être lancé. Sans dossier connu, ou déjà suivi : rien.
    pub fn start(&self, game: &Game) {
        self.start_process(game, None);
    }

    pub fn start_process(&self, game: &Game, pid: Option<u32>) {
        let roots = roots_for(game);
        if roots.is_empty() {
            return;
        }
        let Ok(mut map) = self.phases.lock() else { return };
        if map.contains_key(&game.id) {
            return;
        }
        map.insert(game.id.clone(), Phase::Detecting);
        drop(map);
        let session = Session::new(&game.id, roots, !game.launcher_tracks_playtime, Instant::now()).with_pid(pid).with_pace(self.pace);
        if self.tx.send(Msg::Start(Box::new(session))).is_err()
            && let Ok(mut map) = self.phases.lock()
        {
            map.remove(&game.id);
        }
    }

    /// Sessions en cours : identifiant du jeu et phase.
    pub fn active(&self) -> Vec<(String, Phase)> {
        self.phases
            .lock()
            .map(|map| map.iter().map(|(id, phase)| (id.clone(), *phase)).collect())
            .unwrap_or_default()
    }
}

/// Un processus du jeu tourne-t-il en ce moment, lancé ou non depuis Ludex ? Relevé ponctuel
/// (avant une restauration de sauvegardes). Sans dossier connu : faux.
pub fn game_running(game: &Game) -> bool {
    let roots = roots_for(game);
    if roots.is_empty() {
        return false;
    }
    let session = Session::new(&game.id, roots, false, Instant::now());
    running_processes(&mut None).iter().any(|p| session.owns(&p.exe))
}

pub(crate) mod outside;

#[cfg(all(test, windows))]
mod rehearsal;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::Launch;

    /// Rejoue une suite de relevés espacés de `POLL` : `true` = un processus du jeu tourne.
    fn replay(session: &mut Session, t0: Instant, from: u64, seen: &[bool]) -> Vec<Tick> {
        seen.iter()
            .enumerate()
            .map(|(i, &s)| session.tick(t0 + POLL * (from as u32 + i as u32), s))
            .collect()
    }

    fn session(record: bool, t0: Instant) -> Session {
        Session::new("epic:Sugar", vec![r"d:\games\rocket league\".into()], record, t0)
    }

    #[test]
    fn matches_processes_under_game_folder() {
        let s = session(true, Instant::now());
        assert!(s.owns(&normalize(r"D:\Games\Rocket League\Binaries\Win64\RocketLeague.exe")));
        assert!(s.owns(&normalize(r"\\?\D:/Games/Rocket League/RL.exe")));
        assert!(!s.owns(&normalize(r"D:\Games\Rocket League 2\RL.exe")));
        assert!(!s.owns(&normalize(r"C:\Program Files\Epic Games\Launcher\EpicGamesLauncher.exe")));
    }

    #[test]
    fn refuses_too_wide_roots() {
        assert_eq!(root_key(r"D:\Games\Rocket League\").as_deref(), Some(r"d:\games\rocket league\"));
        assert_eq!(root_key("C:/XboxGames/Halo/Content").as_deref(), Some(r"c:\xboxgames\halo\content\"));
        assert_eq!(root_key(r"C:\"), None);
        assert_eq!(root_key(r"C:\Program Files"), None);
        assert_eq!(root_key(r"C:\Windows\"), None);
        assert_eq!(root_key(""), None);
    }

    #[test]
    fn builds_roots_from_game() {
        let mut g = Game::new(Platform::Xbox, "Microsoft.4297127D64EC6_8wekyb3d8bbwe", "Minecraft", Launch::Uri(String::new()));
        assert!(roots_for(&g).iter().all(|r| r.contains("packages")));
        g.install_dir = Some(r"C:\Program Files\WindowsApps\Microsoft.4297127D64EC6_2.6.2.0_x64__8wekyb3d8bbwe".into());
        assert!(roots_for(&g)[0].starts_with(r"c:\program files\windowsapps\microsoft.4297127d64ec6"));

        let mut epic = Game::new(Platform::Epic, "Sugar", "Rocket League", Launch::Uri(String::new()));
        assert!(roots_for(&epic).is_empty());
        epic.install_dir = Some(r"D:\Games\rocketleague".into());
        assert_eq!(roots_for(&epic), vec![r"d:\games\rocketleague\".to_string()]);
    }

    #[cfg(windows)]
    #[test]
    fn a_game_behind_a_junction_is_followed_in_its_real_folder() {
        let base = std::env::temp_dir().join(format!("ludex-session-jonction-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let real = base.join("XboxGames").join("Grounded").join("Content");
        std::fs::create_dir_all(&real).unwrap();
        let link = base.join("Paquet");
        let made = std::process::Command::new("cmd").args(["/C", "mklink", "/J"]).arg(&link).arg(&real).output().unwrap();
        assert!(made.status.success(), "{made:?}");

        let mut game = Game::new(Platform::Epic, "Sugar", "Grounded", Launch::Uri(String::new()));
        game.install_dir = Some(link.to_string_lossy().into_owned());
        let s = Session::new(&game.id, roots_for(&game), true, Instant::now());
        let exe = std::fs::canonicalize(&real).unwrap().join("Grounded.exe");
        assert!(s.owns(&normalize(&exe.to_string_lossy())));
        assert!(s.owns(&normalize(&link.join("Grounded.exe").to_string_lossy())));
        assert!(!s.owns(&normalize(&base.join("XboxGames").join("Autre.exe").to_string_lossy())));

        std::fs::remove_dir(&link).unwrap();
        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn measures_a_session_and_flushes_every_minute() {
        let t0 = Instant::now();
        let mut s = session(true, t0);
        // 2 relevés sans le jeu (launcher qui démarre), puis 30 relevés avec (150 s), puis fermeture.
        let mut seen = vec![false, false];
        seen.extend([true; 30]);
        seen.extend([false; 8]);
        let ticks = replay(&mut s, t0, 0, &seen);

        assert_eq!(ticks[0].phase, Phase::Detecting);
        assert_eq!(ticks[2].phase, Phase::Running);
        let credits: Vec<u64> = ticks.iter().map(|t| t.credit_secs).filter(|&c| c > 0).collect();
        // 29 intervalles de 5 s entre 30 relevés positifs = 145 s : 60 à la première minute,
        // 60 à la deuxième, le reste à la fin de la session.
        assert_eq!(credits, vec![60, 60, 25]);
        assert_eq!(credits.iter().sum::<u64>(), 145);
        // La session se termine après GRACE (30 s) d'absence.
        let end = ticks.iter().position(|t| t.phase == Phase::Ended).unwrap();
        assert_eq!(end, 2 + 30 + 6);
    }

    #[test]
    fn launcher_tracked_games_are_followed_but_not_recorded() {
        let t0 = Instant::now();
        let mut s = session(false, t0);
        let ticks = replay(&mut s, t0, 0, &[true; 40]);
        assert!(ticks.iter().all(|t| t.credit_secs == 0 && t.phase == Phase::Running));
    }

    #[test]
    fn short_sessions_are_ignored() {
        let t0 = Instant::now();
        let mut s = session(true, t0);
        // Lanceur visible 20 s, puis plus rien : fin après GRACE_EARLY, aucun temps cumulé.
        let mut seen = vec![true; 5];
        seen.extend(vec![false; (GRACE_EARLY.as_secs() / POLL.as_secs() + 1) as usize]);
        let ticks = replay(&mut s, t0, 0, &seen);
        assert_eq!(ticks.last().unwrap().phase, Phase::Ended);
        assert!(ticks.iter().all(|t| t.credit_secs == 0));
        assert_eq!(ticks[6].phase, Phase::Detecting);
    }

    #[test]
    fn remembers_the_game_process_rather_than_its_launcher() {
        let proc = |exe: &str, pid: u32| Proc { exe: normalize(exe), start: 0, pid, cpu: 0.0, memory: 0 };
        let launcher = proc(r"D:\Jeux\tequila\tequila-launcher.exe", 1);
        let game = proc(r"D:\Jeux\tequila\tequila.exe", 2);
        let mut s = Session::new("other:gta-vi", vec![r"d:\jeux\tequila\".into()], true, Instant::now());
        assert!(s.sees(std::slice::from_ref(&launcher)));
        assert_eq!(s.exe.as_ref(), Some(&launcher.exe));
        assert!(s.sees(&[launcher, game.clone()]));
        assert_eq!(s.exe.as_ref(), Some(&game.exe));
        assert!(!s.sees(&[]));
        assert_eq!(s.exe, Some(game.exe));
    }

    #[test]
    fn waits_for_the_real_game_after_a_bootstrapper() {
        let t0 = Instant::now();
        let mut s = session(true, t0);
        // PlayGTAV.exe 10 s, Rockstar Launcher 2 min (hors du dossier), puis le jeu 5 min.
        let mut seen = vec![true; 2];
        seen.extend([false; 24]);
        seen.extend([true; 61]);
        seen.extend([false; 7]);
        let ticks = replay(&mut s, t0, 0, &seen);
        let total: u64 = ticks.iter().map(|t| t.credit_secs).sum();
        assert_eq!(total, 5 + 300);
        assert_eq!(ticks.last().unwrap().phase, Phase::Ended);
    }

    #[test]
    fn gives_up_when_the_game_never_appears() {
        let t0 = Instant::now();
        let mut s = session(true, t0);
        assert_eq!(s.tick(t0 + DETECT_TIMEOUT, false).phase, Phase::Detecting);
        assert_eq!(s.tick(t0 + DETECT_TIMEOUT + POLL, false), Tick { phase: Phase::Ended, credit_secs: 0 });
    }

    /// Le jeu en cours, démarré à `start` (secondes Unix).
    fn game_running(start: u64) -> Vec<Proc> {
        vec![Proc { exe: normalize(r"D:\Games\Rocket League\RL.exe"), start, pid: 1, cpu: 0.0, memory: 0 }]
    }

    #[test]
    fn finished_sessions_go_to_history_launcher_ones_too() {
        let t0 = Instant::now();
        let mut seen = vec![false, false];
        seen.extend([true; 30]);
        seen.extend([false; 7]);

        let mut ludex = session(true, t0);
        replay(&mut ludex, t0, 0, &seen);
        let past = ludex.past().unwrap();
        assert_eq!(past.secs, 145);
        assert_eq!(past.start, ludex.epoch.1 + 10); // premier relevé positif, 10 s après le lancement
        assert!(!past.launcher);

        // Steam ou Galaxy : jamais cumulé, mais gardé dans l'historique avec sa marque.
        let mut steam = session(false, t0);
        let ticks = replay(&mut steam, t0, 0, &seen);
        assert!(ticks.iter().all(|t| t.credit_secs == 0));
        assert_eq!(steam.past().map(|p| (p.secs, p.launcher)), Some((145, true)));

        // Moins d'une minute : rien dans l'historique, rien à reprendre avant que le jeu soit vu.
        let mut short = session(true, t0);
        assert!(short.snapshot().is_none());
        replay(&mut short, t0, 0, &[true; 5]);
        assert!(short.past().is_none());
        assert!(short.snapshot().is_some());
    }

    #[test]
    fn emulator_sessions_follow_only_their_process() {
        // Jeu d'émulateur : l'émulateur ouvert à côté (autre processus du même dossier) ne compte pas.
        let t0 = Instant::now();
        let mut other = session(true, t0).with_pid(Some(7));
        assert!(!other.sees(&game_running(100)));
        let mut ours = session(true, t0).with_pid(Some(1));
        assert!(ours.sees(&game_running(100)));
        assert_eq!(ours.snapshot().map(|o| o.pid), None); // rien à reprendre avant d'avoir vu le jeu
        let mut any = session(true, t0);
        assert!(any.sees(&game_running(100)));
    }

    /// Partie de 90 s (60 déjà cumulées), puis Ludex fermé : état enregistré au dernier relevé.
    fn interrupted(t0: Instant) -> OpenSession {
        let mut s = session(true, t0);
        let credits: u64 = replay(&mut s, t0, 0, &[true; 19]).iter().map(|t| t.credit_secs).sum();
        assert_eq!(credits, 60);
        let open = s.snapshot().unwrap();
        assert_eq!((open.played, open.credited, open.last_poll - open.start), (90, 60, 90));
        open
    }

    #[test]
    fn resumes_after_restart_when_the_game_still_runs() {
        let t0 = Instant::now();
        let open = interrupted(t0);
        // Ludex rouvert 10 min plus tard, le jeu (démarré avant le dernier relevé) tourne toujours.
        let closed = Duration::from_secs(600);
        let t1 = t0 + POLL * 18 + closed;
        let mut s = Session::resume(&open, t1, open.last_poll + closed.as_secs()).unwrap();
        assert!(s.sees(&game_running(open.start - 30)));
        let first = s.tick(t1, true);
        assert_eq!(first, Tick { phase: Phase::Running, credit_secs: 0 }); // les 10 min ne comptent pas
        assert_eq!(s.played, Duration::from_secs(90));

        // 60 s de plus, puis le jeu se ferme : le cumul reprend là où il s'était arrêté.
        let mut seen = vec![true; 12];
        seen.extend([false; 7]);
        let ticks: Vec<Tick> = seen.iter().enumerate().map(|(i, &v)| s.tick(t1 + POLL * (i as u32 + 1), v)).collect();
        assert_eq!(ticks.iter().map(|t| t.credit_secs).sum::<u64>(), 150 - 60);
        assert_eq!(ticks.last().unwrap().phase, Phase::Ended);
        let past = s.past().unwrap();
        assert_eq!((past.start, past.secs), (open.start, 150));
    }

    #[test]
    fn a_quick_restart_keeps_counting() {
        let t0 = Instant::now();
        let open = interrupted(t0);
        // Rouvert 15 s après le dernier relevé : l'écart reste sous MAX_STEP, il compte.
        let t1 = t0 + POLL * 18 + Duration::from_secs(15);
        let mut s = Session::resume(&open, t1, open.last_poll + 15).unwrap();
        let seen = s.sees(&game_running(0)); // heure de démarrage illisible : acceptée
        assert!(seen);
        assert_eq!(s.tick(t1, seen).phase, Phase::Running);
        assert_eq!(s.played, Duration::from_secs(105));
    }

    #[test]
    fn closes_when_the_game_ended_while_ludex_was_closed() {
        let t0 = Instant::now();
        let open = interrupted(t0);
        let t1 = t0 + POLL * 18 + Duration::from_secs(3600);
        let now_unix = open.last_poll + 3600;

        // Plus aucun processus du jeu : session close avec ce qui avait été mesuré.
        let mut s = Session::resume(&open, t1, now_unix).unwrap();
        assert!(!s.sees(&[]));
        assert_eq!(s.tick(t1, false), Tick { phase: Phase::Ended, credit_secs: 30 });
        assert_eq!(s.past().map(|p| p.secs), Some(90));

        // Jeu relancé hors de Ludex entre-temps : ce n'est pas la même partie.
        let mut relaunched = Session::resume(&open, t1, now_unix).unwrap();
        let procs = game_running(open.last_poll + 600);
        assert!(!relaunched.sees(&procs));
        assert_eq!(relaunched.tick(t1, false).phase, Phase::Ended);
        // Le filtre ne vaut que pour le premier relevé.
        assert!(relaunched.sees(&procs));
    }

    #[test]
    fn sleep_after_a_restart_is_not_counted() {
        let t0 = Instant::now();
        let open = interrupted(t0);
        let t1 = t0 + POLL * 18 + Duration::from_secs(60);
        let mut s = Session::resume(&open, t1, open.last_poll + 60).unwrap();
        replay(&mut s, t1, 0, &[true; 7]); // 30 s
        assert_eq!(s.played, Duration::from_secs(120));
        // Veille de 2 h, jeu toujours ouvert au réveil : l'écart n'est pas compté.
        let wake = t1 + POLL * 6 + Duration::from_secs(7200);
        s.tick(wake, true);
        assert_eq!(s.played, Duration::from_secs(120));
        let snapshot = s.snapshot().unwrap();
        assert_eq!(snapshot.last_poll, open.last_poll + 60 + 30 + 7200);
        assert_eq!(snapshot.start, open.start);
    }

    #[test]
    fn stale_sessions_are_closed_with_what_was_measured() {
        let open = interrupted(Instant::now());
        let (past, credit) = close_stale(&open, MIN_SESSION);
        assert_eq!((past.map(|p| p.secs), credit), (Some(90), 30));

        let steam = OpenSession { record: false, ..open.clone() };
        let (past, credit) = close_stale(&steam, MIN_SESSION);
        assert_eq!((past.map(|p| p.launcher), credit), (Some(true), 0));

        let short = OpenSession { played: 40, credited: 0, ..open };
        assert_eq!(close_stale(&short, MIN_SESSION), (None, 0));
    }

    /// Relevé réel des processus de ce PC : `cargo test processes_this_pc -- --ignored --nocapture`.
    /// Ne lance rien : indique seulement quels jeux de la bibliothèque tournent déjà.
    #[test]
    #[ignore]
    fn processes_this_pc() {
        let mut system = None;
        let started = Instant::now();
        let procs = running_processes(&mut system);
        let first = started.elapsed();
        let again = Instant::now();
        running_processes(&mut system);
        println!("{} exécutables lus ({first:?}, relevé suivant {:?})", procs.len(), again.elapsed());
        assert!(procs.iter().any(|p| p.exe.ends_with("explorer.exe") && p.start > 0));
        for game in crate::library::scan().games {
            let s = Session::new(&game.id, roots_for(&game), false, Instant::now());
            let running: Vec<&String> = procs.iter().map(|p| &p.exe).filter(|e| s.owns(e)).collect();
            if !running.is_empty() {
                println!("  En jeu : {} ({:?})", game.title, running);
            }
        }
    }

    #[test]
    fn sleep_and_absurd_lengths_are_not_counted() {
        let t0 = Instant::now();
        let mut s = session(true, t0);
        let ticks = replay(&mut s, t0, 0, &[true; 13]); // 60 s
        assert_eq!(ticks.iter().map(|t| t.credit_secs).sum::<u64>(), 60);
        // Veille de 8 h avec le jeu ouvert : l'écart n'est pas compté.
        let after_sleep = t0 + POLL * 12 + Duration::from_secs(8 * 3600);
        assert_eq!(s.tick(after_sleep, true).credit_secs, 0);
        assert_eq!(s.played, Duration::from_secs(60));

        // Plafond : jamais plus de MAX_SESSION par session.
        let mut long = session(true, t0);
        let mut t = t0;
        let mut total = 0;
        for _ in 0..(MAX_SESSION.as_secs() / POLL.as_secs() + 100) {
            total += long.tick(t, true).credit_secs;
            t += POLL;
        }
        total += long.tick(t + Duration::from_secs(3600), false).credit_secs;
        assert_eq!(total, MAX_SESSION.as_secs());
    }
}
