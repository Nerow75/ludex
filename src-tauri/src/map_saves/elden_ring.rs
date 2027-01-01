//! Sauvegarde d'Elden Ring (`ER0000.sl2`) : dix personnages dans un même fichier. Presque tout ce que le
//! jeu retient du monde est un oui ou un non numéroté, rangé dans un seul bloc de bits. Rien devant ce bloc
//! n'a de place fixe : il faut passer chaque partie dans l'ordre.

use super::unreal::Bytes;
use super::{Details, Party, Progress};

const SLOTS: usize = 10;
const FLAGS: usize = 0x1BF99F;

struct EldenRing {
    flags: Vec<u8>,
    details: Details,
}

impl Progress for EldenRing {
    /// `key` : la place du bit dans le bloc.
    fn has(&self, key: &str) -> bool {
        key.parse::<usize>().ok().and_then(|bit| Some(self.flags.get(bit / 8)? & 0x80 >> (bit % 8) != 0)).unwrap_or(false)
    }

    fn details(&self) -> Details {
        self.details.clone()
    }
}

/// Une longueur impossible : quelque chose avant elle a été mal lu.
fn length(b: &mut Bytes, most: usize) -> Option<usize> {
    usize::try_from(b.i32()?).ok().filter(|n| *n <= most)
}

fn inventory(items: usize, key_items: usize) -> usize {
    4 + items * 12 + 4 + key_items * 12 + 8
}

fn flags(slot: &[u8]) -> Option<&[u8]> {
    let mut b = Bytes(slot);
    let version = b.i32()?;
    if version <= 0 {
        return None;
    }
    b.take(4 + 0x18)?;
    for _ in 0..if version > 81 { 5120 } else { 5118 } {
        b.take(4)?;
        let item = b.i32()?;
        // Les armes et les armures portent plus de détails.
        b.take(match item >> 28 {
            0 if item != 0 => 13,
            1 => 8,
            _ => 0,
        })?;
    }
    b.take(0x1B0 + 0xD0 + 0x58 + 0x1C + 0x58 + 0x58 + inventory(0xA80, 0x180) + 0x74 + 0x8C + 0x18)?;
    let projectiles = length(&mut b, 0x1000)?;
    b.take(8 * projectiles + 0x9C + 0x0C)?;
    if b.take(0x12F)?.get(4..8)? != b"FACE" {
        return None;
    }
    b.take(inventory(0x780, 0x80) + 0x100)?;
    let regions = length(&mut b, 0x1000)?;
    b.take(4 * regions + 0x28 + 1 + 0x44 + 8 + 4)?;
    let menu = length(&mut b, 0x10000)?;
    b.take(menu + 0x34 + 8 + 7000 * 16 + 4)?;
    let tutorial = length(&mut b, 0x10000)?;
    b.take(tutorial + 3 + 4 + 22)?;
    let flags = b.take(FLAGS)?;
    (b.take(1)? == [0]).then_some(flags)
}

/// La liste de l'écran de chargement : nom et temps de jeu de chaque personnage.
fn profiles(menu: &[u8]) -> Option<Vec<Option<Details>>> {
    let mut b = Bytes(menu);
    b.take(4 + 8 + 0x140 + 4)?;
    let settings = length(&mut b, 0x10000)?;
    b.take(settings)?;
    let used = b.take(SLOTS)?;
    used.iter()
        .map(|on| {
            let profile = b.take(0x24C)?;
            let letters = profile.get(..0x20)?.as_chunks::<2>().0.iter().map(|c| u16::from_le_bytes(*c)).take_while(|c| *c != 0);
            let name = char::decode_utf16(letters).map(|c| c.unwrap_or('\u{fffd}')).collect::<String>();
            let seconds = u32::from_le_bytes(profile.get(0x26..0x2A)?.try_into().ok()?);
            Some((*on == 1).then(|| Details { name: Some(name).filter(|n| !n.trim().is_empty()), minutes: Some(u64::from(seconds) / 60), percent: None }))
        })
        .collect()
}

/// Une des parties du fichier, sans sa somme de contrôle.
fn part(raw: &[u8], index: usize) -> Option<&[u8]> {
    let head = raw.get(0x40 + index * 0x20..)?.get(..0x20)?;
    let size = usize::try_from(u64::from_le_bytes(head.get(8..16)?.try_into().ok()?)).ok()?;
    let start = u32::from_le_bytes(head.get(16..20)?.try_into().ok()?) as usize;
    raw.get(start..)?.get(..size)?.get(16..)
}

/// Chaque personnage avec le numéro de sa place, celui qui a le plus joué en premier : le fichier ne dit
/// pas lequel a joué en dernier.
pub fn read(raw: &[u8]) -> Option<Party> {
    if !raw.starts_with(b"BND4") {
        return None;
    }
    let mut all: Vec<(u32, EldenRing)> = profiles(part(raw, SLOTS)?)?
        .into_iter()
        .zip(0..)
        .filter_map(|(details, slot)| Some((slot, EldenRing { details: details?, flags: flags(part(raw, slot as usize)?)?.to_vec() })))
        .collect();
    all.sort_by_key(|(_, e)| std::cmp::Reverse(e.details.minutes));
    (!all.is_empty()).then(|| all.into_iter().map(|(slot, e)| (slot, Box::new(e) as Box<dyn Progress>)).collect())
}

