mod disc;

use crate::library::emulation::{EmuInfo, clean_title, param_sfo, read_ini, read_text, subdirs, unescape};
use crate::library::{Game, Launch};
use crate::retro_info::{key, usable};
use crate::saves::{Env, path_var};
use glob::Pattern;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Found {
    pub patterns: Vec<String>,
    pub shared: bool,
    pub protected: Vec<PathBuf>,
}

const KEEPS_STATES: &[&str] = &["nes", "snes", "n64", "gb", "gbc", "gba", "nds", "md", "sms", "gg", "pce", "a2600", "supergrafx", "ngp", "ngpc", "s32x", "sg1000", "vb", "pokemini", "wswan", "wswanc", "a5200", "a7800", "lynx", "coleco", "intv", "vectrex"];
const RETROARCH_FILES: &[&str] = &["srm", "sav", "rtc", "eep", "sra", "fla", "mpk", "dsv", "bkr", "bcr", "smpc", "mcr", "?.mcr"];
const RETROARCH_UNKNOWN: &[&str] = &["ps2", "n3ds", "dreamcast"];
const PROJECT64_FILES: &[&str] = &["eep", "sra", "fla", "mpk"];
const EXTRA_DATA: usize = 0x21;
const PLAYER_SAVES: &[u8] = &[1, 3];

type Ini = Vec<(String, String, String)>;

struct Context<'a> {
    info: &'a EmuInfo,
    title: &'a str,
    title_id: Option<&'a str>,
    exe_dir: PathBuf,
    rom: PathBuf,
    rom_dir: PathBuf,
    stem: String,
    app_data: PathBuf,
    local_app_data: PathBuf,
    documents: PathBuf,
}

pub fn find(game: &Game, env: &Env) -> Option<Found> {
    let context = Context::new(game, env)?;
    let (patterns, shared) = context.places()?;
    if patterns.is_empty() {
        return None;
    }
    let protected = vec![context.exe_dir.clone(), context.rom_dir.clone(), context.rom.clone()];
    Some(Found { patterns, shared, protected })
}

fn under(dir: &Path, rest: &str) -> String {
    format!("{}/{rest}", path_var(dir))
}

fn literal(name: &str) -> String {
    Pattern::escape(name)
}

fn value<'a>(ini: &'a Ini, section: &str, name: &str) -> Option<&'a str> {
    ini.iter().find(|(s, k, _)| s == section && k == name).map(|(_, _, v)| v.as_str())
}

fn setting<'a>(ini: &'a Ini, name: &str) -> Option<&'a str> {
    ini.iter().find(|(_, k, v)| k == name && !v.is_empty()).map(|(_, _, v)| v.as_str())
}

fn resolve(base: &Path, path: &str) -> PathBuf {
    let path = path.trim().trim_start_matches(".\\").trim_start_matches("./");
    base.join(path)
}

impl<'a> Context<'a> {
    fn new(game: &'a Game, env: &Env) -> Option<Context<'a>> {
        let info = game.emulation.as_ref()?;
        let Launch::Exec { path, args } = &game.launch else { return None };
        let rom = PathBuf::from(args.last()?);
        Some(Context {
            info,
            title: &game.title,
            title_id: game.platform_id.strip_prefix(info.system).and_then(|rest| rest.strip_prefix('-')),
            exe_dir: path.parent()?.to_path_buf(),
            rom_dir: rom.parent()?.to_path_buf(),
            stem: rom.file_stem()?.to_str()?.to_string(),
            rom,
            app_data: env.app_data.clone().unwrap_or_default(),
            local_app_data: env.local_app_data.clone().unwrap_or_default(),
            documents: env.documents.clone().unwrap_or_default(),
        })
    }

    fn places(&self) -> Option<(Vec<String>, bool)> {
        let own = |patterns: Vec<String>| Some((patterns, false));
        match self.info.emulator_key {
            "retroarch" => own(self.retroarch()?),
            "mgba" => own(self.mgba()),
            "melonds" => own(self.melonds()),
            "snes9x" => own(self.snes9x()),
            "mesen" => own(self.mesen()),
            "project64" => self.project64(),
            "desmume" => own(self.desmume()),
            "fceux" => own([self.named(&self.exe_dir.join("sav"), &[".sav"]), self.named(&self.exe_dir.join("fcs"), &[".fc?"])].concat()),
            "sameboy" => own(self.named(&self.rom_dir, &[".sav"])),
            "vbam" => own(self.vbam()),
            "mednafen" => own(self.named(&self.exe_dir.join("sav"), &[&format!(".{}.*", "?".repeat(32))])),
            "dolphin" => self.dolphin(),
            "primehack" if self.exe_dir.join("User").is_dir() => self.dolphin(),
            "pcsx2" | "pcsx2-legacy" => Some((self.pcsx2(), true)),
            "duckstation" => Some(self.duckstation()),
            "ppsspp" => own(self.ppsspp()?),
            "rpcs3" => own(self.rpcs3()?),
            "shadps4" | "shadps4-launcher" => own(self.shadps4()?),
            "vita3k" => own(self.vita3k()?),
            "cemu" => own(self.cemu()?),
            "ryujinx" => own(self.ryujinx()?),
            "eden" => own(self.yuzu("eden")?),
            "citron" => own(self.yuzu("citron")?),
            "sudachi" => own(self.yuzu("sudachi")?),
            "suyu" => own(self.yuzu("suyu")?),
            "yuzu" => own(self.yuzu("yuzu")?),
            "azahar" => own(self.citra("Azahar")?),
            "lime3ds" => own(self.citra("Lime3DS")?),
            "citra" => own(self.citra("Citra")?),
            "flycast" => Some((vec![under(&self.exe_dir, "data/vmu_save_??.bin"), under(&self.exe_dir, "vmu_save_??.bin")], true)),
            _ => None,
        }
    }

    fn states(&self) -> bool {
        KEEPS_STATES.contains(&self.info.system)
    }

    fn named(&self, dir: &Path, endings: &[&str]) -> Vec<String> {
        endings.iter().map(|e| under(dir, &format!("{}{e}", literal(&self.stem)))).collect()
    }

    fn switch_id(&self) -> Option<&'a str> {
        self.title_id.filter(|id| id.len() == 16 && id.bytes().all(|b| b.is_ascii_hexdigit()))
    }

