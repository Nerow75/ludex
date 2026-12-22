//! Émulateurs connus : où les trouver, comment les lancer, et les dossiers de ROMs que leur
//! configuration déclare. Tout est lu en lecture seule ; aucun fichier de l'émulateur n'est écrit.

use super::roms::{Rom, clean_title, region_rank};
use super::systems;
use std::fs;
use std::path::{Path, PathBuf};

/// Arguments placés avant le chemin de la ROM.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Args {
    /// `<exe> <rom>`.
    Plain,
    /// `<exe> <options…> <rom>`.
    Before(&'static [&'static str]),
    /// RetroArch : `<exe> -L <cœur> <rom>`.
    RetroArch,
    /// Options propres à chaque console, puis la ROM.
    By(&'static [(&'static str, &'static [&'static str])]),
    /// Ligne complète : `{rom}` (chemin), `{target}` (jeu d'arcade, cible ScummVM, titre PS Vita) et
    /// `{rompath}` (dossiers de MAME) y sont remplacés.
    Exact(&'static [&'static str]),
    /// DOSBox : `-conf <fichier>` ou le programme, puis `-exit`.
    Dos,
}

/// Où l'émulateur garde les dossiers de jeux qu'on lui a montrés.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Config {
    None,
    RetroArch,
    Dolphin,
    Pcsx2,
    DuckStation,
    Ppsspp,
    Cemu,
    Rpcs3,
    Xemu,
    Ryujinx,
    /// Famille Qt de yuzu et Citra : `qt-config.ini`, dossier `%APPDATA%\<nom>` hors portable.
    Qt(&'static str),
    MelonDs,
    Mgba,
    Mame,
    FbNeo,
    Model2,
    Vita3k,
    ShadPs4,
    Xenia,
    ScummVm,
}

pub struct Emulator {
    /// Identifiant stable (réglages) : `dolphin`, `retroarch`…
    pub key: &'static str,
    pub name: &'static str,
    /// Noms d'exécutables en minuscules ; `*` final = préfixe (`duckstation-qt*`).
    pub exes: &'static [&'static str],
    pub systems: &'static [&'static str],
    pub args: Args,
    pub config: Config,
}

