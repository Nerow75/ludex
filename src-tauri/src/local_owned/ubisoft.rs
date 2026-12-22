use super::wire::{self, Value};
use super::{modified, vdat, Listing, Owned, Reading};
use serde_yaml_ng::Value as Yaml;
use std::collections::HashSet;
use std::path::{Path, PathBuf};

const MAX_CACHE: u64 = 128 * 1024 * 1024;
const OWNERSHIP_HEADER: usize = 0x108;
const OWNERSHIP_LEN_AT: usize = 0x104;

pub struct Roots {
    pub caches: Vec<PathBuf>,
    pub keys: PathBuf,
    pub installed: bool,
}

pub fn roots() -> Roots {
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_default().join("Ubisoft Game Launcher");
    let mut caches = vec![local.join("cache")];
    #[cfg(windows)]
    let installed = {
        use crate::library::reg;
        let launcher = reg::hklm(r"SOFTWARE\WOW6432Node\Ubisoft\Launcher");
        if let Some(dir) = launcher.as_ref().and_then(|k| reg::string(k, "InstallDir")) {
            caches.push(Path::new(&dir).join("cache"));
        }
        launcher.is_some()
    };
    #[cfg(not(windows))]
    let installed = false;
    caches.retain(|c| c.is_absolute());
    Roots { caches, keys: local.join("store"), installed }
}

fn newest(files: impl Iterator<Item = PathBuf>) -> Option<PathBuf> {
    files.filter(|f| f.is_file()).max_by_key(|f| modified(f))
}

fn configurations(roots: &Roots) -> Option<PathBuf> {
    newest(roots.caches.iter().flat_map(|c| ["configurations", "configurations.vdat"].map(|n| c.join("configuration").join(n))))
}

fn ownership(roots: &Roots) -> Option<PathBuf> {
    newest(
        roots
            .caches
            .iter()
            .filter_map(|c| std::fs::read_dir(c.join("ownership")).ok())
            .flat_map(|entries| entries.flatten().map(|e| e.path()))
            .filter(|p| p.extension().is_none_or(|e| e.eq_ignore_ascii_case("vdat"))),
    )
}

fn load(file: &Path, keys: &Path, unprotect: fn(&[u8]) -> Option<Vec<u8>>) -> Option<Vec<u8>> {
    if std::fs::metadata(file).ok()?.len() > MAX_CACHE {
        return None;
    }
    let raw = std::fs::read(file).ok()?;
    if vdat::is_sealed(&raw) { vdat::open(&raw, keys, unprotect) } else { Some(raw) }
}

fn owned_ids(data: &[u8]) -> Option<HashSet<u64>> {
    let body = data
        .get(OWNERSHIP_LEN_AT..OWNERSHIP_HEADER)
        .and_then(|b| b.try_into().ok())
        .map(|b| u32::from_le_bytes(b) as usize)
        .and_then(|len| data.get(OWNERSHIP_HEADER..OWNERSHIP_HEADER.checked_add(len)?))
        .unwrap_or(data);
    let ids: HashSet<u64> = wire::fields(body)?
        .into_iter()
        .filter_map(|(n, v)| match v {
            Value::Bytes(b) if n == 1 => wire::int(&wire::fields(b)?, 1),
            _ => None,
        })
        .collect();
    (!ids.is_empty()).then_some(ids)
}

fn text<'a>(node: &'a Yaml, key: &str) -> Option<&'a str> {
    node.get(key)?.as_str().map(str::trim).filter(|t| !t.is_empty())
}

fn yes(node: &Yaml, key: &str) -> bool {
    match node.get(key) {
        Some(Yaml::Bool(b)) => *b,
        Some(Yaml::String(s)) => s.eq_ignore_ascii_case("yes") || s.eq_ignore_ascii_case("true"),
        _ => false,
    }
}

fn translated<'a>(doc: &'a Yaml, lang: &str, key: &str) -> Option<&'a str> {
    let tables = doc.get("localizations")?.as_mapping()?;
    let table = |name: &str| tables.iter().find(|(k, _)| k.as_str().is_some_and(|k| k.eq_ignore_ascii_case(name))).map(|(_, v)| v);
    [lang, "default"].into_iter().find_map(|name| text(table(name)?, key))
}

fn is_placeholder(name: &str) -> bool {
    let rest = name.trim_start_matches(['l', 'L']);
    (rest.len() < name.len() && !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit())) || ["NAME", "GAMENAME"].contains(&name)
}

