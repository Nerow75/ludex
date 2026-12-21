//! Jeux ouverts hors de Ludex (launcher, Bureau, menu Démarrer) : retrouvés parmi les processus en
//! cours, d'après le dossier de chaque jeu de la bibliothèque.
//!
//! Personne n'a cliqué sur Jouer ici : la reconnaissance est plus stricte qu'après un lancement.
//! Lanceurs, installeurs et outils livrés avec un jeu ne comptent pas (`may_be_game`), un processus
//! va au dossier le plus précis qui le contient, et un jeu ajouté à la main depuis un dossier
//! partagé (Bureau, Téléchargements…) n'est reconnu qu'à son exécutable.

use super::{normalize, roots_for, Proc};
use crate::library::{is_library_name, Game, Launch, Platform, NOT_GAME_DIR};
use std::cmp::Reverse;

/// Jeu de la bibliothèque à reconnaître parmi les processus.
#[derive(Clone, Debug)]
pub struct Watched {
    pub game_id: String,
    /// Dossiers du jeu (terminés par `\`), ou son seul exécutable (`Session::owns`).
    pub roots: Vec<String>,
    /// Faux quand le launcher compte lui-même le temps de jeu.
    pub record: bool,
    /// Outil : jamais suivi, mais ses processus ne vont pas non plus à un autre jeu.
    tool: bool,
    /// Masqué par l'utilisateur : pas suivi.
    pub hidden: bool,
}

impl Watched {
    pub fn followed(&self) -> bool {
        !self.tool && !self.hidden
    }
}

/// Jeux à reconnaître. Ceux d'un émulateur n'y sont pas : ils partagent tous le même exécutable,
/// rien ne dit quel jeu y est ouvert.
pub fn watch_list(games: &[Game]) -> Vec<Watched> {
    let mut list: Vec<(Watched, Option<String>)> = games
        .iter()
        .filter(|g| g.platform != Platform::Emulation)
        .map(|g| {
            let watched = Watched {
                game_id: g.id.clone(),
                roots: roots_for(g),
                record: !g.launcher_tracks_playtime,
                tool: g.is_tool,
                hidden: g.hidden && !g.is_tool,
            };
            let exe = match &g.launch {
                Launch::Exec { path, .. } if g.manual => Some(normalize(&path.to_string_lossy())),
                _ => None,
            };
            (watched, exe)
        })
        .collect();
    let all: Vec<String> = list.iter().flat_map(|(w, _)| w.roots.clone()).collect();
    for (watched, exe) in &mut list {
        let Some(exe) = exe.take() else { continue };
        // Dossier refusé (racine d'un lecteur) ou partagé avec autre chose que ce jeu.
        if watched.roots.is_empty() || watched.roots.iter().any(|r| is_shared(r, &all)) {
            watched.roots = vec![exe];
        }
    }
    list.into_iter().map(|(w, _)| w).filter(|w| !w.roots.is_empty()).collect()
}

/// Dossier qui contient sans doute autre chose qu'un seul jeu : dossier personnel (Bureau,
/// Téléchargements…), bibliothèque « Jeux » entière, ou dossier d'un autre jeu en dessous.
fn is_shared(root: &str, all: &[String]) -> bool {
    let parts: Vec<&str> = root.split('\\').filter(|p| !p.is_empty() && !p.starts_with("onedrive")).collect();
    let personal = parts.get(1) == Some(&"users") && parts.len() <= 4;
    personal || parts.last().is_some_and(|name| is_library_name(name)) || all.iter().any(|other| other != root && other.starts_with(root))
}

/// Morceaux de nom d'exécutable d'un programme livré avec un jeu. Liste plus courte que celle du
/// scan (`local.rs`), qui choisit entre plusieurs exécutables : ici, un mot trop large ferait
/// manquer un vrai jeu (« Dispatch », « Observer », « Crash Bandicoot », Minecraft et son `javaw.exe`).
const SIDE_EXE: &[&str] = &[
    "launcher", "unins", "setup", "installer", "redist", "crashhandler", "crashreport", "crashpad", "crashsender", "bugreport",
    "errorreport", "updater", "patcher", "helper", "subprocess", "anticheat", "touchup", "qtwebengine", "dedicatedserver",
];
/// Noms entiers, ou fins de nom, de programmes livrés avec un jeu (sans `.exe`).
const SIDE_ENDS: &[&str] = &["_server", "-server", "service"];
const SIDE_NAMES: &[&str] = &["update", "patch", "config", "settings", "cleanup", "server", "srcds", "ffmpeg", "7z", "7za"];