/// Table des émulateurs, dans l'ordre de préférence quand plusieurs savent lancer une console
/// (RetroArch en dernier : un émulateur dédié est en général préféré).
pub const EMULATORS: &[Emulator] = &[
    Emulator { key: "dolphin", name: "Dolphin", exes: &["dolphin.exe"], systems: &["gc", "wii"], args: Args::Before(&["-b", "-e"]), config: Config::Dolphin },
    Emulator { key: "pcsx2", name: "PCSX2", exes: &["pcsx2-qt*"], systems: &["ps2"], args: Args::Before(&["-batch", "--"]), config: Config::Pcsx2 },
    Emulator { key: "pcsx2-legacy", name: "PCSX2 1.6", exes: &["pcsx2.exe", "pcsx2x64.exe"], systems: &["ps2"], args: Args::Plain, config: Config::None },
    Emulator { key: "duckstation", name: "DuckStation", exes: &["duckstation-qt*", "duckstation*"], systems: &["ps1"], args: Args::Before(&["-batch", "--"]), config: Config::DuckStation },
    Emulator { key: "ppsspp", name: "PPSSPP", exes: &["ppssppwindows64.exe", "ppssppwindows.exe"], systems: &["psp"], args: Args::Plain, config: Config::Ppsspp },
    Emulator { key: "cemu", name: "Cemu", exes: &["cemu.exe"], systems: &["wiiu"], args: Args::Before(&["-g"]), config: Config::Cemu },
    Emulator { key: "rpcs3", name: "RPCS3", exes: &["rpcs3.exe"], systems: &["ps3"], args: Args::Before(&["--no-gui"]), config: Config::Rpcs3 },
    Emulator { key: "xemu", name: "xemu", exes: &["xemu.exe"], systems: &["xbox"], args: Args::Before(&["-dvd_path"]), config: Config::Xemu },
    Emulator { key: "ryujinx", name: "Ryujinx", exes: &["ryujinx.exe", "ryujinx.ava.exe"], systems: &["switch"], args: Args::Plain, config: Config::Ryujinx },
    Emulator { key: "eden", name: "Eden", exes: &["eden.exe"], systems: &["switch"], args: Args::Before(&["-g"]), config: Config::Qt("eden") },
    Emulator { key: "citron", name: "Citron", exes: &["citron.exe"], systems: &["switch"], args: Args::Before(&["-g"]), config: Config::Qt("citron") },
    Emulator { key: "sudachi", name: "Sudachi", exes: &["sudachi.exe"], systems: &["switch"], args: Args::Before(&["-g"]), config: Config::Qt("sudachi") },
    Emulator { key: "suyu", name: "suyu", exes: &["suyu.exe"], systems: &["switch"], args: Args::Before(&["-g"]), config: Config::Qt("suyu") },
    Emulator { key: "yuzu", name: "yuzu", exes: &["yuzu.exe"], systems: &["switch"], args: Args::Before(&["-g"]), config: Config::Qt("yuzu") },
    Emulator { key: "azahar", name: "Azahar", exes: &["azahar.exe", "azahar-qt.exe"], systems: &["n3ds"], args: Args::Plain, config: Config::Qt("Azahar") },
    Emulator { key: "lime3ds", name: "Lime3DS", exes: &["lime3ds-gui.exe", "lime3ds-qt.exe", "lime3ds.exe"], systems: &["n3ds"], args: Args::Plain, config: Config::Qt("Lime3DS") },
    Emulator { key: "citra", name: "Citra", exes: &["citra-qt.exe", "citra.exe"], systems: &["n3ds"], args: Args::Plain, config: Config::Qt("Citra") },
    Emulator { key: "melonds", name: "melonDS", exes: &["melonds.exe"], systems: &["nds"], args: Args::Plain, config: Config::MelonDs },
    Emulator { key: "mgba", name: "mGBA", exes: &["mgba.exe"], systems: &["gba", "gb", "gbc"], args: Args::Plain, config: Config::Mgba },
    Emulator { key: "mesen", name: "Mesen", exes: &["mesen.exe"], systems: &["nes", "snes", "gb", "gbc", "gba", "pce", "supergrafx", "sms", "gg", "sg1000", "coleco", "wswan", "wswanc"], args: Args::Plain, config: Config::None },
    Emulator { key: "snes9x", name: "Snes9x", exes: &["snes9x-x64.exe", "snes9x.exe"], systems: &["snes"], args: Args::Plain, config: Config::None },
    Emulator { key: "project64", name: "Project64", exes: &["project64.exe"], systems: &["n64"], args: Args::Plain, config: Config::None },
    Emulator { key: "flycast", name: "Flycast", exes: &["flycast.exe"], systems: &["dreamcast", "naomi", "atomiswave"], args: Args::Plain, config: Config::None },
    Emulator { key: "primehack", name: "PrimeHack", exes: &["primehack.exe"], systems: &["gc", "wii"], args: Args::Before(&["-b", "-e"]), config: Config::None },
    Emulator { key: "xenia", name: "Xenia", exes: &["xenia_canary*", "xenia-canary*", "xenia.exe", "xenia_edge*"], systems: &["xbox360"], args: Args::Plain, config: Config::Xenia },
    Emulator { key: "shadps4", name: "shadPS4", exes: &["shadps4.exe"], systems: &["ps4"], args: Args::Before(&["-g"]), config: Config::ShadPs4 },
    Emulator { key: "shadps4-launcher", name: "shadPS4 Launcher", exes: &["shadps4qtlauncher.exe"], systems: &["ps4"], args: Args::Before(&["-d", "-g"]), config: Config::ShadPs4 },
    Emulator { key: "vita3k", name: "Vita3K", exes: &["vita3k.exe"], systems: &["psvita"], args: Args::Exact(&["-r", "{target}"]), config: Config::Vita3k },
    Emulator { key: "azaharplus", name: "AzaharPlus", exes: &["azaharplus.exe"], systems: &["n3ds"], args: Args::Plain, config: Config::None },
    Emulator { key: "panda3ds", name: "Panda3DS", exes: &["alber.exe"], systems: &["n3ds"], args: Args::Plain, config: Config::None },
    Emulator { key: "desmume", name: "DeSmuME", exes: &["desmume*"], systems: &["nds"], args: Args::Plain, config: Config::None },
    Emulator { key: "noods", name: "NooDS", exes: &["noods.exe"], systems: &["nds", "gba"], args: Args::Plain, config: Config::None },
    Emulator { key: "vbam", name: "VisualBoyAdvance-M", exes: &["visualboyadvance-m.exe"], systems: &["gba", "gbc", "gb"], args: Args::Before(&["/f"]), config: Config::None },
    Emulator { key: "sameboy", name: "SameBoy", exes: &["sameboy.exe"], systems: &["gbc", "gb"], args: Args::Plain, config: Config::None },
    Emulator { key: "gearboy", name: "Gearboy", exes: &["gearboy.exe"], systems: &["gbc", "gb"], args: Args::Plain, config: Config::None },
    Emulator { key: "bgb", name: "BGB", exes: &["bgb64.exe", "bgb.exe"], systems: &["gbc", "gb"], args: Args::Plain, config: Config::None },
    Emulator { key: "bsnes", name: "bsnes", exes: &["bsnes.exe"], systems: &["snes"], args: Args::Before(&["--fullscreen"]), config: Config::None },
    Emulator { key: "fceux", name: "FCEUX", exes: &["fceux64.exe", "fceux.exe"], systems: &["nes"], args: Args::Plain, config: Config::None },
    Emulator { key: "nestopia", name: "Nestopia", exes: &["nestopia.exe"], systems: &["nes"], args: Args::Plain, config: Config::None },
    Emulator { key: "punes", name: "puNES", exes: &["punes64.exe", "punes.exe"], systems: &["nes"], args: Args::Plain, config: Config::None },
    Emulator { key: "rmg", name: "Rosalie's Mupen GUI", exes: &["rmg.exe"], systems: &["n64"], args: Args::Before(&["--nogui", "-q"]), config: Config::None },
    Emulator { key: "simple64", name: "simple64", exes: &["simple64-gui.exe"], systems: &["n64"], args: Args::Before(&["--nogui"]), config: Config::None },
    Emulator { key: "gopher64", name: "gopher64", exes: &["gopher64*"], systems: &["n64"], args: Args::Before(&["-f"]), config: Config::None },
    Emulator { key: "mupen64plus", name: "Mupen64Plus", exes: &["mupen64plus-ui-console.exe"], systems: &["n64"], args: Args::Before(&["--fullscreen"]), config: Config::None },
    Emulator { key: "redream", name: "redream", exes: &["redream.exe"], systems: &["dreamcast"], args: Args::Plain, config: Config::None },
    Emulator { key: "ymir", name: "Ymir", exes: &["ymir-sdl3*"], systems: &["saturn"], args: Args::Plain, config: Config::None },
    Emulator { key: "kronos", name: "Kronos", exes: &["kronos.exe"], systems: &["saturn"], args: Args::Plain, config: Config::None },
    Emulator { key: "yabasanshiro", name: "YabaSanshiro", exes: &["yabasanshiro.exe"], systems: &["saturn"], args: Args::Before(&["-a", "-i"]), config: Config::None },
    Emulator { key: "ssf", name: "SSF", exes: &["ssf.exe"], systems: &["saturn"], args: Args::Plain, config: Config::None },
    Emulator { key: "blastem", name: "BlastEm", exes: &["blastem.exe"], systems: &["md", "segacd", "s32x", "sg1000", "coleco"], args: Args::By(BLASTEM), config: Config::None },
    Emulator { key: "kega-fusion", name: "Kega Fusion", exes: &["fusion.exe"], systems: &["md", "segacd", "s32x", "sms", "gg", "sg1000"], args: Args::Plain, config: Config::None },
    Emulator { key: "mame", name: "MAME", exes: &["mame.exe", "mame64.exe", "groovymame.exe"], systems: &["arcade", "neogeo"], args: Args::Exact(&["-rompath", "{rompath}", "{target}"]), config: Config::Mame },
    Emulator { key: "fbneo", name: "FinalBurn Neo", exes: &["fbneo64.exe", "fbneo.exe"], systems: &["arcade", "neogeo"], args: Args::Exact(&["{target}"]), config: Config::FbNeo },
    Emulator { key: "model2", name: "Model 2 Emulator", exes: &["emulator_multicpu.exe", "emulator.exe"], systems: &["model2"], args: Args::Exact(&["{target}"]), config: Config::Model2 },
    Emulator { key: "supermodel", name: "Supermodel", exes: &["supermodel.exe"], systems: &["model3"], args: Args::Plain, config: Config::None },
    Emulator { key: "stella", name: "Stella", exes: &["stella.exe"], systems: &["a2600"], args: Args::Plain, config: Config::None },
    Emulator { key: "altirra", name: "Altirra", exes: &["altirra64.exe", "altirra.exe"], systems: &["a800", "a5200"], args: Args::Plain, config: Config::None },
    Emulator { key: "atari800", name: "Atari800", exes: &["atari800.exe"], systems: &["a800", "a5200"], args: Args::Plain, config: Config::None },
    Emulator { key: "bigpemu", name: "BigPEmu", exes: &["bigpemu.exe"], systems: &["jaguar"], args: Args::Plain, config: Config::None },
    Emulator { key: "hatari", name: "Hatari", exes: &["hatari.exe"], systems: &["ast"], args: Args::Plain, config: Config::None },
    Emulator { key: "vice-c64", name: "VICE (C64)", exes: &["x64sc.exe"], systems: &["c64"], args: Args::Plain, config: Config::None },
    Emulator { key: "vice-vic20", name: "VICE (VIC-20)", exes: &["xvic.exe"], systems: &["vic20"], args: Args::Plain, config: Config::None },
    Emulator { key: "vice-plus4", name: "VICE (Plus/4)", exes: &["xplus4.exe"], systems: &["plus4"], args: Args::Plain, config: Config::None },
    Emulator { key: "fs-uae", name: "FS-UAE", exes: &["fs-uae-launcher.exe"], systems: &["amiga", "cd32", "cdtv"], args: Args::By(FS_UAE), config: Config::None },
    Emulator { key: "amiberry", name: "Amiberry", exes: &["amiberry.exe"], systems: &["amiga", "cd32", "cdtv"], args: Args::By(AMIBERRY), config: Config::None },
    Emulator { key: "winuae", name: "WinUAE", exes: &["winuae64.exe", "winuae.exe"], systems: &["amiga"], args: Args::Exact(&["-0", "{rom}", "-s", "use_gui=no"]), config: Config::None },
    Emulator { key: "cpcemu", name: "CPCEMU", exes: &["cpcemu.exe"], systems: &["cpc"], args: Args::Plain, config: Config::None },
    Emulator { key: "ace-dl", name: "ACE-DL", exes: &["acedl.exe"], systems: &["cpc"], args: Args::Plain, config: Config::None },
    Emulator { key: "openmsx", name: "openMSX", exes: &["openmsx.exe"], systems: &["msx2", "msx"], args: Args::Plain, config: Config::None },
    Emulator { key: "fuse", name: "Fuse", exes: &["fuse.exe"], systems: &["zx"], args: Args::Plain, config: Config::None },
    Emulator { key: "applewin", name: "AppleWin", exes: &["applewin.exe"], systems: &["apple2"], args: Args::Before(&["-f", "-d1"]), config: Config::None },
    Emulator { key: "beebem", name: "BeebEm", exes: &["beebem.exe"], systems: &["bbc"], args: Args::Before(&["-FullScreen"]), config: Config::None },
    Emulator { key: "xm6g", name: "XM6 TypeG", exes: &["xm6g.exe"], systems: &["x68000"], args: Args::Plain, config: Config::None },
    Emulator { key: "dosbox-staging", name: "DOSBox", exes: &["dosbox.exe"], systems: &["dos"], args: Args::Dos, config: Config::None },
    Emulator { key: "dosbox-x", name: "DOSBox-X", exes: &["dosbox-x.exe"], systems: &["dos"], args: Args::Dos, config: Config::None },
    Emulator { key: "scummvm", name: "ScummVM", exes: &["scummvm.exe"], systems: &["scummvm"], args: Args::Exact(&["{target}"]), config: Config::ScummVm },
    Emulator { key: "ruffle", name: "Ruffle", exes: &["ruffle.exe"], systems: &["flash"], args: Args::Before(&["--fullscreen"]), config: Config::None },
    Emulator { key: "vpinball", name: "Visual Pinball X", exes: &["vpinballx64.exe", "vpinballx.exe", "vpinballx_bgfx64.exe", "vpinballx_gl64.exe", "vpinballx*"], systems: &["vpinball"], args: Args::Before(&["-minimized", "-play"]), config: Config::None },
    Emulator { key: "fpinball", name: "Future Pinball", exes: &["future pinball.exe"], systems: &["fpinball"], args: Args::Before(&["/Exit", "/Play", "/Open"]), config: Config::None },
    Emulator { key: "pico8", name: "PICO-8", exes: &["pico8.exe"], systems: &["pico8"], args: Args::Before(&["-run"]), config: Config::None },
    Emulator { key: "tic80", name: "TIC-80", exes: &["tic80.exe"], systems: &["tic80"], args: Args::Plain, config: Config::None },
    Emulator { key: "vircon32", name: "Vircon32", exes: &["vircon32.exe"], systems: &["vircon32"], args: Args::Plain, config: Config::None },
    Emulator { key: "ares", name: "ares", exes: &["ares.exe"], systems: &["nes", "snes", "n64", "gb", "gbc", "gba", "ps1", "md", "sms", "gg", "segacd", "s32x", "sg1000", "pce", "supergrafx", "ngp", "ngpc", "wswan", "wswanc", "coleco", "msx", "msx2", "a2600"], args: Args::By(ARES), config: Config::None },
    Emulator { key: "mednafen", name: "Mednafen", exes: &["mednafen.exe"], systems: &["nes", "snes", "gb", "gbc", "gba", "ps1", "saturn", "md", "sms", "gg", "pce", "supergrafx", "pcfx", "ngp", "ngpc", "vb", "wswan", "wswanc", "lynx"], args: Args::By(MEDNAFEN), config: Config::None },
    Emulator { key: "retroarch", name: "RetroArch", exes: &["retroarch.exe"], systems: &[], args: Args::RetroArch, config: Config::RetroArch },
];

