//! Sauvegardes de Just Cause 2 (Steam) : un fichier de taille fixe, une table de sections, et dans
//! chaque section des enregistrements numérotés. Les sections se reconnaissent à leur forme.

use super::{Details, Progress};
use std::collections::HashSet;

const SIZE: usize = 891_904;
const TABLE: usize = 0x200;
const STREAM: usize = 0x39A00;
const MAX_SECTIONS: usize = 200;

struct JustCause {
    /// `item/`, `on/` ou `off/` puis la sorte et le numéro de l'objet.
    found: HashSet<String>,
    minutes: Option<u64>,
    percent: Option<u32>,
}

impl Progress for JustCause {
    fn has(&self, key: &str) -> bool {
        self.found.contains(key)
    }

    fn details(&self) -> Details {
        Details { name: None, minutes: self.minutes, percent: self.percent }
    }
}

fn u32_at(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(data.get(at..at.checked_add(4)?)?.try_into().ok()?))
}

fn number(data: &[u8]) -> Option<usize> {
    (data.len() == 4).then(|| u32_at(data, 0))?.map(|n| n as usize)
}

/// Sorte puis numéro, comme les écrit la liste des objets du jeu.
fn object(id: &[u8]) -> Option<String> {
    Some(format!("{:08x}{:08x}", u32_at(id, 0)?, u32_at(id, 4)?))
}

/// Numéro et contenu de chaque enregistrement.
fn records(mut data: &[u8]) -> Option<Vec<(u16, &[u8])>> {
    let mut out = Vec::new();
    while !data.is_empty() {
        let index = u16::from_le_bytes(data.get(..2)?.try_into().ok()?);
        let (record, rest) = data.get(6..)?.split_at_checked(u32_at(data, 2)? as usize)?;
        out.push((index, record));
        data = rest;
    }
    Some(out)
}

/// Les pièces ramassées : leur nombre, puis chacune.
fn items(all: &[(u16, &[u8])], found: &mut HashSet<String>) -> bool {
    let Some(((_, count), rest)) = all.split_first() else { return false };
    let listed = number(count) == Some(rest.len()) && rest.iter().all(|(_, r)| r.len() == 8);
    if listed {
        found.extend(rest.iter().filter_map(|(_, r)| Some(format!("item/{}", object(r)?))));
    }
    listed
}

fn record<'a>(all: &[(u16, &'a [u8])], index: usize) -> Option<&'a [u8]> {
    all.iter().find(|(i, _)| usize::from(*i) == index).map(|(_, r)| *r)
}

/// Objets du monde, chacun avec un bit. Pour certains, 1 veut dire détruit ; pour d'autres, encore là.
fn world(all: &[(u16, &[u8])], found: &mut HashSet<String>) -> Option<()> {
    let (slots, ids, bits) = (number(record(all, 0)?)?, record(all, 9)?, record(all, 10)?);
    if slots == 0 || ids.len() != slots.checked_mul(8)? || bits.len() < slots.div_ceil(8) {
        return None;
    }
    for (slot, id) in ids.as_chunks::<8>().0.iter().enumerate().filter(|(_, id)| **id != [0xff; 8]) {
        let set = bits.get(slot / 8)? >> (slot % 8) & 1 == 1;
        found.insert(format!("{}/{}", if set { "on" } else { "off" }, object(id)?));
    }
    Some(())
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    if raw.len() != SIZE {
        return None;
    }
    let (mut found, mut known) = (HashSet::new(), false);
    let count = u32_at(raw, TABLE)? as usize;
    if count > MAX_SECTIONS {
        return None;
    }
    for i in 0..count {
        let entry = TABLE + 4 + i * 16;
        let start = STREAM.checked_add(u32_at(raw, entry + 8)? as usize)?;
        let data = raw.get(start..start.checked_add(u32_at(raw, entry + 12)? as usize)?)?;
        let all = records(data)?;
        if !items(&all, &mut found) {
            known |= world(&all, &mut found).is_some();
        }
    }
    let seconds = u64::from(u32_at(raw, 0x18)?);
    let percent = u32_at(raw, 0x10).filter(|p| *p <= 100);
    known.then(|| Box::new(JustCause { found, minutes: Some(seconds / 60), percent }) as Box<dyn Progress>)
}

#[cfg(test)]
pub mod tests {
    use super::*;

    fn id(kind: u32, number: u32) -> Vec<u8> {
        [kind.to_le_bytes(), number.to_le_bytes()].concat()
    }

    fn le(n: u32) -> Vec<u8> {
        n.to_le_bytes().to_vec()
    }

    const PART: u32 = 0x938A_3A26;
    const STATUE: u32 = 0x19D3_F652;
    const SKULL: u32 = 0xFF07_CBB3;

    pub fn save() -> Vec<u8> {
        let empty = vec![0xff; 8];
        let ids = [id(STATUE, 1), empty.clone(), id(STATUE, 2), id(SKULL, 3), id(SKULL, 4), empty.clone(), empty.clone(), empty.clone(), empty].concat();
        let sections: [Vec<(u16, Vec<u8>)>; 3] = [
            vec![(0, le(2)), (1, id(PART, 0x00E5_768D)), (2, id(PART, 7))],
            vec![(0, le(9)), (1, le(4)), (9, ids), (10, vec![0b0000_1001, 0])],
            vec![(0, vec![0; 8]), (442, le(3))],
        ];
        let (mut table, mut stream) = (le(sections.len() as u32), Vec::new());
        for section in sections {
            let from = stream.len();
            for (index, data) in section {
                stream.extend(index.to_le_bytes());
                stream.extend(le(data.len() as u32));
                stream.extend(data);
            }
            table.extend([le(1), le(0), le(from as u32), le((stream.len() - from) as u32)].concat());
        }
        let mut raw = vec![0; SIZE];
        raw[0x10..0x14].copy_from_slice(&le(42));
        raw[0x18..0x1c].copy_from_slice(&le(3_660));
        raw[TABLE..TABLE + table.len()].copy_from_slice(&table);
        raw[STREAM..STREAM + stream.len()].copy_from_slice(&stream);
        raw
    }

    #[test]
    fn les_objets_pris_et_detruits() {
        let save = read(&save()).unwrap();
        for yes in ["item/938a3a2600e5768d", "on/19d3f65200000001", "off/19d3f65200000002", "on/ff07cbb300000003", "off/ff07cbb300000004"] {
            assert!(save.has(yes), "{yes}");
        }
        for no in ["item/938a3a2600000008", "on/19d3f65200000002", "off/ff07cbb300000003", "off/ffffffffffffffff"] {
            assert!(!save.has(no), "{no}");
        }
        assert_eq!(save.details(), Details { name: None, minutes: Some(61), percent: Some(42) });
    }

    #[test]
    fn un_fichier_abime_ne_fait_pas_planter() {
        let raw = save();
        assert!(read(&raw[1..]).is_none());
        assert!(read(&vec![0; SIZE]).is_none());
        for at in (TABLE..TABLE + 52).chain(STREAM..STREAM + 140) {
            for bad in [0x7f, 0xff] {
                let mut raw = raw.clone();
                raw[at] = bad;
                let _ = read(&raw);
            }
        }
    }
}