    fn retroarch(&self) -> Option<Vec<String>> {
        if RETROARCH_UNKNOWN.contains(&self.info.system) {
            return None;
        }
        let config = [self.exe_dir.join("retroarch.cfg"), self.app_data.join("RetroArch").join("retroarch.cfg")].into_iter().find(|p| p.is_file());
        let ini = config.as_deref().map(read_ini).unwrap_or_default();
        let base = config.as_deref().and_then(Path::parent).unwrap_or(&self.exe_dir);
        let saves = self.retroarch_dirs(&ini, base, "save", "saves");
        let disc = |rest: &str| saves.iter().map(|d| format!("{d}/{rest}")).collect::<Vec<_>>();
        match self.info.system {
            "psp" => return Some(disc(&format!("PSP/SAVEDATA/{}*", disc::psp(&self.rom)?))),
            "gc" => return Some(disc(&format!("User/{}", gamecube(&disc::nintendo(&self.rom)?)))),
            "wii" => return Some(wii(&disc::nintendo(&self.rom)?).iter().flat_map(|w| disc(&format!("User/Wii/{w}"))).collect()),
            _ => {}
        }
        let stem = literal(&self.stem);
        let mut out: Vec<String> = saves.iter().flat_map(|d| RETROARCH_FILES.iter().map(|e| format!("{d}/{stem}.{e}")).collect::<Vec<_>>()).collect();
        if self.states() {
            out.extend(self.retroarch_dirs(&ini, base, "state", "states").iter().map(|d| format!("{d}/{stem}.state*")));
        }
        Some(out)
    }

    fn retroarch_dirs(&self, ini: &Ini, base: &Path, kind: &str, folder: &str) -> Vec<String> {
        let on = |name: String, default: bool| setting(ini, &name).map_or(default, |v| v == "true");
        let chosen = setting(ini, &format!("save{}_directory", if kind == "save" { "file" } else { "state" })).filter(|v| !v.eq_ignore_ascii_case("default"));
        let kind = if kind == "save" { "savefiles" } else { "savestates" };
        let mut roots = Vec::new();
        if on(format!("{kind}_in_content_dir"), false) {
            roots.push(self.rom_dir.clone());
        } else {
            match chosen {
                Some(dir) => roots.push(match dir.strip_prefix(':') {
                    Some(rest) => base.join(rest.trim_start_matches(['\\', '/'])),
                    None => PathBuf::from(dir),
                }),
                None => roots.extend([base.join(folder), self.rom_dir.clone()]),
            }
        }
        let mut tail = String::new();
        if on(format!("sort_{kind}_by_content_enable"), false)
            && let Some(parent) = self.rom_dir.file_name().and_then(|n| n.to_str())
        {
            tail = format!("/{}", literal(parent));
        }
        let by_core = on(format!("sort_{kind}_enable"), true);
        roots
            .iter()
            .flat_map(|root| {
                let dir = format!("{}{tail}", path_var(root));
                if by_core { vec![format!("{dir}/*"), dir] } else { vec![dir] }
            })
            .collect()
    }

    fn mgba(&self) -> Vec<String> {
        let config = [self.exe_dir.join("config.ini"), self.app_data.join("mGBA").join("config.ini")].into_iter().find(|p| p.is_file());
        let ini = config.as_deref().map(read_ini).unwrap_or_default();
        let base = config.as_deref().and_then(Path::parent).unwrap_or(&self.exe_dir);
        let dir = |name: &str| setting(&ini, name).map_or_else(|| self.rom_dir.clone(), |v| resolve(base, v));
        [self.named(&dir("savegamepath"), &[".sav"]), self.named(&dir("savestatepath"), &[".ss?"])].concat()
    }

    fn melonds(&self) -> Vec<String> {
        let homes = [self.exe_dir.join("portable"), self.exe_dir.clone(), self.app_data.join("melonDS")];
        let config = homes.iter().flat_map(|h| [h.join("melonDS.toml"), h.join("melonDS.ini")]).find(|p| p.is_file());
        let ini = config.as_deref().map(read_ini).unwrap_or_default();
        let base = config.as_deref().and_then(Path::parent).unwrap_or(&self.exe_dir);
        let dir = |name: &str| setting(&ini, name).map_or_else(|| self.rom_dir.clone(), |v| resolve(base, &unescaped(v)));
        [self.named(&dir("savefilepath"), &[".sav"]), self.named(&dir("savestatepath"), &[".ml?"])].concat()
    }

    fn snes9x(&self) -> Vec<String> {
        let ini = read_ini(&self.exe_dir.join("snes9x.conf"));
        let dir = |name: &str| {
            let chosen = setting(&ini, name).map(|v| v.split(" #").next().unwrap_or(v).trim().trim_matches('"')).filter(|v| !v.is_empty());
            resolve(&self.exe_dir, chosen.unwrap_or("Saves"))
        };
        [self.named(&dir("dir:sram"), &[".srm", ".rtc"]), self.named(&dir("dir:savestates"), &[".00?"])].concat()
    }