/// Un exécutable du dossier d'un jeu peut-il être le jeu lui-même ? `inside` : chemin normalisé sous
/// le dossier du jeu, vide si c'est l'exécutable choisi par l'utilisateur.
pub fn may_be_game(inside: &str) -> bool {
    if inside.is_empty() {
        return true;
    }
    let (dirs, file) = inside.rsplit_once('\\').unwrap_or(("", inside));
    let name = file.strip_suffix(".exe").unwrap_or(file);
    !dirs.split('\\').any(|d| NOT_GAME_DIR.contains(&d))
        && !SIDE_EXE.iter().any(|part| name.contains(part))
        && !SIDE_ENDS.iter().any(|end| name.ends_with(end))
        && !SIDE_NAMES.contains(&name)
}

/// Jeux à suivre qui tournent en ce moment, chacun une fois. `taken` : processus d'une partie déjà suivie.
pub fn running<'a>(procs: &[Proc], watched: &'a [Watched], taken: impl Fn(&Proc) -> bool) -> Vec<&'a Watched> {
    let ours = std::process::id();
    let mut found: Vec<&Watched> = Vec::new();
    for p in procs.iter().filter(|p| p.pid != ours) {
        // Dossier le plus précis ; à égalité, le jeu dont le launcher compte le temps, puis le premier.
        let owner = watched
            .iter()
            .enumerate()
            .filter_map(|(i, w)| {
                let root = w.roots.iter().filter(|r| p.exe.starts_with(r.as_str())).max_by_key(|r| r.len())?;
                Some((w, root, (root.len(), !w.record, Reverse(i))))
            })
            .max_by_key(|(_, _, rank)| *rank);
        let Some((w, root, _)) = owner else { continue };
        if w.followed() && !found.iter().any(|f| f.game_id == w.game_id) && may_be_game(&p.exe[root.len()..]) && !taken(p) {
            found.push(w);
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::history::{Journal, PastSession};
    use crate::performance::Store;
    use crate::session::{Pace, Phase, Session, Tracker, Update, POLL};
    use std::path::{Path, PathBuf};
    use std::sync::mpsc::{self, Receiver};
    use std::sync::Arc;
    use std::time::{Duration, Instant};

    fn proc(exe: &str) -> Proc {
        Proc { exe: normalize(exe), start: 100, pid: u32::MAX, cpu: 0.0, memory: 0 }
    }

    fn game(platform: Platform, id: &str, dir: &str) -> Game {
        let mut g = Game::new(platform, id, id, Launch::Uri(String::new()));
        g.install_dir = Some(dir.into());
        g.launcher_tracks_playtime = platform == Platform::Steam;
        g
    }

    fn manual(id: &str, exe: &str) -> Game {
        let (dir, _) = exe.rsplit_once('\\').unwrap();
        let mut g = game(Platform::Other, id, dir);
        g.launch = Launch::Exec { path: exe.into(), args: Vec::new() };
        g.manual = true;
        g
    }

    fn seen(games: &[Game], exes: &[&str]) -> Vec<String> {
        let procs: Vec<Proc> = exes.iter().map(|e| proc(e)).collect();
        running(&procs, &watch_list(games), |_| false).iter().map(|w| w.game_id.clone()).collect()
    }

    #[test]
    fn finds_library_games_once_each() {
        let games = [game(Platform::Steam, "730", r"D:\Steam\steamapps\common\CS2"), game(Platform::Epic, "Sugar", r"D:\Epic\rocketleague")];
        let running = [
            r"C:\Windows\explorer.exe",
            r"D:\Steam\steam.exe",
            r"D:\Steam\steamapps\common\CS2\game\bin\win64\cs2.exe",
            r"D:\Epic\rocketleague\Binaries\Win64\RocketLeague.exe",
            r"D:\Epic\rocketleague\Binaries\Win64\RocketLeague.exe",
        ];
        assert_eq!(seen(&games, &running), ["steam:730", "epic:Sugar"]);
        assert!(seen(&games, &running[..2]).is_empty());
    }

    #[test]
    fn programs_shipped_with_a_game_do_not_start_a_session() {
        for side in [
            r"Launcher.exe",
            r"unins000.exe",
            r"UnityCrashHandler64.exe",
            r"Engine\Extras\Redist\en-us\UEPrereqSetup_x64.exe",
            r"_CommonRedist\DirectX\x.exe",
            r"EasyAntiCheat\start.exe",
            r"bin\valheim_server.exe",
            r"gamelaunchhelper.exe",
            r"update.exe",
        ] {
            assert!(!may_be_game(&normalize(side)), "{side}");
        }
        for real in [
            r"Dispatch-Win64-Shipping.exe",
            r"Observer.exe",
            r"CrashBandicootNSaneTrilogy.exe",
            r"runtime\java-runtime-gamma\bin\javaw.exe",
            r"Binaries\Win64\RocketLeague.exe",
            r"FiveM_b3095_GTAProcess.exe",
        ] {
            assert!(may_be_game(&normalize(real)), "{real}");
        }
    }

    #[test]
    fn tools_hidden_games_and_emulators_are_left_out() {
        let mut tool = game(Platform::Steam, "431960", r"D:\Steam\steamapps\common\wallpaper_engine");
        tool.is_tool = true;
        let mut hidden = game(Platform::Epic, "Sugar", r"D:\Epic\rocketleague");
        hidden.hidden = true;
        let mut rom = game(Platform::Emulation, "zelda", r"D:\Emu");
        rom.launch = Launch::Exec { path: r"D:\Emu\ryujinx.exe".into(), args: Vec::new() };
        let games = [tool, hidden, rom];
        let exes = [r"D:\Steam\steamapps\common\wallpaper_engine\wallpaper64.exe", r"D:\Epic\rocketleague\RL.exe", r"D:\Emu\ryujinx.exe"];
        assert!(seen(&games, &exes).is_empty());
    }

    #[test]
    fn a_process_goes_to_the_closest_folder() {
        let games = [game(Platform::Other, "pack", r"D:\Pack\Trilogie"), game(Platform::Other, "deux", r"D:\Pack\Trilogie\Episode 2")];
        assert_eq!(seen(&games, &[r"D:\Pack\Trilogie\Episode 2\ep2.exe"]), ["other:deux"]);
        assert_eq!(seen(&games, &[r"D:\Pack\Trilogie\ep1.exe"]), ["other:pack"]);
        // Même dossier vu deux fois : le chiffre du launcher reste la référence.
        let same = [game(Platform::Ubisoft, "42", r"D:\Jeux\Anno"), game(Platform::Steam, "916440", r"D:\Jeux\Anno")];
        assert_eq!(seen(&same, &[r"D:\Jeux\Anno\Anno.exe"]), ["steam:916440"]);
    }

    #[test]
    fn a_manual_game_in_a_shared_folder_is_only_its_executable() {
        for dir in [r"C:\Users\Ana\Downloads", r"C:\Users\Ana\OneDrive\Bureau", r"D:\Jeux", r"D:\"] {
            let exe = format!(r"{}\hades.exe", dir.trim_end_matches('\\'));
            let games = [manual("manual-1", &exe)];
            assert_eq!(seen(&games, &[&exe]), ["other:manual-1"], "{dir}");
            assert!(seen(&games, &[&format!(r"{}\autre.exe", dir.trim_end_matches('\\'))]).is_empty(), "{dir}");
        }
        // Dossier à lui : tout exécutable du jeu compte.
        let own = [manual("manual-2", r"C:\Users\Ana\Jeux portables\Hades\start.exe")];
        assert_eq!(seen(&own, &[r"C:\Users\Ana\Jeux portables\Hades\bin\hades.exe"]), ["other:manual-2"]);
        // Dossier qui contient un autre jeu : seulement son exécutable.
        let parent = [manual("manual-3", r"D:\Divers\petit.exe"), game(Platform::Gog, "7", r"D:\Divers\Gwent")];
        assert_eq!(seen(&parent, &[r"D:\Divers\outil.exe", r"D:\Divers\petit.exe", r"D:\Divers\Gwent\gwent.exe"]), ["other:manual-3", "gog:7"]);
    }

    #[test]
    fn processes_of_a_followed_game_are_not_taken_twice() {
        let list = watch_list(&[game(Platform::Epic, "Sugar", r"D:\Epic\rocketleague")]);
        assert!(running(&[proc(r"D:\Epic\rocketleague\RL.exe")], &list, |_| true).is_empty());
    }

    #[test]
    fn a_session_opened_outside_ends_quickly_and_ignores_the_launcher() {
        let list = watch_list(&[game(Platform::Epic, "Sugar", r"D:\Epic\rocketleague")]);
        let t0 = Instant::now();
        let mut s = Session::outside(&list[0], t0);
        assert!(s.sees(&[proc(r"D:\Epic\rocketleague\RL.exe")]));
        assert!(!s.sees(&[proc(r"D:\Epic\rocketleague\Launcher.exe")]));
        assert_eq!(s.tick(t0, true).phase, Phase::Running);
        assert!(s.snapshot().unwrap().outside);
        // Aperçu de 5 s, refermé : 30 s d'absence suffisent, sans attendre un lanceur intermédiaire.
        assert_eq!(s.tick(t0 + POLL * 6, false).phase, Phase::Detecting);
        assert_eq!(s.tick(t0 + POLL * 7, false).phase, Phase::Ended);
        assert!(s.past().is_none());
        // Refermé avant le premier relevé.
        assert_eq!(Session::outside(&list[0], t0).tick(t0, false).phase, Phase::Ended);
    }

    #[test]
    fn a_resumed_session_keeps_its_strict_rules() {
        let list = watch_list(&[game(Platform::Epic, "Sugar", r"D:\Epic\rocketleague")]);
        let t0 = Instant::now();
        let mut s = Session::outside(&list[0], t0);
        s.tick(t0, true);
        let open = s.snapshot().unwrap();
        let text = serde_json::to_string(&open).unwrap();
        let mut resumed = Session::resume(&serde_json::from_str(&text).unwrap(), t0, open.last_poll).unwrap();
        assert!(!resumed.sees(&[proc(r"D:\Epic\rocketleague\Launcher.exe")]));
        // Fichier écrit par une version d'avant : partie lancée depuis Ludex.
        let old: crate::history::OpenSession = serde_json::from_str(&text.replace(",\"outside\":true", "")).unwrap();
        assert!(!old.outside);
    }

    const CLOSE_FILE: &str = "fermer";
    const WAIT: Duration = Duration::from_secs(30);
    const FAST: Pace = Pace {
        poll: Duration::from_millis(200),
        idle_poll: Duration::from_millis(200),
        max_step: Duration::from_secs(10),
        detect_timeout: Duration::from_secs(30),
        grace_early: Duration::from_secs(2),
        grace: Duration::from_secs(1),
        min_session: Duration::from_secs(1),
        flush_every: Duration::from_secs(1),
    };

    /// Le faux jeu de `a_real_process_opened_outside_is_followed` : ce programme de test, copié dans
    /// un dossier de jeu, ouvert jusqu'à l'arrivée du fichier `CLOSE_FILE`.
    #[test]
    #[ignore]
    fn fake_outside_game() {
        let close = std::env::current_exe().unwrap().with_file_name(CLOSE_FILE);
        let started = Instant::now();
        while close.parent().is_some_and(Path::exists) && !close.exists() && started.elapsed() < WAIT * 2 {
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    fn wait_for(rx: &Receiver<Update>, what: &str, credit: &mut u64, wanted: impl Fn(&Update) -> bool) -> Update {
        let deadline = Instant::now() + WAIT;
        loop {
            let update = rx.recv_timeout(deadline.saturating_duration_since(Instant::now())).unwrap_or_else(|e| panic!("{what} : {e}"));
            *credit += update.credit_secs;
            if wanted(&update) {
                return update;
            }
        }
    }

    #[test]
    fn a_real_process_opened_outside_is_followed() {
        let base: PathBuf = std::env::temp_dir().join(format!("ludex-hors-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let (dir, data) = (base.join("Jeux").join("Faux jeu"), base.join("donnees"));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::create_dir_all(&data).unwrap();
        let exe = dir.join("FauxJeu.exe");
        std::fs::copy(std::env::current_exe().unwrap(), &exe).unwrap();

        let mut fake = Game::new(Platform::Epic, "faux", "Faux jeu", Launch::Uri(String::new()));
        fake.install_dir = Some(dir.to_string_lossy().into_owned());
        let (tx, rx) = mpsc::channel();
        let tracker = Tracker::spawn_with(Journal::open(&data), Arc::new(Store::open(&data)), FAST, move |u| drop(tx.send(u)));
        tracker.resume();
        tracker.watch(std::slice::from_ref(&fake));
        // Bibliothèque relue pendant l'attente : rien ne démarre tant que le jeu est fermé.
        assert!(rx.recv_timeout(Duration::from_millis(600)).is_err());

        let mut child = std::process::Command::new(&exe)
            .args(["--ignored", "--exact", "session::outside::tests::fake_outside_game"])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let mut credit = 0;
        let first = wait_for(&rx, "jeu pas reconnu", &mut credit, |u| u.phase == Phase::Running);
        assert!(first.outside && first.game_id == fake.id && first.start.is_some());
        // « Jouer » cliqué pendant la partie : toujours une seule session.
        tracker.start(&fake);
        tracker.watch(std::slice::from_ref(&fake));
        assert_eq!(tracker.active(), [(fake.id.clone(), Phase::Running)]);
        wait_for(&rx, "temps pas cumulé", &mut credit, |u| u.credit_secs > 0);

        std::fs::write(dir.join(CLOSE_FILE), b"").unwrap();
        child.wait().unwrap();
        let end = wait_for(&rx, "fin pas vue", &mut credit, |u| u.phase == Phase::Ended);
        let past = end.finished.expect("partie gardée");
        assert!(end.outside && tracker.active().is_empty());
        assert_eq!(tracker.history(&fake.id), [PastSession { secs: credit, ..past }]);
        drop(tracker);
        let _ = std::fs::remove_dir_all(&base);
    }
}
