//! Sauvegardes de The Planet Crafter : des objets JSON séparés par « | », rangés en sections séparées
//! par « @ ». Un objet du décor n'y figure qu'une fois touché : sans plus rien que son nom, il a été pris.

use super::{Details, Progress};
use serde_json::{Map, Value};
use std::collections::HashSet;

struct PlanetCrafter {
    /// `taken/` : objet parti du décor. `empty/` : caisse vidée.
    found: HashSet<String>,
    name: Option<String>,
}

impl Progress for PlanetCrafter {
    fn has(&self, key: &str) -> bool {
        self.found.contains(key)
    }

    fn details(&self) -> Details {
        Details { name: self.name.clone(), ..Details::default() }
    }
}

/// Zéro, vide ou « 0,0,0 » : les anciennes versions écrivent aussi les champs sans valeur.
fn blank(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::Bool(b) => !b,
        Value::Number(n) => n.as_f64() == Some(0.0),
        Value::String(s) => s.split(',').all(|part| part.trim().is_empty() || part.trim().parse() == Ok(0.0)),
        _ => false,
    }
}

fn taken(object: &Map<String, Value>) -> bool {
    object.iter().all(|(key, value)| key == "id" || key == "gId" || blank(value))
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    let text = std::str::from_utf8(raw).ok()?;
    let (mut found, mut name, mut known) = (HashSet::new(), None, false);
    for record in text.trim_start_matches('\u{feff}').split(['@', '|']) {
        let Ok(Value::Object(object)) = serde_json::from_str(record.trim()) else { continue };
        if let Some(title) = object.get("saveDisplayName").and_then(Value::as_str) {
            name = Some(title.trim().chars().take(60).collect::<String>()).filter(|t| !t.is_empty());
        }
        let Some(id) = object.get("id").and_then(Value::as_u64) else { continue };
        if object.contains_key("gId") {
            known = true;
            if taken(&object) {
                found.insert(format!("taken/{id}"));
            }
        } else if object.get("woIds").and_then(Value::as_str) == Some("") {
            found.insert(format!("empty/{id}"));
        }
    }
    known.then(|| Box::new(PlanetCrafter { found, name }) as Box<dyn Progress>)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn objets_pris_caisses_vides_et_nom_de_la_partie() {
        let text = concat!(
            "\u{feff}\r{\"terraTokens\":3}\r@\r",
            "{\"id\":101,\"gId\":\"Iridium\"}|\n{\"id\":102,\"gId\":\"Iridium\",\"liId\":0,\"pos\":\"0,0,0\",\"rot\":\"0,0,0,0\",\"planet\":0,\"trtVal\":\"\"}|\n",
            "{\"id\":103,\"gId\":\"Obsidian\",\"pos\":\"1,2,3\"}|\n{\"id\":104,\"gId\":\"Container1\",\"liId\":9}\r@\r",
            "{\"id\":104,\"woIds\":\"\",\"size\":12}|\n{\"id\":105,\"woIds\":\"201955698\",\"size\":12}\r@\r{\"saveDisplayName\":\" Ma planète \"}\r@"
        );
        let save = read(text.as_bytes()).unwrap();
        for yes in ["taken/101", "taken/102", "empty/104"] {
            assert!(save.has(yes), "{yes}");
        }
        for no in ["taken/103", "taken/104", "empty/105", "empty/101", "taken/105"] {
            assert!(!save.has(no), "{no}");
        }
        assert_eq!(save.details().name.as_deref(), Some("Ma planète"));
    }

    #[test]
    fn un_autre_fichier_est_refuse() {
        for raw in [&b""[..], b"{\"id\":1}", b"@|@", b"\xff\xfe", b"{\"id\":101,\"gId\":"] {
            assert!(read(raw).is_none());
        }
    }
}
