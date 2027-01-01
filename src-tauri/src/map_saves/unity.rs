//! Sauvegardes de Hollow Knight et de Silksong : du JSON chiffré en AES-256-ECB avec une clé fixe,
//! en base64, derrière l'en-tête d'une chaîne .NET.

use super::{Details, Progress};
use aes::cipher::{Array, BlockCipherDecrypt, KeyInit};
use aes::Aes256;
use serde_json::{Map, Value};
use std::collections::HashSet;

/// La même dans tous les exemplaires du jeu : elle ne protège aucun secret du joueur.
const KEY: &[u8; 32] = b"UKu52ePUBwetZ9wNX88o54dnfKRu0T1l";
const HEADER: usize = 22;
const BLOCK: usize = 16;

/// Longueur de la chaîne .NET : sept bits par octet, le plus fort dit s'il en vient un autre.
fn text(raw: &[u8]) -> Option<&[u8]> {
    let mut len = 0usize;
    for (i, byte) in raw.get(HEADER..HEADER + 5)?.iter().enumerate() {
        len |= usize::from(byte & 0x7f) << (7 * i);
        if byte & 0x80 == 0 {
            let start = HEADER + i + 1;
            return raw.get(start..start.checked_add(len)?);
        }
    }
    None
}

fn base64(text: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let (mut bits, mut count) = (0u32, 0);
    for c in text.iter().take_while(|c| **c != b'=') {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        bits = bits << 6 | u32::from(v);
        count += 6;
        if count >= 8 {
            count -= 8;
            out.push((bits >> count) as u8);
            bits &= (1 << count) - 1;
        }
    }
    Some(out)
}

fn decrypt(raw: &[u8]) -> Option<Vec<u8>> {
    let mut data = base64(text(raw)?)?;
    if data.is_empty() || data.len() % BLOCK != 0 {
        return None;
    }
    let cipher = Aes256::new(&Array::from(*KEY));
    for chunk in data.chunks_exact_mut(BLOCK) {
        let mut block = Array::try_from(&*chunk).ok()?;
        cipher.decrypt_block(&mut block);
        chunk.copy_from_slice(&block);
    }
    let pad = usize::from(*data.last()?);
    if pad == 0 || pad > BLOCK {
        return None;
    }
    data.truncate(data.len() - pad);
    Some(data)
}

fn scene_key(scene: &str, id: &str) -> String {
    format!("{}/{id}", scene.to_lowercase())
}

struct Unity {
    player: Map<String, Value>,
    /// Objets ramassés dans une salle : `salle/objet`.
    scenes: HashSet<String>,
    /// Objets, outils, emblèmes et reliques possédés (Silksong).
    items: HashSet<String>,
}

impl Unity {
    fn field(&self, name: &str, at_least: i64) -> bool {
        match self.player.get(name) {
            Some(Value::Bool(on)) => *on,
            Some(Value::Number(n)) => n.as_i64().is_some_and(|n| n >= at_least),
            _ => false,
        }
    }
}

impl Progress for Unity {
    fn has(&self, key: &str) -> bool {
        if let Some(field) = key.strip_prefix("pd:") {
            return match field.split_once(">=") {
                Some((name, least)) => least.parse().is_ok_and(|least| self.field(name, least)),
                None => self.field(field, 1),
            };
        }
        if let Some(item) = key.strip_prefix("item:") {
            return self.items.contains(item);
        }
        key.split_once('/').is_some_and(|(scene, id)| self.scenes.contains(&scene_key(scene, id)))
    }

    fn details(&self) -> Details {
        let number = |name| self.player.get(name).and_then(Value::as_f64).filter(|n| n.is_finite() && *n > 0.0);
        Details { name: None, minutes: number("playTime").map(|s| (s / 60.0) as u64), percent: number("completionPercentage").map(|p| p.min(999.0) as u32) }
    }
}

/// `(liste, champs)` : un objet de la liste est au joueur si l'un de ces champs est vrai ou positif.
const OWNED: &[(&str, &[&str])] = &[
    ("Tools", &["IsUnlocked"]),
    ("ToolEquips", &["IsUnlocked"]),
    ("Collectables", &["Amount"]),
    ("Relics", &["IsCollected", "IsDeposited"]),
    ("MementosDeposited", &["IsDeposited"]),
];

fn items(player: &Map<String, Value>) -> HashSet<String> {
    let yes = |v: &Value| v.as_bool().unwrap_or(false) || v.as_i64().is_some_and(|n| n > 0);
    OWNED
        .iter()
        .filter_map(|(list, fields)| Some((player.get(*list)?.get("savedData")?.as_array()?, fields)))
        .flat_map(|(entries, fields)| entries.iter().filter(move |e| fields.iter().any(|f| e.pointer(&format!("/Data/{f}")).is_some_and(yes))))
        .filter_map(|e| Some(e.get("Name")?.as_str()?.to_string()))
        .collect()
}