    fn desmume(&self) -> Vec<String> {
        let ini = read_ini(&self.exe_dir.join("desmume.ini"));
        let dir = |name: &str, default: &str| resolve(&self.exe_dir, value(&ini, "pathsettings", name).filter(|v| !v.is_empty()).unwrap_or(default));
        [self.named(&dir("battery", "Battery"), &[".dsv"]), self.named(&dir("states", "States"), &[".ds?"])].concat()
    }

    fn vbam(&self) -> Vec<String> {
        let config = [self.exe_dir.join("vbam.ini"), self.local_app_data.join("visualboyadvance-m").join("vbam.ini")].into_iter().find(|p| p.is_file());
        let ini = config.as_deref().map(read_ini).unwrap_or_default();
        let dir = value(&ini, "general", "batterydir").filter(|v| !v.is_empty() && !v.contains("%s")).map_or_else(|| self.rom_dir.clone(), |v| resolve(&self.exe_dir, v));
        self.named(&dir, &[".sav"])
    }

    fn mesen(&self) -> Vec<String> {
        let portable = self.exe_dir.join("settings.json");
        let home = if portable.is_file() { self.exe_dir.clone() } else { self.documents.join("Mesen2") };
        let settings: serde_json::Value = read_text(&home.join("settings.json"), 4 << 20).and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        let dir = |flag: &str, name: &str, default: &str| {
            let preferences = &settings["Preferences"];
            let chosen = preferences[flag].as_bool().unwrap_or(false).then(|| preferences[name].as_str()).flatten().filter(|v| !v.is_empty());
            chosen.map_or_else(|| home.join(default), PathBuf::from)
        };
        let saves = dir("OverrideSaveDataFolder", "SaveDataFolder", "Saves");
        let states = dir("OverrideSaveStateFolder", "SaveStateFolder", "SaveStates");
        [self.named(&saves, &[".*"]), self.named(&states, &["_?.mss", "_??.mss"])].concat()
    }

    fn project64(&self) -> Option<(Vec<String>, bool)> {
        let name = disc::n64(&self.rom)?;
        let dir = self.exe_dir.join("Save");
        let start = format!("{}-", name.to_lowercase());
        let own = subdirs(&dir).iter().filter_map(|d| d.file_name()?.to_str()).filter(|n| n.to_lowercase().strip_prefix(&start).is_some_and(|rest| rest.len() == 32)).count();
        let mut out = vec![under(&dir, &format!("{}-{}", literal(&name), "?".repeat(32)))];
        out.extend(PROJECT64_FILES.iter().map(|e| under(&dir, &format!("{}.{e}", literal(&name)))));
        Some((out, own > 1))
    }

    fn dolphin(&self) -> Option<(Vec<String>, bool)> {
        let id = disc::nintendo(&self.rom)?;
        let homes = if self.exe_dir.join("portable.txt").is_file() || self.info.emulator_key == "primehack" {
            vec![self.exe_dir.join("User")]
        } else {
            vec![self.app_data.join("Dolphin Emulator"), self.documents.join("Dolphin Emulator"), self.exe_dir.join("User")]
        };
        let mut out = Vec::new();
        let mut shared = false;
        for home in homes {
            let ini = read_ini(&home.join("Config").join("Dolphin.ini"));
            if self.info.system == "wii" {
                let nand = value(&ini, "general", "nandrootpath").filter(|v| !v.is_empty()).map_or_else(|| home.join("Wii"), PathBuf::from);
                out.extend(wii(&id).iter().map(|w| under(&nand, w)));
                continue;
            }
            out.push(under(&home, &gamecube(&id)));
            for (slot, letter) in [("slota", 'A'), ("slotb", 'B')] {
                if value(&ini, "core", slot) == Some("1") {
                    out.push(under(&home, &format!("GC/MemoryCard{letter}.*.raw")));
                    shared = true;
                }
            }
        }
        Some((out, shared))
    }

    fn pcsx2(&self) -> Vec<String> {
        let mut out = Vec::new();
        for home in [self.exe_dir.clone(), self.documents.join("PCSX2")] {
            let ini = read_ini(&home.join("inis").join("PCSX2.ini"));
            let cards = resolve(&home, value(&ini, "folders", "memorycards").filter(|v| !v.is_empty()).unwrap_or("memcards"));
            for (slot, default) in [("slot1_filename", "Mcd001.ps2"), ("slot2_filename", "Mcd002.ps2")] {
                let card = value(&ini, "memorycards", slot).filter(|v| !v.is_empty()).unwrap_or(default);
                out.push(under(&cards, &literal(card)));
            }
        }
        out
    }

    fn duckstation(&self) -> (Vec<String>, bool) {
        let mut out = Vec::new();
        let mut shared = false;
        for home in [self.exe_dir.clone(), self.documents.join("DuckStation"), self.local_app_data.join("DuckStation")] {
            let config = home.join("settings.ini");
            if !config.is_file() {
                continue;
            }
            let ini = read_ini(&config);
            let cards = resolve(&home, value(&ini, "memorycards", "directory").filter(|v| !v.is_empty()).unwrap_or("memcards"));
            for (slot, default) in [(1, "PerGameTitle"), (2, "None")] {
                match value(&ini, "memorycards", &format!("card{slot}type")).unwrap_or(default) {
                    "None" | "NonPersistent" | "PerGame" => {}
                    "Shared" => {
                        let fallback = format!("shared_card_{slot}.mcd");
                        let card = resolve(&cards, value(&ini, "memorycards", &format!("card{slot}path")).filter(|v| !v.is_empty()).unwrap_or(&fallback));
                        out.push(path_var(&card));
                        shared = true;
                    }
                    _ => out.extend(self.titled_cards(&cards, slot)),
                }
            }
        }
        (out, shared)
    }

