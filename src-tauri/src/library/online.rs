use super::files::{self, Program, existing_dir, icon_file, inside};
use super::{Game, Launch, Platform, art_url, local};
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Hive {
    Machine,
    User,
}
use Hive::{Machine, User};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Base {
    Local,
    Programs,
    Drives,
}
use Base::{Drives, Local, Programs};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Play {
    Here,
    Sub(&'static str),
    Elsewhere,
}

#[derive(Clone, Copy)]
struct Place {
    exes: &'static [&'static str],
    keys: &'static [(Hive, &'static str, &'static str)],
    programs: &'static [&'static str],
    dirs: &'static [(Base, &'static str)],
}

struct Online {
    title: &'static str,
    game: Place,
    launcher: Option<Place>,
    play: Play,
    direct: bool,
}

const NOWHERE: Place = Place { exes: &[], keys: &[], programs: &[], dirs: &[] };
const LAUNCHER: Online = Online { title: "", game: NOWHERE, launcher: None, play: Play::Here, direct: false };
const DIRECT: Online = Online { direct: true, ..LAUNCHER };

const GAMES: &[Online] = &[
    Online {
        title: "Guild Wars 2",
        game: Place {
            exes: &["Gw2-64.exe"],
            keys: &[(Machine, r"SOFTWARE\ArenaNet\Guild Wars 2", "Path"), (Machine, r"SOFTWARE\WOW6432Node\ArenaNet\Guild Wars 2", "Path")],
            programs: &["Guild Wars 2"],
            dirs: &[(Programs, "Guild Wars 2")],
        },
        ..DIRECT
    },
    Online {
        title: "Path of Exile",
        game: Place {
            exes: &["PathOfExile_x64.exe", "PathOfExile.exe"],
            keys: &[(User, r"Software\GrindingGearGames\Path of Exile", "InstallLocation")],
            dirs: &[(Programs, r"Grinding Gear Games\Path of Exile")],
            ..NOWHERE
        },
        ..DIRECT
    },
    Online {
        title: "Path of Exile 2",
        game: Place {
            exes: &["PathOfExile_x64.exe", "PathOfExile.exe"],
            keys: &[(User, r"Software\GrindingGearGames\Path of Exile 2", "InstallLocation")],
            dirs: &[(Programs, r"Grinding Gear Games\Path of Exile 2")],
            ..NOWHERE
        },
        ..DIRECT
    },
    Online {
        title: "The Elder Scrolls Online",
        game: Place {
            exes: &[r"Launcher\Bethesda.net_Launcher.exe"],
            keys: &[(Machine, r"SOFTWARE\WOW6432Node\Zenimax_Online\Launcher", "InstallPath")],
            dirs: &[(Programs, "Zenimax Online")],
            ..NOWHERE
        },
        play: Play::Sub("The Elder Scrolls Online"),
        ..LAUNCHER
    },
    Online {
        title: "Escape from Tarkov",
        game: Place {
            exes: &["EscapeFromTarkov.exe"],
            programs: &["EscapeFromTarkov"],
            dirs: &[(Drives, r"Battlestate Games\EFT"), (Drives, r"Battlestate Games\Escape from Tarkov")],
            ..NOWHERE
        },
        launcher: Some(Place { exes: &["BsgLauncher.exe"], programs: &["BsgLauncher*"], dirs: &[(Drives, r"Battlestate Games\BsgLauncher")], ..NOWHERE }),
        ..LAUNCHER
    },
    Online {
        title: "War Thunder",
        game: Place {
            exes: &["launcher.exe"],
            keys: &[
                (User, r"Software\Gaijin\WarThunder", "InstallPath"),
                (User, r"Software\Gaijin\WarThunder", "InstallLocation"),
                (User, r"Software\Gaijin\WarThunder", "Path"),
                (Machine, r"SOFTWARE\WOW6432Node\Gaijin\WarThunder", "InstallPath"),
            ],
            programs: &["War Thunder*"],
            dirs: &[(Local, "WarThunder"), (Drives, r"Games\WarThunder")],
        },
        ..LAUNCHER
    },
    Online {
        title: "Warframe",
        game: Place {
            exes: &[r"Tools\Launcher.exe", r"Public\Tools\Launcher.exe"],
            keys: &[(User, r"Software\Digital Extremes\Warframe\Launcher", "DownloadDir")],
            dirs: &[(Local, r"Warframe\Downloaded\Public")],
            ..NOWHERE
        },
        ..LAUNCHER
    },
    Online { title: "osu!", game: Place { exes: &["osu!.exe"], dirs: &[(Local, "osu!")], ..NOWHERE }, ..DIRECT },
    Online {
        title: "osu!(lazer)",
        game: Place { exes: &[r"current\osu!.exe", "osu!.exe"], dirs: &[(Local, "osulazer")], ..NOWHERE },
        ..DIRECT
    },
    Online {
        title: "EVE Online",
        game: Place { exes: &["eve-online.exe"], dirs: &[(Local, "eve-online")], ..NOWHERE },
        play: Play::Elsewhere,
        ..LAUNCHER
    },
    Online {
        title: "Final Fantasy XIV",
        game: Place {
            exes: &[r"boot\ffxivboot64.exe", r"boot\ffxivboot.exe"],
            programs: &["{2B41E132-07DF-4925-A3D3-F2D1765CCDFE}"],
            dirs: &[(Programs, r"SquareEnix\FINAL FANTASY XIV - A Realm Reborn")],
            ..NOWHERE
        },
        launcher: Some(Place { exes: &["XIVLauncher.exe"], dirs: &[(Local, "XIVLauncher")], ..NOWHERE }),
        ..LAUNCHER
    },
    Online { title: "RuneLite", game: Place { exes: &["RuneLite.exe"], dirs: &[(Local, "RuneLite")], ..NOWHERE }, ..DIRECT },
    Online {
        title: "RuneScape",
        game: Place { exes: &["JagexLauncher.exe"], programs: &["Jagex Launcher"], dirs: &[(Programs, "Jagex Launcher")], ..NOWHERE },
        play: Play::Elsewhere,
        ..LAUNCHER
    },
    Online {
        title: "Star Citizen",
        game: Place {
            exes: &[r"RSI Launcher\RSI Launcher.exe", "RSI Launcher.exe"],
            programs: &["RSI Launcher*"],
            dirs: &[(Programs, "Roberts Space Industries")],
            ..NOWHERE
        },
        play: Play::Sub("StarCitizen"),
        ..LAUNCHER
    },
    Online {
        title: "Wuthering Waves",
        game: Place {
            exes: &["launcher.exe", r"Wuthering Waves Game\Wuthering Waves.exe"],
            programs: &["KRInstall Wuthering Waves*"],
            dirs: &[(Programs, "Wuthering Waves"), (Drives, "Wuthering Waves")],
            ..NOWHERE
        },
        play: Play::Sub("Wuthering Waves Game"),
        ..LAUNCHER
    },
    Online {
        title: "Arknights: Endfield",
        game: Place { exes: &["Launcher.exe"], programs: &["GRYPHLINK*"], dirs: &[(Programs, "GRYPHLINK")], ..NOWHERE },
        play: Play::Sub("games"),
        ..LAUNCHER
    },
    Online {
        title: "Hytale",
        game: Place { exes: &["hytale-launcher.exe"], dirs: &[(Local, r"Programs\Hypixel Studios\Hytale Launcher")], ..NOWHERE },
        play: Play::Elsewhere,
        ..LAUNCHER
    },
    Online {
        title: "Black Desert",
        game: Place {
            exes: &["BlackDesertLauncher.exe"],
            programs: &["Black Desert*"],
            dirs: &[(Programs, r"Pearl Abyss\BlackDesert"), (Drives, r"Pearl Abyss\BlackDesert")],
            ..NOWHERE
        },
        ..LAUNCHER
    },
    Online {
        title: "Albion Online",
        game: Place {
            exes: &[r"launcher\AlbionLauncher.exe", "Albion-Online.exe"],
            programs: &["Albion Online*", "AlbionOnline"],
            dirs: &[(Programs, "AlbionOnline")],
            ..NOWHERE
        },
        ..LAUNCHER
    },
    Online {
        title: "Magic: The Gathering Arena",
        game: Place { exes: &[r"MTGALauncher\MTGALauncher.exe"], dirs: &[(Programs, r"Wizards of the Coast\MTGA")], ..NOWHERE },
        ..LAUNCHER
    },
    Online {
        title: "DCS World",
        game: Place {
            exes: &[r"bin-mt\DCS.exe", r"bin\DCS.exe"],
            keys: &[(User, r"Software\Eagle Dynamics\DCS World", "Path"), (User, r"Software\Eagle Dynamics\DCS World OpenBeta", "Path")],
            dirs: &[(Programs, r"Eagle Dynamics\DCS World"), (Programs, r"Eagle Dynamics\DCS World OpenBeta")],
            ..NOWHERE
        },
        ..DIRECT
    },
    Online {
        title: "iRacing",
        game: Place { exes: &[r"ui\iRacingUI.exe"], programs: &["iRacing.com Race Simulation"], dirs: &[(Programs, "iRacing")], ..NOWHERE },
        ..LAUNCHER
    },
    Online {
        title: "Delta Force",
        game: Place { exes: &[r"launcher\df_launcher_global.exe"], dirs: &[(Drives, "Delta Force"), (Programs, "Delta Force")], ..NOWHERE },
        ..LAUNCHER
    },
    Online {
        title: "Arena Breakout: Infinite",
        game: Place {
            exes: &[r"launcher\arena_breakout_infinite_launcher.exe"],
            dirs: &[(Drives, "Arena Breakout Infinite"), (Programs, "Arena Breakout Infinite")],
            ..NOWHERE
        },
        ..LAUNCHER
    },
];

