//! Sauvegardes de Bloodstained : Ritual of the Night (`Story_Slot<n>.sav`, GVAS d'Unreal Engine 4, octets
//! brouillés selon leur place). Le carnet du jeu compte chaque sorte de démon tué. Les coffres ouverts y sont
//! aussi, sous des numéros dont aucune liste publique ne donne le coffre : ils se cochent à la main.

use super::{Details, Progress, unreal};
use std::collections::HashSet;

struct Night {
    killed: HashSet<String>,
    minutes: Option<u64>,
    percent: Option<u32>,
}

impl Progress for Night {
    /// `kill/N3001` : ce démon ou ce boss a été battu au moins une fois.
    fn has(&self, key: &str) -> bool {
        key.strip_prefix("kill/").is_some_and(|id| self.killed.contains(id))
    }

    fn details(&self) -> Details {
        Details { minutes: self.minutes, percent: self.percent, ..Details::default() }
    }
}

/// Comme `unreal::inside`, sans tenir compte des majuscules.
fn inside<'a>(data: &'a [u8], wanted: &str) -> Option<&'a [u8]> {
    let mut b = unreal::Bytes(data);
    std::iter::from_fn(|| unreal::property(&mut b)).find(|(name, _)| name.eq_ignore_ascii_case(wanted)).map(|(_, data)| data)
}

fn number(data: &[u8]) -> Option<[u8; 4]> {
    data.try_into().ok()
}

fn count(b: &mut unreal::Bytes) -> Option<i32> {
    b.i32().filter(|n| (0..=100_000).contains(n))
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    let plain: Vec<u8> = match raw.get(..4)? {
        b"GVAS" => raw.to_vec(),
        _ => raw.iter().enumerate().map(|(at, byte)| byte ^ ((at + 0x3A) % 0xFF) as u8).collect(),
    };
    let (class, mut b) = unreal::header(&plain)?;
    // Avec ou sans le chemin de la classe, d'une version du jeu à l'autre.
    if !class.rsplit('.').next().is_some_and(|name| name == "PBSaveGameData") {
        return None;
    }
    let mut night = Night { killed: HashSet::new(), minutes: None, percent: None };
    let mut known = false;
    while let Some((name, data)) = unreal::property(&mut b) {
        // Le jeu écrit ses noms avec ou sans majuscules, d'une partie à l'autre.
        match name.to_ascii_lowercase().as_str() {
            "info" => {
                night.minutes = inside(data, "totalplaysec").and_then(number).map(f32::from_le_bytes).filter(|s| *s >= 0.0).map(|s| (s / 60.0) as u64);
                night.percent = inside(data, "mapcompleteness").and_then(number).map(f32::from_le_bytes).filter(|p| (0.0..=100.0).contains(p)).map(|p| p as u32);
            }
            "completedboss" => {
                let mut list = unreal::Bytes(data);
                for _ in 0..count(&mut list)? {
                    night.killed.insert(list.text()?);
                }
            }
            "gamerecord" => {
                known = true;
                // Une partie neuve n'a encore tué personne, et n'a pas la liste.
                let Some(kills) = inside(data.get(4..)?, "m_totalkill") else { continue };
                let mut list = unreal::Bytes(kills);
                list.take(4)?;
                for _ in 0..count(&mut list)? {
                    let (demon, times) = (list.text()?, list.i32()?);
                    if times > 0 {
                        night.killed.insert(demon);
                    }
                }
            }
            _ => {}
        }
    }
    known.then(|| Box::new(night) as Box<dyn Progress>)
}

#[cfg(test)]
mod tests {
    use super::super::unreal::tests::{group, put, start, text};
    use super::*;

    fn save(class: &str) -> Vec<u8> {
        let mut kills = Vec::new();
        for n in [0, 2] {
            kills.extend(i32::to_le_bytes(n));
        }
        for (demon, times) in [("N3001", 12), ("N3002", 0)] {
            text(&mut kills, demon);
            kills.extend(i32::to_le_bytes(times));
        }
        let record = group(&[("m_TotalKill", "MapProperty", &["NameProperty", "IntProperty"], kills)]);
        let mut book = (record.len() as i32).to_le_bytes().to_vec();
        book.extend(record);
        let mut bosses = 1i32.to_le_bytes().to_vec();
        text(&mut bosses, "N1001");
        let mut out = start(class);
        let info = group(&[("TotalPlaySec", "FloatProperty", &[], 7260f32.to_le_bytes().to_vec()), ("mapCompleteness", "FloatProperty", &[], 99.8f32.to_le_bytes().to_vec())]);
        put(&mut out, "Info", "StructProperty", &["PBSaveGameInfo"], &info);
        put(&mut out, "CompletedBoss", "ArrayProperty", &["NameProperty"], &bosses);
        put(&mut out, "GameRecord", "ArrayProperty", &["ByteProperty"], &book);
        text(&mut out, "None");
        out
    }

    fn scramble(plain: &[u8]) -> Vec<u8> {
        plain.iter().enumerate().map(|(at, byte)| byte ^ ((at + 0x3A) % 0xFF) as u8).collect()
    }

    #[test]
    fn les_demons_tues_sont_lus_brouilles_ou_non() {
        let plain = save("PBSaveGameData");
        for raw in [scramble(&plain), plain] {
            let night = read(&raw).unwrap();
            assert!(night.has("kill/N3001") && night.has("kill/N1001"));
            assert_eq!((night.details().minutes, night.details().percent), (Some(121), Some(99)));
            assert!(!night.has("kill/N3002") && !night.has("kill/N3003") && !night.has("N3001"));
        }
    }

    #[test]
    fn un_autre_fichier_ou_un_fichier_coupe_est_refuse() {
        assert!(read(&scramble(&save("/Script/ProjectBlood.PBSystemSaveGame"))).is_none());
        let good = scramble(&save("/Script/ProjectBlood.PBSaveGameData"));
        for cut in 0..good.len() - 20 {
            assert!(read(&good[..cut]).is_none(), "{cut}");
        }
    }
}