const ARES: &[(&str, &[&str])] = &[
    ("nes", &["--fullscreen", "--system", "Famicom"]),
    ("snes", &["--fullscreen", "--system", "Super Famicom"]),
    ("n64", &["--fullscreen", "--system", "Nintendo 64"]),
    ("gb", &["--fullscreen", "--system", "Game Boy"]),
    ("gbc", &["--fullscreen", "--system", "Game Boy Color"]),
    ("gba", &["--fullscreen", "--system", "Game Boy Advance"]),
    ("ps1", &["--fullscreen", "--system", "PlayStation"]),
    ("md", &["--fullscreen", "--system", "Mega Drive"]),
    ("sms", &["--fullscreen", "--system", "Master System"]),
    ("gg", &["--fullscreen", "--system", "Game Gear"]),
    ("segacd", &["--fullscreen", "--system", "Mega CD"]),
    ("s32x", &["--fullscreen", "--system", "Mega 32X"]),
    ("sg1000", &["--fullscreen", "--system", "SG-1000"]),
    ("pce", &["--fullscreen", "--system", "PC Engine"]),
    ("supergrafx", &["--fullscreen", "--system", "SuperGrafx"]),
    ("ngp", &["--fullscreen", "--system", "Neo Geo Pocket"]),
    ("ngpc", &["--fullscreen", "--system", "Neo Geo Pocket Color"]),
    ("wswan", &["--fullscreen", "--system", "WonderSwan"]),
    ("wswanc", &["--fullscreen", "--system", "WonderSwan Color"]),
    ("coleco", &["--fullscreen", "--system", "ColecoVision"]),
    ("msx", &["--fullscreen", "--system", "MSX"]),
    ("msx2", &["--fullscreen", "--system", "MSX2"]),
    ("a2600", &["--fullscreen", "--system", "Atari 2600"]),
];

const MEDNAFEN: &[(&str, &[&str])] = &[
    ("nes", &["-force_module", "nes"]),
    ("snes", &["-force_module", "snes"]),
    ("gb", &["-force_module", "gb"]),
    ("gbc", &["-force_module", "gb"]),
    ("gba", &["-force_module", "gba"]),
    ("ps1", &["-force_module", "psx"]),
    ("saturn", &["-force_module", "ss"]),
    ("md", &["-force_module", "md"]),
    ("sms", &["-force_module", "sms"]),
    ("gg", &["-force_module", "gg"]),
    ("pce", &["-force_module", "pce"]),
    ("supergrafx", &["-force_module", "pce"]),
    ("pcfx", &["-force_module", "pcfx"]),
    ("ngp", &["-force_module", "ngp"]),
    ("ngpc", &["-force_module", "ngp"]),
    ("vb", &["-force_module", "vb"]),
    ("wswan", &["-force_module", "wswan"]),
    ("wswanc", &["-force_module", "wswan"]),
    ("lynx", &["-force_module", "lynx"]),
];

const BLASTEM: &[(&str, &[&str])] = &[
    ("md", &["-m", "gen"]),
    ("s32x", &["-m", "32x"]),
    ("sg1000", &["-m", "sg"]),
];

const FS_UAE: &[(&str, &[&str])] = &[("cd32", &["--config:amiga-model=CD32"]), ("cdtv", &["--config:amiga-model=CDTV"])];

const AMIBERRY: &[(&str, &[&str])] = &[("cd32", &["--model", "CD32", "--autoload"]), ("cdtv", &["--model", "CDTV", "--autoload"])];

const OWN_FOLDERS: &[&str] = &["fbneo", "model2", "vita3k"];

const FOLDER_WORDS: &[(&str, &[&str])] = &[
    ("dosbox-staging", &["dosbox"]),
    ("dosbox-x", &["dosbox"]),
    ("scummvm", &["scummvm"]),
    ("model2", &["model2", "m2emu", "model2emulator"]),
    ("kega-fusion", &["fusion", "kega"]),
    ("fuse", &["fuse"]),
    ("ares", &["ares"]),
    ("stella", &["stella"]),
    ("rmg", &["rmg", "mupen", "rosalie"]),
];