struct Pc {
    programs: Vec<Program>,
    value: fn(Hive, &str, &str) -> Option<String>,
    local: PathBuf,
    program_files: Vec<PathBuf>,
    drives: Vec<PathBuf>,
}

impl Pc {
    fn base(&self, base: Base) -> &[PathBuf] {
        match base {
            Local => std::slice::from_ref(&self.local),
            Programs => &self.program_files,
            Drives => &self.drives,
        }
    }
}

fn named(program: &Program, wanted: &str) -> bool {
    if program.key.to_ascii_lowercase().starts_with("steam app ") {
        return false;
    }
    let is = |text: &str| match wanted.strip_suffix('*') {
        Some(start) => text.get(..start.len()).is_some_and(|t| t.eq_ignore_ascii_case(start)),
        None => text.eq_ignore_ascii_case(wanted),
    };
    is(&program.key) || is(&program.name)
}

fn around(raw: &str) -> Vec<PathBuf> {
    let path = PathBuf::from(files::native(raw));
    path.ancestors().take(3).filter_map(|p| existing_dir(&p.to_string_lossy())).collect()
}

fn find(place: &Place, pc: &Pc) -> Option<(PathBuf, PathBuf)> {
    let declared = place.keys.iter().filter_map(|&(hive, key, name)| (pc.value)(hive, key, name)).map(|raw| around(&raw));
    let programs = place.programs.iter().flat_map(|wanted| pc.programs.iter().filter(|p| named(p, wanted)));
    let programs = programs.map(|p| [around(&p.dir), around(&icon_file(&p.icon).to_string_lossy())].concat());
    let usual = place.dirs.iter().map(|&(base, sub)| pc.base(base).iter().map(|b| b.join(files::native(sub))).filter(|d| d.is_dir()).collect());
    declared.chain(programs).chain(usual).find_map(|dirs: Vec<PathBuf>| {
        place.exes.iter().find_map(|exe| dirs.iter().find_map(|dir| inside(dir, exe).filter(|p| p.is_file()).map(|exe| (dir.clone(), exe))))
    })
}

