use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::emulation::{EmuInfo, EMULATORS, systems};
use super::versions::Build;
use super::{AchievementStore, Achievements, Game, InstallState, Launch, LocalArt, Platform, PlaytimeSource, ScanResult, SourceReport};

const FILE: &str = "library-cache.json";
const FORMAT: u32 = 1;

#[derive(Serialize, Deserialize)]
struct Kept {
    format: u32,
    app: String,
    sources: Vec<KeptSource>,
    games: Vec<KeptGame>,
}

#[derive(Serialize, Deserialize)]
struct KeptSource {
    platform: Platform,
    installed: bool,
    count: usize,
}

#[derive(Serialize, Deserialize)]
struct KeptGame {
    id: String,
    title: String,
    platform: Platform,
    platform_id: String,
    install_dir: Option<String>,
    cover_url: Option<String>,
    hero_url: Option<String>,
    logo_url: Option<String>,
    icon_url: Option<String>,
    last_played: Option<u64>,
    size_on_disk: Option<u64>,
    playtime_minutes: Option<u64>,
    playtime_source: Option<PlaytimeSource>,
    achievements: Option<KeptAchievements>,
    install_state: InstallState,
    launcher_tracks_playtime: bool,
    is_tool: bool,
    launch_label: String,
    launch: KeptLaunch,
    via_launcher: bool,
    art: [Option<PathBuf>; 4],
    steam_appid: Option<u32>,
    emulation: Option<KeptEmulation>,
    version: Option<String>,
    builds: Vec<KeptBuild>,
}

#[derive(Serialize, Deserialize)]
struct KeptAchievements {
    store: AchievementStore,
    unlocked: u32,
    total: u32,
    last_unlocked: Option<u64>,
    unlock_times: Vec<u64>,
}

#[derive(Serialize, Deserialize)]
enum KeptLaunch {
    Uri(String),
    Exec { path: PathBuf, args: Vec<String> },
}

#[derive(Serialize, Deserialize)]
struct KeptEmulation {
    system: String,
    emulator: String,
    stem: String,
}

#[derive(Serialize, Deserialize)]
struct KeptBuild {
    label: String,
    dir: Option<PathBuf>,
    exe: PathBuf,
}

impl From<&Game> for KeptGame {
    fn from(g: &Game) -> Self {
        KeptGame {
            id: g.id.clone(),
            title: g.title.clone(),
            platform: g.platform,
            platform_id: g.platform_id.clone(),
            install_dir: g.install_dir.clone(),
            cover_url: g.cover_url.clone(),
            hero_url: g.hero_url.clone(),
            logo_url: g.logo_url.clone(),
            icon_url: g.icon_url.clone(),
            last_played: g.last_played,
            size_on_disk: g.size_on_disk,
            playtime_minutes: g.playtime_minutes,
            playtime_source: g.playtime_source,
            achievements: g.achievements.as_ref().map(|a| KeptAchievements {
                store: a.store,
                unlocked: a.unlocked,
                total: a.total,
                last_unlocked: a.last_unlocked,
                unlock_times: a.unlock_times.clone(),
            }),
            install_state: match g.install_state {
                InstallState::Updating { .. } => InstallState::Updating { progress: None },
                state => state,
            },
            launcher_tracks_playtime: g.launcher_tracks_playtime,
            is_tool: g.is_tool,
            launch_label: g.launch_label.clone(),
            launch: match &g.launch {
                Launch::Uri(uri) => KeptLaunch::Uri(uri.clone()),
                Launch::Exec { path, args } => KeptLaunch::Exec { path: path.clone(), args: args.clone() },
            },
            via_launcher: g.via_launcher,
            art: [g.local_art.cover.clone(), g.local_art.hero.clone(), g.local_art.logo.clone(), g.local_art.icon.clone()],
            steam_appid: g.steam_appid,
            emulation: g.emulation.as_ref().map(|e| KeptEmulation { system: e.system.into(), emulator: e.emulator_key.into(), stem: e.stem.clone() }),
            version: g.version.clone(),
            builds: g.builds.iter().map(|b| KeptBuild { label: b.label.clone(), dir: b.dir.clone(), exe: b.exe.clone() }).collect(),
        }
    }
}

impl KeptGame {
    fn game(self) -> Option<Game> {
        let launch = match self.launch {
            KeptLaunch::Uri(uri) => Launch::Uri(uri),
            KeptLaunch::Exec { path, args } => Launch::Exec { path, args },
        };
        let mut g = Game::new(self.platform, &self.platform_id, &self.title, launch);
        if g.id != self.id {
            return None;
        }
        if let Some(e) = self.emulation {
            let system = systems::find(&e.system)?;
            let emulator = EMULATORS.iter().find(|d| d.key == e.emulator)?;
            g.emulation = Some(EmuInfo { system: system.id, system_name: system.name, emulator: emulator.name, emulator_key: emulator.key, stem: e.stem });
        }
        let [cover, hero, logo, icon] = self.art;
        g.install_dir = self.install_dir;
        g.cover_url = self.cover_url;
        g.hero_url = self.hero_url;
        g.logo_url = self.logo_url;
        g.icon_url = self.icon_url;
        g.last_played = self.last_played;
        g.size_on_disk = self.size_on_disk;
        g.playtime_minutes = self.playtime_minutes;
        g.playtime_source = self.playtime_source;
        g.achievements = self.achievements.map(|a| Achievements {
            store: a.store,
            unlocked: a.unlocked,
            total: a.total,
            last_unlocked: a.last_unlocked,
            unlock_times: a.unlock_times,
            manual: Vec::new(),
        });
        g.install_state = self.install_state;
        g.launcher_tracks_playtime = self.launcher_tracks_playtime;
        g.is_tool = self.is_tool;
        g.launch_label = self.launch_label;
        g.via_launcher = self.via_launcher;
        g.local_art = LocalArt { cover, hero, logo, icon };
        g.steam_appid = self.steam_appid;
        g.version = self.version;
        g.builds = self.builds.into_iter().map(|b| Build { label: b.label, dir: b.dir, exe: b.exe }).collect();
        Some(g)
    }
}