const REFUSED: &[(&str, &[&str])] = &[
    ("dosbox-staging", &["zip", "7z", "dosz"]),
    ("dosbox-x", &["7z", "dosz"]),
    ("mame", &["neo"]),
    ("fbneo", &["neo"]),
    ("winuae", &["hdf", "hdz", "lha", "zip", "7z", "m3u", "rp9", "uae"]),
    ("model2", &["7z"]),
    ("supermodel", &["7z"]),
    ("primehack", &["zip", "7z"]),
    ("vice-c64", &["7z"]),
    ("vice-vic20", &["7z"]),
    ("vice-plus4", &["7z"]),
];

const NESTED: &[&str] = &["bin", "Emulator", "x64", "Windows/x86-64", "Launcher/Windows/x86-64"];

/// Cœurs RetroArch par console, du préféré au moins bon (fichier `<nom>_libretro.dll`).
pub const CORES: &[(&str, &[&str])] = &[
    ("nes", &["mesen", "nestopia", "fceumm", "quicknes"]),
    ("snes", &["snes9x", "bsnes", "mesen-s", "snes9x2010"]),
    ("n64", &["mupen64plus_next", "parallel_n64"]),
    ("gb", &["gambatte", "sameboy", "mgba", "gearboy"]),
    ("gbc", &["gambatte", "sameboy", "mgba", "gearboy"]),
    ("gba", &["mgba", "vba_next", "vbam", "gpsp"]),
    ("nds", &["melondsds", "melonds", "desmume"]),
    ("n3ds", &["citra", "azahar"]),
    ("gc", &["dolphin"]),
    ("wii", &["dolphin"]),
    ("ps1", &["swanstation", "duckstation", "mednafen_psx_hw", "mednafen_psx", "pcsx_rearmed"]),
    ("ps2", &["pcsx2", "lrps2"]),
    ("psp", &["ppsspp"]),
    ("md", &["genesis_plus_gx", "picodrive", "blastem"]),
    ("sms", &["genesis_plus_gx", "picodrive", "gearsystem"]),
    ("gg", &["genesis_plus_gx", "gearsystem"]),
    ("saturn", &["mednafen_saturn", "kronos", "yabause"]),
    ("dreamcast", &["flycast"]),
    ("pce", &["mednafen_pce", "mednafen_pce_fast"]),
    ("a2600", &["stella", "stella2014", "stella2023"]),
    ("supergrafx", &["mednafen_supergrafx", "mednafen_pce", "geargrafx"]),
    ("pcfx", &["mednafen_pcfx"]),
    ("arcade", &["fbneo", "mame", "mame2010", "mame2003_plus", "mame2003", "fbalpha2012", "mame2000"]),
    ("neogeo", &["fbneo", "geolith", "mame", "fbalpha2012_neogeo", "mame2010", "mame2003_plus", "mame2003"]),
    ("neogeocd", &["neocd", "fbneo"]),
    ("ngp", &["mednafen_ngp", "race"]),
    ("ngpc", &["mednafen_ngp", "race"]),
    ("naomi", &["flycast"]),
    ("atomiswave", &["flycast"]),
    ("model2", &["mame"]),
    ("model3", &["supermodel"]),
    ("segacd", &["genesis_plus_gx", "picodrive", "blastem"]),
    ("s32x", &["picodrive", "blastem"]),
    ("sg1000", &["genesis_plus_gx", "gearsystem", "bluemsx"]),
    ("vb", &["mednafen_vb"]),
    ("pokemini", &["pokemini"]),
    ("gw", &["gw"]),
    ("wswan", &["mednafen_wswan"]),
    ("wswanc", &["mednafen_wswan"]),
    ("a5200", &["a5200", "atari800"]),
    ("a7800", &["prosystem"]),
    ("a800", &["atari800"]),
    ("ast", &["hatari", "hatari2014"]),
    ("lynx", &["handy", "mednafen_lynx", "gearlynx", "holani"]),
    ("jaguar", &["virtualjaguar"]),
    ("coleco", &["gearcoleco", "bluemsx", "jollycv"]),
    ("intv", &["freeintv"]),
    ("vectrex", &["vecx"]),
    ("o2em", &["o2em"]),
    ("channelf", &["freechaf"]),
    ("supervision", &["potator"]),
    ("3do", &["opera"]),
    ("cdi", &["same_cdi", "cdi2015"]),
    ("c64", &["vice_x64sc", "vice_x64", "frodo"]),
    ("vic20", &["vice_xvic"]),
    ("plus4", &["vice_xplus4"]),
    ("amiga", &["puae", "puae2021"]),
    ("cd32", &["puae", "puae2021"]),
    ("cdtv", &["puae", "puae2021"]),
    ("cpc", &["cap32", "crocods"]),
    ("zx", &["fuse"]),
    ("zx81", &["81"]),
    ("msx", &["bluemsx", "fmsx"]),
    ("msx2", &["bluemsx", "fmsx"]),
    ("thomson", &["theodore"]),
    ("apple2", &["applewin"]),
    ("bbc", &["b2"]),
    ("x68000", &["px68k"]),
    ("x1", &["x1"]),
    ("pc88", &["quasi88"]),
    ("pc98", &["np2kai", "nekop2"]),
    ("dos", &["dosbox_pure", "dosbox_core", "dosbox_svn"]),
    ("scummvm", &["scummvm"]),
    ("pico8", &["retro8"]),
    ("tic80", &["tic80"]),
    ("wasm4", &["wasm4"]),
    ("vircon32", &["vircon32"]),
    ("arduboy", &["arduous", "ardens"]),
    ("uzebox", &["uzem"]),
];

pub fn find(key: &str) -> Option<&'static Emulator> {
    EMULATORS.iter().find(|e| e.key == key)
}

/// Émulateur dont un nom d'exécutable correspond.
pub fn by_exe(file: &str) -> Option<&'static Emulator> {
    let file = file.to_ascii_lowercase();
    if !file.ends_with(".exe") {
        return None;
    }
    EMULATORS.iter().find(|e| {
        e.exes.iter().any(|x| match x.strip_suffix('*') {
            Some(prefix) => file.starts_with(prefix),
            None => file == *x,
        })
    })
}

/// Émulateur trouvé sur ce PC.
#[derive(Clone, Debug)]
pub struct Found {
    pub def: &'static Emulator,
    pub exe: PathBuf,
    /// Cœurs RetroArch présents (vide pour les autres).
    pub cores: Vec<PathBuf>,
    /// Historique RetroArch : ROM et cœur avec lequel elle a été lancée.
    pub history: Vec<(PathBuf, PathBuf)>,
    /// Dossiers de jeux déclarés par la configuration, puis sous-dossiers « roms », « games »…
    pub rom_dirs: Vec<PathBuf>,
    pub listed: Vec<Rom>,
}

impl std::fmt::Debug for Emulator {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.key)
    }
}

impl Found {
    pub fn dir(&self) -> &Path {
        self.exe.parent().unwrap_or(&self.exe)
    }