fn build(online: &Online, pc: &Pc) -> Option<(PathBuf, Game)> {
    let (dir, own) = find(&online.game, pc)?;
    let exe = online.launcher.as_ref().and_then(|place| find(place, pc)).map_or(own.clone(), |(_, exe)| exe);
    let mut game = Game::new(Platform::Other, &local::path_id(&dir), online.title, Launch::Exec { path: exe, args: Vec::new() });
    let played = match online.play {
        Play::Here => Some(dir.clone()),
        Play::Sub(sub) => Some(dir.join(sub)).filter(|d| d.is_dir()),
        Play::Elsewhere => None,
    };
    game.install_dir = played.map(|d| d.to_string_lossy().into_owned());
    game.via_launcher = !online.direct;
    game.icon_url = Some(art_url(&game, "icon"));
    game.local_art.icon = Some(own);
    Some((dir, game))
}

fn registry(hive: Hive, key: &str, name: &str) -> Option<String> {
    #[cfg(windows)]
    {
        use super::reg;
        let key = match hive {
            Machine => reg::hklm(key),
            User => reg::hkcu(key),
        };
        reg::string(&key?, name)
    }
    #[cfg(not(windows))]
    {
        let _ = (hive, key, name);
        None
    }
}

pub(super) fn scan() -> Vec<(PathBuf, Game)> {
    let pc = Pc {
        programs: files::programs(),
        value: registry,
        local: files::local_data(),
        program_files: files::program_files().to_vec(),
        drives: crate::drives::ready(),
    };
    GAMES.iter().filter_map(|online| build(online, &pc)).collect()
}

