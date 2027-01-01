//! Sauvegardes de Celeste : un fichier XML par emplacement, dans le dossier du jeu. Chaque fraise y
//! est nommée par sa salle et son numéro, comme dans les niveaux.

use super::{Details, Progress};
use std::collections::HashSet;

const TICKS_PER_MINUTE: u64 = 600_000_000;

struct Celeste {
    /// `1/2:11` : chapitre, puis fraise. `1/heart` et `1/cassette`.
    found: HashSet<String>,
    name: Option<String>,
    minutes: Option<u64>,
}

impl Progress for Celeste {
    fn has(&self, key: &str) -> bool {
        self.found.contains(key)
    }

    fn details(&self) -> Details {
        Details { name: self.name.clone(), minutes: self.minutes, percent: None }
    }
}

fn between<'a>(text: &'a str, start: &str, end: &str) -> Option<&'a str> {
    text.split_once(start)?.1.split_once(end).map(|(inside, _)| inside)
}

/// Valeur d'un attribut de la première balise de `text`.
fn attribute<'a>(text: &'a str, name: &str) -> Option<&'a str> {
    between(text.split_once('>')?.0, &format!(" {name}=\""), "\"")
}

fn plain(text: &str) -> String {
    text.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&")
}

/// Le premier `Areas` est celui du jeu : ceux des cartes ajoutées viennent après, dans `LevelSets`.
pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    let text = std::str::from_utf8(raw).ok()?;
    if !text.contains("<SaveData") {
        return None;
    }
    let mut found = HashSet::new();
    for area in between(text, "<Areas>", "</Areas>")?.split("<AreaStats").skip(1) {
        let Some(id) = attribute(area, "ID") else { continue };
        if attribute(area, "Cassette") == Some("true") {
            found.insert(format!("{id}/cassette"));
        }
        // La première des trois faces : la carte ne montre qu'elle.
        let Some(side) = area.split("<AreaModeStats").nth(1) else { continue };
        if attribute(side, "HeartGem") == Some("true") {
            found.insert(format!("{id}/heart"));
        }
        found.extend(side.split("<EntityID").skip(1).filter_map(|e| Some(format!("{id}/{}", plain(attribute(e, "Key")?)))));
    }
    let name = between(text, "<Name>", "</Name>").map(|n| plain(n.trim())).filter(|n| !n.is_empty());
    let minutes = between(text, "<Time>", "</Time>").and_then(|t| t.trim().parse::<u64>().ok()).map(|t| t / TICKS_PER_MINUTE);
    Some(Box::new(Celeste { found, name, minutes }))
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAVE: &str = r#"<?xml version="1.0"?>
<SaveData>
  <Name>Madeline &amp; Theo</Name>
  <Time>2398602250000</Time>
  <Areas>
    <AreaStats ID="0" Cassette="false"><Modes><AreaModeStats HeartGem="false"><Strawberries /></AreaModeStats></Modes></AreaStats>
    <AreaStats ID="1" Cassette="true"><Modes>
      <AreaModeStats TotalStrawberries="2" HeartGem="false"><Strawberries><EntityID Key="2:11" /><EntityID Key="3b:2" /></Strawberries></AreaModeStats>
      <AreaModeStats HeartGem="true"><Strawberries><EntityID Key="00:1" /></Strawberries></AreaModeStats>
    </Modes></AreaStats>
    <AreaStats ID="2" Cassette="false"><Modes><AreaModeStats HeartGem="true"><Strawberries /></AreaModeStats></Modes></AreaStats>
  </Areas>
  <LevelSets><LevelSetStats><Areas><AreaStats ID="5" Cassette="true"><Modes><AreaModeStats HeartGem="true" /></Modes></AreaStats></Areas></LevelSetStats></LevelSets>
</SaveData>"#;

    #[test]
    fn les_fraises_de_la_premiere_face_se_lisent() {
        let save = read(SAVE.as_bytes()).unwrap();
        for yes in ["1/2:11", "1/3b:2", "1/cassette", "2/heart"] {
            assert!(save.has(yes), "{yes}");
        }
        for no in ["1/heart", "1/00:1", "2/cassette", "0/heart", "5/cassette", "5/heart"] {
            assert!(!save.has(no), "{no}");
        }
        assert_eq!(save.details(), Details { name: Some("Madeline & Theo".into()), minutes: Some(3_997), percent: None });
    }

    #[test]
    fn un_fichier_abime_ne_casse_rien() {
        for cut in 0..SAVE.len() {
            let _ = read(&SAVE.as_bytes()[..cut]);
        }
        assert!(read(b"<Settings><Areas></Areas></Settings>").is_none());
        assert!(read(&[0xff, 0xfe, 0]).is_none());
    }
}