fn title(doc: &Yaml, root: &Yaml, lang: &str) -> Option<String> {
    let name = text(root, "name")?;
    let shown = translated(doc, lang, name)
        .or_else(|| (!is_placeholder(name)).then_some(name))
        .or_else(|| text(root.get("installer")?, "game_identifier"))?;
    crate::library::manual::clean_text(shown, 120)
}

enum Entry {
    Game(String),
    Elsewhere,
}

fn entry(yaml: &str, lang: &str) -> Option<Entry> {
    if !yaml.contains("start_game") {
        return None;
    }
    let doc: Yaml = serde_yaml_ng::from_str(yaml).ok()?;
    let root = doc.get("root")?;
    if !root.get("start_game")?.is_mapping() || yes(root, "is_ulc") {
        return None;
    }
    if root.get("third_party_platform").and_then(|t| text(t, "name")).is_some() {
        return Some(Entry::Elsewhere);
    }
    title(&doc, root, lang).map(Entry::Game)
}

fn games(data: &[u8], owned: &HashSet<u64>, lang: &str) -> Option<(Vec<Owned>, usize)> {
    let mut list = Vec::new();
    let mut elsewhere = 0;
    for (number, value) in wire::fields(data)? {
        let Value::Bytes(record) = value else { continue };
        let Some(record) = (number == 1).then(|| wire::fields(record)).flatten() else { continue };
        let Some(id) = wire::int(&record, 1).filter(|id| *id > 0 && owned.contains(id)) else { continue };
        let Some(yaml) = wire::bytes(&record, 3).and_then(|b| std::str::from_utf8(b).ok()) else { continue };
        match entry(yaml, lang) {
            Some(Entry::Game(title)) => {
                let install = wire::int(&record, 2).filter(|i| *i > 0 && *i != id);
                list.push(Owned { id: id.to_string(), alias: install.map(|i| i.to_string()), title });
            }
            Some(Entry::Elsewhere) => elsewhere += 1,
            None => {}
        }
    }
    Some((list, elsewhere))
}

pub fn read_in(roots: &Roots, english: bool, unprotect: fn(&[u8]) -> Option<Vec<u8>>) -> Reading {
    if !roots.installed && !roots.caches.iter().any(|c| c.is_dir()) {
        return Reading::Absent;
    }
    let (Some(config), Some(ownership)) = (configurations(roots), ownership(roots)) else { return Reading::NoList };
    let lang = if english { "en-US" } else { "fr-FR" };
    let read = || {
        let owned = owned_ids(&load(&ownership, &roots.keys, unprotect)?)?;
        games(&load(&config, &roots.keys, unprotect)?, &owned, lang)
    };
    match read() {
        Some((games, elsewhere)) => Reading::List(Listing { games, elsewhere, updated: modified(&ownership).max(modified(&config)) }),
        None => Reading::Unreadable,
    }
}

pub fn read() -> Reading {
    read_in(&roots(), crate::i18n::english(), crate::gog_online::vault::unprotect_foreign)
}

pub fn install_uri(id: &str) -> Option<String> {
    let id: u32 = id.parse().ok().filter(|id| *id > 0)?;
    Some(format!("uplay://install/{id}"))
}

#[cfg(test)]
mod tests {
    use super::super::vdat::tests::{seal, KEY, KEY_ID};
    use super::super::wire::write;
    use super::*;

    fn record(id: u64, install: u64, yaml: &str) -> Vec<u8> {
        write::bytes(1, &[write::int(1, id), write::int(2, install), write::bytes(3, yaml.as_bytes())].concat())
    }

    fn configuration() -> Vec<u8> {
        [
            record(1843, 0, "version: 2.0\r\nroot:\r\n  name: l1\r\n  start_game:\r\n    online:\r\n      executables: []\r\nlocalizations:\r\n  default:\r\n    l1: Anno 1800\r\n  fr-FR:\r\n    l1: Anno 1800 (FR)\r\n"),
            record(856, 857, "root:\n  name: Far Cry® 4\n  start_game:\n    offline: {}\n"),
            record(720, 720, "root:\n  name: Watch_Dogs\n  start_game:\n    steam: {}\n  third_party_platform:\n    name: Steam\n"),
            record(900, 900, "root:\n  name: Season Pass\n  is_ulc: yes\n  start_game:\n    online: {}\n"),
            record(901, 901, "root:\n  name: Pack de skins\n"),
            record(11957, 11957, "root:\n  name: XDefiant\n  start_game:\n    online: {}\n"),
            record(77, 77, "root: [start_game"),
            record(78, 78, ""),
            record(79, 79, "root:\n  name: l1\n  start_game:\n    online: {}\n"),
        ]
        .concat()
    }

