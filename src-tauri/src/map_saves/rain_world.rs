//! Sauvegardes de Rain World (`sav`, `sav2`, `sav3`) : un XML de .NET, avec la partie et sa copie
//! rangées dans deux listes parallèles. La partie est un texte découpé par ses propres balises.

use super::{Details, Progress};
use std::collections::HashSet;

/// `LEVELTOKENS` : jetons dorés. Les `LORE` : perles lues par un itérateur, une liste par époque.
const LISTS: [(&str, &str); 6] =
    [("level", "LEVELTOKENS"), ("sandbox", "SANDBOXTOKENS"), ("pearl", "LORE"), ("pearl", "LOREP"), ("pearl", "LOREDM"), ("pearl", "LOREFUT")];

/// `level/SU`, `sandbox/Hazer`, `pearl/SU_filt`, `echo/CC`.
struct RainWorld(HashSet<String>);

impl Progress for RainWorld {
    fn has(&self, key: &str) -> bool {
        self.0.contains(key)
    }

    fn details(&self) -> Details {
        Details::default()
    }
}

/// Le contenu de chaque `anyType` d'une des deux listes. Une valeur vide compte aussi.
fn entries<'a>(text: &'a str, list: &str) -> Option<Vec<&'a str>> {
    let inside = text.split_once(&format!("<{list}"))?.1.split_once('>')?.1.split_once(&format!("</{list}>"))?.0;
    let content = |entry: &'a str| {
        let (tag, rest) = entry.split_once('>')?;
        Some(if tag.ends_with('/') { "" } else { rest.split_once('<')?.0 })
    };
    inside.split("<anyType").skip(1).map(content).collect()
}

/// Valeur d'un champ : `NOM<mpdB>valeur<mpdA>`, `div` valant `mpd` ici.
fn field<'a>(text: &'a str, name: &str, div: &str) -> Option<&'a str> {
    let (between, equals) = (format!("<{div}A>"), format!("{name}<{div}B>"));
    text.split(between.as_str()).find_map(|f| f.strip_prefix(equals.as_str()))
}

pub fn read(raw: &[u8]) -> Option<Box<dyn Progress>> {
    // Le fichier finit par des zéros.
    let end = raw.iter().rposition(|b| *b != 0)? + 1;
    let text = String::from_utf8_lossy(raw.get(..end)?);
    let place = entries(&text, "Keys")?.iter().position(|k| *k == "save")?;
    let save = entries(&text, "Values")?.get(place)?.replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&");
    if !save.contains("<progDivB>") {
        return None;
    }
    let mut found = HashSet::new();
    for record in save.split("<progDivA>") {
        let Some((kind, body)) = record.split_once("<progDivB>") else { continue };
        if kind.ends_with("MISCPROG") {
            for (key, name) in LISTS {
                found.extend(field(body, name, "mpd").unwrap_or_default().split(',').filter(|v| !v.is_empty()).map(|v| format!("{key}/{v}")));
            }
        } else if kind.ends_with("SAVE STATE") {
            // 1 : sa région a été visitée. 2 : l'écho a été rencontré.
            let echoes = field(body, "DEATHPERSISTENTSAVEDATA", "sv").and_then(|d| field(d, "GHOSTS", "dp")).unwrap_or_default();
            found.extend(echoes.split(',').filter_map(|e| Some(format!("echo/{}", e.strip_suffix(":2")?))));
        }
    }
    Some(Box::new(RainWorld(found)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn state(echoes: &str) -> String {
        format!("SAVE STATE<progDivB>SAV STATE NUMBER<svB>White<svA>DEATHPERSISTENTSAVEDATA<svB>KARMA<dpB>3<dpA>GHOSTS<dpB>{echoes}<dpA><svA>FOOD<svB>2<svA><progDivA>")
    }

    fn file(backup: &str, save: &str) -> Vec<u8> {
        let plain = |t: &str| t.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
        let backup = if backup.is_empty() { "<anyType z:Id=\"8\" />".into() } else { format!("<anyType z:Id=\"8\">{}</anyType>", plain(backup)) };
        let mut out = format!(
            "\u{feff}<A><Keys z:Id=\"5\"><anyType z:Id=\"6\">save__Backup</anyType><anyType z:Id=\"7\">save</anyType></Keys><Values z:Id=\"9\">{backup}<anyType z:Id=\"10\">{}</anyType></Values></A>",
            plain(save)
        )
        .into_bytes();
        out.extend([0; 40]);
        out
    }

    #[test]
    fn lit_la_partie_et_pas_sa_copie() {
        let misc = "0123456789abcdef0123456789abcdefMISCPROG<progDivB>SHELTERLIST<mpdB>SU<mpdA>LEVELTOKENS<mpdB>SU,HI<mpdA>SANDBOXTOKENS<mpdB>Hazer<mpdA>LORE<mpdB>SU_filt<mpdA>LOREDM<mpdB>DM<mpdA><progDivA>";
        for backup in ["", &state("SH:2")] {
            let save = read(&file(backup, &format!("{misc}{}{}", state("CC:2,SI:1"), state("LF:2")))).unwrap();
            for yes in ["level/SU", "level/HI", "sandbox/Hazer", "pearl/SU_filt", "pearl/DM", "echo/CC", "echo/LF"] {
                assert!(save.has(yes), "{yes}");
            }
            for no in ["echo/SI", "echo/SH", "level/Hazer", "pearl/CC"] {
                assert!(!save.has(no), "{no}");
            }
        }
    }

    #[test]
    fn refuse_autre_chose_et_ne_plante_pas_sur_un_fichier_coupe() {
        for bad in [&b""[..], &[0; 20], b"hello", b"<Keys><Values>"] {
            assert!(read(bad).is_none());
        }
        let good = file("", &state("CC:2"));
        for cut in 0..good.len() {
            let _ = read(&good[..cut]);
        }
    }
}