    /// Consoles que cet émulateur sait lancer (RetroArch : celles dont un cœur est installé).
    pub fn systems(&self) -> Vec<&'static str> {
        if self.def.args == Args::RetroArch {
            return CORES.iter().filter(|(s, _)| self.core_for(s).is_some()).map(|(s, _)| *s).collect();
        }
        self.def.systems.to_vec()
    }

    pub fn supports(&self, system: &str) -> bool {
        self.systems().contains(&system)
    }

    pub fn opens(&self, rom: &Rom) -> bool {
        let ext = rom.path.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).unwrap_or_default();
        self.supports(rom.system.id)
            && rom.only.is_none_or(|key| key == self.def.key)
            && (self.def.key != "scummvm" || rom.only.is_some())
            && !REFUSED.iter().any(|(key, exts)| *key == self.def.key && exts.contains(&ext.as_str()))
    }

    pub fn knows_folder(&self, rom: &Rom) -> bool {
        if !OWN_FOLDERS.contains(&self.def.key) {
            return true;
        }
        let folder = if self.def.key == "vita3k" { rom.dir.parent() } else { rom.path.parent() };
        folder.is_some_and(|f| self.rom_dirs.iter().any(|d| super::path_key(d) == super::path_key(f)))
    }

    pub fn args_for(&self, rom: &Rom) -> Option<Vec<String>> {
        let path = rom.path.to_str()?.to_string();
        let owned = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let mut args = match self.def.args {
            Args::Plain => Vec::new(),
            Args::Before(before) => owned(before),
            Args::By(table) => table.iter().find(|(id, _)| *id == rom.system.id).map(|(_, a)| owned(a)).unwrap_or_default(),
            Args::RetroArch => vec!["-L".to_string(), self.core_for_rom(&rom.path, rom.system.id)?.to_str()?.to_string()],
            Args::Dos => {
                let script = rom.path.extension().is_some_and(|e| e.eq_ignore_ascii_case("conf"));
                let mut line = if script { vec!["-conf".to_string(), path] } else { vec![path] };
                line.push("-exit".to_string());
                return Some(line);
            }
            Args::Exact(line) => {
                let target = rom.target.clone().or_else(|| rom.path.file_stem().and_then(|s| s.to_str()).map(str::to_string)).filter(|t| !t.is_empty() && !t.starts_with('-'))?;
                return line
                    .iter()
                    .map(|part| match *part {
                        "{rom}" => Some(path.clone()),
                        "{target}" => Some(target.clone()),
                        "{rompath}" => self.rom_path(rom),
                        part => Some(part.to_string()),
                    })
                    .collect();
            }
        };
        args.push(path);
        Some(args)
    }

    fn rom_path(&self, rom: &Rom) -> Option<String> {
        let own = rom.path.parent()?;
        let mut dirs = vec![own.to_str()?.to_string()];
        dirs.extend(self.rom_dirs.iter().filter(|d| super::path_key(d) != super::path_key(own)).filter_map(|d| d.to_str()).map(str::to_string));
        Some(dirs.join(";"))
    }

    /// Cœur RetroArch préféré pour une console, parmi ceux installés.
    pub fn core_for(&self, system: &str) -> Option<&PathBuf> {
        let (_, names) = CORES.iter().find(|(s, _)| *s == system)?;
        names.iter().find_map(|name| {
            let file = format!("{name}_libretro.dll");
            self.cores.iter().find(|c| c.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.eq_ignore_ascii_case(&file)))
        })
    }

    /// Cœur à utiliser pour une ROM : celui de l'historique RetroArch s'il est installé, sinon
    /// le préféré de sa console.
    pub fn core_for_rom(&self, rom: &Path, system: &str) -> Option<PathBuf> {
        let key = super::path_key(rom);
        let from_history = self
            .history
            .iter()
            .find(|(r, _)| super::path_key(r) == key)
            .and_then(|(_, core)| self.cores.iter().find(|c| super::path_key(c) == super::path_key(core)));
        from_history.or_else(|| self.core_for(system)).cloned()
    }
}

/// Dossiers où chercher des émulateurs : Program Files, `%LOCALAPPDATA%\Programs`, dossiers à la
/// racine des disques (et un niveau plus bas pour « Logiciels », « Émulateurs »…), sous-dossiers
/// des dossiers de jeux, emplacements de la désinstallation Windows, applis Scoop.
pub fn search_dirs(drives: &[PathBuf], libraries: &[PathBuf], uninstall: &[PathBuf]) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    let env = |name: &str| std::env::var_os(name).map(PathBuf::from);
    for base in [env("ProgramFiles"), env("ProgramFiles(x86)"), env("LOCALAPPDATA").map(|d| d.join("Programs"))].into_iter().flatten() {
        dirs.extend(subdirs(&base));
    }
    for root in drives {
        for dir in subdirs(root) {
            let name = dir.file_name().and_then(|n| n.to_str()).map(systems::compact).unwrap_or_default();
            if is_container(&name) {
                dirs.extend(subdirs(&dir));
            }
            dirs.push(dir);
        }
    }
    for lib in libraries {
        dirs.extend(subdirs(lib));
    }
    dirs.extend(uninstall.iter().cloned());
    if let Some(home) = dirs::home_dir() {
        dirs.extend(subdirs(&home.join(r"scoop\apps")).into_iter().map(|d| d.join("current")));
    }
    dirs
}

/// Dossier qui range des logiciels (« Logiciel SSD », « Emulators », « Apps »…) : ses sous-dossiers
/// sont lus aussi.
fn is_container(name: &str) -> bool {
    const WORDS: &[&str] = &["emul", "logiciel", "software", "program", "apps", "tools", "outils", "portable", "retro"];
    WORDS.iter().any(|w| name.contains(w))
}

/// Sous-dossiers triés, liens et jonctions écartés.
pub fn subdirs(dir: &Path) -> Vec<PathBuf> {
    let mut list: Vec<PathBuf> = fs::read_dir(dir)
        .map(|it| {
            it.flatten()
                .filter(|e| e.file_type().is_ok_and(|t| t.is_dir() && !t.is_symlink()))
                .map(|e| e.path())
                .collect()
        })
        .unwrap_or_default();
    list.sort();
    list
}

/// Émulateurs posés dans ce dossier (VICE en a un par machine), ou un niveau plus bas si le
/// sous-dossier porte un nom d'émulateur (archive décompressée dans un dossier du même nom :
/// `RetroArch-Win64\RetroArch-Win64`) ou range ses programmes (`NESTED`). Un exécutable au nom trop
/// courant, ou livré avec des jeux (DOSBox et ScummVM chez GOG), demande un dossier à son nom.
pub fn detect(dir: &Path) -> Vec<(&'static Emulator, PathBuf)> {
    let here = folder_word(dir);
    let found = programs(dir, &[&here]);
    if !found.is_empty() {
        return found;
    }
    let named = |name: &str| EMULATORS.iter().any(|e| name.contains(&e.key.replace('-', "")) || name.contains(&systems::compact(e.name)));
    let own = named(&here) || here.contains("vice") || here.contains("fsuae");
    let nested = NESTED.iter().filter(|_| own).map(|n| dir.join(n)).map(|d| programs(&d, &[&here]));
    let inner = subdirs(dir).into_iter().filter(|d| named(&folder_word(d))).map(|d| programs(&d, &[&here, &folder_word(&d)]));
    nested.chain(inner).find(|list| !list.is_empty()).unwrap_or_default()
}

fn folder_word(dir: &Path) -> String {
    dir.file_name().and_then(|n| n.to_str()).map(systems::compact).unwrap_or_default()
}

