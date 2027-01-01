//! Sauvegardes de Supraland et de Six Inches Under (GVAS, Unreal Engine 4) : trois listes donnent
//! les objets du monde retirés, activés ou ouverts.

use super::{Details, Progress};
use std::collections::HashSet;

const REMOVED: &str = "ThingsToRemove";
const ACTIVATED: &str = "ThingsToActivate";
const OPENED: &str = "ThingsToOpenForever";

pub struct Bytes<'a>(pub &'a [u8]);

impl<'a> Bytes<'a> {
    pub fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let (head, rest) = self.0.split_at_checked(n)?;
        self.0 = rest;
        Some(head)
    }

    fn u8(&mut self) -> Option<u8> {
        Some(self.take(1)?[0])
    }

    pub fn i32(&mut self) -> Option<i32> {
        Some(i32::from_le_bytes(self.take(4)?.try_into().ok()?))
    }

    /// Chaîne d'Unreal : longueur avec le zéro final, négative pour de l'UTF-16.
    pub fn text(&mut self) -> Option<String> {
        let len = self.i32()?;
        if len >= 0 {
            let raw = self.take(len as usize)?;
            return Some(String::from_utf8_lossy(raw.strip_suffix(&[0]).unwrap_or(raw)).into_owned());
        }
        let raw = self.take((len.unsigned_abs() as usize).checked_mul(2)?)?;
        let units: Vec<u16> = raw.as_chunks().0.iter().map(|c| u16::from_le_bytes(*c)).take_while(|u| *u != 0).collect();
        Some(String::from_utf16_lossy(&units))
    }
}

/// Nom de la classe, puis ce qui suit l'en-tête (versions, identifiants de version).
pub fn header<'a>(raw: &'a [u8]) -> Option<(String, Bytes<'a>)> {
    let mut b = Bytes(raw);
    if b.take(4)? != b"GVAS" {
        return None;
    }
    if b.i32()? > 2 {
        b.take(4)?;
    }
    b.take(4 + 2 + 2 + 2 + 4)?;
    b.text()?;
    b.take(4)?;
    let versions = usize::try_from(b.i32()?).ok()?;
    b.take(versions.checked_mul(20)?)?;
    Some((b.text()?, b))
}

/// Propriété suivante : son nom et ses octets. `None` à la fin.
pub fn property<'a>(b: &mut Bytes<'a>) -> Option<(String, &'a [u8])> {
    let name = b.text()?;
    if name == "None" || name.is_empty() {
        return None;
    }
    let kind = b.text()?;
    let size = usize::try_from(b.i32()?).ok()?;
    b.take(4)?;
    match kind.as_str() {
        "ArrayProperty" | "SetProperty" | "ByteProperty" | "EnumProperty" => drop(b.text()?),
        "MapProperty" => {
            b.text()?;
            b.text()?;
        }
        "StructProperty" => {
            b.text()?;
            b.take(16)?;
        }
        "BoolProperty" => drop(b.u8()?),
        _ => {}
    }
    if b.u8()? != 0 {
        b.take(16)?;
    }
    Some((name, b.take(size)?))
}

/// Le contenu d'une propriété, cherchée parmi celles d'un même niveau.
pub fn inside<'a>(data: &'a [u8], wanted: &str) -> Option<&'a [u8]> {
    let mut b = Bytes(data);
    std::iter::from_fn(|| property(&mut b)).find(|(name, _)| name == wanted).map(|(_, data)| data)
}

/// « /Game/…/Map.Map:PersistentLevel.Chest5 » donne « map:chest5 » : le jeu change parfois une majuscule.
fn actor(path: &str) -> Option<String> {
    let (level, name) = path.rsplit_once("PersistentLevel.")?;
    let area = level.rsplit('/').next()?.split('.').next()?;
    Some(format!("{area}:{name}").to_lowercase())
}

struct Unreal(HashSet<String>);

impl Progress for Unreal {
    /// `open/` ou `on/` devant un nom : seule cette liste compte.
    fn has(&self, key: &str) -> bool {
        self.0.contains(&key.to_lowercase())
    }

