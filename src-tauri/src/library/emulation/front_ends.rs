use super::emulators::{read_text, subdirs, unescape, xml_blocks};
use super::roms::xml_value;
use super::systems::{self, System};
use std::collections::HashSet;
use std::path::{Path, PathBuf};

const MAX_FOLDERS: usize = 200;

pub struct FrontRoot {
    pub dir: PathBuf,
    pub system: Option<&'static System>,
    pub name: &'static str,
}

#[derive(Default)]
pub struct FrontEnds {
    pub emulators: Vec<PathBuf>,
    pub roots: Vec<FrontRoot>,
}

impl FrontEnds {
    fn root(&mut self, dir: PathBuf, system: Option<&'static System>, name: &'static str) {
        let key = super::path_key(&dir);
        if dir.is_absolute() && dir.is_dir() && !self.roots.iter().any(|r| super::path_key(&r.dir) == key) {
            self.roots.push(FrontRoot { dir, system, name });
        }
    }

    fn retrobat(&mut self, dir: &Path) {
        self.emulators.extend(subdirs(&dir.join("emulators")));
        self.root(dir.join("roms"), None, "RetroBat");
    }

    fn es_de(&mut self, settings: &Path, home: &Path, base: Option<&Path>) {
        let Some(text) = read_text(&settings.join("es_settings.xml"), 1 << 20) else { return };
        let chosen = rom_directory(&text).map(PathBuf::from).filter(|d| d.is_absolute());
        self.root(chosen.unwrap_or_else(|| home.join("ROMs")), None, "ES-DE");
        if let Some(base) = base {
            self.emulators.extend(subdirs(&base.join("Emulators")));
        }
    }

    fn emudeck(&mut self, dir: &Path) {
        self.emulators.extend(subdirs(&dir.join("Emulators")));
        let settings = read_text(&dir.join("settings.ps1"), 1 << 20).unwrap_or_default();
        if let Some(roms) = powershell_path(&settings, "romsPath") {
            self.root(roms, None, "EmuDeck");
        }
    }

    fn launchbox(&mut self, dir: &Path) {
        let data = dir.join("Data");
        for path in xml_texts(&read_text(&data.join("Emulators.xml"), 16 << 20).unwrap_or_default(), "ApplicationPath") {
            self.emulators.extend(resolve(dir, &path).parent().map(Path::to_path_buf));
        }
        let platforms = read_text(&data.join("Platforms.xml"), 16 << 20).unwrap_or_default();
        for block in xml_blocks(&platforms, "Platform") {
            let get = |key: &str| xml_value(block, key).filter(|v| !v.is_empty());
            let system = get("ScrapeAs").as_deref().and_then(systems::by_folder).or_else(|| get("Name").as_deref().and_then(systems::by_folder));
            if let (Some(system), Some(folder)) = (system, get("Folder")) {
                self.root(resolve(dir, &folder), Some(system), "LaunchBox");
            }
        }
        let mut lists: Vec<PathBuf> = std::fs::read_dir(data.join("Platforms")).map(|it| it.flatten().map(|e| e.path()).collect()).unwrap_or_default();
        lists.sort();
        for list in lists.into_iter().take(MAX_FOLDERS) {
            let system = list.file_stem().and_then(|s| s.to_str()).and_then(systems::by_folder);
            let Some(system) = system.filter(|s| !matches!(s.id, "dos" | "scummvm")) else { continue };
            let mut seen = HashSet::new();
            for path in xml_texts(&read_text(&list, 64 << 20).unwrap_or_default(), "ApplicationPath") {
                if let Some(parent) = resolve(dir, &path).parent()
                    && seen.len() < MAX_FOLDERS
                    && seen.insert(super::path_key(parent))
                {
                    self.root(parent.to_path_buf(), Some(system), "LaunchBox");
                }
            }
        }
    }
}

pub fn find(candidates: &[PathBuf]) -> FrontEnds {
    let mut found = FrontEnds::default();
    let home = dirs::home_dir();
    let mut dirs: Vec<PathBuf> = candidates.to_vec();
    if let Some(home) = &home {
        dirs.extend(["LaunchBox", "RetroBat", "ES-DE"].map(|n| home.join(n)));
    }
    let mut seen = HashSet::new();
    for dir in dirs.iter().filter(|d| seen.insert(super::path_key(d))) {
        read_dir(&mut found, dir);
    }
    if let Some(home) = &home {
        found.es_de(&home.join("ES-DE").join("settings"), home, None);
    }
    if let Some(appdata) = dirs::config_dir() {
        found.emudeck(&appdata.join("EmuDeck"));
    }
    found
}

fn read_dir(found: &mut FrontEnds, dir: &Path) {
    if dir.join("LaunchBox.exe").is_file() {
        found.launchbox(dir);
    }
    if dir.join("retrobat.exe").is_file() {
        found.retrobat(dir);
    }
    if dir.join("ES-DE.exe").is_file() {
        found.emulators.extend(subdirs(&dir.join("Emulators")));
        found.es_de(&dir.join("ES-DE").join("settings"), dir, Some(dir));
    }
}

fn resolve(base: &Path, path: &str) -> PathBuf {
    let mut out = PathBuf::new();
    for part in base.join(path.trim()).components() {
        match part {
            std::path::Component::ParentDir => {
                out.pop();
            }
            std::path::Component::CurDir => {}
            part => out.push(part),
        }
    }
    out
}

fn xml_texts(xml: &str, element: &str) -> Vec<String> {
    xml_blocks(xml, element).into_iter().map(|v| unescape(v.trim())).filter(|v| !v.is_empty()).collect()
}

fn rom_directory(xml: &str) -> Option<String> {
    let line = xml.lines().find(|l| l.contains("name=\"ROMDirectory\""))?;
    let value = line.split_once("value=\"")?.1.split_once('"')?.0;
    Some(unescape(value)).filter(|v| !v.is_empty())
}

fn powershell_path(text: &str, name: &str) -> Option<PathBuf> {
    let value = text.lines().rev().find_map(|l| l.trim().strip_prefix('$')?.strip_prefix(name)?.trim_start().strip_prefix('='))?;
    let path = PathBuf::from(value.trim().trim_matches(['"', '\'']));
    path.is_absolute().then_some(path)
}
