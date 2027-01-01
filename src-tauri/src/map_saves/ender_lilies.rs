//! Sauvegardes d'ENDER LILIES (GVAS, Unreal Engine 4) : pour chaque salle, le jeu garde les objets
//! ramassés et les ennemis vaincus une fois pour toutes, dans cette partie et dans les précédentes.

use super::unreal::{header, property, Bytes};
use super::{Details, Progress};
use std::collections::HashSet;

const CLASS: &str = "/Script/Zenith.SaveData";
const CLEARED: [&str; 2] = ["ClearedSavedActors", "PreviousRunsClearedSavedActors"];

struct EnderLilies {
    /// « salle/objet ».
    cleared: HashSet<String>,
    minutes: Option<u64>,
}

impl Progress for EnderLilies {
    /// « salle/*Objet » : le jeu ajoute un numéro au hasard au nom de cet objet.
    fn has(&self, key: &str) -> bool {
        match key.split_once("/*") {
            Some((room, start)) => self.cleared.iter().any(|c| c.strip_prefix(room).and_then(|c| c.strip_prefix('/')).is_some_and(|c| c.starts_with(start))),
            None => self.cleared.contains(key),
        }
    }

    fn details(&self) -> Details {
        Details { minutes: self.minutes, ..Details::default() }
    }
}

/// Le contenu d'une propriété, cherchée parmi celles d'un même niveau.
fn inside<'a>(data: &'a [u8], wanted: &str) -> Option<&'a [u8]> {
    let mut b = Bytes(data);
    std::iter::from_fn(|| property(&mut b)).find(|(name, _)| name == wanted).map(|(_, data)| data)
}

/// Salle, puis une structure dont les listes donnent les objets.
fn rooms(data: &[u8], cleared: &mut HashSet<String>) -> Option<()> {
    let mut b = Bytes(data);
    b.take(4)?;
    for _ in 0..b.i32()? {
        let room = b.text()?;
        while let Some((_, list)) = property(&mut b) {
            let mut names = Bytes(list);
            names.take(4)?;
            for _ in 0..names.i32()? {
                cleared.insert(format!("{room}/{}", names.text()?));
            }
        }
    }
    Some(())
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    let (class, b) = header(raw)?;
    if class != CLASS {
        return None;
    }
    let game = inside(b.0, "GameMode")?;
    let played = inside(game, "GameStats").and_then(|stats| inside(stats, "PlayTime")).and_then(|t| Some(f32::from_le_bytes(t.try_into().ok()?)));
    let mut cleared = HashSet::new();
    if let Some(objects) = inside(game, "ClearedObjects") {
        for list in CLEARED {
            if let Some(data) = inside(objects, list) {
                rooms(data, &mut cleared)?;
            }
        }
    }
    Some(Box::new(EnderLilies { cleared, minutes: played.filter(|t| *t >= 0.0).map(|t| (t / 60.0) as u64) }))
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::map_saves::unreal::tests::{start, text};

    /// `extra` : ce que la sorte de propriété ajoute après sa taille.
    fn put(out: &mut Vec<u8>, name: &str, kind: &str, extra: &[&str], data: &[u8]) {
        text(out, name);
        text(out, kind);
        out.extend((data.len() as i32).to_le_bytes());
        out.extend([0; 4]);
        extra.iter().for_each(|e| text(out, e));
        if kind == "StructProperty" {
            out.extend([0; 16]);
        }
        out.push(0);
        out.extend(data);
    }

    fn group(parts: &[(&str, &str, &[&str], Vec<u8>)]) -> Vec<u8> {
        let mut out = Vec::new();
        parts.iter().for_each(|(name, kind, extra, data)| put(&mut out, name, kind, extra, data));
        text(&mut out, "None");
        out
    }

    fn map(rooms: &[(&str, &[&str])]) -> Vec<u8> {
        let mut out = vec![0; 4];
        out.extend((rooms.len() as i32).to_le_bytes());
        for (room, names) in rooms {
            text(&mut out, room);
            let mut set = vec![0; 4];
            set.extend((names.len() as i32).to_le_bytes());
            names.iter().for_each(|n| text(&mut set, n));
            out.extend(group(&[("Set", "SetProperty", &["NameProperty"], set)]));
        }
        out
    }

    pub fn save(now: &[(&str, &[&str])], before: &[(&str, &[&str])]) -> Vec<u8> {
        let of: &[&str] = &["NameProperty", "StructProperty"];
        let objects = group(&[(CLEARED[0], "MapProperty", of, map(now)), (CLEARED[1], "MapProperty", of, map(before))]);
        let stats = group(&[("PlayTime", "FloatProperty", &[], 7_260f32.to_le_bytes().to_vec())]);
        let mode = group(&[("GameStats", "StructProperty", &["GameStats"], stats), ("ClearedObjects", "StructProperty", &["ClearedObjects"], objects)]);
        let mut out = start(CLASS);
        put(&mut out, "Version", "IntProperty", &[], &2i32.to_le_bytes());
        put(&mut out, "GameMode", "StructProperty", &["SaveDataGameMode"], &mode);
        text(&mut out, "None");
        out
    }

    #[test]
    fn les_objets_de_chaque_salle_et_des_parties_precedentes() {
        let raw = save(&[("map_abyss_01", &["BP_Tip3", "BP_Passive_final_C_214"]), ("map_cave_02", &[])], &[("map_cave_02", &["BP_Item"])]);
        let save = read(&raw).unwrap();
        for yes in ["map_abyss_01/BP_Tip3", "map_abyss_01/*BP_Passive_final_C_", "map_cave_02/BP_Item"] {
            assert!(save.has(yes), "{yes}");
        }
        for no in ["map_cave_02/BP_Tip3", "map_abyss_0/BP_Tip3", "map_cave_02/*BP_Passive_final_C_", "map_abyss_01/BP_Tip"] {
            assert!(!save.has(no), "{no}");
        }
        assert_eq!(save.details().minutes, Some(121));
    }

    #[test]
    fn une_sauvegarde_coupee_ne_fait_pas_planter() {
        let raw = save(&[("map_abyss_01", &["BP_Tip3"])], &[]);
        for end in 0..raw.len() {
            let _ = read(&raw[..end]);
        }
        for at in 0..raw.len() {
            for bad in [0, 0x7f, 0xff] {
                let mut raw = raw.clone();
                raw[at] = bad;
                let _ = read(&raw);
            }
        }
        assert!(read(&start("/Script/Autre.Jeu")).is_none());
    }
}
