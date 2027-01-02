//! Sauvegarde de Sekiro (`S0000.sl2`) : dix parties dans un même fichier. Chaque objet ramassé, offert ou
//! acheté lève un drapeau numéroté, et la place de chaque drapeau dans une partie est fixe.

use super::{Details, Party, Progress};

const SLOTS: usize = 10;
const FIRST: usize = 0x310;
const SLOT: usize = 0x10_0000;
/// Une somme de contrôle de 16 octets précède chaque partie.
const STRIDE: usize = SLOT + 0x10;
/// Dix octets : 1 pour une place occupée.
const USED: usize = 0xA0_0484;
const STEAM_ID: usize = 0x3_3E54;
const SECONDS: usize = 0x3_3F80;
/// Moitié haute de l'identifiant Steam de tout compte de joueur.
const PLAYER: u32 = 0x0110_0001;

struct Sekiro(Vec<u8>);

fn number(slot: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(slot.get(at..at.checked_add(4)?)?.try_into().ok()?))
}

/// Mille drapeaux par bloc. Chaque carte du jeu a dix blocs de suite, puis dix autres pour les objets
/// (`5…`) et dix pour les boutiques (`7…`).
fn block(thousands: usize) -> Option<usize> {
    let (kind, map, nth) = (thousands / 10_000, thousands % 10_000 / 10, thousands % 10);
    if kind == 0 {
        return match thousands {
            6 => Some(0x334),
            9 => Some(0x4B4),
            _ => None,
        };
    }
    let group = match map {
        0 if kind == 5 => 1,
        100 => 2,
        110 => 3,
        111 => 4,
        112 => 5,
        130 => 8,
        150 => 9,
        170 => 11,
        200 => 13,
        250 => 14,
        _ => return None,
    };
    let shift = match kind {
        1 => 0,
        5 => 66,
        7 => 132,
        _ => return None,
    };
    Some(0x34 + (group + shift) * 0x500 + nth * 0x80)
}

impl Progress for Sekiro {
    /// `51120040`, ou `51120040&51120050` quand le point de la carte réunit plusieurs objets.
    fn has(&self, key: &str) -> bool {
        key.split('&').all(|flag| {
            let word = flag.parse::<usize>().ok().and_then(|n| Some((n % 1000, number(&self.0, block(n / 1000)? + n % 1000 / 32 * 4)?)));
            word.is_some_and(|(n, word)| word & 0x8000_0000 >> (n % 32) != 0)
        })
    }

    fn details(&self) -> Details {
        Details { minutes: number(&self.0, SECONDS).map(|s| u64::from(s) / 60), ..Details::default() }
    }
}

pub fn read(raw: &[u8]) -> Option<Party> {
    if raw.get(..4)? != b"BND4" {
        return None;
    }
    let used = raw.get(USED..USED + SLOTS)?;
    let slot = |n: usize| raw.get(FIRST + n * STRIDE..FIRST + n * STRIDE + SLOT).filter(|slot| number(slot, STEAM_ID + 4) == Some(PLAYER));
    let mut party: Party = Vec::new();
    for (n, place) in (0..SLOTS).zip(0..).filter(|(n, _)| used.get(*n) == Some(&1)) {
        party.push((place, Box::new(Sekiro(slot(n)?.to_vec()))));
    }
    Some(party)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(flags: &[(usize, u32)]) -> Vec<u8> {
        let mut raw = vec![0; USED + 0x1000];
        raw[..4].copy_from_slice(b"BND4");
        raw[USED + 2] = 1;
        let slot = &mut raw[FIRST + 2 * STRIDE..][..SLOT];
        for (at, word) in flags.iter().chain(&[(STEAM_ID + 4, PLAYER), (SECONDS, 7_260)]) {
            slot[*at..*at + 4].copy_from_slice(&word.to_le_bytes());
        }
        raw
    }

    #[test]
    fn les_drapeaux_sont_lus_a_leur_place() {
        // 51120040 : carte 11120, groupe 5 + 66, neuvième bit du deuxième mot. 6788 : vingt et unième bit du mot 24.
        let raw = file(&[(0x34 + 71 * 0x500 + 4, 0x0080_0000), (0x334 + 24 * 4, 0x0000_0800), (0x34 + 68 * 0x500 + 0x80, 0x8000_0000)]);
        let party = read(&raw).unwrap();
        let [(2, save)] = party.as_slice() else { panic!() };
        for yes in ["51120040", "6788", "51120040&6788", "51001000"] {
            assert!(save.has(yes), "{yes}");
        }
        for no in ["51120041", "51110040", "11120040", "51120040&6789", "6787", "1500", "99999999999999999999", "", "&"] {
            assert!(!save.has(no), "{no}");
        }
        assert_eq!(save.details().minutes, Some(121));
    }

    #[test]
    fn un_fichier_inconnu_ou_coupe_est_refuse() {
        let mut raw = file(&[]);
        for cut in [0, 3, FIRST, USED, USED + 5] {
            assert!(read(&raw[..cut]).is_none(), "{cut}");
        }
        raw[FIRST + 2 * STRIDE + STEAM_ID + 4] = 9;
        assert!(read(&raw).is_none());
        raw[0] = 0;
        assert!(read(&raw).is_none());
    }
}
