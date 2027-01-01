//! Sauvegardes de GTA III, Vice City et San Andreas, versions Definitive Edition. Deux choses y servent :
//! les variables des scripts, dont le fichier donne lui-même les noms, et les objets encore posés
//! dans la ville, avec leur position. Un objet ramassé quitte cette liste.

use super::{Details, Progress};
use std::collections::HashMap;
use std::io::Read;

/// En-tête d'un bloc compressé d'Unreal : cette marque, la taille d'un morceau, puis les deux totaux.
const PACKED: [u8; 8] = [0xc1, 0x83, 0x2a, 0x9e, 0, 0, 0, 0];
const MAX_NAMES: usize = 16 << 20;
const MAX_CHUNKS: usize = 200;
/// Une partie garde toujours bien plus d'objets que cela : en dessous, le fichier a changé de forme.
const MIN_PICKUPS: usize = 50;

enum Layout {
    /// Position en nombres à virgule, et cet écart entre la marque de l'objet et son modèle.
    Marked(usize),
    /// Objets de 32 octets, position en huitièmes de mètre.
    Short,
}

struct Game {
    /// Les variables commencent 20 octets après cette marque.
    scripts: &'static [u8],
    percent: Option<&'static str>,
    layout: Layout,
    /// Modèles des objets que la carte suit.
    models: &'static [u16],
    /// Écart accepté, en mètres, entre la carte et le jeu.
    reach: f32,
}

const THREE: Game = Game { scripts: b"SCR\0", percent: None, layout: Layout::Marked(8), models: &[1321], reach: 12.0 };
// Paquet caché, puis commerce et maison à vendre.
const VICE: Game = Game { scripts: b"SCR\0", percent: Some("GAME_PERCENTAGE"), layout: Layout::Marked(6), models: &[410, 406, 407], reach: 2.0 };
// Huître, fer à cheval, photo.
const SAN: Game = Game { scripts: b"SCRIPTS\0", percent: Some("RETURN_PROGRESS_PERCENTAGE"), layout: Layout::Short, models: &[953, 954, 1253], reach: 2.0 };

struct Gta {
    data: Vec<u8>,
    names: HashMap<String, usize>,
    start: usize,
    left: Vec<(f32, f32)>,
    reach: f32,
    percent: Option<u32>,
}

impl Gta {
    fn value(&self, name: &str) -> Option<[u8; 4]> {
        bytes(&self.data, self.start.checked_add(*self.names.get(name)?)?)
    }
}

impl Progress for Gta {
    /// `on:NOM` : variable du jeu levée. `gone:x,y` : plus rien à ramasser à cet endroit.
    fn has(&self, key: &str) -> bool {
        if let Some(name) = key.strip_prefix("on:") {
            return self.value(name).is_some_and(|v| v[0] != 0);
        }
        let place = key.strip_prefix("gone:").and_then(|p| p.split_once(',')).and_then(|(x, y)| Some((x.parse::<f32>().ok()?, y.parse::<f32>().ok()?)));
        place.is_some_and(|(x, y)| !self.left.iter().any(|(a, b)| (a - x).hypot(b - y) <= self.reach))
    }

    fn details(&self) -> Details {
        Details { name: None, minutes: None, percent: self.percent }
    }
}

fn bytes<const N: usize>(data: &[u8], at: usize) -> Option<[u8; N]> {
    data.get(at..at.checked_add(N)?)?.try_into().ok()
}

fn find(data: &[u8], what: &[u8]) -> Option<usize> {
    data.windows(what.len()).position(|w| w == what)
}

/// Un bloc compressé, et ce qui le suit.
fn block<'a>(data: &'a [u8], out: &mut Vec<u8>) -> Option<&'a [u8]> {
    let mut at = 0usize;
    let mut size = || {
        at = at.checked_add(8)?;
        usize::try_from(u64::from_le_bytes(bytes(data, at)?)).ok()
    };
    let (_, _, total) = (size()?, size()?, size()?);
    let (mut chunks, mut known) = (Vec::new(), 0usize);
    while known < total {
        let (packed, open) = (size()?, size()?);
        if open == 0 || chunks.len() == MAX_CHUNKS {
            return None;
        }
        known = known.checked_add(open)?;
        chunks.push(packed);
    }
    let mut rest = data.get(at.checked_add(8)?..)?;
    for packed in chunks {
        let (chunk, after) = rest.split_at_checked(packed)?;
        let room = MAX_NAMES.checked_sub(out.len())?;
        flate2::read::ZlibDecoder::new(chunk).take(room as u64 + 1).read_to_end(out).ok()?;
        rest = after;
    }
    Some(rest)
}

