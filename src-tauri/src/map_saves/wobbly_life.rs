//! Sauvegardes de Wobbly Life (`PlayerData_1.sav`, objets .NET rangés à la suite) : les cadeaux trouvés et les
//! maisons achetées y sont des listes d'identifiants. Seuls ceux que le joueur a y figurent : en trouver un
//! dans le fichier suffit, sans reconstruire les objets.

use super::{Details, Progress};

/// Début de tout fichier de ce genre : un en-tête, puis la version 1.0.
const START: [u8; 17] = [0, 1, 0, 0, 0, 255, 255, 255, 255, 1, 0, 0, 0, 0, 0, 0, 0];
const CLASS: &[u8] = b"SavePlayerPersistentData";
const MAX: usize = 8 << 20;

struct Wobbly(Vec<u8>);

impl Progress for Wobbly {
    /// L'identifiant du cadeau ou de la maison, comme `2eb3e298-8747-4258-a61f-0dbd2ef825b3`.
    fn has(&self, key: &str) -> bool {
        guid(key).is_some_and(|id| self.0.windows(id.len()).any(|w| w == id))
    }

    fn details(&self) -> Details {
        Details::default()
    }
}

/// Les seize octets de .NET : les trois premiers groupes sont écrits à l'envers.
fn guid(text: &str) -> Option<[u8; 16]> {
    let hex: String = text.split('-').collect();
    let mut id = u128::from_str_radix(&hex, 16).ok().filter(|_| hex.len() == 32)?.to_be_bytes();
    id[..4].reverse();
    id[4..6].reverse();
    id[6..8].reverse();
    Some(id)
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    let known = raw.len() <= MAX && raw.starts_with(&START) && raw.windows(CLASS.len()).any(|w| w == CLASS);
    known.then(|| Box::new(Wobbly(raw.to_vec())) as Box<dyn Progress>)
}

#[cfg(test)]
mod tests {
    use super::*;

    const FOUND: [u8; 16] = [0x98, 0xE2, 0xB3, 0x2E, 0x47, 0x87, 0x58, 0x42, 0xA6, 0x1F, 0x0D, 0xBD, 0x2E, 0xF8, 0x25, 0xB3];

    #[test]
    fn un_cadeau_trouve_est_reconnu() {
        let raw = [&START, CLASS, &[1, 9, 0, 0, 0, 8, 0, 0, 0], &FOUND, &[11]].concat();
        let save = read(&raw).unwrap();
        assert!(save.has("2eb3e298-8747-4258-a61f-0dbd2ef825b3"));
        for no in ["2eb3e298-8747-4258-a61f-0dbd2ef825b4", "98e2b32e-4787-5842-a61f-0dbd2ef825b3", "2eb3e298", "", "é"] {
            assert!(!save.has(no), "{no}");
        }
    }

    #[test]
    fn un_autre_fichier_est_refuse() {
        assert!(read(b"{\"lastLoadedSlot\":1}").is_none());
        assert!(read(&[&START[..], b"SaveSlotInfoData"].concat()).is_none());
        assert!(read(&START[..9]).is_none());
        assert!(read(&[]).is_none());
    }
}
