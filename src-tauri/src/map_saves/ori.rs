//! Sauvegardes d'Ori and the Will of the Wisps (`.uberstate`) : des groupes d'états numérotés,
//! chacun avec sa valeur. Au milieu, un groupe contient les données d'Ori, non déchiffrées : la
//! lecture reprend à l'endroit d'où les groupes restants vont exactement jusqu'au dernier octet.

use super::{Details, Progress};
use std::collections::HashMap;

/// Une vraie partie fait 12 494 octets, du début à la fin du jeu.
const MAX_FILE: usize = 64 * 1024;
const MAX_GROUPS: usize = 200;
const MAX_STATES: usize = 5_000;
/// Sorte d'état qui ouvre les données d'Ori.
const PLAYER: u8 = 5;

type States = HashMap<(u16, u16), u32>;

struct Ori(States);

impl Progress for Ori {
    /// `21786/60210`, ou `14019/8973>=3` pour une étape de quête.
    fn has(&self, key: &str) -> bool {
        let (id, least) = match key.split_once(">=") {
            Some((id, n)) => (id, n.parse().unwrap_or(u32::MAX)),
            None => (key, 1),
        };
        let Some((group, state)) = id.split_once('/') else { return false };
        let (Ok(group), Ok(state)) = (group.parse(), state.parse()) else { return false };
        self.0.get(&(group, state)).is_some_and(|v| *v >= least)
    }

    fn details(&self) -> Details {
        Details::default()
    }
}

struct Cursor<'a> {
    data: &'a [u8],
    at: usize,
}

impl Cursor<'_> {
    fn take<const N: usize>(&mut self) -> Option<[u8; N]> {
        let end = self.at.checked_add(N)?;
        let bytes = self.data.get(self.at..end)?.try_into().ok()?;
        self.at = end;
        Some(bytes)
    }

    fn short(&mut self) -> Option<u16> {
        self.take().map(u16::from_le_bytes)
    }

    fn int(&mut self) -> Option<u32> {
        self.take().map(u32::from_le_bytes)
    }
}

enum Group {
    Read,
    /// Le groupe qui contient les données d'Ori : impossible de savoir où il finit.
    Player,
}

fn group(from: &mut Cursor, states: &mut States) -> Option<Group> {
    let id = from.short()?;
    if from.int()? != 1 {
        return None;
    }
    let count = usize::try_from(from.int()?).ok().filter(|n| *n <= MAX_STATES)?;
    for _ in 0..count {
        let state = from.short()?;
        let [kind] = from.take()?;
        let value = match kind {
            0 | 3 | 4 => u32::from(from.take::<1>()?[0]),
            1 => from.int()?,
            // Nombre à virgule : aucun lieu n'en dépend.
            2 => from.int().map(|_| 0)?,
            6 => u32::from(from.take::<2>()?[0]),
            PLAYER => return Some(Group::Player),
            _ => return None,
        };
        states.insert((id, state), value);
    }
    Some(Group::Read)
}

/// `count` groupes qui finissent pile avec le fichier.
fn until_end(data: &[u8], at: usize, count: usize) -> Option<States> {
    let mut from = Cursor { data, at };
    let mut states = States::new();
    for _ in 0..count {
        match group(&mut from, &mut states)? {
            Group::Read => {}
            Group::Player => return None,
        }
    }
    (from.at == data.len()).then_some(states)
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    if raw.len() > MAX_FILE {
        return None;
    }
    let mut from = Cursor { data: raw, at: 0 };
    from.int()?;
    let count = usize::try_from(from.int()?).ok().filter(|n| (1..=MAX_GROUPS).contains(n))?;
    let mut states = States::new();
    for done in 1..=count {
        if let Group::Player = group(&mut from, &mut states)? {
            let left = count - done;
            if left == 0 {
                return None;
            }
            states.extend((from.at..raw.len()).find_map(|at| until_end(raw, at, left))?);
            return Some(Box::new(Ori(states)));
        }
    }
    (from.at == raw.len()).then(|| Box::new(Ori(states)) as Box<dyn Progress>)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn group(id: u16, states: &[(u16, u8, &[u8])]) -> Vec<u8> {
        let mut out = id.to_le_bytes().to_vec();
        out.extend(1u32.to_le_bytes());
        out.extend((states.len() as u32).to_le_bytes());
        for (state, kind, value) in states {
            out.extend(state.to_le_bytes());
            out.push(*kind);
            out.extend(*value);
        }
        out
    }

    fn save() -> Vec<u8> {
        let mut out = 12u32.to_le_bytes().to_vec();
        out.extend(3u32.to_le_bytes());
        out.extend(group(21_786, &[(60_210, 3, &[1]), (49_485, 3, &[0]), (5, 2, &[9, 9, 9, 9]), (6, 6, &[1, 0])]));
        out.extend(group(3_440, &[(37_811, PLAYER, &[110, 0, 0, 0, 1, 0, 13, 0, 0, 255, 0, 0, 0])]));
        out.extend(group(14_019, &[(8_973, 1, &[3, 0, 0, 0])]));
        out
    }

    #[test]
    fn lit_les_etats_avant_et_apres_les_donnees_d_ori() {
        let save = read(&save()).unwrap();
        assert!(save.has("21786/60210"));
        assert!(!save.has("21786/49485"));
        assert!(!save.has("21786/1"));
        assert!(save.has("14019/8973>=3"));
        assert!(!save.has("14019/8973>=4"));
        assert!(!save.has("14019"));
    }

    #[test]
    fn refuse_un_fichier_coupe_ou_abime() {
        let good = save();
        for cut in 0..good.len() {
            assert!(read(&good[..cut]).is_none(), "{cut}");
        }
        for at in 0..good.len() {
            let mut bad = good.clone();
            bad[at] ^= 0xff;
            let _ = read(&bad);
        }
        assert!(read(&vec![0; MAX_FILE + 1]).is_none());
    }
}
