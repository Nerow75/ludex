//! Sauvegarde d'ANIMAL WELL (`AnimalWell.sav`) : trois parties de taille fixe dans un même fichier,
//! où chaque chose trouvée est un bit à une place connue.

use super::{Details, Party, Progress};

const VERSION: [u8; 4] = [9, 0, 0, 0];
const SLOTS: usize = 3;
const FIRST: usize = 0x18;
const SLOT: usize = 0x27010;
/// Durée en images, pauses comprises : c'est celle que le jeu affiche, à 60 images par seconde.
const FRAMES: usize = 0x1C0;
const FLAMES: usize = 0x21E;
/// Flamme ramassée, puis posée. Avant, sa vitre se fend.
const TAKEN: u8 = 4;

/// Chaque groupe de bits : son nom dans `map_saves/813230.json`, sa place et sa taille en octets.
const GROUPS: [(&str, usize, usize); 8] = [
    ("chest", 0x120, 16),
    ("egg", 0x188, 8),
    ("bunny", 0x198, 4),
    ("squirrel", 0x19C, 2),
    ("gear", 0x1DC, 2),
    ("item", 0x1DE, 1),
    ("candle", 0x1E0, 2),
    ("quest", 0x1EC, 4),
];

struct Slot(Vec<u8>);

impl Progress for Slot {
    /// `egg/12`, ou `flame/2`.
    fn has(&self, key: &str) -> bool {
        let Some((group, n)) = key.split_once('/') else { return false };
        let Ok(n) = n.parse::<usize>() else { return false };
        if group == "flame" {
            return n < 4 && self.0.get(FLAMES + n).is_some_and(|state| *state >= TAKEN);
        }
        let Some((_, at, size)) = GROUPS.iter().find(|(name, ..)| *name == group) else { return false };
        n / 8 < *size && self.0.get(at + n / 8).is_some_and(|byte| byte & 1 << (n % 8) != 0)
    }

    fn details(&self) -> Details {
        let frames = self.0.get(FRAMES..FRAMES + 4).and_then(|b| b.try_into().ok()).map(u32::from_le_bytes);
        Details { minutes: frames.map(|f| u64::from(f) / 3600), ..Details::default() }
    }
}

pub fn read(raw: &[u8]) -> Option<Party> {
    if raw.get(..4)? != VERSION || raw.len() < FIRST + SLOTS * SLOT {
        return None;
    }
    let slots = raw.get(FIRST..)?.as_chunks::<SLOT>().0.iter().take(SLOTS).zip(0..);
    // Une partie commencée porte la date de sa dernière sauvegarde.
    let used = slots.filter(|(slot, _)| slot.iter().take(7).any(|b| *b != 0));
    Some(used.map(|(slot, n)| (n, Box::new(Slot(slot.to_vec())) as Box<dyn Progress>)).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(version: u8) -> Vec<u8> {
        let mut raw = vec![0; 479_360];
        raw[0] = version;
        let slot = FIRST + SLOT;
        raw[slot..slot + 2].copy_from_slice(&2026_u16.to_le_bytes());
        raw[slot + 0x188 + 1] = 0b1;
        raw[slot + 0x1DC] = 0b100;
        raw[slot + FLAMES..slot + FLAMES + 4].copy_from_slice(&[3, 4, 5, 0]);
        raw[slot + FRAMES..slot + FRAMES + 4].copy_from_slice(&(90 * 3600_u32).to_le_bytes());
        raw
    }

    #[test]
    fn lit_la_partie_commencee_et_saute_les_vides() {
        let party = read(&file(9)).unwrap();
        assert_eq!(party.iter().map(|(n, _)| *n).collect::<Vec<_>>(), [1]);
        let save = &party[0].1;
        for yes in ["egg/8", "gear/2", "flame/1", "flame/2"] {
            assert!(save.has(yes), "{yes}");
        }
        for no in ["egg/0", "egg/64", "egg/99999999999", "gear/3", "flame/0", "flame/3", "flame/4", "item/8", "egg", "inconnu/1", ""] {
            assert!(!save.has(no), "{no}");
        }
        assert_eq!(save.details().minutes, Some(90));
    }

    #[test]
    fn refuse_une_autre_version_ou_un_fichier_coupe() {
        assert!(read(&file(10)).is_none());
        assert!(read(&file(9)[..400_000]).is_none());
        assert!(read(b"").is_none());
    }
}
