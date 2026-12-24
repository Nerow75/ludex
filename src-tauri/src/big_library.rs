use crate::library::emulation::{EmuInfo, systems};
use crate::library::{self, Game, Launch, Platform, ScanResult};
use crate::store::UserData;
use crate::{art, corrections, hltb, images, metadata, retro_art, retro_info, saves, session, storage, tray};
use serde_json::{Map, Value, json};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

const CONSOLES: [&str; 4] = ["snes", "gba", "ps2", "n64"];
const FIRST: [&str; 20] = ["Iron", "Silent", "Neon", "Crimson", "Hollow", "Lost", "Star", "Frozen", "Golden", "Midnight", "Echo", "Paper", "Solar", "Wild", "Broken", "Velvet", "Thunder", "Hidden", "Last", "Ashen"];
const SECOND: [&str; 20] = ["Harbor", "Kingdom", "Protocol", "Garden", "Drift", "Legacy", "Frontier", "Signal", "Tactics", "Odyssey", "Station", "Empire", "Shores", "Rally", "Citadel", "Descent", "Chronicles", "Orchard", "Runner", "Requiem"];
const THIRD: [&str; 25] = ["", "of Glass", "of Ember", "of Tides", "in Ruins", "Online", "Reborn", "of Ash", "Zero", "Unbound", "of Salt", "at Dusk", "Ascendant", "of Moss", "Divided", "of Kings", "Eternal", "Below", "Awakening", "of Dust", "Rising", "Untold", "of Storms", "Forever", "Beyond"];

fn title(i: usize) -> String {
    format!("{} {} {}", FIRST[i % 20], SECOND[i / 20 % 20], THIRD[i / 400 % 25]).trim().to_string()
}

fn now() -> u64 {
    storage::now()
}

fn game(i: usize) -> Game {
    let title = title(i);
    let exec = |dir: &str| Launch::Exec { path: PathBuf::from(format!(r"{dir}\game.exe")), args: Vec::new() };
    match i % 10 {
        0..=5 => {
            let appid = 100_000 + i;
            let mut g = Game::new(Platform::Steam, &appid.to_string(), &title, Launch::Uri(format!("steam://rungameid/{appid}")));
            g.install_dir = Some(format!(r"D:\SteamLibrary\steamapps\common\{title}"));
            g.steam_appid = u32::try_from(appid).ok();
            g.cover_url = Some(format!("https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/library_600x900_2x.jpg"));
            g.hero_url = Some(format!("https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/library_hero.jpg"));
            g.logo_url = Some(format!("https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/logo.png"));
            g.size_on_disk = Some(1_000_000_000 + i as u64);
            g.set_launcher_playtime(i as u64 % 900, i.is_multiple_of(3).then(|| now() - i as u64 * 600));
            g
        }
        6 | 7 => {
            let dir = format!(r"E:\Epic Games\{title}");
            let mut g = Game::new(Platform::Epic, &format!("epic{i}"), &title, exec(&dir));
            g.install_dir = Some(dir);
            g
        }
        8 => {
            let system = systems::find(CONSOLES[i / 10 % CONSOLES.len()]).expect("console connue");
            let stem = format!("{title} (Europe)");
            let mut g = Game::new(Platform::Emulation, &format!("{}-{i}", system.id), &title, Launch::Exec { path: PathBuf::from(r"C:\RetroArch\retroarch.exe"), args: vec![stem.clone()] });
            g.install_dir = Some(format!(r"F:\Roms\{}", system.id));
            g.emulation = Some(EmuInfo { system: system.id, system_name: system.name, emulator: "RetroArch", emulator_key: "retroarch", stem });
            g
        }
        _ => {
            let dir = format!(r"G:\Jeux\{title}");
            let mut g = Game::new(Platform::Other, &format!("jeux-{i}"), &title, exec(&dir));
            g.install_dir = Some(dir);
            g
        }
    }
}

fn write(path: PathBuf, value: &Value) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, serde_json::to_vec(value).unwrap()).unwrap();
}

