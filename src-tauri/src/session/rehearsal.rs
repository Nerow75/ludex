use super::*;
use crate::library::Launch;
use crate::performance::Metric;
use crate::saves::{self, Entry, Env, Reason, Rule, Scope, Stamp};
use crate::store::{self, UserData};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::Receiver;

const SAVE_VAR: &str = "LUDEX_FAKE_GAME_SAVE";
const CLOSE_FILE: &str = "fermer";
const GAME_LIFETIME: Duration = Duration::from_secs(90);
const GAME_MEMORY: usize = 96 << 20;
const WAIT: Duration = Duration::from_secs(12);

const FAST: Pace = Pace {
    poll: Duration::from_millis(500),
    idle_poll: Duration::from_millis(500),
    max_step: Duration::from_secs(2),
    detect_timeout: Duration::from_secs(15),
    grace_early: Duration::from_secs(4),
    grace: Duration::from_secs(2),
    min_session: Duration::from_secs(4),
    flush_every: Duration::from_secs(2),
};

#[test]
#[ignore]
fn fake_game_process() {
    let Some(save) = std::env::var_os(SAVE_VAR).map(PathBuf::from) else { return };
    let close = std::env::current_exe().unwrap().with_file_name(CLOSE_FILE);
    let started = Instant::now();
    let memory = vec![1u8; GAME_MEMORY];
    while !close.exists() && started.elapsed() < GAME_LIFETIME {
        let busy = Instant::now();
        while busy.elapsed() < Duration::from_millis(20) {
            std::hint::black_box(&memory);
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    fs::write(save, format!("fin de partie après {} ms", started.elapsed().as_millis())).unwrap();
}

struct Stage {
    base: PathBuf,
    game: Game,
    scope: Scope,
    save: PathBuf,
    child: Option<Child>,
}

impl Stage {
    fn new() -> Self {
        let base = std::env::temp_dir().join(format!("ludex-fausse-partie-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let dir = base.join("Jeux").join("Faux jeu");
        let documents = base.join("Joueur").join("Documents");
        let save = documents.join("Faux jeu").join("partie.sav");
        fs::create_dir_all(&dir).unwrap();
        fs::create_dir_all(save.parent().unwrap()).unwrap();
        fs::create_dir_all(base.join("donnees")).unwrap();
        let exe = dir.join("FauxJeu.exe");
        fs::copy(std::env::current_exe().unwrap(), &exe).unwrap();
        fs::write(&save, "avant la partie").unwrap();

        let mut game = Game::new(Platform::Other, "faux-jeu", "Faux jeu", Launch::Exec { path: exe, args: Vec::new() });
        game.install_dir = Some(dir.to_string_lossy().into_owned());
        let rule = Rule { pattern: "<winDocuments>/Faux jeu".into(), save: true, config: false, stores: Vec::new() };
        let entry = Entry { name: "Faux jeu".into(), files: vec![rule], ..Entry::default() };
        let scope = Scope::new(&entry, &game, &Env { documents: Some(documents), ..Env::default() });
        Stage { base, game, scope, save, child: None }
    }

    fn data(&self) -> PathBuf {
        self.base.join("donnees")
    }

    fn open_file(&self) -> PathBuf {
        self.data().join("session-en-cours.json")
    }

    fn close_file(&self) -> PathBuf {
        Path::new(self.game.install_dir.as_deref().unwrap()).join(CLOSE_FILE)
    }

    fn play(&mut self) {
        let _ = fs::remove_file(self.close_file());
        let Launch::Exec { path, .. } = &self.game.launch else { unreachable!() };
        let child = Command::new(path)
            .args(["--ignored", "--exact", "session::rehearsal::fake_game_process"])
            .current_dir(path.parent().unwrap())
            .env(SAVE_VAR, &self.save)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        self.child = Some(child);
    }

    fn quit_game(&mut self) {
        fs::write(self.close_file(), b"").unwrap();
        let deadline = Instant::now() + WAIT;
        while fs::read_to_string(&self.save).is_ok_and(|text| !text.starts_with("fin de partie")) {
            assert!(Instant::now() < deadline, "le faux jeu ne s'est pas fermé");
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    fn open_ludex(&self) -> (Tracker, Receiver<Update>) {
        let (tx, rx) = mpsc::channel();
        let path = store::file_in(self.data());
        let data = Mutex::new(UserData::load(&path));
        let tracker = Tracker::spawn_with(Journal::open(&self.data()), Arc::new(Store::open(&self.data())), FAST, move |update| {
            let mut data = data.lock().unwrap();
            data.add_playtime(&update.game_id, update.credit_secs);
            data.save(&path).unwrap();
            let _ = tx.send(update);
        });
        (tracker, rx)
    }

    fn total_playtime(&self) -> u64 {
        UserData::load(&store::file_in(self.data())).playtime.get(&self.game.id).copied().unwrap_or(0)
    }

    fn back_up(&self) -> (saves::Outcome, String) {
        let root = self.base.join("Copies");
        let outcome = saves::backup(&root, &self.game.id, &self.game.title, &self.scope.locate(Some(&root)), Reason::Auto, &Stamp::now()).unwrap();
        let dir = saves::copy_dir(&root, &self.game.id, &outcome.copy.id).unwrap();
        let info: saves::CopyInfo = serde_json::from_slice(&fs::read(dir.join("copie.json")).unwrap()).unwrap();
        let text = fs::read_to_string(dir.join(&info.files[0].stored)).unwrap();
        (outcome, text)
    }
}

impl Drop for Stage {
    fn drop(&mut self) {
        if let Some(mut child) = self.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        let _ = fs::remove_dir(self.base.join("Lien"));
        for _ in 0..20 {
            if fs::remove_dir_all(&self.base).is_ok() || !self.base.exists() {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        eprintln!("Dossier non supprimé : {}", self.base.display());
    }
}

fn wait_for(rx: &Receiver<Update>, what: &str, wanted: impl Fn(&Update) -> bool) -> Update {
    let deadline = Instant::now() + WAIT;
    loop {
        let left = deadline.saturating_duration_since(Instant::now());
        let update = rx.recv_timeout(left).unwrap_or_else(|e| panic!("{what} : rien reçu ({e})"));
        if wanted(&update) {
            return update;
        }
    }
}

fn close_ludex(tracker: Tracker, rx: Receiver<Update>) {
    drop(tracker);
    let deadline = Instant::now() + WAIT;
    while !matches!(rx.recv_timeout(deadline.saturating_duration_since(Instant::now())), Err(RecvTimeoutError::Disconnected)) {
        assert!(Instant::now() < deadline, "le suivi ne s'est pas arrêté");
    }
}

#[test]
#[ignore]
fn fake_session_this_pc() {
    let rehearsal = Instant::now();
    let mut stage = Stage::new();
    let id = stage.game.id.clone();
    println!("Faux jeu : {}", stage.base.display());

    let (tracker, rx) = stage.open_ludex();
    let launched = Instant::now();
    stage.play();
    tracker.start(&stage.game);
    let running = wait_for(&rx, "détection", |u| u.phase == Phase::Running);
    let start = running.start.unwrap();
    println!("Détecté en {:?}, phases {:?}", launched.elapsed(), tracker.active());
    assert_eq!(tracker.active(), vec![(id.clone(), Phase::Running)]);
    assert!(game_running(&stage.game));
    let credit = wait_for(&rx, "premier cumul", |u| u.credit_secs > 0);
    assert_eq!(credit.phase, Phase::Running);
    assert!(stage.open_file().is_file());
    close_ludex(tracker, rx);
    let open = Journal::open(&stage.data()).load_open();
    let before = open[0].played;
    println!("Ludex fermé en pleine partie : {before} s mesurées, {} s cumulées", stage.total_playtime());
    assert_eq!((open.len(), open[0].start), (1, start));
    assert!(tracker_history(&stage).is_empty());

    let away = Duration::from_secs(4);
    std::thread::sleep(away);
    let (tracker, rx) = stage.open_ludex();
    tracker.resume();
    let resumed = wait_for(&rx, "reprise", |u| u.phase == Phase::Running);
    assert_eq!(resumed.start, Some(start));
    println!("Partie reprise, même début");
    std::thread::sleep(Duration::from_secs(4));
    stage.quit_game();
    let closed = Instant::now();
    let ended = wait_for(&rx, "fermeture", |u| u.phase == Phase::Ended);
    println!("Fermeture détectée en {:?}", closed.elapsed());
    assert!(tracker.active().is_empty());
    assert!(!game_running(&stage.game));
    assert!(!stage.open_file().exists());

    let past = ended.finished.expect("partie gardée");
    let wall = launched.elapsed().as_secs() - closed.elapsed().as_secs();
    println!("Historique : {past:?}, {wall} s entre lancement et fermeture, cumul {} s", stage.total_playtime());
    assert_eq!(past.start, start);
    assert!(past.secs >= before + 3 && past.secs + away.as_secs() <= wall + 1, "{past:?} sur {wall} s");
    assert_eq!(tracker.history(&id), vec![past.clone()]);
    assert_eq!(tracker_history(&stage), vec![past.clone()]);
    assert_eq!(stage.total_playtime(), past.secs);

    let perf = Store::open(&stage.data()).sessions(&id);
    assert_eq!((perf.len(), perf[0].start), (1, start));
    for s in &perf[0].series {
        println!("  {:?} : jeu {:?}, PC {:?}", s.metric, s.game, s.pc);
    }
    println!("  Images par seconde : {:?}, absentes car {:?}", perf[0].fps, perf[0].fps_missing);
    let series = |metric: Metric| perf[0].series.iter().find(|s| s.metric == metric).unwrap();
    assert!(series(Metric::Cpu).game.avg > 0.0);
    assert!(series(Metric::Memory).game.avg >= (GAME_MEMORY >> 20) as f32);
    assert!(series(Metric::Memory).pc.avg > series(Metric::Memory).game.avg);

    let (copy, text) = stage.back_up();
    println!("Sauvegarde copiée : {} ({text})", copy.copy.id);
    assert!(!copy.unchanged && text.starts_with("fin de partie"));
    assert!(stage.back_up().0.unchanged);

    fs::write(&stage.save, "deuxième partie").unwrap();
    std::thread::sleep(Duration::from_millis(1100));
    stage.play();
    tracker.start(&stage.game);
    let second = wait_for(&rx, "deuxième détection", |u| u.phase == Phase::Running).start.unwrap();
    wait_for(&rx, "deuxième cumul", |u| u.credit_secs > 0);
    close_ludex(tracker, rx);
    let measured = Journal::open(&stage.data()).load_open()[0].played;
    stage.quit_game();
    std::thread::sleep(FAST.grace + Duration::from_millis(1500));
    let (tracker, rx) = stage.open_ludex();
    tracker.resume();
    let ended = wait_for(&rx, "clôture à la reprise", |_| true);
    println!("Jeu fermé pendant l'absence de Ludex : {ended:?}");
    assert_eq!(ended.phase, Phase::Ended);
    assert_eq!(ended.finished.as_ref().map(|p| (p.start, p.secs)), Some((second, measured)));
    assert_eq!(tracker.history(&id).len(), 2);
    assert_eq!(stage.total_playtime(), past.secs + measured);
    assert!(!stage.back_up().0.unchanged);

    let link = stage.base.join("Lien");
    let made = Command::new("cmd").args(["/C", "mklink", "/J"]).arg(&link).arg(stage.base.join("Jeux")).output().unwrap();
    assert!(made.status.success(), "{made:?}");
    let mut linked = stage.game.clone();
    linked.install_dir = Some(link.join("Faux jeu").to_string_lossy().into_owned());
    fs::write(&stage.save, "troisième partie").unwrap();
    stage.play();
    std::thread::sleep(Duration::from_millis(500));
    let seen = game_running(&linked);
    println!("Jeu rangé derrière une jonction (Xbox) : vu {seen}");
    assert!(seen);
    stage.quit_game();

    println!("Répétition finie en {:?}", rehearsal.elapsed());
}

fn tracker_history(stage: &Stage) -> Vec<PastSession> {
    Journal::open(&stage.data()).shared().lock().unwrap().clone()
}