    fn titled_cards(&self, cards: &Path, slot: u8) -> Vec<String> {
        let ending = format!("_{slot}.mcd");
        let mut names = vec![self.stem.clone(), clean_title(&self.stem), self.title.to_string()];
        let wanted: Vec<String> = names.iter().map(|n| key(n)).filter(|k| usable(k)).collect();
        let files = fs::read_dir(cards).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok());
        names.extend(files.filter_map(|f| f.strip_suffix(&ending).map(str::to_string)).filter(|n| wanted.contains(&key(n))));
        names.sort();
        names.dedup();
        names.iter().map(|n| under(cards, &format!("{}{ending}", literal(n)))).collect()
    }

    fn ppsspp(&self) -> Option<Vec<String>> {
        let id = disc::psp(&self.rom)?;
        let installed = self.exe_dir.join("installed.txt");
        let stick = if installed.is_file() {
            let chosen = read_text(&installed, 4096).unwrap_or_default();
            let chosen = chosen.trim_start_matches('\u{feff}').lines().next().unwrap_or_default().trim().to_string();
            if chosen.is_empty() { self.documents.join("PPSSPP") } else { PathBuf::from(chosen) }
        } else {
            self.exe_dir.join("memstick")
        };
        Some(vec![under(&stick, &format!("PSP/SAVEDATA/{id}*"))])
    }

    fn rpcs3(&self) -> Option<Vec<String>> {
        let id = self.sony_id()?;
        let vfs = [self.exe_dir.join("config").join("vfs.yml"), self.exe_dir.join("vfs.yml")].into_iter().find_map(|p| read_text(&p, 1 << 20));
        let drive = vfs
            .as_deref()
            .and_then(|t| t.lines().find_map(|l| l.trim().strip_prefix("/dev_hdd0/:")))
            .map(|v| v.trim().trim_matches(['"', '\'']))
            .filter(|v| !v.is_empty())
            .map_or_else(|| self.exe_dir.join("dev_hdd0"), |v| v.strip_prefix("$(EmulatorDir)").map_or_else(|| PathBuf::from(v), |rest| self.exe_dir.join(rest)));
        Some(vec![under(&drive, &format!("home/*/savedata/{id}*"))])
    }

    fn sony_id(&self) -> Option<String> {
        self.title_id.filter(|id| id.len() == 9 && id.bytes().all(|b| b.is_ascii_alphanumeric())).map(str::to_uppercase)
    }

    fn shadps4(&self) -> Option<Vec<String>> {
        let id = self.sony_id()?;
        let homes = [self.exe_dir.join("user"), self.app_data.join("shadPS4")];
        Some(homes.iter().flat_map(|h| [under(h, &format!("home/*/savedata/{id}")), under(h, &format!("savedata/*/{id}"))]).collect())
    }

    fn vita3k(&self) -> Option<Vec<String>> {
        let id = self.sony_id()?;
        let default = self.app_data.join("Vita3K").join("Vita3K");
        let chosen = [self.exe_dir.join("config.yml"), default.join("config.yml")].into_iter().find_map(|p| {
            let text = read_text(&p, 1 << 20)?;
            let path = text.lines().find_map(|l| l.strip_prefix("pref-path:"))?.trim().trim_matches(['"', '\'']).to_string();
            (!path.is_empty()).then(|| PathBuf::from(path))
        });
        let portable = self.exe_dir.join("portable");
        let root = if portable.is_dir() { portable.join("fs") } else { chosen.unwrap_or(default) };
        Some(vec![under(&root, &format!("ux0/user/*/savedata/{id}"))])
    }

    fn cemu(&self) -> Option<Vec<String>> {
        let id = self.switch_id()?.to_lowercase();
        let (high, low) = id.split_at(8);
        let homes = [self.exe_dir.join("portable"), self.exe_dir.clone(), self.app_data.join("Cemu")];
        let mut out: Vec<String> = homes
            .iter()
            .map(|home| {
                let xml = read_text(&home.join("settings.xml"), 1 << 20).unwrap_or_default();
                let chosen = xml.split_once("<mlc_path>").and_then(|(_, rest)| rest.split_once("</mlc_path>")).map(|(v, _)| unescape(v.trim())).filter(|v| !v.is_empty());
                let mlc = chosen.map_or_else(|| home.join("mlc01"), PathBuf::from);
                under(&mlc, &format!("usr/save/{high}/{low}"))
            })
            .collect();
        out.dedup();
        Some(out)
    }

    fn ryujinx(&self) -> Option<Vec<String>> {
        let id = u64::from_str_radix(self.switch_id()?, 16).ok()?;
        let portable = self.exe_dir.join("portable");
        let home = if portable.is_dir() { portable } else { self.app_data.join("Ryujinx") };
        let found: Vec<String> = subdirs(&home.join("bis").join("user").join("save")).iter().filter(|d| belongs(d, id)).map(|d| path_var(d)).collect();
        Some(if found.is_empty() { vec![under(&home, &format!("bis/user/save/{id:016x}"))] } else { found })
    }

    fn yuzu(&self, name: &str) -> Option<Vec<String>> {
        let id = self.switch_id()?.to_uppercase();
        let (home, ini) = self.qt_home(name);
        let nand = value(&ini, "data%20storage", "nand_directory").filter(|v| !v.is_empty()).map_or_else(|| home.join("nand"), PathBuf::from);
        Some(vec![under(&nand, &format!("user/save/0000000000000000/*/{id}"))])
    }

    fn citra(&self, name: &str) -> Option<Vec<String>> {
        let id = disc::n3ds(&self.rom)?;
        let (home, ini) = self.qt_home(name);
        let card = value(&ini, "data%20storage", "sdmc_directory").filter(|v| !v.is_empty()).map_or_else(|| home.join("sdmc"), PathBuf::from);
        Some(vec![under(&card, &format!("Nintendo 3DS/*/*/title/{:08x}/{:08x}/data", id >> 32, id & 0xffff_ffff))])
    }

    fn qt_home(&self, name: &str) -> (PathBuf, Ini) {
        let portable = self.exe_dir.join("user");
        let home = if portable.is_dir() { portable } else { self.app_data.join(name) };
        let ini = read_ini(&home.join("config").join("qt-config.ini"));
        (home, ini)
    }
}