fn caches(dir: &Path, games: &[Game]) {
    let t = now();
    let mut apps = Map::new();
    let mut titles = Map::new();
    let mut found = Map::new();
    let (mut sources, mut seen) = (Map::new(), Map::new());
    let mut shelves: std::collections::BTreeMap<&str, Map<String, Value>> = CONSOLES.iter().map(|&s| (s, Map::new())).collect();
    for g in games {
        let i = g.title.len() as u64;
        if let Some(appid) = g.steam_appid {
            apps.insert(appid.to_string(), json!({ "checked": t, "item": { "tags": [122, 19, 21, 492, 9, 597, 4182], "players": [2, 9], "controller": [28], "developers": ["Atelier du Nord"], "publishers": ["Maison Lune"], "releaseDate": 1_400_000_000 + i, "description": "Explorez un monde où chaque choix compte, à votre rythme, et découvrez une histoire écrite avec soin par une petite équipe." } }));
            let folder = images::game_dir(g);
            for (kind, url) in [("cover", &g.cover_url), ("hero", &g.hero_url), ("logo", &g.logo_url)] {
                sources.insert(format!("{folder}/{kind}"), json!(url));
                let file = dir.join("images").join(&folder).join(format!("{kind}.jpg"));
                fs::create_dir_all(file.parent().unwrap()).unwrap();
                fs::write(file, b"x").unwrap();
            }
            seen.insert(folder, json!(t));
        }
        if matches!(g.platform, Platform::Epic | Platform::Other) {
            found.insert(art::compact(&g.title), json!({ "appid": 900_000 + i, "checked": t }));
        }
        titles.insert(hltb::key(&g.title, None), json!({ "checked": t, "times": { "name": g.title, "main": 600, "plus": 900, "full": 1800 } }));
        if let Some(e) = &g.emulation {
            shelves.get_mut(e.system).unwrap().insert(retro_info::key(&g.title), json!({ "year": 1998, "genres": ["Action"], "developers": ["Studio"] }));
        }
    }
    let names: Map<String, Value> = [(122, "RPG"), (19, "Action"), (21, "Adventure"), (492, "Indie"), (9, "Strategy"), (597, "Casual"), (4182, "Singleplayer")].iter().map(|(k, v)| (k.to_string(), json!(v))).collect();
    write(metadata::language_file(dir, "metadata-cache", crate::i18n::current()), &json!({ "version": metadata::CACHE_VERSION, "apps": apps, "tagNames": names, "namesChecked": t }));
    write(dir.join("hltb-cache.json"), &json!({ "version": hltb::CACHE_VERSION, "titles": titles }));
    write(dir.join("art-cache.json"), &json!({ "version": art::MATCHING_VERSION, "titles": found }));
    write(dir.join("images/index.json"), &json!({ "version": 1, "sources": sources, "missing": {}, "seen": seen }));
    for (system, games) in shelves {
        write(dir.join("retro-info").join(format!("{system}.json")), &json!({ "version": 1, "checked": t, "games": games }));
    }
    let repos: Map<String, Value> = CONSOLES
        .iter()
        .map(|s| {
            let mut names: Vec<String> = (0..8000).map(|i| format!("{} ({})", title(i), if i.is_multiple_of(2) { "USA" } else { "Europe" })).collect();
            names.sort_unstable();
            (systems::find(s).unwrap().repo.unwrap().to_string(), json!({ "checked": t, "names": names }))
        })
        .collect();
    write(dir.join("retro-art-cache.json"), &json!({ "version": 1, "repos": repos }));
}

struct Report(Vec<(String, f64)>);

impl Report {
    fn time<T>(&mut self, name: &str, f: impl FnOnce() -> T) -> T {
        let start = Instant::now();
        let out = f();
        self.add(name, start.elapsed().as_secs_f64() * 1000.0);
        out
    }

    fn add(&mut self, name: &str, ms: f64) {
        println!("{name:<52} {ms:>10.1} ms");
        self.0.push((name.to_string(), ms));
    }
}