    fn details(&self) -> Details {
        Details::default()
    }
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    let (_, mut b) = header(raw)?;
    let (mut found, mut known) = (HashSet::new(), false);
    while let Some((name, data)) = property(&mut b) {
        let prefix = match name.as_str() {
            REMOVED => "",
            ACTIVATED => "on/",
            OPENED => "open/",
            _ => continue,
        };
        known = true;
        for path in data.split(|c| *c == 0).filter_map(|piece| actor(&String::from_utf8_lossy(piece))) {
            if !prefix.is_empty() {
                found.insert(format!("{prefix}{path}"));
            }
            found.insert(path);
        }
    }
    known.then(|| Box::new(Unreal(found)) as Box<dyn Progress>)
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub fn text(out: &mut Vec<u8>, s: &str) {
        out.extend((s.len() as i32 + 1).to_le_bytes());
        out.extend(s.as_bytes());
        out.push(0);
    }

    /// `extra` : ce que la sorte de propriété ajoute après sa taille.
    pub fn put(out: &mut Vec<u8>, name: &str, kind: &str, extra: &[&str], data: &[u8]) {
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

    pub fn group(parts: &[(&str, &str, &[&str], Vec<u8>)]) -> Vec<u8> {
        let mut out = Vec::new();
        parts.iter().for_each(|(name, kind, extra, data)| put(&mut out, name, kind, extra, data));
        text(&mut out, "None");
        out
    }

    fn list(out: &mut Vec<u8>, name: &str, kind: &str, paths: &[&str]) {
        let mut data = (paths.len() as i32).to_le_bytes().to_vec();
        paths.iter().for_each(|p| text(&mut data, p));
        text(out, name);
        text(out, kind);
        out.extend((data.len() as i32).to_le_bytes());
        out.extend([0; 4]);
        text(out, "ObjectProperty");
        out.push(0);
        out.extend(data);
    }

    pub fn start(class: &str) -> Vec<u8> {
        let mut out = b"GVAS".to_vec();
        out.extend(2i32.to_le_bytes());
        out.extend(517i32.to_le_bytes());
        out.extend([4, 0, 25, 0, 0, 0, 0, 0, 0, 0]);
        text(&mut out, "++UE4+Release-4.25");
        out.extend(3i32.to_le_bytes());
        out.extend(1i32.to_le_bytes());
        out.extend([7; 20]);
        text(&mut out, class);
        out
    }

    pub const CLASS: &str = "/Game/FirstPersonBP/Blueprints/SaveGame.SaveGame_C";
    const AT: &str = "/Game/FirstPersonBP/Maps/Map.Map:PersistentLevel.";

    #[test]
    fn les_listes_du_monde_donnent_les_objets_pris() {
        let mut raw = start(CLASS);
        text(&mut raw, "Health");
        text(&mut raw, "BoolProperty");
        raw.extend([0; 8]);
        raw.extend([1, 0]);
        text(&mut raw, "Player Position");
        text(&mut raw, "StructProperty");
        raw.extend(12i32.to_le_bytes());
        raw.extend([0; 4]);
        text(&mut raw, "Vector");
        raw.extend([0; 17]);
        raw.extend([9; 12]);
        list(&mut raw, REMOVED, "ArrayProperty", &[&format!("{AT}Chest5_12"), "None"]);
        list(&mut raw, ACTIVATED, "SetProperty", &[&format!("{AT}shell2_1957"), &format!("{AT}EnemySpawn3_4")]);
        list(&mut raw, "SomethingElse", "ArrayProperty", &[&format!("{AT}Chest9")]);
        text(&mut raw, "None");
        let save = read(&raw).unwrap();
        for yes in ["Map:Chest5_12", "Map:Shell2_1957", "on/Map:EnemySpawn3_4"] {
            assert!(save.has(yes), "{yes}");
        }
        for no in ["open/Map:EnemySpawn3_4", "Map:Chest9", "Map:Chest5", "DLC2_Complete:Chest5_12"] {
            assert!(!save.has(no), "{no}");
        }
    }

    #[test]
    fn une_sauvegarde_abimee_est_refusee() {
        assert!(read(&start(CLASS)).is_none());
        assert!(read(b"GVAS").is_none());
        let mut raw = start(CLASS);
        raw.extend(i32::MAX.to_le_bytes());
        assert!(read(&raw).is_none());
        let mut raw = start(CLASS);
        raw.extend(i32::MIN.to_le_bytes());
        assert!(read(&raw).is_none());
    }
}