fn programs(dir: &Path, names: &[&str]) -> Vec<(&'static Emulator, PathBuf)> {
    let mut files: Vec<(&'static Emulator, PathBuf)> = fs::read_dir(dir)
        .map(|it| {
            it.flatten()
                .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
                .filter_map(|e| Some((by_exe(e.file_name().to_str()?)?, e.path())))
                .collect()
        })
        .unwrap_or_default();
    let rank = |def: &Emulator, file: &Path| {
        let name = file.file_name().and_then(|n| n.to_str()).unwrap_or("").to_ascii_lowercase();
        def.exes.iter().position(|x| x.strip_suffix('*').map_or(name == *x, |p| name.starts_with(p))).unwrap_or(usize::MAX)
    };
    files.sort_by(|(a, x), (b, y)| rank(a, x).cmp(&rank(b, y)).then(x.cmp(y)));
    let trusted = |key: &str| {
        let Some((_, words)) = FOLDER_WORDS.iter().find(|(k, _)| *k == key) else { return true };
        names.iter().all(|n| words.iter().any(|w| n.contains(w)))
    };
    EMULATORS.iter().filter(|def| trusted(def.key)).filter_map(|def| files.iter().find(|(d, _)| d.key == def.key).cloned()).collect()
}

/// Lit la configuration de l'émulateur trouvé : cœurs, historique et dossiers de jeux.
pub fn inspect(def: &'static Emulator, exe: PathBuf) -> Found {
    let dir = exe.parent().map(Path::to_path_buf).unwrap_or_default();
    let mut found = Found { def, exe, cores: Vec::new(), history: Vec::new(), rom_dirs: Vec::new(), listed: Vec::new() };
    let mut dirs: Vec<PathBuf> = Vec::new();
    let appdata = dirs::config_dir().unwrap_or_default();
    let local = dirs::data_local_dir().unwrap_or_default();
    let documents = dirs::document_dir().unwrap_or_default();
    match def.config {
        Config::None => {}
        Config::RetroArch => read_retroarch(&dir, &appdata, &mut found, &mut dirs),
        Config::Dolphin => {
            let user = if dir.join("portable.txt").is_file() {
                vec![dir.join("User")]
            } else {
                vec![appdata.join("Dolphin Emulator"), documents.join("Dolphin Emulator"), dir.join("User")]
            };
            for u in user {
                let ini = read_ini(&u.join(r"Config\Dolphin.ini"));
                dirs.extend(ini.iter().filter(|(s, k, _)| s == "general" && k.starts_with("isopath") && k != "isopaths").map(|(_, _, v)| PathBuf::from(v)));
            }
        }
        Config::Pcsx2 => {
            for ini in [dir.join(r"inis\PCSX2.ini"), documents.join(r"PCSX2\inis\PCSX2.ini")] {
                dirs.extend(game_list_paths(&read_ini(&ini)));
            }
        }
        Config::DuckStation => {
            for ini in [dir.join("settings.ini"), documents.join(r"DuckStation\settings.ini"), local.join(r"DuckStation\settings.ini")] {
                dirs.extend(game_list_paths(&read_ini(&ini)));
            }
        }
        Config::Ppsspp => {
            for ini in [dir.join(r"memstick\PSP\SYSTEM\ppsspp.ini"), documents.join(r"PPSSPP\PSP\SYSTEM\ppsspp.ini")] {
                for (s, k, v) in read_ini(&ini) {
                    if (s == "general" && k == "currentdirectory") || (s == "recent" && k.starts_with("filename")) {
                        let p = PathBuf::from(v);
                        dirs.push(if p.extension().is_some() { p.parent().map(Path::to_path_buf).unwrap_or(p) } else { p });
                    }
                }
            }
        }
        Config::Cemu => {
            for xml in [dir.join(r"portable\settings.xml"), dir.join("settings.xml"), appdata.join(r"Cemu\settings.xml")] {
                if let Some(text) = read_text(&xml, 1 << 20) {
                    dirs.extend(xml_entries(&text, "GamePaths").into_iter().map(PathBuf::from));
                }
            }
        }
        Config::Rpcs3 => {
            for yml in [dir.join(r"config\games.yml"), dir.join("games.yml")] {
                if let Some(text) = read_text(&yml, 1 << 20) {
                    // `BLES01234: D:/Jeux PS3/Jeu/` : dossier du jeu, son parent est un dossier de jeux.
                    for line in text.lines() {
                        if let Some((_, path)) = line.split_once(": ") {
                            let p = PathBuf::from(path.trim().trim_matches(['"', '\'']));
                            dirs.extend(p.parent().map(Path::to_path_buf));
                        }
                    }
                }
            }
            dirs.push(dir.join(r"dev_hdd0\game"));
        }
        Config::Xemu => {
            for toml in [dir.join("xemu.toml"), appdata.join(r"xemu\xemu\xemu.toml")] {
                for (_, k, v) in read_ini(&toml) {
                    if k == "dvd_path" {
                        dirs.extend(PathBuf::from(v).parent().map(Path::to_path_buf));
                    }
                }
            }
        }
        Config::Ryujinx => {
            for json in [dir.join(r"portable\Config.json"), appdata.join(r"Ryujinx\Config.json")] {
                if let Some(value) = read_text(&json, 4 << 20).and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
                    && let Some(list) = value.get("game_dirs").and_then(|v| v.as_array())
                {
                    dirs.extend(list.iter().filter_map(|v| v.as_str()).map(PathBuf::from));
                }
            }
        }
        Config::Qt(name) => {
            for ini in [dir.join(r"user\config\qt-config.ini"), appdata.join(name).join(r"config\qt-config.ini")] {
                for (s, k, v) in read_ini(&ini) {
                    // `Paths\gamedirs\1\path=D:/Switch` (sans `\default`).
                    if s == "ui" && k.starts_with(r"paths\gamedirs\") && k.ends_with(r"\path") {
                        dirs.push(PathBuf::from(v));
                    }
                }
            }
        }
        Config::MelonDs => {
            for (_, k, v) in read_ini(&dir.join("melonDS.toml")).into_iter().chain(read_ini(&dir.join("melonDS.ini"))) {
                if k == "lastromfolder" {
                    dirs.push(PathBuf::from(v));
                }
            }
        }
        Config::Mgba => {
            for ini in [dir.join("config.ini"), appdata.join(r"mGBA\config.ini")] {
                dirs.extend(read_ini(&ini).into_iter().filter(|(_, k, _)| k == "lastdirectory").map(|(_, _, v)| PathBuf::from(v)));
            }
        }
        Config::Mame => {
            let ini = [dir.join("mame.ini"), dir.join("ini").join("mame.ini")].into_iter().find_map(|p| read_text(&p, 1 << 20));
            let path = ini.as_deref().and_then(|t| spaced_values(t, "rompath").into_iter().next()).unwrap_or_else(|| "roms".to_string());
            dirs.extend(path.split(';').filter(|p| !p.trim().is_empty()).map(|p| dir.join(p.trim())));
        }
        Config::FbNeo => {
            for name in ["fbneo64.ini", "fbneo.ini"] {
                let ini = read_text(&dir.join("config").join(name), 4 << 20).unwrap_or_default();
                dirs.extend((0..20).flat_map(|i| spaced_values(&ini, &format!("szAppRomPaths[{i}]"))).map(|p| dir.join(p)));
            }
        }
        Config::Model2 => {
            let ini = read_ini(&dir.join("EMULATOR.INI"));
            dirs.extend(ini.into_iter().filter(|(s, k, _)| s == "romdirs" && k.starts_with("dir")).map(|(_, _, v)| dir.join(v.split(';').next().unwrap_or("").trim())));
        }
        Config::Vita3k => {
            let portable = dir.join("portable");
            let config = if portable.is_dir() { portable.join("config.yml") } else { dir.join("config.yml") };
            let chosen = read_text(&config, 1 << 20).and_then(|t| {
                let line = t.lines().find_map(|l| l.strip_prefix("pref-path:"))?;
                Some(line.trim().trim_matches(['"', '\'']).to_string()).filter(|v| !v.is_empty())
            });
            let root = match chosen {
                _ if portable.is_dir() => portable.join("fs"),
                Some(path) => PathBuf::from(path),
                None => appdata.join("Vita3K").join("Vita3K"),
            };
            dirs.push(root.join("ux0").join("app"));
        }
        Config::ShadPs4 => {
            for user in [dir.join("user"), appdata.join("shadPS4")] {
                if let Some(json) = read_text(&user.join("config.json"), 4 << 20).and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok()) {
                    dirs.extend(install_dirs(&json));
                }
                dirs.extend(read_text(&user.join("config.toml"), 1 << 20).map(|t| toml_list(&t, "installDirs")).unwrap_or_default());
            }
        }
        Config::Xenia => {
            for list in [dir.join("recent.toml"), documents.join("Xenia").join("recent.toml")] {
                let games = read_ini(&list).into_iter().filter(|(_, k, _)| k == "path").map(|(_, _, v)| PathBuf::from(v.replace(r"\\", r"\")));
                dirs.extend(games.filter_map(|p| p.parent().map(Path::to_path_buf)));
            }
        }
        Config::ScummVm => {
            let ini = [dir.join("scummvm.ini"), appdata.join("ScummVM").join("scummvm.ini")].into_iter().find_map(|p| read_text(&p, 4 << 20));
            found.listed = ini.map(|t| scummvm_games(&t)).unwrap_or_default();
        }
    }
    // Dossiers de jeux rangés à côté de l'émulateur.
    const NAMES: &[&str] = &["roms", "rom", "games", "game", "isos", "iso", "jeux"];
    dirs.extend(subdirs(&dir).into_iter().filter(|d| d.file_name().and_then(|n| n.to_str()).is_some_and(|n| NAMES.contains(&n.to_lowercase().as_str()))));
    let mut seen = std::collections::HashSet::new();
    found.rom_dirs = dirs.into_iter().filter(|d| d.is_absolute() && seen.insert(super::path_key(d))).collect();
    found
}

fn spaced_values(text: &str, key: &str) -> Vec<String> {
    text.lines()
        .filter_map(|l| l.trim().strip_prefix(key)?.strip_prefix([' ', '\t']))
        .map(|v| v.trim().trim_matches('"').to_string())
        .filter(|v| !v.is_empty())
        .collect()
}

fn install_dirs(json: &serde_json::Value) -> Vec<PathBuf> {
    let Some(sections) = json.as_object() else { return Vec::new() };
    sections
        .values()
        .chain([json])
        .filter_map(|s| s.get("install_dirs")?.as_array())
        .flatten()
        .filter(|d| d.get("enabled").and_then(|e| e.as_bool()).unwrap_or(true))
        .filter_map(|d| d.as_str().or_else(|| d.get("path")?.as_str()))
        .map(PathBuf::from)
        .collect()
}

fn toml_list(text: &str, key: &str) -> Vec<PathBuf> {
    let Some(rest) = text.lines().enumerate().find_map(|(i, l)| {
        let value = l.trim().strip_prefix(key)?.trim_start().strip_prefix('=')?;
        Some(std::iter::once(value).chain(text.lines().skip(i + 1)).collect::<Vec<_>>().join("\n"))
    }) else {
        return Vec::new();
    };
    let Some(list) = rest.trim_start().strip_prefix('[') else { return Vec::new() };
    let mut out = Vec::new();
    let mut current: Option<(char, String)> = None;
    for c in list.chars() {
        match &mut current {
            Some((quote, value)) if c == *quote => {
                let path = if *quote == '"' { value.replace(r"\\", r"\") } else { value.clone() };
                out.push(PathBuf::from(path));
                current = None;
            }
            Some((_, value)) => value.push(c),
            None if c == '"' || c == '\'' => current = Some((c, String::new())),
            None if c == ']' => break,
            None => {}
        }
    }
    out
}

fn scummvm_games(text: &str) -> Vec<Rom> {
    let Some(system) = systems::find("scummvm") else { return Vec::new() };
    let mut sections: Vec<(String, Vec<(String, String)>)> = Vec::new();
    for line in text.lines() {
        let line = line.trim();
        if let Some(name) = line.strip_prefix('[').and_then(|l| l.strip_suffix(']')) {
            sections.push((name.to_string(), Vec::new()));
        } else if let (Some((_, fields)), Some((key, value))) = (sections.last_mut(), line.split_once('=')) {
            fields.push((key.trim().to_string(), value.trim().to_string()));
        }
    }
    let mut out = Vec::new();
    for (target, fields) in sections.into_iter().take(5000) {
        let get = |key: &str| fields.iter().find(|(k, _)| k == key).map(|(_, v)| v.as_str()).filter(|v| !v.is_empty());
        let (Some(game), Some(path)) = (get("gameid"), get("path").map(PathBuf::from)) else { continue };
        if target.starts_with('-') || !path.is_absolute() || !path.is_dir() {
            continue;
        }
        let description = get("description").unwrap_or(game).to_string();
        out.push(Rom {
            title: clean_title(&description),
            system,
            rank: (region_rank(&description), 1),
            stem: description,
            title_id: None,
            size: 0,
            dir: path.clone(),
            path,
            target: Some(target),
            only: Some("scummvm"),
        });
    }
    out
}

/// RetroArch : `retroarch.cfg` (dossier de l'appli, sinon `%APPDATA%\RetroArch`), cœurs,
/// listes de lecture et historique. `:` en tête d'un chemin = dossier de RetroArch.
fn read_retroarch(dir: &Path, appdata: &Path, found: &mut Found, dirs: &mut Vec<PathBuf>) {
    let cfg_path = [dir.join("retroarch.cfg"), appdata.join(r"RetroArch\retroarch.cfg")].into_iter().find(|p| p.is_file());
    let cfg = cfg_path.as_deref().map(read_ini).unwrap_or_default();
    let base = cfg_path.as_deref().and_then(Path::parent).unwrap_or(dir).to_path_buf();
    let value = |key: &str| -> Option<PathBuf> {
        let v = cfg.iter().find(|(_, k, _)| k == key)?.2.as_str();
        if v.is_empty() || v.eq_ignore_ascii_case("default") {
            return None;
        }
        Some(match v.strip_prefix(':') {
            Some(rest) => base.join(rest.trim_start_matches(['\\', '/'])),
            None => PathBuf::from(v),
        })
    };
    let cores_dir = value("libretro_directory").unwrap_or_else(|| base.join("cores"));
    found.cores = fs::read_dir(&cores_dir)
        .map(|it| {
            it.flatten()
                .map(|e| e.path())
                .filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.to_ascii_lowercase().ends_with("_libretro.dll")))
                .collect()
        })
        .unwrap_or_default();
    found.cores.sort();
    dirs.extend(value("rgui_browser_directory"));
    let playlists = value("playlist_directory").unwrap_or_else(|| base.join("playlists"));
    let mut lists: Vec<PathBuf> = fs::read_dir(&playlists)
        .map(|it| it.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("lpl"))).collect())
        .unwrap_or_default();
    lists.sort();
    lists.truncate(64);
    lists.extend(value("content_history_path"));
    lists.push(base.join("content_history.lpl"));
    for list in lists {
        let Some(json) = read_text(&list, 4 << 20).and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok()) else { continue };
        let Some(items) = json.get("items").and_then(|v| v.as_array()) else { continue };
        for item in items.iter().take(5000) {
            let Some(path) = item.get("path").and_then(|v| v.as_str()) else { continue };
            // `jeu.zip#jeu.gba` : l'archive est le fichier.
            let rom = PathBuf::from(path.split('#').next().unwrap_or(path));
            if let Some(parent) = rom.parent() {
                dirs.push(parent.to_path_buf());
            }
            if let Some(core) = item.get("core_path").and_then(|v| v.as_str()).filter(|c| c.to_ascii_lowercase().ends_with("_libretro.dll")) {
                found.history.push((rom, PathBuf::from(core)));
            }
        }
    }
}

