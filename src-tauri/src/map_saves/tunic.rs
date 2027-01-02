//! Sauvegardes de TUNIC (`.tunic`) : du texte, une ligne `nom|valeur` par chose faite.

use super::{Details, Progress};
use std::collections::HashMap;

/// Une vraie partie en fait moins de 30 Ko.
const MAX_FILE: usize = 4 << 20;

struct Tunic(HashMap<String, f64>);

impl Tunic {
    fn value(&self, name: &str) -> f64 {
        self.0.get(name).copied().unwrap_or(0.0)
    }
}

impl Progress for Tunic {
    /// `chest open 23&chest open 24` : tout doit être fait. `Trinket Coins Tossed>=15` : au moins ce nombre.
    fn has(&self, key: &str) -> bool {
        key.split('&').all(|part| match part.split_once(">=") {
            Some((name, least)) => least.parse().is_ok_and(|n: f64| self.value(name) >= n),
            None => self.value(part) >= 1.0,
        })
    }

    fn details(&self) -> Details {
        let seconds = self.value("playtime");
        Details { minutes: (seconds >= 1.0).then_some((seconds / 60.0) as u64), ..Details::default() }
    }
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    if raw.len() > MAX_FILE {
        return None;
    }
    let text = String::from_utf8_lossy(raw);
    let values: HashMap<String, f64> = text
        .lines()
        .filter_map(|line| line.rsplit_once('|'))
        .filter_map(|(name, value)| Some((name.to_string(), value.trim().parse().ok().filter(|v: &f64| v.is_finite())?)))
        .collect();
    // Écrit par le jeu dans toute partie commencée.
    values.contains_key("playtime").then(|| Box::new(Tunic(values)) as Box<dyn Progress>)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lit_les_coffres_les_pieces_et_la_duree() {
        let save = read(b"true|1\r\nchest open 19|1\r\nchest open 20|0\r\nunlocked page 7|1\r\nTrinket Coins Tossed|6\r\nlast spawn id|a|b\r\nplaytime|4950.716\r\n").unwrap();
        assert!(save.has("chest open 19"));
        assert!(save.has("chest open 19&unlocked page 7"));
        assert!(save.has("Trinket Coins Tossed>=6"));
        for no in ["chest open 20", "chest open 19&chest open 20", "chest open 1", "Trinket Coins Tossed>=15", "last spawn id", ""] {
            assert!(!save.has(no), "{no}");
        }
        assert_eq!(save.details(), Details { minutes: Some(82), ..Details::default() });
    }

    #[test]
    fn refuse_un_autre_fichier() {
        for raw in [&b""[..], b"chest open 19|1", b"{\"playtime\":1}", b"playtime|NaN", &[0xff, 0xfe, 0, 1]] {
            assert!(read(raw).is_none());
        }
    }
}
