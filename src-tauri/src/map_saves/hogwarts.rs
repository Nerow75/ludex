//! Sauvegardes de Hogwarts Legacy : une base SQLite rangée dans un fichier d'Unreal, compressée par
//! blocs. Elle se lit en mémoire, sans rien écrire sur le disque.

use super::{Details, Progress, kraken};
use rusqlite::{Connection, MAIN_DB};
use std::collections::HashSet;

const IMAGE: &[u8] = b"RawDatabaseImage";
const SQLITE: &[u8] = b"SQLite format 3\0";
const CHUNK: [u8; 4] = [0xc1, 0x83, 0x2a, 0x9e];
/// Le début des données se trouve juste après leur nom.
const NEAR: usize = 200;
const MAX_BLOCK: usize = 1 << 24;
const MAX_TOTAL: usize = 256 << 20;
/// État d'un lieu de la carte une fois son objet ramassé.
const COLLECTED: i64 = 11;

fn find(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).position(|w| w == needle)
}

fn size(s: &[u8], p: usize) -> Option<usize> {
    usize::try_from(i64::from_le_bytes(s.get(p..p.checked_add(8)?)?.try_into().ok()?)).ok()
}

/// Les blocs compressés, à la suite : chaque groupe donne d'abord la taille de tous ses blocs.
fn unpack(mut s: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    while s.starts_with(&CHUNK) {
        let total = size(s, 24)?;
        let (mut blocks, mut sum, mut p) = (Vec::new(), 0usize, 32);
        while sum < total {
            let (packed, full) = (size(s, p)?, size(s, p + 8)?);
            if packed == 0 || full == 0 || full > MAX_BLOCK {
                return None;
            }
            blocks.push((packed, full));
            sum = sum.checked_add(full)?;
            p += 16;
        }
        if out.len().checked_add(sum)? > MAX_TOTAL {
            return None;
        }
        for (packed, full) in blocks {
            let end = p.checked_add(packed)?;
            out.extend(kraken::unpack(s.get(p..end)?, full)?);
            p = end;
        }
        s = s.get(p..)?;
    }
    Some(out)
}

fn database(raw: &[u8]) -> Option<Vec<u8>> {
    if !raw.starts_with(b"GVAS") {
        return None;
    }
    let data = &raw[find(raw, IMAGE)?..];
    let near = &data[..data.len().min(NEAR)];
    // Le début de la base peut se lire dans un bloc compressé : le premier des deux l'emporte.
    let all = match (find(near, &CHUNK), find(near, SQLITE)) {
        (Some(packed), at) if at.is_none_or(|at| packed < at) => unpack(&data[packed..])?,
        (_, at) => data[at?..].to_vec(),
    };
    let mut db = all.get(find(&all, SQLITE)?..)?.to_vec();
    // Le mode « journal à part » demande un second fichier : en mémoire, il n'y en a pas.
    db.get_mut(18..20)?.fill(1);
    Some(db)
}

struct Hogwarts {
    places: HashSet<String>,
    name: Option<String>,
}

impl Progress for Hogwarts {
    fn has(&self, key: &str) -> bool {
        self.places.contains(key)
    }

    fn details(&self) -> Details {
        Details { name: self.name.clone(), ..Details::default() }
    }
}

fn player_name(db: &Connection) -> Option<String> {
    let part = |field: &str| {
        let sql = "SELECT CAST(DataValue AS TEXT) FROM MiscDataDynamic WHERE DataOwner = 'Player' AND DataName = ?1";
        db.query_row(sql, [field], |r| r.get::<_, String>(0)).ok()
    };
    let name = [part("PlayerFirstName"), part("PlayerLastName")].into_iter().flatten().collect::<Vec<_>>().join(" ");
    Some(name.trim().to_string()).filter(|n| !n.is_empty())
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    let bytes = database(raw)?;
    let mut db = Connection::open_in_memory().ok()?;
    db.execute_batch("PRAGMA trusted_schema = OFF; PRAGMA cell_size_check = ON;").ok()?;
    db.deserialize_read_exact(MAIN_DB, bytes.as_slice(), bytes.len(), true).ok()?;
    let places = db
        .prepare("SELECT CAST(MapLocationID AS TEXT) FROM MapLocationDataDynamic WHERE State = ?1")
        .ok()?
        .query_map([COLLECTED], |r| r.get(0))
        .ok()?
        .collect::<Result<_, _>>()
        .ok()?;
    Some(Box::new(Hogwarts { places, name: player_name(&db) }))
}

#[cfg(test)]
pub mod tests {
    use super::*;

    fn image() -> Vec<u8> {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch(
            "CREATE TABLE MapLocationDataDynamic (MapLocationID TEXT PRIMARY KEY, State INTEGER);
             INSERT INTO MapLocationDataDynamic VALUES ('Page_1', 11), ('Page_2', 3);
             CREATE TABLE MiscDataDynamic (DataName TEXT, DataOwner TEXT, DataValue TEXT);
             INSERT INTO MiscDataDynamic VALUES ('PlayerFirstName', 'Player', 'Ada'), ('PlayerLastName', 'Player', 'Martin'), ('PlayerLastName', 'Other', 'Non');",
        )
        .unwrap();
        let mut image = db.serialize(MAIN_DB).unwrap().to_vec();
        image[18..20].fill(2);
        image
    }

    /// Blocs « tels quels » : le format en permet, et aucun outil libre ne sait compresser en Kraken.
    fn packed(data: &[u8]) -> Vec<u8> {
        let blocks: Vec<Vec<u8>> = data.chunks(5000).map(|c| [&[0x4c, 6], c].concat()).collect();
        let mut out = CHUNK.to_vec();
        out.extend([0; 20]);
        out.extend((data.len() as i64).to_le_bytes());
        for b in &blocks {
            out.extend((b.len() as i64).to_le_bytes());
            out.extend((b.len() as i64 - 2).to_le_bytes());
        }
        blocks.iter().for_each(|b| out.extend(b));
        out
    }

    pub fn save(data: &[u8]) -> Vec<u8> {
        [b"GVAS....", IMAGE, &[0; 40], data].concat()
    }

    pub fn packed_save() -> Vec<u8> {
        save(&packed(&image()))
    }

    #[test]
    fn lieux_ramasses_et_nom_du_personnage() {
        for raw in [save(&image()), packed_save()] {
            let save = read(&raw).unwrap();
            assert!(save.has("Page_1") && !save.has("Page_2") && !save.has("Page_3"));
            assert_eq!(save.details().name.as_deref(), Some("Ada Martin"));
        }
    }

    #[test]
    fn une_sauvegarde_abimee_est_refusee() {
        let raw = packed_save();
        for cut in (0..raw.len()).step_by(97) {
            assert!(read(&raw[..cut]).is_none(), "{cut}");
        }
        assert!(read(&save(b"")).is_none());
        assert!(read(&save(&packed(SQLITE))).is_none());
        let mut huge = CHUNK.to_vec();
        huge.extend([0; 20]);
        huge.extend([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f].repeat(40));
        assert!(read(&save(&huge)).is_none());
    }
}