/// La table des variables des scripts : les premiers blocs du fichier, à la suite.
fn table(data: &[u8]) -> Option<Vec<u8>> {
    let mut rest = data.get(find(data, &PACKED)?..)?;
    let mut out = Vec::new();
    while rest.starts_with(&PACKED) && out.len() <= MAX_NAMES {
        rest = block(rest, &mut out)?;
    }
    (out.len() <= MAX_NAMES).then_some(out)
}

/// Variables communes à tous les scripts : `mission,nom,nombre,place,usage,sorte`. Celles d'une
/// mission ont deux champs de plus.
fn names(table: &[u8]) -> Option<HashMap<String, usize>> {
    let text = String::from_utf8_lossy(table);
    let mut lines = text.lines();
    lines.find(|l| l.contains("//Globalvariables"))?;
    let mut all = HashMap::new();
    for line in lines {
        let fields: Vec<&str> = line.split(',').collect();
        if let [_, name, _, place, _, _] = fields[..]
            && let Ok(place) = place.parse()
        {
            all.entry(name.to_string()).or_insert(place);
        }
    }
    Some(all)
}

/// Position de chaque objet suivi, et le nombre d'objets de toutes sortes.
fn pickups(data: &[u8], game: &Game) -> (usize, Vec<(f32, f32)>) {
    let mut count = 0;
    let mut left = Vec::new();
    for window in 0..data.len() {
        let Some((model, x, y)) = (match game.layout {
            Layout::Marked(gap) => marked(data, window, gap),
            Layout::Short => short(data, window),
        }) else {
            continue;
        };
        count += 1;
        if game.models.contains(&model) {
            left.push((x, y));
        }
    }
    (count, left)
}

fn marked(data: &[u8], at: usize, gap: usize) -> Option<(u16, f32, f32)> {
    let [0x24, 4 | 5, 6, 0] = bytes(data, at)? else { return None };
    let model = at + gap;
    let (x, y) = (f32::from_le_bytes(bytes(data, model + 6)?), f32::from_le_bytes(bytes(data, model + 10)?));
    let real = *data.get(model + 5)? == 0 && x.abs() < 4_000.0 && y.abs() < 4_000.0;
    real.then_some((u16::from_le_bytes(bytes(data, model)?), x, y))
}

fn short(data: &[u8], at: usize) -> Option<(u16, f32, f32)> {
    let r: [u8; 32] = bytes(data, at)?;
    let empty = r[4..8].iter().all(|b| *b == 0) || r[4..8].iter().all(|b| *b == 0xff);
    if !empty || r[8..12] != [0; 4] || r[22..24] != [0; 2] || r[27] != 0 || r[28] == 0 || r[28] > 22 || r[29..] != [0; 3] {
        return None;
    }
    let (model, x, y) = (u16::from_le_bytes([r[24], r[25]]), i16::from_le_bytes([r[16], r[17]]), i16::from_le_bytes([r[18], r[19]]));
    ((300..20_000).contains(&model) && (x, y) != (0, 0)).then(|| (model, f32::from(x) / 8.0, f32::from(y) / 8.0))
}

fn read(raw: &[u8], game: &Game) -> Option<Box<dyn Progress>> {
    let names = names(&table(raw)?)?;
    let start = find(raw, game.scripts)?.checked_add(20)?;
    let (count, left) = pickups(raw, game);
    if count < MIN_PICKUPS {
        return None;
    }
    let mut save = Gta { data: raw.to_vec(), names, start, left, reach: game.reach, percent: None };
    if let Some(name) = game.percent {
        // Le pourcentage sert de preuve : ailleurs que dans ces bornes, les variables sont mal placées.
        let percent = f32::from_le_bytes(save.value(name)?);
        if !(0.0..=100.5).contains(&percent) {
            return None;
        }
        save.percent = Some(percent as u32);
    }
    Some(Box::new(save))
}

