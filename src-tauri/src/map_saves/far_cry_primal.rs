//! Sauvegarde de Far Cry Primal : un arbre du moteur Dunia. Chaque nœud a un nom (sa somme CRC32), des
//! valeurs et des enfants.

use super::unreal::Bytes;
use super::{Details, Progress};
use std::collections::HashSet;

const TREE: usize = 0x2AD;
const MAX_DEPTH: u32 = 64;
const DONE: u32 = 3;

/// CRC32 du nom, calculé à la compilation.
const fn name(text: &str) -> u32 {
    let (bytes, mut crc, mut i) = (text.as_bytes(), u32::MAX, 0);
    while i < bytes.len() {
        crc ^= bytes[i] as u32;
        let mut bit = 0;
        while bit < 8 {
            crc = if crc & 1 == 1 { crc >> 1 ^ 0xEDB8_8320 } else { crc >> 1 };
            bit += 1;
        }
        i += 1;
    }
    !crc
}

const MENU: u32 = name("CMenuSaveable");
const PERCENT: u32 = name("Progression");
const SECONDS: u32 = name("TotalGameTime");
const ITEMS: u32 = name("OpenWorldItems");
const ID: u32 = name("Id");
const COLLECTIBLE: u32 = name("Collectible");
const DISCOVERED: u32 = name("DiscoveredLocations");
const LOCATION: u32 = name("Location");
const UNLOCKED: u32 = name("WorldMapItems");
const MARKER: u32 = name("entMarkerEntity");
const MISSION: u32 = name("Mission");
const MISSION_ID: u32 = name("MissionId");
const STATE: u32 = name("State");
// Noms d'origine inconnus : objet d'une grotte et s'il est pris, grotte et si elle est visitée, lieu débloqué.
const CAVE_ITEM: u32 = 0x95FE_14B2;
const CAVE_ITEM_TAKEN: u32 = 0xC40B_B3D5;
const CAVE: u32 = 0x6303_10C4;
const CAVE_VISITED: u32 = 0x308D_9FBE;
const UNLOCKED_MARKER: u32 = 0x5F21_A306;

#[derive(Default)]
struct Primal {
    found: HashSet<String>,
    details: Details,
}

impl Progress for Primal {
    fn has(&self, key: &str) -> bool {
        self.found.contains(key)
    }

    fn details(&self) -> Details {
        self.details.clone()
    }
}

enum Count {
    Here(usize),
    /// Renvoi vers une donnée déjà écrite.
    Back(usize),
}

struct Tree<'a> {
    raw: &'a [u8],
    at: usize,
    save: Primal,
}

type Values<'a> = Vec<(u32, &'a [u8])>;

fn value<'a>(values: &Values<'a>, name: u32) -> Option<&'a [u8]> {
    values.iter().find(|(n, _)| *n == name).map(|(_, v)| *v)
}

fn word(values: &Values, name: u32) -> Option<u32> {
    value(values, name)?.get(..4)?.try_into().ok().map(u32::from_le_bytes)
}

fn long(values: &Values, name: u32) -> Option<u64> {
    value(values, name)?.try_into().ok().map(u64::from_le_bytes)
}

fn yes(values: &Values, name: u32) -> bool {
    value(values, name).is_some_and(|v| v.first() == Some(&1))
}

impl<'a> Tree<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let mut rest = Bytes(self.raw.get(self.at..)?);
        let taken = rest.take(n)?;
        self.at += n;
        Some(taken)
    }

    fn word(&mut self) -> Option<u32> {
        self.take(4)?.try_into().ok().map(u32::from_le_bytes)
    }

    fn count(&mut self) -> Option<Count> {
        let after = self.at + 1;
        Some(match self.take(1)?[0] {
            0xFF => Count::Here(self.word()? as usize),
            0xFE => Count::Back(after.checked_sub(self.word()? as usize)?),
            n => Count::Here(usize::from(n)),
        })
    }

    fn node(&mut self, parent: u32, depth: u32) -> Option<()> {
        if depth > MAX_DEPTH {
            return None;
        }
        let Count::Here(children) = self.count()? else { return Some(()) };
        let name = self.word()?;
        let Count::Here(count) = self.count()? else { return None };
        let mut values = Values::new();
        for _ in 0..count {
            let name = self.word()?;
            let data = match self.count()? {
                Count::Here(size) => self.take(size)?,
                Count::Back(to) => self.raw.get(to..)?.get(..usize::from(*self.raw.get(to.checked_sub(1)?)?))?,
            };
            values.push((name, data));
        }
        self.keep(name, parent, &values);
        for _ in 0..children {
            self.node(name, depth + 1)?;
        }
        Some(())
    }

    fn keep(&mut self, name: u32, parent: u32, values: &Values) {
        let (word_, id) = match name {
            MENU => {
                let number = |name| word(values, name).map(f32::from_bits).filter(|n| (0.0..1e9).contains(n));
                self.save.details.percent = number(PERCENT).map(|p| p.min(100.0) as u32);
                self.save.details.minutes = number(SECONDS).map(|s| s as u64 / 60);
                return;
            }
            ITEMS => ("item", long(values, ID)),
            COLLECTIBLE if yes(values, CAVE_ITEM_TAKEN) => ("item", long(values, CAVE_ITEM)),
            CAVE if yes(values, CAVE_VISITED) => ("seen", long(values, MARKER)),
            UNLOCKED => ("open", long(values, UNLOCKED_MARKER)),
            MISSION if word(values, STATE) == Some(DONE) => ("mission", word(values, MISSION_ID).map(u64::from)),
            _ if parent == DISCOVERED => ("seen", long(values, LOCATION)),
            _ => return,
        };
        if let Some(id) = id {
            self.save.found.insert(format!("{word_}/{id}"));
        }
    }
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    // Le nom de la carte, dans l'en-tête : tous les jeux Ubisoft nomment leurs fichiers pareil.
    raw.get(..0x300.min(raw.len()))?.windows(11).any(|w| w == b"primal_main").then_some(())?;
    let mut tree = Tree { raw, at: TREE, save: Primal::default() };
    tree.node(0, 0)?;
    Some(Box::new(tree.save))
}

