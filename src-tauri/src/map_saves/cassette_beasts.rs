//! Sauvegardes de Cassette Beasts (`.gcpf`) : le format compressé de Godot autour d'un JSON, où le jeu
//! retient chaque coffre ouvert et chaque combat gagné par un drapeau nommé.

use super::{Details, Progress};
use serde_json::Value;
use std::collections::HashSet;
use std::io::Read;

const MAX_PLAIN: usize = 64 << 20;
const MAX_BLOCK: usize = 1 << 20;
/// Blocs compressés en gzip, le seul des quatre modes de Godot que ce jeu utilise.
const GZIP: usize = 3;

struct Cassette(HashSet<String>);

impl Progress for Cassette {
    /// Un drapeau du jeu, ou `partner/felix`.
    fn has(&self, key: &str) -> bool {
        self.0.contains(key)
    }

    fn details(&self) -> Details {
        Details::default()
    }
}

fn int(raw: &[u8], at: usize) -> Option<usize> {
    usize::try_from(u32::from_le_bytes(raw.get(at..at.checked_add(4)?)?.try_into().ok()?)).ok()
}

/// `GCPF`, le mode, la taille d'un bloc, la taille en clair, la taille de chaque bloc, puis les blocs.
fn unpack(raw: &[u8]) -> Option<Vec<u8>> {
    if raw.get(..4)? != b"GCPF" || int(raw, 4)? != GZIP {
        return None;
    }
    let (block, total) = (int(raw, 8)?, int(raw, 12)?);
    if !(1..=MAX_BLOCK).contains(&block) || total > MAX_PLAIN {
        return None;
    }
    let mut at = 16 + 4 * (total / block + 1);
    let mut plain = Vec::new();
    for n in 0..=total / block {
        if plain.len() == total {
            break;
        }
        let end = at.checked_add(int(raw, 16 + 4 * n)?)?;
        let room = (block + 1) as u64;
        let before = plain.len();
        flate2::read::GzDecoder::new(raw.get(at..end)?).take(room).read_to_end(&mut plain).ok()?;
        if plain.len() - before > block {
            return None;
        }
        at = end;
    }
    (plain.len() == total).then_some(plain)
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    let save: Value = serde_json::from_slice(&unpack(raw)?).ok()?;
    let mut done: HashSet<String> = save.get("flags")?.as_object()?.iter().filter(|(_, on)| on.as_bool().unwrap_or(!on.is_null())).map(|(flag, _)| flag.clone()).collect();
    let partners = save.pointer("/party/unlocked_partners").and_then(Value::as_array);
    done.extend(partners.into_iter().flatten().filter_map(Value::as_str).map(|p| format!("partner/{p}")));
    Some(Box::new(Cassette(done)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn pack(plain: &[u8], block: usize) -> Vec<u8> {
        let mut packed: Vec<Vec<u8>> = plain
            .chunks(block)
            .map(|part| {
                let mut z = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
                z.write_all(part).unwrap();
                z.finish().unwrap()
            })
            .collect();
        packed.resize(plain.len() / block + 1, Vec::new());
        let mut out = b"GCPF".to_vec();
        for n in [GZIP, block, plain.len()].into_iter().chain(packed.iter().map(Vec::len)) {
            out.extend((n as u32).to_le_bytes());
        }
        out.extend(packed.concat());
        out.extend(b"GCPF");
        out
    }

    const SAVE: &[u8] = br#"{"version":3,"flags":{"chest_overworld_2_-3":true,"encounter_ianthe":false,"jour":4,"vide":null},"party":{"unlocked_partners":["kayleigh","dog"]}}"#;

    #[test]
    fn lit_les_drapeaux_et_les_partenaires() {
        for block in [16, SAVE.len(), 4096] {
            let save = read(&pack(SAVE, block)).unwrap();
            for yes in ["chest_overworld_2_-3", "jour", "partner/dog"] {
                assert!(save.has(yes), "{yes}");
            }
            for no in ["encounter_ianthe", "vide", "partner/felix", "dog", ""] {
                assert!(!save.has(no), "{no}");
            }
        }
    }

    #[test]
    fn refuse_un_fichier_abime_ou_sans_drapeaux() {
        let good = pack(SAVE, 16);
        for cut in 0..good.len() - 4 {
            assert!(read(&good[..cut]).is_none(), "{cut}");
        }
        assert!(read(&pack(br#"{"sets":[]}"#, 16)).is_none());
        let mut lying = pack(SAVE, 4096);
        lying[12..16].copy_from_slice(&u32::MAX.to_le_bytes());
        assert!(read(&lying).is_none());
    }
}