#[cfg(test)]
pub mod tests {
    use super::*;

    fn listed(out: &mut Vec<u8>, n: usize, each: usize) {
        out.extend((n as u32).to_le_bytes());
        out.resize(out.len() + n * each, 0);
    }

    fn slot(bits: &[usize], regions: usize) -> Vec<u8> {
        let skip = |out: &mut Vec<u8>, n: usize| out.resize(out.len() + n, 7);
        let mut out = 251u32.to_le_bytes().to_vec();
        skip(&mut out, 4 + 0x18);
        for i in 0..5120u32 {
            let (item, more) = [(0, 0), (1_000_000, 13), (0x1000_0001, 8), (0x2000_0001, 0), (0x8000_0001, 0)][i as usize % 5];
            out.extend([0, item].map(u32::to_le_bytes).concat());
            skip(&mut out, more);
        }
        skip(&mut out, 0x1B0 + 0xD0 + 0x58 + 0x1C + 0x58 + 0x58 + inventory(0xA80, 0x180) + 0x74 + 0x8C + 0x18);
        listed(&mut out, 3, 8);
        skip(&mut out, 0x9C + 0x0C + 4);
        out.extend(b"FACE");
        skip(&mut out, 0x12F - 8 + inventory(0x780, 0x80) + 0x100);
        listed(&mut out, regions, 4);
        skip(&mut out, 0x28 + 1 + 0x44 + 8 + 4);
        listed(&mut out, 0x1000, 1);
        skip(&mut out, 0x34 + 8 + 7000 * 16 + 4);
        listed(&mut out, 0x400, 1);
        skip(&mut out, 3 + 4 + 22);
        let mut flags = vec![0; FLAGS];
        for bit in bits {
            flags[bit / 8] |= 0x80 >> (bit % 8);
        }
        out.extend(flags);
        out.push(0);
        out.resize(0x280000, 0);
        out
    }

    /// Nom, minutes et bits allumés de chaque personnage, à partir de la première place.
    pub fn save(who: &[(&str, u32, &[usize])]) -> Vec<u8> {
        let mut menu = vec![0; 4 + 8 + 0x140 + 4];
        listed(&mut menu, 0x20, 1);
        menu.extend((0..SLOTS).map(|i| u8::from(i < who.len())));
        for (name, minutes, _) in who {
            let mut profile: Vec<u8> = name.encode_utf16().flat_map(u16::to_le_bytes).collect();
            profile.resize(0x22, 0);
            profile.extend([50, minutes * 60].map(u32::to_le_bytes).concat());
            profile.resize(0x24C, 0);
            menu.extend(profile);
        }
        menu.resize(0x60000, 0);
        let mut parts: Vec<Vec<u8>> = (0..SLOTS).map(|i| who.get(i).map_or(Vec::new(), |w| slot(w.2, i))).collect();
        parts.push(menu);
        let mut out = b"BND4".to_vec();
        out.resize(0x40, 0);
        let mut start = 0x40 + parts.len() * 0x20;
        for part in &parts {
            out.extend([0; 8]);
            out.extend((part.len() as u64 + 16).to_le_bytes());
            out.extend((start as u32).to_le_bytes());
            out.extend([0; 12]);
            start += part.len() + 16;
        }
        for part in parts {
            out.extend([0; 16]);
            out.extend(part);
        }
        out
    }

    #[test]
    fn chaque_personnage_garde_ses_propres_points() {
        let all = read(&save(&[("Ada", 90, &[3, 21_000]), ("Élan", 600, &[8])])).unwrap();
        assert_eq!(all.iter().map(|(slot, c)| (*slot, c.details().name.unwrap(), c.details().minutes.unwrap())).collect::<Vec<_>>(), [(1, "Élan".into(), 600), (0, "Ada".into(), 90)]);
        let (elan, ada) = (&all[0].1, &all[1].1);
        assert!(ada.has("3") && ada.has("21000") && !ada.has("8") && !ada.has("4"));
        assert!(elan.has("8") && !elan.has("3") && !elan.has("7") && !elan.has("99999999999") && !elan.has("grâce"));
    }

    #[test]
    fn un_fichier_abime_ne_fait_pas_planter() {
        let raw = save(&[("Ada", 90, &[3])]);
        for end in (0..raw.len()).step_by(9973).chain(0..0x400) {
            let _ = read(&raw[..end]);
        }
        for at in (0..0x1A0).chain((0x1A0..0x3A000).step_by(1499)) {
            for bad in [0, 0x7f, 0xff] {
                let mut head = raw[..0x1A0].to_vec();
                if at < 0x1A0 {
                    head[at] = bad;
                    let _ = read(&head);
                } else {
                    let mut slot = raw[0x1A0 + 16..0x3A000].to_vec();
                    if let Some(b) = slot.get_mut(at - 0x1A0) {
                        *b = bad;
                    }
                    let _ = flags(&slot);
                }
            }
        }
        assert!(read(b"BND4").is_none() && read(b"").is_none());
    }
}