pub fn three(raw: &[u8]) -> Option<Box<dyn Progress>> {
    read(raw, &THREE)
}

pub fn vice(raw: &[u8]) -> Option<Box<dyn Progress>> {
    read(raw, &VICE)
}

pub fn san(raw: &[u8]) -> Option<Box<dyn Progress>> {
    read(raw, &SAN)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    /// La table en deux blocs, coupée au milieu d'une ligne comme dans le jeu.
    fn packed(table: &[u8]) -> Vec<u8> {
        let (a, b) = table.split_at(table.len() / 2);
        let mut out = b"en-tete".to_vec();
        for part in [a, b] {
            let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::fast());
            z.write_all(part).unwrap();
            let zip = z.finish().unwrap();
            out.extend(PACKED);
            for n in [131_072, zip.len(), part.len(), zip.len(), part.len()] {
                out.extend((n as u64).to_le_bytes());
            }
            out.extend(zip);
        }
        out
    }

    fn save(game: &Game, percent: f32, flag: bool, pickups: &[(u16, f32, f32)]) -> Vec<u8> {
        let name = game.percent.unwrap_or("AUTRE");
        let mut out = packed(format!("taille//Globalvariables V2 3\n//MissionName\nMAIN,{name},1,0,3,1\nUSJ,FLAG_USJ1_PASSED,1,4,3,0\nCAP_1,FLAG_USJ1_PASSED,1,0,3,1,80,90\n").as_bytes());
        out.extend(game.scripts);
        out.resize(out.len() + 20 - game.scripts.len(), 0);
        out.extend(percent.to_le_bytes());
        out.extend(i32::from(flag).to_le_bytes());
        for (model, x, y) in pickups.iter().copied().chain((0..60).map(|i| (366, 1_000.0 + i as f32, 50.0))) {
            match game.layout {
                Layout::Marked(gap) => {
                    out.extend([0x24, 4, 6, 0]);
                    out.resize(out.len() + gap - 4, 0);
                    out.extend(model.to_le_bytes());
                    out.extend([1, 184, 0, 0]);
                    out.extend(x.to_le_bytes());
                    out.extend(y.to_le_bytes());
                    out.extend(11f32.to_le_bytes());
                }
                Layout::Short => {
                    out.extend([0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0, 0, 0, 0, 0, 0]);
                    out.extend(((x * 8.0) as i16).to_le_bytes());
                    out.extend(((y * 8.0) as i16).to_le_bytes());
                    out.extend([80, 0, 0, 0]);
                    out.extend(model.to_le_bytes());
                    out.extend([2, 0, 20, 0, 0, 0]);
                }
            }
        }
        out
    }

    #[test]
    fn ce_qui_reste_dans_la_ville_n_est_pas_coche() {
        for (game, model) in [(&THREE, 1321), (&VICE, 410), (&SAN, 954)] {
            let s = read(&save(game, 42.5, true, &[(model, 479.5, -1718.5)]), game).unwrap();
            assert!(!s.has("gone:480,-1718"));
            assert!(s.has("gone:708,-498"));
            assert!(s.has("on:FLAG_USJ1_PASSED"));
            assert!(!s.has("on:INCONNUE"));
            assert!(!s.has("gone:708"));
            assert_eq!(s.details().percent, game.percent.map(|_| 42));
        }
        assert!(!read(&save(&VICE, 3.0, false, &[]), &VICE).unwrap().has("on:FLAG_USJ1_PASSED"));
    }

    #[test]
    fn une_forme_inconnue_ne_coche_rien() {
        assert!(read(&save(&VICE, 1e9, true, &[]), &VICE).is_none());
        // Sans la liste des objets, tout semblerait ramassé.
        assert!(read(&save(&THREE, 0.0, true, &[]), &SAN).is_none());
        assert!(read(&save(&VICE, 1.0, true, &[]), &THREE).is_none());
    }

    #[test]
    fn un_fichier_abime_ne_casse_rien() {
        let good = save(&VICE, 42.5, true, &[(410, 479.5, -1718.5)]);
        for cut in (0..good.len()).step_by(7) {
            let _ = vice(&good[..cut]);
        }
        for at in 0..200 {
            for v in [0, 1, 0x7f, 0xff] {
                let mut bad = good.clone();
                bad[at] = v;
                let _ = vice(&bad);
            }
        }
    }
}