#[cfg(test)]
pub mod tests {
    use super::*;

    fn node(name: u32, values: &[(u32, &[u8])], children: &[Vec<u8>]) -> Vec<u8> {
        let mut out = vec![children.len() as u8];
        out.extend(name.to_le_bytes());
        out.push(values.len() as u8);
        for (name, data) in values {
            out.extend(name.to_le_bytes());
            out.push(data.len() as u8);
            out.extend(*data);
        }
        out.extend(children.concat());
        out
    }

    pub fn save(item: u64) -> Vec<u8> {
        let id = |n: u64| n.to_le_bytes();
        let mission = |n: u32, state: u32| node(MISSION, &[(MISSION_ID, &n.to_le_bytes()), (STATE, &state.to_le_bytes())], &[]);
        let children = [
            node(MENU, &[(PERCENT, &41.7f32.to_le_bytes()), (SECONDS, &7260f32.to_le_bytes())], &[]),
            node(ITEMS, &[(ID, &id(item))], &[]),
            node(COLLECTIBLE, &[(CAVE_ITEM, &id(11)), (CAVE_ITEM_TAKEN, &[1])], &[]),
            node(COLLECTIBLE, &[(CAVE_ITEM, &id(12)), (CAVE_ITEM_TAKEN, &[0])], &[]),
            node(CAVE, &[(MARKER, &id(13)), (CAVE_VISITED, &[1])], &[]),
            node(DISCOVERED, &[], &[node(5, &[(LOCATION, &id(14))], &[])]),
            node(name("RevealedLocations"), &[], &[node(5, &[(LOCATION, &id(15))], &[])]),
            node(UNLOCKED, &[(UNLOCKED_MARKER, &id(16))], &[]),
            mission(17, 3),
            mission(18, 1),
        ];
        let mut out = vec![0; TREE];
        out[0x230..0x23B].copy_from_slice(b"primal_main");
        out.extend(node(1, &[], &children));
        out
    }

    #[test]
    fn objets_lieux_et_missions() {
        assert_eq!(name("123456789"), 0xCBF4_3926, "valeur de contrôle du CRC32");
        let save = read(&save(10)).unwrap();
        for yes in ["item/10", "item/11", "seen/13", "seen/14", "open/16", "mission/17"] {
            assert!(save.has(yes), "{yes}");
        }
        for no in ["item/12", "seen/15", "open/14", "mission/18", "item/13"] {
            assert!(!save.has(no), "{no}");
        }
        assert_eq!(save.details(), Details { name: None, minutes: Some(121), percent: Some(41) });
    }

    /// Une valeur déjà écrite n'est pas répétée : le fichier renvoie à la première.
    #[test]
    fn une_valeur_repetee_est_retrouvee() {
        let mut raw = save(10);
        let at = raw.windows(8).position(|w| w == 10u64.to_le_bytes()).unwrap();
        raw[TREE] += 1;
        raw.extend([0]);
        raw.extend(ITEMS.to_le_bytes());
        raw.push(2);
        raw.extend(ID.to_le_bytes());
        raw.push(0xFE);
        let back = (raw.len() - at) as u32;
        raw.extend(back.to_le_bytes());
        raw.extend(MARKER.to_le_bytes());
        raw.extend([1, 0]);
        raw[at] = 99;
        assert!(read(&raw).unwrap().has("item/99"));
    }

    #[test]
    fn un_fichier_abime_ne_fait_pas_planter() {
        let raw = save(10);
        for end in 0..raw.len() {
            assert!(read(&raw[..end]).is_none());
        }
        for at in TREE..raw.len() {
            for bad in [0, 1, 0x7f, 0xfe, 0xff] {
                let mut raw = raw.clone();
                raw[at] = bad;
                let _ = read(&raw);
            }
        }
        assert!(read(&raw[0x23C..]).is_none(), "un autre jeu Ubisoft");
    }
}