/// `[GameList] Paths` et `RecursivePaths` (PCSX2, DuckStation), une ligne par dossier.
fn game_list_paths(ini: &[(String, String, String)]) -> Vec<PathBuf> {
    ini.iter()
        .filter(|(s, k, _)| s == "gamelist" && (k == "paths" || k == "recursivepaths"))
        .map(|(_, _, v)| PathBuf::from(v))
        .collect()
}

/// Fichier texte lu s'il fait au plus `max` octets.
pub fn read_text(path: &Path, max: u64) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > max {
        return None;
    }
    let bytes = fs::read(path).ok()?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

/// INI ou TOML simple : `(section, clé, valeur)`, section et clé en minuscules, guillemets retirés.
/// Lignes vides, commentaires et lignes sans `=` ignorés.
pub fn read_ini(path: &Path) -> Vec<(String, String, String)> {
    read_text(path, 4 << 20).map(|t| parse_ini(&t)).unwrap_or_default()
}

pub fn parse_ini(text: &str) -> Vec<(String, String, String)> {
    let mut section = String::new();
    let mut out = Vec::new();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with(['#', ';']) {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            section = line[1..line.len() - 1].trim().to_lowercase();
            continue;
        }
        let Some((key, value)) = line.split_once('=') else { continue };
        let value = value.trim();
        let value = value.strip_prefix('"').and_then(|v| v.strip_suffix('"')).or_else(|| value.strip_prefix('\'').and_then(|v| v.strip_suffix('\''))).unwrap_or(value);
        out.push((section.clone(), key.trim().to_lowercase(), value.to_string()));
    }
    out
}

