//! Sauvegardes de Palworld : le fichier du joueur dans le monde (GVAS compressé, zlib puis Oodle Kraken
//! depuis 2025) garde les statues, notes, points de voyage et pals alpha déjà vus.

use super::unreal::{header, inside, property, Bytes};
use super::{kraken, Details, Progress};
use std::collections::HashSet;
use std::io::Read;

const PLAYER: &str = "/Script/Pal.PalWorldPlayerSaveGame";
const WORLD: &str = "/Script/Pal.PalWorldBaseInfoSaveGame";
const MAX_PLAIN: usize = 64 << 20;
const RECORDS: [(&str, &str); 4] =
    [("RelicObtainForInstanceFlag", "relic"), ("NoteObtainForInstanceFlag", "note"), ("FastTravelPointUnlockFlag", "travel"), ("NormalBossDefeatFlag", "boss")];

struct Palworld(HashSet<String>);

impl Progress for Palworld {
    fn has(&self, key: &str) -> bool {
        self.0.contains(key)
    }

    fn details(&self) -> Details {
        Details::default()
    }
}

fn inflate(data: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    flate2::read::ZlibDecoder::new(data).take(MAX_PLAIN as u64 + 1).read_to_end(&mut out).ok()?;
    (out.len() <= MAX_PLAIN).then_some(out)
}

/// Taille ouverte, taille compressée, puis la sorte de compression.
fn unpack(raw: &[u8]) -> Option<Vec<u8>> {
    if raw.starts_with(b"GVAS") {
        return Some(raw.to_vec());
    }
    let raw = if raw.get(8..11)? == b"CNK" { raw.get(12..)? } else { raw };
    let size = u32::from_le_bytes(raw.get(..4)?.try_into().ok()?) as usize;
    let data = raw.get(12..)?;
    match raw.get(8..12)? {
        b"PlZ1" => inflate(data),
        b"PlZ2" => inflate(&inflate(data)?),
        b"PlM1" if size <= MAX_PLAIN => kraken::unpack(data, size),
        _ => None,
    }
}

/// Un nom, puis oui ou non.
fn flags(data: &[u8], word: &str, found: &mut HashSet<String>) -> Option<()> {
    let mut b = Bytes(data);
    b.take(4)?;
    for _ in 0..b.i32()? {
        let name = b.text()?;
        if b.take(1)? != [0] {
            found.insert(format!("{word}/{name}"));
        }
    }
    Some(())
}

/// Les statues ajoutées plus tard : une liste de sortes, chacune avec ses propres réponses.
fn by_type(data: &[u8], found: &mut HashSet<String>) -> Option<()> {
    let mut b = Bytes(data);
    let count = b.i32()?;
    let (_, all) = property(&mut b)?;
    let mut all = Bytes(all);
    for _ in 0..count {
        let before = all.0.len();
        while let Some((name, data)) = property(&mut all) {
            if name == "Flags" {
                flags(data, "relic", found)?;
            }
        }
        // Un nombre faux ne fait pas tourner la boucle dans le vide.
        if all.0.is_empty() || all.0.len() == before {
            break;
        }
    }
    Some(())
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    let raw = unpack(raw)?;
    let (class, b) = header(&raw)?;
    if class != PLAYER {
        return None;
    }
    let mut found = HashSet::new();
    if let Some(record) = inside(inside(b.0, "SaveData")?, "RecordData") {
        for (name, word) in RECORDS {
            if let Some(data) = inside(record, name) {
                flags(data, word, &mut found)?;
            }
        }
        if let Some(data) = inside(record, "RelicObtainForInstanceFlagByType") {
            // Forme jamais vue dans une vraie sauvegarde : un échec ne retire pas le reste.
            let _ = by_type(data, &mut found);
        }
    }
    Some(Box::new(Palworld(found)))
}