fn scenes(scene_data: &Value) -> HashSet<String> {
    let text = |e: &Value, key: &str| e.get(key).and_then(Value::as_str).map(str::to_string);
    let hollow = scene_data.get("persistentBoolItems").and_then(Value::as_array);
    let silksong = scene_data.pointer("/persistentBools/serializedList").and_then(Value::as_array);
    let on = |e: &&Value, key: &str| e.get(key).and_then(Value::as_bool) == Some(true);
    let of_hollow = hollow.into_iter().flatten().filter(|e| on(e, "activated")).filter_map(|e| Some(scene_key(&text(e, "sceneName")?, &text(e, "id")?)));
    let of_silksong = silksong.into_iter().flatten().filter(|e| on(e, "Value")).filter_map(|e| Some(scene_key(&text(e, "SceneName")?, &text(e, "ID")?)));
    of_hollow.chain(of_silksong).collect()
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    let mut root: Value = serde_json::from_slice(&decrypt(raw)?).ok()?;
    let scenes = scenes(root.get("sceneData")?);
    let Value::Object(player) = root.get_mut("playerData")?.take() else { return None };
    Some(Box::new(Unity { items: items(&player), player, scenes }))
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use aes::cipher::BlockCipherEncrypt;

    /// L'écriture du jeu, à l'envers : les tests fabriquent leurs sauvegardes avec.
    pub fn seal(json: &Value) -> Vec<u8> {
        const ABC: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut data = serde_json::to_vec(json).unwrap();
        let pad = BLOCK - data.len() % BLOCK;
        data.extend(std::iter::repeat_n(pad as u8, pad));
        let cipher = Aes256::new(&Array::from(*KEY));
        for chunk in data.chunks_exact_mut(BLOCK) {
            let mut block = Array::try_from(&*chunk).unwrap();
            cipher.encrypt_block(&mut block);
            chunk.copy_from_slice(&block);
        }
        let mut text = Vec::new();
        for c in data.chunks(3) {
            let n = u32::from(c[0]) << 16 | u32::from(*c.get(1).unwrap_or(&0)) << 8 | u32::from(*c.get(2).unwrap_or(&0));
            (0..4).for_each(|i| text.push(if i <= c.len() { ABC[(n >> (18 - 6 * i) & 63) as usize] } else { b'=' }));
        }
        let mut out = vec![0, 1, 0, 0, 0, 255, 255, 255, 255, 1, 0, 0, 0, 0, 0, 0, 0, 6, 1, 0, 0, 0];
        let mut len = text.len();
        while len > 0x7f {
            out.push((len & 0x7f) as u8 | 0x80);
            len >>= 7;
        }
        out.push(len as u8);
        out.extend(text);
        out.push(11);
        out
    }

    #[test]
    fn champs_et_salles_de_hollow_knight() {
        let raw = seal(&serde_json::json!({
            "playerData": { "hasDash": true, "hasLoveKey": false, "quakeLevel": 1, "xeroDefeated": 1, "playTime": 7260.5, "completionPercentage": 54.0 },
            "sceneData": { "persistentBoolItems": [
                { "id": "Grub Bottle", "sceneName": "Crossroads_35", "activated": true, "semiPersistent": false },
                { "id": "Heart Piece", "sceneName": "Hive_04", "activated": false, "semiPersistent": false },
            ] },
        }));
        let save = read(&raw).unwrap();
        for yes in ["pd:hasDash", "pd:quakeLevel>=1", "Crossroads_35/Grub Bottle", "crossroads_35/Grub Bottle"] {
            assert!(save.has(yes), "{yes}");
        }
        for no in ["pd:hasLoveKey", "pd:quakeLevel>=2", "pd:xeroDefeated>=2", "pd:absent", "pd:quakeLevel>=x", "Hive_04/Heart Piece", "Grub Bottle", "item:Compass"] {
            assert!(!save.has(no), "{no}");
        }
        assert_eq!(save.details(), Details { name: None, minutes: Some(121), percent: Some(54) });
    }

    #[test]
    fn salles_et_objets_de_silksong() {
        let data = |name: &str, data: Value| serde_json::json!({ "savedData": [{ "Name": name, "Data": data }] });
        let raw = seal(&serde_json::json!({
            "playerData": {
                "Tools": data("Linecaster", serde_json::json!({ "IsUnlocked": true })),
                "ToolEquips": data("Reaper", serde_json::json!({ "IsUnlocked": false })),
                "Collectables": data("Grey Memento", serde_json::json!({ "Amount": 1 })),
                "MementosDeposited": data("Memento Garmond", serde_json::json!({ "IsDeposited": true })),
            },
            "sceneData": { "persistentBools": { "serializedList": [{ "SceneName": "Dock_08", "ID": "Heart Piece", "Value": true, "Mutator": 0 }] } },
        }));
        let save = read(&raw).unwrap();
        for yes in ["item:Linecaster", "item:Grey Memento", "item:Memento Garmond", "Dock_08/Heart Piece"] {
            assert!(save.has(yes), "{yes}");
        }
        assert!(!save.has("item:Reaper"));
    }

    #[test]
    fn une_sauvegarde_abimee_est_refusee() {
        let raw = seal(&serde_json::json!({ "playerData": {}, "sceneData": {} }));
        assert!(read(&raw).is_some());
        for cut in 0..raw.len() - 1 {
            assert!(read(&raw[..cut]).is_none(), "{cut}");
        }
        assert!(read(&seal(&serde_json::json!({ "playerData": [] , "sceneData": {} }))).is_none());
        assert!(read(&[0xff; 64]).is_none());
    }
}