pub(super) fn overlaps(a: &Path, b: &Path) -> bool {
    let key = |p: &Path| super::dir_key(&p.to_string_lossy());
    let (a, b) = (key(a), key(b));
    a == b || super::is_inside(&a, &b) || super::is_inside(&b, &a)
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    fn pc(root: &Path) -> Pc {
        Pc { programs: Vec::new(), value: |_, _, _| None, local: root.join("Local"), program_files: vec![root.join("Programs")], drives: vec![root.join("D")] }
    }

    fn titled(title: &str) -> &'static Online {
        GAMES.iter().find(|g| g.title == title).unwrap()
    }

    #[test]
    fn usual_folders_are_enough() {
        let root = temp("online");
        let pc = pc(&root);
        assert!(GAMES.iter().all(|g| build(g, &pc).is_none()));
        let gw2 = root.join("Programs").join("Guild Wars 2");
        write(&gw2.join("Gw2-64.exe"), "");
        write(&root.join("Local").join("eve-online").join("eve-online.exe"), "");
        write(&root.join("Programs").join("Zenimax Online").join("Launcher").join("Bethesda.net_Launcher.exe"), "");
        let eso = root.join("Programs").join("Zenimax Online").join("The Elder Scrolls Online");
        write(&eso.join("game").join("eso64.exe"), "");
        let games: Vec<Game> = GAMES.iter().filter_map(|g| build(g, &pc)).map(|(_, g)| g).collect();
        assert_eq!(games.iter().map(|g| (g.title.as_str(), g.launch_label.as_str(), g.via_launcher)).collect::<Vec<_>>(), [
            ("Guild Wars 2", "Gw2-64.exe", false),
            ("The Elder Scrolls Online", "Bethesda.net_Launcher.exe", true),
            ("EVE Online", "eve-online.exe", true),
        ]);
        assert_eq!(games[0].platform_id, local::path_id(&gw2));
        assert_eq!(games[1].install_dir.as_deref(), Some(&*eso.to_string_lossy()));
        assert_eq!(games[2].install_dir, None);
        assert!(games.iter().all(|g| g.icon_url.is_some()));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn installed_programs_point_to_the_game() {
        let root = temp("online-programmes");
        let ffxiv = root.join("E").join("FFXIV");
        write(&ffxiv.join("boot").join("ffxivboot.exe"), "");
        let tarkov = root.join("E").join("EFT");
        write(&tarkov.join("EscapeFromTarkov.exe"), "");
        let bsg = root.join("D").join("Battlestate Games").join("BsgLauncher").join("BsgLauncher.exe");
        write(&bsg, "");
        let text = |p: &Path| p.to_string_lossy().into_owned();
        let mut pc = pc(&root);
        pc.programs = vec![
            Program { key: "{2b41e132-07df-4925-a3d3-f2d1765ccdfe}".into(), icon: format!("{},0", text(&ffxiv.join("boot").join("ffxivboot.exe"))), ..Program::default() },
            Program { key: "EscapeFromTarkov".into(), dir: text(&tarkov), ..Program::default() },
        ];
        let (dir, game) = build(titled("Final Fantasy XIV"), &pc).unwrap();
        assert_eq!((dir, game.launch_label.as_str()), (ffxiv, "ffxivboot.exe"));
        let (dir, game) = build(titled("Escape from Tarkov"), &pc).unwrap();
        assert_eq!((dir, game.launch_label.as_str()), (tarkov.clone(), "BsgLauncher.exe"));
        assert_eq!(game.local_art.icon, Some(tarkov.join("EscapeFromTarkov.exe")));
        std::fs::remove_file(&bsg).unwrap();
        assert_eq!(build(titled("Escape from Tarkov"), &pc).unwrap().1.launch_label, "EscapeFromTarkov.exe");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn matches_programs_by_key_or_name() {
        let program = |key: &str, name: &str| Program { key: key.into(), name: name.into(), ..Program::default() };
        assert!(named(&program("x", "RSI Launcher 2.1.0"), "RSI Launcher*"));
        assert!(named(&program("BsgLauncher", ""), "bsglauncher*"));
        assert!(!named(&program("Steam App 236390", "War Thunder"), "War Thunder*"));
        assert!(!named(&program("x", "Guild Wars 2 Tools"), "Guild Wars 2"));
        assert!(!named(&program("é", "é"), "RSI*"));
    }

    #[test]
    fn every_entry_can_be_found() {
        for g in GAMES {
            assert!(!g.title.is_empty() && !g.game.exes.is_empty(), "{}", g.title);
            assert!(!(g.game.keys.is_empty() && g.game.programs.is_empty() && g.game.dirs.is_empty()), "{}", g.title);
        }
        assert!(overlaps(Path::new(r"D:\Jeux\A"), Path::new(r"d:\jeux\a\bin")));
        assert!(!overlaps(Path::new(r"D:\Jeux\A"), Path::new(r"D:\Jeux\AB")));
    }
}