/// Nom du monde, dans `LevelMeta.sav`.
pub fn world(raw: &[u8]) -> Option<String> {
    let raw = unpack(raw)?;
    let (class, b) = header(&raw)?;
    if class != WORLD {
        return None;
    }
    let name = Bytes(inside(inside(b.0, "SaveData")?, "WorldName")?).text()?;
    Some(name.trim().chars().take(60).collect::<String>()).filter(|n| !n.is_empty())
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::map_saves::unreal::tests::{group, put, start, text};
    use std::io::Write;

    fn answers(names: &[(&str, bool)]) -> Vec<u8> {
        let mut out = vec![0; 4];
        out.extend((names.len() as i32).to_le_bytes());
        for (name, yes) in names {
            text(&mut out, name);
            out.push(u8::from(*yes));
        }
        out
    }

    fn zip(data: &[u8]) -> Vec<u8> {
        let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::fast());
        z.write_all(data).unwrap();
        z.finish().unwrap()
    }

    /// `twice` : les mondes sont compressés deux fois.
    fn pack(data: &[u8], twice: bool) -> Vec<u8> {
        let body = if twice { zip(&zip(data)) } else { zip(data) };
        let mut out = [(data.len() as u32).to_le_bytes(), (body.len() as u32).to_le_bytes()].concat();
        out.extend(if twice { b"PlZ2" } else { b"PlZ1" });
        out.extend(body);
        out
    }

    fn file(class: &str, data: &[u8], twice: bool) -> Vec<u8> {
        let mut out = start(class);
        put(&mut out, "SaveData", "StructProperty", &["PalWorldPlayerSaveData"], data);
        text(&mut out, "None");
        pack(&out, twice)
    }

    fn plain() -> Vec<u8> {
        let of: &[&str] = &["NameProperty", "BoolProperty"];
        let one = group(&[("Flags", "MapProperty", of, answers(&[("RELIC_B", true)]))]);
        let two = group(&[("Flags", "MapProperty", of, answers(&[("RELIC_C", true), ("RELIC_D", false)]))]);
        let mut typed = 2i32.to_le_bytes().to_vec();
        put(&mut typed, "RelicObtainForInstanceFlagByType", "StructProperty", &["PalRelicFlags"], &[one, two].concat());
        let record = group(&[
            ("RelicObtainForInstanceFlag", "MapProperty", of, answers(&[("RELIC_A", true), ("RELIC_Z", false)])),
            ("NoteObtainForInstanceFlag", "MapProperty", of, answers(&[("Day5", true)])),
            ("NormalBossDefeatFlag", "MapProperty", of, answers(&[("1_10_plain_F_Boss", true)])),
            ("RelicObtainForInstanceFlagByType", "ArrayProperty", &["StructProperty"], typed),
        ]);
        group(&[("RecordData", "StructProperty", &["PalLoggedinPlayerSaveDataRecordData"], record)])
    }

    pub fn player() -> Vec<u8> {
        file(PLAYER, &plain(), false)
    }

    pub fn level_meta(name: &str) -> Vec<u8> {
        let mut data = Vec::new();
        text(&mut data, name);
        file(WORLD, &group(&[("WorldName", "StrProperty", &[], data)]), true)
    }

    #[test]
    fn statues_notes_et_pals_alpha() {
        let save = read(&player()).unwrap();
        for yes in ["relic/RELIC_A", "relic/RELIC_B", "relic/RELIC_C", "note/Day5", "boss/1_10_plain_F_Boss"] {
            assert!(save.has(yes), "{yes}");
        }
        for no in ["relic/RELIC_Z", "relic/RELIC_D", "travel/Day5", "note/RELIC_A"] {
            assert!(!save.has(no), "{no}");
        }
        assert_eq!(world(&level_meta("Mon île")).as_deref(), Some("Mon île"));
        assert_eq!(world(&player()), None);
        assert!(read(&level_meta("Mon île")).is_none());
    }

    #[test]
    fn un_fichier_abime_ne_fait_pas_planter() {
        let raw = player();
        for end in 0..raw.len() {
            let _ = read(&raw[..end]);
        }
        let mut open = start(PLAYER);
        put(&mut open, "SaveData", "StructProperty", &["PalWorldPlayerSaveData"], &plain());
        for at in 0..open.len() {
            for bad in [0, 0x7f, 0xff] {
                let mut open = open.clone();
                open[at] = bad;
                let _ = read(&open);
            }
        }
        for head in [b"PlM1", b"PlZ9", b"PlZ2"] {
            let mut raw = raw.clone();
            raw[8..12].copy_from_slice(head);
            let _ = read(&raw);
        }
    }
}