    fn ownership_file(ids: &[u64]) -> Vec<u8> {
        let body: Vec<u8> = ids.iter().flat_map(|id| write::bytes(1, &[write::int(1, *id), write::int(2, 1), write::bytes(4, b"ABCD-SECRET-KEY")].concat())).collect();
        let mut file = vec![0u8; OWNERSHIP_LEN_AT];
        file.extend((body.len() as u32).to_le_bytes());
        file.extend(body);
        file
    }

    const OWNED: &[u64] = &[1843, 856, 720, 900, 901, 77, 78, 79];

    fn setup(name: &str) -> (PathBuf, Roots) {
        let dir = std::env::temp_dir().join(format!("ludex-ubi-owned-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("cache/configuration")).unwrap();
        std::fs::create_dir_all(dir.join("cache/ownership")).unwrap();
        std::fs::create_dir_all(dir.join("store")).unwrap();
        let roots = Roots { caches: vec![dir.join("cache"), dir.join("absent")], keys: dir.join("store"), installed: true };
        (dir, roots)
    }

    fn none(_: &[u8]) -> Option<Vec<u8>> {
        None
    }

    fn same(key: &[u8]) -> Option<Vec<u8>> {
        Some(key.to_vec())
    }

    fn titles(reading: Reading) -> (Vec<String>, usize) {
        let Reading::List(list) = reading else { panic!("liste attendue") };
        (list.games.into_iter().map(|g| g.title).collect(), list.elsewhere)
    }

    #[test]
    fn keeps_owned_ubisoft_games_only() {
        let (dir, roots) = setup("clair");
        std::fs::write(dir.join("cache/configuration/configurations"), configuration()).unwrap();
        std::fs::write(dir.join("cache/ownership/8f0c2a1e-0000-4000-8000-000000000000"), ownership_file(OWNED)).unwrap();
        assert_eq!(titles(read_in(&roots, true, none)), (vec!["Anno 1800".to_string(), "Far Cry® 4".to_string()], 1));
        assert_eq!(titles(read_in(&roots, false, none)).0[0], "Anno 1800 (FR)");
        let Reading::List(list) = read_in(&roots, true, none) else { panic!() };
        assert_eq!(list.games[1].alias.as_deref(), Some("857"));
        assert_eq!(list.games[0].alias, None);
        assert!(list.updated.is_some());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn reads_the_sealed_cache_of_recent_clients() {
        let (dir, roots) = setup("scelle");
        std::fs::write(dir.join("cache/configuration/configurations.vdat"), seal(&configuration(), KEY_ID)).unwrap();
        std::fs::write(dir.join("cache/ownership/compte.vdat"), seal(&ownership_file(OWNED), KEY_ID)).unwrap();
        assert!(matches!(read_in(&roots, true, same), Reading::Unreadable));
        std::fs::write(dir.join(format!("store/{KEY_ID}.bin")), KEY).unwrap();
        assert_eq!(titles(read_in(&roots, true, same)).0.len(), 2);
        assert!(matches!(read_in(&roots, true, none), Reading::Unreadable));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn says_when_there_is_nothing_to_read() {
        let (dir, mut roots) = setup("vide");
        assert!(matches!(read_in(&roots, true, none), Reading::NoList));
        std::fs::write(dir.join("cache/configuration/configurations"), configuration()).unwrap();
        assert!(matches!(read_in(&roots, true, none), Reading::NoList));
        std::fs::write(dir.join("cache/ownership/compte"), b"autre format").unwrap();
        assert!(matches!(read_in(&roots, true, none), Reading::Unreadable));
        roots.caches = vec![dir.join("absent")];
        assert!(matches!(read_in(&roots, true, none), Reading::NoList));
        roots.installed = false;
        assert!(matches!(read_in(&roots, true, none), Reading::Absent));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn cut_files_never_panic() {
        let (config, owned) = (configuration(), ownership_file(OWNED));
        let ids: HashSet<u64> = OWNED.iter().copied().collect();
        for end in 0..config.len() {
            let _ = games(&config[..end], &ids, "fr-FR");
        }
        for end in 0..owned.len() {
            let _ = owned_ids(&owned[..end]);
        }
    }

    #[test]
    fn install_address_takes_numbers_only() {
        assert_eq!(install_uri("1843").as_deref(), Some("uplay://install/1843"));
        for id in ["0", "", "1/0", "-1", "x", "99999999999"] {
            assert!(install_uri(id).is_none(), "{id}");
        }
    }
}