pub fn save(dir: &Path, result: &ScanResult) -> Result<(), String> {
    let kept = Kept {
        format: FORMAT,
        app: env!("CARGO_PKG_VERSION").into(),
        sources: result.sources.iter().map(|s| KeptSource { platform: s.platform, installed: s.installed, count: s.count }).collect(),
        games: result.games.iter().map(KeptGame::from).collect(),
    };
    let bytes = serde_json::to_vec(&kept).map_err(|e| e.to_string())?;
    let path = dir.join(FILE);
    if std::fs::read(&path).is_ok_and(|old| old == bytes) {
        return Ok(());
    }
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

pub fn load(dir: &Path, disabled: &[Platform]) -> Option<ScanResult> {
    let kept: Kept = serde_json::from_slice(&std::fs::read(dir.join(FILE)).ok()?).ok()?;
    if kept.format != FORMAT || kept.app != env!("CARGO_PKG_VERSION") {
        return None;
    }
    let games: Vec<Game> = kept.games.into_iter().filter(|g| !disabled.contains(&g.platform)).filter_map(KeptGame::game).collect();
    if games.iter().all(|g| g.is_tool) {
        return None;
    }
    let sources = kept
        .sources
        .into_iter()
        .map(|s| SourceReport {
            platform: s.platform,
            installed: s.installed,
            count: s.count,
            error: None,
            disabled: disabled.contains(&s.platform),
            millis: 0,
            skipped: Vec::new(),
        })
        .collect();
    Some(ScanResult { games, sources, partial: true, remembered: true, waiting: false })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ludex-kept-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn library() -> ScanResult {
        let mut hades = Game::new(Platform::Steam, "1145360", "Hades", Launch::Uri("steam://rungameid/1145360".into()));
        hades.install_dir = Some("/jeux/Hades".into());
        hades.set_launcher_playtime(620, Some(1_700_000_000));
        hades.install_state = InstallState::Updating { progress: Some(42) };
        hades.achievements = Some(Achievements { unlocked: 3, total: 49, unlock_times: vec![1, 2, 3], ..Default::default() });
        hades.local_art.cover = Some("/steam/1145360.jpg".into());
        hades.steam_appid = Some(1_145_360);
        let mut dofus = Game::new(Platform::Other, "dofus", "Dofus", Launch::Exec { path: "/jeux/dofus.exe".into(), args: vec!["--vite".into()] });
        dofus.version = Some("2.1".into());
        dofus.builds = vec![Build { label: "2.0".into(), dir: None, exe: "/jeux/2.0/dofus.exe".into() }];
        let (system, emulator) = (&systems::SYSTEMS[0], &EMULATORS[0]);
        let mut zelda = Game::new(Platform::Emulation, "zelda", "Zelda", Launch::Exec { path: "/emu".into(), args: Vec::new() });
        zelda.emulation =
            Some(EmuInfo { system: system.id, system_name: system.name, emulator: emulator.name, emulator_key: emulator.key, stem: "Zelda (Europe)".into() });
        let source = |platform| SourceReport { platform, installed: true, count: 1, error: Some("illisible".into()), disabled: false, millis: 12, skipped: Vec::new() };
        ScanResult {
            games: vec![dofus, hades, zelda],
            sources: vec![source(Platform::Steam), source(Platform::Other)],
            partial: false,
            remembered: false,
            waiting: false,
        }
    }

    #[test]
    fn the_library_comes_back_as_it_was_read() {
        let dir = folder("retour");
        let before = library();
        save(&dir, &before).unwrap();
        let after = load(&dir, &[]).unwrap();
        assert!(after.partial && after.remembered && !after.waiting);
        assert!(after.sources.iter().all(|s| s.installed && s.error.is_none()));
        let mut expected = before.games;
        expected[1].install_state = InstallState::Updating { progress: None };
        assert_eq!(format!("{:?}", after.games), format!("{expected:?}"));
    }

    #[test]
    fn a_disabled_launcher_keeps_its_games_away() {
        let dir = folder("desactive");
        save(&dir, &library()).unwrap();
        let after = load(&dir, &[Platform::Steam]).unwrap();
        assert_eq!(after.games.iter().map(|g| g.id.as_str()).collect::<Vec<_>>(), ["other:dofus", "emu:zelda"]);
        assert!(after.sources[0].disabled && !after.sources[1].disabled);
    }

    #[test]
    fn an_unusable_file_means_a_normal_start() {
        let dir = folder("illisible");
        assert!(load(&dir, &[]).is_none());
        std::fs::write(dir.join(FILE), "{ coupé").unwrap();
        assert!(load(&dir, &[]).is_none());
        save(&dir, &library()).unwrap();
        let text = std::fs::read_to_string(dir.join(FILE)).unwrap();
        std::fs::write(dir.join(FILE), text.replace(concat!("\"app\":\"", env!("CARGO_PKG_VERSION")), "\"app\":\"0.0.1")).unwrap();
        assert!(load(&dir, &[]).is_none());
        save(&dir, &ScanResult { games: Vec::new(), ..library() }).unwrap();
        assert!(load(&dir, &[]).is_none());
    }
}