fn unescaped(text: &str) -> String {
    text.replace("\\\\", "\\")
}

fn gamecube(id: &str) -> String {
    format!("GC/*/Card ?/{}-{}-*.gci", &id[4..6], &id[..4])
}

fn wii(id: &str) -> Vec<String> {
    let hex: String = id.bytes().take(4).map(|b| format!("{b:02x}")).collect();
    ["00010000", "00010004"].iter().map(|kind| format!("title/{kind}/{hex}/data")).collect()
}

fn belongs(dir: &Path, id: u64) -> bool {
    let mut data = [0; EXTRA_DATA];
    ["ExtraData0", "ExtraData1"].iter().any(|name| {
        fs::File::open(dir.join(name)).and_then(|mut f| f.read_exact(&mut data)).is_ok() && data[..8] == id.to_le_bytes() && PLAYER_SAVES.contains(&data[EXTRA_DATA - 1])
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::Platform;
    use std::io::Write;

    struct Pc {
        root: PathBuf,
        env: Env,
    }

    impl Pc {
        fn new(name: &str) -> Pc {
            let root = std::env::temp_dir().join(format!("ludex-emu-saves-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&root);
            fs::create_dir_all(root.join("emu")).unwrap();
            let env = Env { app_data: Some(root.join("Roaming")), local_app_data: Some(root.join("Local")), documents: Some(root.join("Documents")), ..Env::default() };
            Pc { root, env }
        }

        fn put(&self, path: &str, data: impl AsRef<[u8]>) -> PathBuf {
            let path = path.split('/').fold(self.root.clone(), |p, part| p.join(part));
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, data).unwrap();
            path
        }

        fn game(&self, key: &'static str, system: &'static str, id: &str, rom: &str) -> Game {
            let rom = rom.split('/').fold(self.root.join("roms"), |p, part| p.join(part));
            let stem = rom.file_stem().unwrap().to_str().unwrap().to_string();
            let launch = Launch::Exec { path: self.root.join("emu").join("emu.exe"), args: vec![rom.to_str().unwrap().to_string()] };
            let mut game = Game::new(Platform::Emulation, &format!("{system}-{id}"), &clean_title(&stem), launch);
            game.install_dir = Some(rom.parent().unwrap().to_str().unwrap().to_string());
            game.emulation = Some(EmuInfo { system, system_name: "", emulator: "", emulator_key: key, stem });
            game
        }

        fn found(&self, game: &Game) -> (Vec<String>, bool) {
            let Some(found) = find(game, &self.env) else { return (vec!["inconnu".into()], false) };
            let mut files: Vec<String> = found
                .patterns
                .iter()
                .flat_map(|p| glob::glob(p).unwrap().flatten())
                .map(|p| p.strip_prefix(&self.root).unwrap().to_string_lossy().replace('\\', "/"))
                .collect();
            files.sort();
            files.dedup();
            (files, found.shared)
        }
    }

    impl Drop for Pc {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    fn own(files: &[&str]) -> (Vec<String>, bool) {
        (files.iter().map(|f| f.to_string()).collect(), false)
    }

    fn shared(files: &[&str]) -> (Vec<String>, bool) {
        (files.iter().map(|f| f.to_string()).collect(), true)
    }

    #[test]
    fn retroarch_follows_its_folders() {
        let pc = Pc::new("retroarch");
        for file in ["emu/saves/mGBA/Zelda [!].srm", "emu/saves/Zelda [!].srm", "emu/saves/mGBA/Zelda 2.srm", "emu/states/mGBA/Zelda [!].state1", "roms/gba/Zelda [!].srm"] {
            pc.put(file, "x");
        }
        let game = pc.game("retroarch", "gba", "zelda", "gba/Zelda [!].gba");
        let all = ["emu/saves/Zelda [!].srm", "emu/saves/mGBA/Zelda [!].srm", "emu/states/mGBA/Zelda [!].state1", "roms/gba/Zelda [!].srm"];
        assert_eq!(pc.found(&game), own(&all));

        pc.put("emu/retroarch.cfg", "savefile_directory = \":\\saves\"\nsort_savefiles_enable = \"false\"\nsavestates_in_content_dir = \"true\"\n");
        assert_eq!(pc.found(&game), own(&["emu/saves/Zelda [!].srm"]));

        pc.put("emu/retroarch.cfg", "savefiles_in_content_dir = \"true\"\nsort_savefiles_enable = \"false\"\nsort_savestates_enable = \"true\"\n");
        assert_eq!(pc.found(&game), own(&["emu/states/mGBA/Zelda [!].state1", "roms/gba/Zelda [!].srm"]));

        pc.put("emu/retroarch.cfg", "sort_savefiles_by_content_enable = \"true\"\n");
        pc.put("emu/saves/gba/mGBA/Zelda [!].sav", "x");
        assert!(pc.found(&game).0.contains(&"emu/saves/gba/mGBA/Zelda [!].sav".to_string()));

        assert_eq!(pc.found(&pc.game("retroarch", "ps2", "x", "x.iso")), own(&["inconnu"]));
    }

    #[test]
    fn cartridge_emulators() {
        let pc = Pc::new("cartridges");
        for file in [
            "roms/Pokemon.sav",
            "roms/Pokemon.ss1",
            "roms/Pokemon.ml2",
            "roms/Pokemon 2.sav",
            "emu/Saves/Pokemon.srm",
            "emu/Saves/Pokemon.003",
            "Documents/Mesen2/Saves/Pokemon.sav",
            "Documents/Mesen2/SaveStates/Pokemon_4.mss",
        ] {
            pc.put(file, "x");
        }
        assert_eq!(pc.found(&pc.game("mgba", "gba", "p", "Pokemon.gba")), own(&["roms/Pokemon.sav", "roms/Pokemon.ss1"]));
        assert_eq!(pc.found(&pc.game("melonds", "nds", "p", "Pokemon.nds")), own(&["roms/Pokemon.ml2", "roms/Pokemon.sav"]));
        assert_eq!(pc.found(&pc.game("snes9x", "snes", "p", "Pokemon.sfc")), own(&["emu/Saves/Pokemon.003", "emu/Saves/Pokemon.srm"]));
        assert_eq!(pc.found(&pc.game("mesen", "nes", "p", "Pokemon.nes")), own(&["Documents/Mesen2/SaveStates/Pokemon_4.mss", "Documents/Mesen2/Saves/Pokemon.sav"]));

        let other = pc.put("ailleurs/Pokemon.sav", "x");
        let folder = other.parent().unwrap().to_str().unwrap().to_string();
        pc.put("Roaming/mGBA/config.ini", format!("[ports.qt]\nsavegamePath={folder}\n"));
        pc.put("emu/melonDS.toml", format!("[Instance0]\nSaveFilePath = \"{}\"\n", folder.replace('\\', "\\\\")));
        pc.put("emu/snes9x.conf", "[Settings\\Win\\Files]\nDir:SRAM = .\\SRAM  # dossier\n");
        pc.put("emu/SRAM/Pokemon.srm", "x");
        pc.put("emu/settings.json", format!(r#"{{"Preferences":{{"OverrideSaveDataFolder":true,"SaveDataFolder":{}}}}}"#, serde_json::to_string(&folder).unwrap()));
        assert_eq!(pc.found(&pc.game("mgba", "gba", "p", "Pokemon.gba")), own(&["ailleurs/Pokemon.sav", "roms/Pokemon.ss1"]));
        assert_eq!(pc.found(&pc.game("melonds", "nds", "p", "Pokemon.nds")), own(&["ailleurs/Pokemon.sav", "roms/Pokemon.ml2"]));
        assert_eq!(pc.found(&pc.game("snes9x", "snes", "p", "Pokemon.sfc")), own(&["emu/SRAM/Pokemon.srm", "emu/Saves/Pokemon.003"]));
        assert_eq!(pc.found(&pc.game("mesen", "nes", "p", "Pokemon.nes")), own(&["ailleurs/Pokemon.sav"]));
    }

    #[test]
    fn project64_uses_the_name_inside_the_rom() {
        let pc = Pc::new("project64");
        let mut rom = vec![0u8; 0x40];
        rom[..4].copy_from_slice(&[0x80, 0x37, 0x12, 0x40]);
        rom[0x20..0x34].copy_from_slice(b"ZELDA: MAJORA       ");
        rom.as_chunks_mut::<2>().0.iter_mut().for_each(|pair| pair.reverse());
        pc.put("roms/Zelda.v64", rom);
        let game = pc.game("project64", "n64", "z", "Zelda.v64");
        let first = "emu/Save/ZELDA; MAJORA-0123456789ABCDEF0123456789ABCDEF";
        let second = "emu/Save/ZELDA; MAJORA-FFFF456789ABCDEF0123456789ABCDEF";
        pc.put(&format!("{first}/z.sra"), "x");
        assert_eq!(pc.found(&game), own(&[first]));
        pc.put(&format!("{second}/z.sra"), "x");
        assert_eq!(pc.found(&game), shared(&[first, second]));
    }

    #[test]
    fn dolphin_reads_the_disc_number() {
        let pc = Pc::new("dolphin");
        for (file, at) in [("Zelda.iso", 0), ("Zelda.rvz", 0x58), ("Zelda.wbfs", 0x200), ("Zelda.ciso", 0x8000)] {
            let mut rom = vec![0u8; at + 8];
            rom[at..at + 6].copy_from_slice(b"GZLP01");
            match at {
                0x58 => rom[..4].copy_from_slice(b"RVZ\x01"),
                0x200 => rom[..4].copy_from_slice(b"WBFS"),
                0x8000 => rom[..4].copy_from_slice(b"CISO"),
                _ => {}
            }
            pc.put(&format!("roms/{file}"), rom);
        }
        let save = "Roaming/Dolphin Emulator/GC/EUR/Card A/01-GZLP-gczelda.gci";
        pc.put(save, "x");
        pc.put("Roaming/Dolphin Emulator/GC/EUR/Card A/01-GMSP-super_mario.gci", "x");
        for file in ["Zelda.iso", "Zelda.rvz", "Zelda.wbfs", "Zelda.ciso"] {
            assert_eq!(pc.found(&pc.game("dolphin", "gc", "z", file)), own(&[save]), "{file}");
        }
        pc.put("Roaming/Dolphin Emulator/Wii/title/00010000/475a4c50/data/save.bin", "x");
        assert_eq!(pc.found(&pc.game("dolphin", "wii", "z", "Zelda.wbfs")), own(&["Roaming/Dolphin Emulator/Wii/title/00010000/475a4c50/data"]));

        pc.put("Roaming/Dolphin Emulator/Config/Dolphin.ini", "[Core]\nSlotA = 1\n");
        let raw = "Roaming/Dolphin Emulator/GC/MemoryCardA.EUR.raw";
        pc.put(raw, "x");
        assert_eq!(pc.found(&pc.game("dolphin", "gc", "z", "Zelda.iso")), shared(&[save, raw]));

        pc.put("roms/Zelda.gcz", [0x01, 0xc0, 0x0b, 0xb1, 0, 0, 0, 0, 0, 0]);
        assert_eq!(pc.found(&pc.game("dolphin", "gc", "z", "Zelda.gcz")), own(&["inconnu"]));
    }

    #[test]
    fn playstation_memory_cards() {
        let pc = Pc::new("cards");
        pc.put("Documents/PCSX2/memcards/Mcd001.ps2", "x");
        pc.put("Documents/PCSX2/memcards/Autre.ps2", "x");
        let ps2 = pc.game("pcsx2", "ps2", "o", "Okami.iso");
        assert_eq!(pc.found(&ps2), shared(&["Documents/PCSX2/memcards/Mcd001.ps2"]));
        pc.put("Documents/PCSX2/inis/PCSX2.ini", "[MemoryCards]\nSlot1_Filename = Autre.ps2\n");
        assert_eq!(pc.found(&ps2), shared(&["Documents/PCSX2/memcards/Autre.ps2"]));

        pc.put("Documents/DuckStation/settings.ini", "[Main]\n");
        pc.put("Documents/DuckStation/memcards/Final Fantasy VII (France) (Disc 1)_1.mcd", "x");
        pc.put("Documents/DuckStation/memcards/Final Fantasy VIII (France)_1.mcd", "x");
        pc.put("Documents/DuckStation/memcards/shared_card_1.mcd", "x");
        let ps1 = pc.game("duckstation", "ps1", "f", "Final Fantasy VII (Europe).chd");
        assert_eq!(pc.found(&ps1), own(&["Documents/DuckStation/memcards/Final Fantasy VII (France) (Disc 1)_1.mcd"]));
        pc.put("Documents/DuckStation/settings.ini", "[MemoryCards]\nCard1Type = Shared\n");
        assert_eq!(pc.found(&ps1), shared(&["Documents/DuckStation/memcards/shared_card_1.mcd"]));
    }

    #[test]
    fn psp_discs_plain_and_compressed() {
        let pc = Pc::new("psp");
        let mut iso = vec![0u8; 0x8800];
        iso[0x8373..0x8373 + 10].copy_from_slice(b"ULES-01234");
        pc.put("roms/Jeu.iso", &iso);

        let mut packed = flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::default());
        packed.write_all(&iso[0x8000..0x8800]).unwrap();
        let packed = packed.finish().unwrap();
        let mut cso = b"CISO".to_vec();
        cso.extend([24u8, 0, 0, 0]);
        cso.extend(0x8800u64.to_le_bytes());
        cso.extend(0x800u32.to_le_bytes());
        cso.extend([1, 0, 0, 0]);
        cso.extend([0; 16 * 4]);
        let at = 24 + 18 * 4;
        cso.extend((at as u32).to_le_bytes());
        cso.extend((at as u32 + packed.len() as u32).to_le_bytes());
        cso.extend(packed);
        pc.put("roms/Petit.cso", cso);

        pc.put("emu/memstick/PSP/SAVEDATA/ULES01234DATA00/SAVE.BIN", "x");
        pc.put("emu/memstick/PSP/SAVEDATA/ULES09999/SAVE.BIN", "x");
        for rom in ["Jeu.iso", "Petit.cso"] {
            assert_eq!(pc.found(&pc.game("ppsspp", "psp", "j", rom)), own(&["emu/memstick/PSP/SAVEDATA/ULES01234DATA00"]), "{rom}");
        }
        pc.put("emu/installed.txt", "");
        pc.put("Documents/PPSSPP/PSP/SAVEDATA/ULES01234/SAVE.BIN", "x");
        assert_eq!(pc.found(&pc.game("ppsspp", "psp", "j", "Jeu.iso")), own(&["Documents/PPSSPP/PSP/SAVEDATA/ULES01234"]));
    }

    #[test]
    fn recent_consoles_by_title_number() {
        let pc = Pc::new("titles");
        let id: u64 = 0x0100_f430_08c4_4000;
        let extra = |id: u64, kind: u8| {
            let mut data = vec![0u8; 0x200];
            data[..8].copy_from_slice(&id.to_le_bytes());
            data[0x20] = kind;
            data
        };
        pc.put("Roaming/Ryujinx/bis/user/save/0000000000000001/ExtraData0", extra(id, 1));
        pc.put("Roaming/Ryujinx/bis/user/save/0000000000000002/ExtraData0", extra(id, 5));
        pc.put("Roaming/Ryujinx/bis/user/save/0000000000000003/ExtraData0", extra(id + 1, 1));
        let game = |key| pc.game(key, "switch", "0100f43008c44000", "Pokemon.nsp");
        assert_eq!(pc.found(&game("ryujinx")), own(&["Roaming/Ryujinx/bis/user/save/0000000000000001"]));

        let eden = "Roaming/eden/nand/user/save/0000000000000000/0123456789ABCDEF0123456789ABCDEF/0100F43008C44000";
        pc.put(&format!("{eden}/main"), "x");
        assert_eq!(pc.found(&game("eden")), own(&[eden]));
        assert_eq!(pc.found(&pc.game("eden", "switch", "pokemon", "Pokemon.nsp")), own(&["inconnu"]));

        pc.put("emu/dev_hdd0/home/00000001/savedata/BLES01234-AUTO/PARAM.SFO", "x");
        assert_eq!(pc.found(&pc.game("rpcs3", "ps3", "bles01234", "EBOOT.BIN")), own(&["emu/dev_hdd0/home/00000001/savedata/BLES01234-AUTO"]));

        pc.put("Roaming/Cemu/mlc01/usr/save/00050000/101c9400/user/80000001/save.bin", "x");
        assert_eq!(pc.found(&pc.game("cemu", "wiiu", "00050000101c9400", "u-king.rpx")), own(&["Roaming/Cemu/mlc01/usr/save/00050000/101c9400"]));

        let mut rom = vec![0u8; 0x200];
        rom[0x100..0x104].copy_from_slice(b"NCSD");
        rom[0x108..0x110].copy_from_slice(&0x0004_0000_0005_5d00u64.to_le_bytes());
        pc.put("roms/Pokemon X.3ds", rom);
        let save = "Roaming/Azahar/sdmc/Nintendo 3DS/00000000000000000000000000000000/00000000000000000000000000000000/title/00040000/00055d00/data";
        pc.put(&format!("{save}/00000001/main"), "x");
        assert_eq!(pc.found(&pc.game("azahar", "n3ds", "x", "Pokemon X.3ds")), own(&[save]));
    }

    #[test]
    fn more_emulators() {
        let pc = Pc::new("more");
        let md5 = "0123456789abcdef0123456789abcdef";
        let mednafen = format!("emu/sav/Pokemon.{md5}.sav");
        for file in [
            "emu/Battery/Pokemon.dsv",
            "emu/States/Pokemon.ds1",
            "emu/sav/Pokemon.sav",
            "emu/fcs/Pokemon.fc0",
            "roms/Pokemon.sav",
            mednafen.as_str(),
            "Roaming/shadPS4/home/1000/savedata/CUSA00900/SPRJ0005/save.dat",
            "emu/user/savedata/1/CUSA00900/save.dat",
            "Roaming/Vita3K/Vita3K/ux0/user/00/savedata/PCSB00074/save.dat",
        ] {
            pc.put(file, "x");
        }
        assert_eq!(pc.found(&pc.game("desmume", "nds", "p", "Pokemon.nds")), own(&["emu/Battery/Pokemon.dsv", "emu/States/Pokemon.ds1"]));
        assert_eq!(pc.found(&pc.game("fceux", "nes", "p", "Pokemon.nes")), own(&["emu/fcs/Pokemon.fc0", "emu/sav/Pokemon.sav"]));
        assert_eq!(pc.found(&pc.game("sameboy", "gb", "p", "Pokemon.gb")), own(&["roms/Pokemon.sav"]));
        assert_eq!(pc.found(&pc.game("vbam", "gba", "p", "Pokemon.gba")), own(&["roms/Pokemon.sav"]));
        assert_eq!(pc.found(&pc.game("mednafen", "gb", "p", "Pokemon.gb")), own(&[&mednafen]));
        assert_eq!(pc.found(&pc.game("shadps4", "ps4", "cusa00900", "eboot.bin")), own(&["Roaming/shadPS4/home/1000/savedata/CUSA00900", "emu/user/savedata/1/CUSA00900"]));
        assert_eq!(pc.found(&pc.game("vita3k", "psvita", "pcsb00074", "eboot.bin")), own(&["Roaming/Vita3K/Vita3K/ux0/user/00/savedata/PCSB00074"]));
        assert_eq!(pc.found(&pc.game("primehack", "gc", "p", "Pokemon.iso")), own(&["inconnu"]));
    }

    #[test]
    fn unknown_places_stay_unknown() {
        let pc = Pc::new("unknown");
        assert_eq!(pc.found(&pc.game("xemu", "xbox", "h", "Halo.iso")), own(&["inconnu"]));
        assert_eq!(pc.found(&pc.game("ppsspp", "psp", "h", "absent.iso")), own(&["inconnu"]));
        let mut pc_game = pc.game("mgba", "gba", "h", "Halo.gba");
        pc_game.emulation = None;
        assert!(find(&pc_game, &pc.env).is_none());
    }

    #[cfg(windows)]
    #[test]
    fn copies_and_restores_an_emulator_save() {
        use crate::saves::{Reason, Scope, Stamp, backup, restore};
        let pc = Pc::new("restore");
        let save = pc.put("roms/Pokemon.sav", "avant");
        let other = pc.put("roms/Autre.sav", "intact");
        let game = pc.game("mgba", "gba", "p", "Pokemon.gba");
        let scope = Scope::of_emulator(&find(&game, &pc.env).unwrap(), &game, &pc.env);
        let root = pc.root.join("copies");
        let stamp = |second: u64| Stamp { unix: second, label: format!("2026-12-22_10-00-{second:02}") };
        let copy = backup(&root, &game.id, &game.title, &scope.locate(Some(&root)), Reason::Auto, &stamp(1)).unwrap().copy;
        assert_eq!(copy.files, 1);
        fs::write(&save, "après la partie").unwrap();
        let restored = restore(&root, &game.id, &game.title, &copy.id, &scope, &stamp(2)).unwrap();
        assert_eq!(restored.restored, 1);
        assert!(restored.safety.is_some());
        assert_eq!(fs::read_to_string(&save).unwrap(), "avant");
        assert_eq!(fs::read_to_string(&other).unwrap(), "intact");
    }
}