#[test]
#[ignore]
fn big_library() {
    let count: usize = std::env::var("LUDEX_BIG").ok().and_then(|n| n.parse().ok()).unwrap_or(5000);
    let dir = std::env::temp_dir().join(format!("ludex-grosse-bibliotheque-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    let scanned: Vec<Game> = (0..count).map(game).collect();
    caches(&dir, &scanned);
    println!("{count} jeux");
    let mut r = Report(Vec::new());

    let mut data = UserData::default();
    for g in scanned.iter().step_by(7) {
        data.set_favorite(&g.id, true);
        data.set_note(&g.id, Some("Reprendre au chapitre trois".into()));
        data.playtime.insert(g.id.clone(), 7200);
    }

    let by_platform: Vec<(Platform, Vec<Game>)> = [Platform::Steam, Platform::Epic, Platform::Emulation, Platform::Other].into_iter().map(|p| (p, scanned.iter().filter(|g| g.platform == p).cloned().collect())).collect();
    let mut games = r.time("scan : regrouper les sources", || library::merge(by_platform));
    assert_eq!(games.len(), count);

    let art = r.time("démarrage : lire les jaquettes trouvées", || art::ArtCache::load(&dir));
    let meta = r.time("démarrage : lire les fiches", || metadata::MetaCache::load(&dir));
    let durations = r.time("démarrage : lire les durées", || hltb::HltbCache::load(&dir));
    let mut pictures = r.time("démarrage : lire l'index des images", || images::ImageCache::load(dir.join("images")));
    let mut sizes = storage::SizeCache::load(&dir);

    r.time("scan : ajouts, titres et tri", || data.customize(&mut games));
    r.time("scan : préférences", || games.iter_mut().for_each(|g| data.apply(g)));
    r.time("scan : jaquettes trouvées", || games.iter_mut().for_each(|g| { art.apply(g); }));
    r.time("scan : fiches", || games.iter_mut().for_each(|g| { meta.apply(g); }));
    r.time("scan : fiches d'émulation (avec la lecture)", || games.iter_mut().for_each(|g| retro_info::apply(g, &dir, &meta)));
    r.time("scan : durées", || games.iter_mut().for_each(|g| { durations.apply(g); }));
    r.time("scan : jaquettes d'émulation (avec la lecture)", || games.iter_mut().for_each(|g| { retro_art::apply(g, &dir); }));
    let bare = games.clone();
    r.time("scan : images déjà sur disque", || games.iter_mut().for_each(|g| { pictures.apply(g); }));
    assert!(games.iter().filter(|g| g.platform == Platform::Steam).all(|g| g.local_art.cover.is_some()));
    assert!(games.iter().filter(|g| g.platform == Platform::Emulation).all(|g| g.cover_url.is_some() && g.details.is_some()));

    r.time("scan : copie de la bibliothèque", || games.clone());
    r.time("scan : jeux apparus et disparus", || crate::watch::changes(&games, &games));
    r.time("scan : dossiers à suivre", || session::outside::watch_list(&games).len());
    let sent = r.time("scan : texte envoyé à l'interface", || serde_json::to_string(&ScanResult { games: games.clone(), sources: Vec::new(), partial: false, remembered: false, waiting: false }).unwrap());
    println!("{:<52} {:>10.1} Mo", "  taille du texte", sent.len() as f64 / 1_048_576.0);
    r.time("menu de la zone de notification", || tray::recent(&games, tray::RECENT_COUNT).len());

    let nothing = images::ImageCache::load(dir.join("vide"));
    let jobs = r.time("images : liste à télécharger, premier lancement", || nothing.to_download(&bare));
    r.time("images : liste à télécharger, scan suivant", || pictures.to_download(&games).len());
    r.time("images : présence et purge", || {
        pictures.touch(&games);
        pictures.purge()
    });
    let step = Instant::now();
    for job in jobs.iter().take(50) {
        pictures.record(job);
        pictures.save_regularly().unwrap();
    }
    r.add("images : noter une image reçue", step.elapsed().as_secs_f64() * 1000.0 / 50.0);
    println!("{:<52} {:>10}", "  images à recevoir", jobs.len());

    let step = Instant::now();
    for g in games.iter().filter(|g| g.platform == Platform::Epic).take(20) {
        let fresh = art::ArtCache::load(&dir);
        std::hint::black_box(games.iter().filter(|x| x.title == g.title).count());
        std::hint::black_box(fresh);
    }
    r.add("jaquettes : relire le cache après un titre trouvé", step.elapsed().as_secs_f64() * 1000.0 / 20.0);

    r.time("fiches : poser un lot reçu", || {
        for g in games.iter_mut() {
            let before = g.details.clone();
            meta.apply(g);
            retro_info::apply(g, &dir, &meta);
            corrections::apply_genres(g, None);
            assert!(g.details.is_some() == before.is_some());
        }
    });
    r.time("fiches : enregistrer un lot", || meta.save().unwrap());
    r.time("durées : poser un titre reçu", || {
        let kept = durations.clone();
        games.iter_mut().for_each(|g| { kept.apply(g); });
    });
    r.time("durées : enregistrer un titre", || durations.save().unwrap());
    r.time("durées : titres à chercher", || durations.to_fetch(games.iter().filter(|g| !retro_info::wiki::awaited(g, &dir))).len());

    let folders = r.time("tailles : dossiers à mesurer", || sizes.to_measure(&games, now(), |_| Some(1)));
    println!("{:<52} {:>10}", "  dossiers à mesurer", folders.len());
    folders.iter().for_each(|job| sizes.record(job, 1, now()));
    r.time("tailles : enregistrer une mesure", || sizes.save().unwrap());
    r.time("tailles : poser une mesure", || storage::publish(&folders[0], 2, &mut games).len());
    r.time("tailles : oublier les anciennes", || sizes.forget_old(&games, now()));

    let known = saves::Known::default();
    r.time("sauvegardes : jeux à chercher", || known.needs_lookup(&games));
    r.time("favori : enregistrer", || data.change(&dir.join("user-data.json"), |d| {
        d.set_favorite("steam:100001", true);
        Ok(())
    }))
    .unwrap();

    let scan: f64 = r.0.iter().filter(|(n, _)| n.starts_with("scan")).map(|(_, ms)| ms).sum();
    println!("{:<52} {scan:>10.1} ms", "TOTAL scan");
    let _ = fs::remove_dir_all(&dir);
}