/// Contenu des `<Entry>` d'un élément XML simple (`<GamePaths><Entry>D:\Wii U</Entry></GamePaths>`).
pub fn xml_entries(xml: &str, element: &str) -> Vec<String> {
    let open = format!("<{element}>");
    let close = format!("</{element}>");
    let Some(start) = xml.find(&open) else { return Vec::new() };
    let Some(end) = xml[start..].find(&close) else { return Vec::new() };
    let inner = &xml[start + open.len()..start + end];
    inner
        .split("<Entry>")
        .skip(1)
        .filter_map(|part| part.split_once("</Entry>").map(|(v, _)| unescape(v.trim())))
        .filter(|v| !v.is_empty())
        .collect()
}

pub fn xml_blocks<'a>(xml: &'a str, element: &str) -> Vec<&'a str> {
    let open = format!("<{element}>");
    let close = format!("</{element}>");
    xml.split(open.as_str()).skip(1).filter_map(|part| part.split_once(close.as_str()).map(|(v, _)| v)).collect()
}

pub fn unescape(s: &str) -> String {
    s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognises_executables() {
        let key = |n: &str| by_exe(n).map(|e| e.key);
        assert_eq!(key("retroarch.exe"), Some("retroarch"));
        assert_eq!(key("Ryujinx.exe"), Some("ryujinx"));
        assert_eq!(key("pcsx2-qtx64-avx2.exe"), Some("pcsx2"));
        assert_eq!(key("pcsx2.exe"), Some("pcsx2-legacy"));
        assert_eq!(key("duckstation-qt-x64-ReleaseLTCG.exe"), Some("duckstation"));
        assert_eq!(key("mGBA.exe"), Some("mgba"));
        assert_eq!(key("uninstall.exe"), None);
        assert_eq!(key("retroarch.cfg"), None);
        // Chaque clé est unique et chaque console citée existe.
        let mut keys = std::collections::HashSet::new();
        for e in EMULATORS {
            assert!(keys.insert(e.key));
            assert!(e.systems.iter().all(|s| systems::find(s).is_some()), "{}", e.key);
        }
        assert!(CORES.iter().all(|(s, _)| systems::find(s).is_some()));
        let known = |key: &str| find(key).is_some();
        assert!(OWN_FOLDERS.iter().all(|k| known(k)));
        assert!(FOLDER_WORDS.iter().chain(REFUSED).all(|(k, _)| known(k)));
        let mut cores = std::collections::HashSet::new();
        assert!(CORES.iter().all(|(s, _)| cores.insert(*s)));
        for e in EMULATORS {
            if let Args::By(table) = e.args {
                assert!(table.iter().all(|(s, _)| e.systems.contains(s)), "{}", e.key);
            }
        }
    }

    #[test]
    fn every_console_can_be_launched() {
        for s in systems::SYSTEMS {
            let core = CORES.iter().any(|(id, _)| *id == s.id);
            assert!(core || EMULATORS.iter().any(|e| e.systems.contains(&s.id)), "{}", s.id);
        }
    }

    #[test]
    fn recognises_new_executables() {
        let key = |n: &str| by_exe(n).map(|e| e.key);
        assert_eq!(key("xenia_canary.exe"), Some("xenia"));
        assert_eq!(key("shadPS4.exe"), Some("shadps4"));
        assert_eq!(key("shadPS4QtLauncher.exe"), Some("shadps4-launcher"));
        assert_eq!(key("Vita3K.exe"), Some("vita3k"));
        assert_eq!(key("mame.exe"), Some("mame"));
        assert_eq!(key("fbneo64.exe"), Some("fbneo"));
        assert_eq!(key("DeSmuME_0.9.13_x64.exe"), Some("desmume"));
        assert_eq!(key("Future Pinball.exe"), Some("fpinball"));
        assert_eq!(key("dosbox-x.exe"), Some("dosbox-x"));
        assert_eq!(key("dosbox.exe"), Some("dosbox-staging"));
    }

    #[test]
    fn reads_settings_of_new_emulators() {
        assert_eq!(spaced_values("# MAME\nrompath                   \"D:\\ROMs\\arcade;roms\"\nrompathx a\n", "rompath"), [r"D:\ROMs\arcade;roms"]);
        assert_eq!(spaced_values("szAppRomPaths[1]  D:\\Neo Geo\\\nszAppRomPaths[10]  X:\\\n", "szAppRomPaths[1]"), [r"D:\Neo Geo\"]);
        let json = serde_json::json!({ "General": { "install_dirs": [{ "path": "D:\\PS4", "enabled": true }, { "path": "E:\\PS4", "enabled": false }] }, "GPU": {} });
        assert_eq!(install_dirs(&json), [PathBuf::from(r"D:\PS4")]);
        assert_eq!(toml_list("[GUI]\ninstallDirs = [\n  \"D:\\\\PS4\",\n  'E:\\Jeux PS4',\n]\nautre = [\"X\"]\n", "installDirs"), [PathBuf::from(r"D:\PS4"), PathBuf::from(r"E:\Jeux PS4")]);
        assert!(toml_list("installDirsEnabled = [true]", "installDirs").is_empty());
    }

    #[test]
    fn reads_ini_and_xml() {
        let ini = parse_ini("; commentaire\n[GameList]\nRecursivePaths = D:\\PS2\nPaths = \"E:\\Jeux PS2\"\n[UI]\nPaths\\gamedirs\\1\\path=D:/Switch\nPaths\\gamedirs\\1\\path\\default=false\n");
        assert_eq!(game_list_paths(&ini), vec![PathBuf::from(r"D:\PS2"), PathBuf::from(r"E:\Jeux PS2")]);
        assert!(ini.contains(&("ui".into(), r"paths\gamedirs\1\path".into(), "D:/Switch".into())));
        let xml = "<content><GamePaths><Entry>D:\\Wii U</Entry><Entry>E:\\A &amp; B</Entry></GamePaths></content>";
        assert_eq!(xml_entries(xml, "GamePaths"), vec![r"D:\Wii U".to_string(), r"E:\A & B".to_string()]);
    }
}
