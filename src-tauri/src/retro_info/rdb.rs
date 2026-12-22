use crate::library::emulation::region_rank;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

const MAGIC: &[u8] = b"RARCHDB\0";
const HEADER: usize = 16;
const MAX_ENTRIES: usize = 200_000;
const MAX_DEPTH: usize = 8;
const MAX_PEOPLE: usize = 3;
const MAX_TEXT: usize = 120;
const OLDEST: u16 = 1972;
const NEWEST: u16 = 2099;
const LESSER_RANK: u8 = 10;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Facts {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub month: Option<u8>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub genres: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub developers: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub publishers: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub players: Option<u8>,
}

impl Facts {
    pub fn is_empty(&self) -> bool {
        self.year.is_none() && self.genres.is_empty() && self.developers.is_empty() && self.publishers.is_empty()
    }

    pub fn or(mut self, other: Option<&Facts>) -> Facts {
        let Some(other) = other else { return self };
        if self.year.is_none() {
            (self.year, self.month) = (other.year, other.month);
        }
        if tags(&self.genres).is_empty() {
            self.genres.clone_from(&other.genres);
        }
        if self.developers.is_empty() {
            self.developers.clone_from(&other.developers);
        }
        if self.publishers.is_empty() {
            self.publishers.clone_from(&other.publishers);
        }
        self
    }
}

struct Reader<'a> {
    data: &'a [u8],
    at: usize,
}

enum Value<'a> {
    Text(&'a [u8]),
    Number(u64),
    Other,
}

impl<'a> Reader<'a> {
    fn take(&mut self, len: usize) -> Option<&'a [u8]> {
        let end = self.at.checked_add(len)?;
        let bytes = self.data.get(self.at..end)?;
        self.at = end;
        Some(bytes)
    }

    fn number(&mut self, len: usize) -> Option<u64> {
        Some(self.take(len)?.iter().fold(0, |n, b| n << 8 | u64::from(*b)))
    }

    fn length(&mut self, len: usize) -> Option<usize> {
        usize::try_from(self.number(len)?).ok()
    }

    fn map_len(&mut self) -> Option<usize> {
        match self.take(1)?[0] {
            tag @ 0x80..=0x8f => Some(usize::from(tag & 0x0f)),
            0xde => self.length(2),
            0xdf => self.length(4),
            _ => None,
        }
    }

    fn at_nil(&self) -> bool {
        self.data.get(self.at) == Some(&0xc0)
    }

    fn value(&mut self, depth: usize) -> Option<Value<'a>> {
        if depth > MAX_DEPTH {
            return None;
        }
        let tag = self.take(1)?[0];
        let text = |len: usize, r: &mut Self| r.take(len).map(Value::Text);
        match tag {
            0x00..=0x7f => Some(Value::Number(u64::from(tag))),
            0x80..=0x8f => self.skip(usize::from(tag & 0x0f) * 2, depth),
            0x90..=0x9f => self.skip(usize::from(tag & 0x0f), depth),
            0xa0..=0xbf => text(usize::from(tag & 0x1f), self),
            0xc4 | 0xd9 => self.length(1).and_then(|n| text(n, self)),
            0xc5 | 0xda => self.length(2).and_then(|n| text(n, self)),
            0xc6 | 0xdb => self.length(4).and_then(|n| text(n, self)),
            0xcc..=0xcf => self.number(1 << (tag - 0xcc)).map(Value::Number),
            0xd0..=0xd3 => self.take(1 << (tag - 0xd0)).map(|_| Value::Other),
            0xca => self.take(4).map(|_| Value::Other),
            0xcb => self.take(8).map(|_| Value::Other),
            0xc0 | 0xc2 | 0xc3 | 0xe0..=0xff => Some(Value::Other),
            0xdc => self.length(2).and_then(|n| self.skip(n, depth)),
            0xdd => self.length(4).and_then(|n| self.skip(n, depth)),
            0xde => self.length(2).and_then(|n| self.skip(n.checked_mul(2)?, depth)),
            0xdf => self.length(4).and_then(|n| self.skip(n.checked_mul(2)?, depth)),
            _ => None,
        }
    }

    fn skip(&mut self, count: usize, depth: usize) -> Option<Value<'a>> {
        for _ in 0..count {
            self.value(depth + 1)?;
        }
        Some(Value::Other)
    }
}

#[derive(Default)]
struct Row {
    name: String,
    facts: Facts,
}

fn clean(text: &str) -> Option<String> {
    let text: String = text.chars().filter(|c| !c.is_control()).take(MAX_TEXT).collect();
    let text = text.trim();
    let known = text.chars().count() > 1 && !["unknown", "n/a", "none"].contains(&text.to_lowercase().as_str());
    known.then(|| text.to_string())
}

fn list(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for part in text.split(" / ").filter_map(clean) {
        if !out.contains(&part) && out.len() < MAX_PEOPLE {
            out.push(part);
        }
    }
    out
}

fn row(reader: &mut Reader) -> Option<Row> {
    let mut row = Row::default();
    for _ in 0..reader.map_len()? {
        let key = match reader.value(0)? {
            Value::Text(key) => key,
            _ => b"",
        };
        let value = reader.value(0)?;
        match (key, value) {
            (b"name", Value::Text(t)) => row.name = String::from_utf8_lossy(t).into_owned(),
            (b"genre", Value::Text(t)) => row.facts.genres = list(&String::from_utf8_lossy(t)),
            (b"developer", Value::Text(t)) => row.facts.developers = list(&String::from_utf8_lossy(t)),
            (b"publisher", Value::Text(t)) => row.facts.publishers = list(&String::from_utf8_lossy(t)),
            (b"releaseyear", Value::Number(n)) => row.facts.year = u16::try_from(n).ok().filter(|y| (OLDEST..=NEWEST).contains(y)),
            (b"releasemonth", Value::Number(n)) => row.facts.month = u8::try_from(n).ok().filter(|m| (1..=12).contains(m)),
            (b"users", Value::Number(n)) => row.facts.players = u8::try_from(n).ok().filter(|p| *p > 0),
            _ => {}
        }
    }
    Some(row)
}

pub fn parse(data: &[u8]) -> Result<BTreeMap<String, Facts>, String> {
    let unreadable = || tr!("base libretro illisible", "unreadable libretro database");
    if !data.starts_with(MAGIC) {
        return Err(unreadable());
    }
    let mut reader = Reader { data, at: HEADER };
    let mut groups: HashMap<String, Vec<Row>> = HashMap::new();
    let mut count = 0;
    while !reader.at_nil() {
        let row = row(&mut reader).ok_or_else(unreadable)?;
        count += 1;
        if count > MAX_ENTRIES {
            return Err(unreadable());
        }
        let key = super::key(&row.name);
        if super::usable(&key) {
            groups.entry(key).or_default().push(row);
        }
    }
    Ok(groups.into_iter().map(|(key, rows)| (key, merge(rows))).filter(|(_, facts)| !facts.is_empty()).collect())
}

fn most_common(rows: &[Row], field: impl Fn(&Facts) -> &Vec<String>) -> Vec<String> {
    let mut counts: Vec<(&Vec<String>, usize)> = Vec::new();
    for value in rows.iter().map(|r| field(&r.facts)).filter(|v| !v.is_empty()) {
        match counts.iter_mut().find(|(v, _)| *v == value) {
            Some((_, n)) => *n += 1,
            None => counts.push((value, 1)),
        }
    }
    let best = counts.iter().map(|(_, n)| *n).max().unwrap_or(0);
    counts.into_iter().find(|(_, n)| *n == best).map(|(v, _)| v.clone()).unwrap_or_default()
}

fn merge(mut rows: Vec<Row>) -> Facts {
    if rows.iter().any(|r| region_rank(&r.name) < LESSER_RANK) {
        rows.retain(|r| region_rank(&r.name) < LESSER_RANK);
    }
    let first = rows.iter().filter_map(|r| r.facts.year.map(|y| (y, r.facts.month.unwrap_or(13)))).min();
    Facts {
        year: first.map(|(y, _)| y),
        month: first.map(|(_, m)| m).filter(|m| *m <= 12),
        genres: most_common(&rows, |f| &f.genres),
        developers: most_common(&rows, |f| &f.developers),
        publishers: most_common(&rows, |f| &f.publishers),
        players: rows.iter().filter_map(|r| r.facts.players).max(),
    }
}

const GENRE_TAGS: &[(&str, &[u32])] = &[
    ("action", &[19]),
    ("adventure", &[21]),
    ("sports", &[701]),
    ("platform", &[1625, 19]),
    ("platformer", &[1625, 19]),
    ("role-playing (rpg)", &[122]),
    ("action role-playing", &[4231, 122]),
    ("racing", &[699]),
    ("shooter", &[1774, 19]),
    ("gun", &[1774, 19]),
    ("lightgun shooter", &[1774, 19]),
    ("shoot'em up", &[4255, 19]),
    ("beat'em up", &[4158, 19]),
    ("beat 'em up", &[4158, 19]),
    ("fighting", &[1743, 19]),
    ("hack and slash", &[1646, 19]),
    ("survival horror", &[3978, 21]),
    ("simulation", &[599]),
    ("flight simulator", &[599]),
    ("breeding", &[599]),
    ("strategy", &[9]),
    ("slg", &[9]),
    ("shogi", &[1770, 9]),
    ("chess", &[4184, 1770, 9]),
    ("go", &[1770, 9]),
    ("puzzle", &[1664, 597]),
    ("tetris", &[1664, 37376, 597]),
    ("thinking", &[1664, 597]),
    ("breakout", &[1773, 597]),
    ("board", &[1770, 597]),
    ("mahjong", &[33572, 1770, 597]),
    ("card", &[1666, 597]),
    ("mini games", &[8093, 597]),
    ("casual game", &[597]),
    ("party", &[7178, 597]),
    ("music", &[1621, 597]),
    ("rhythm", &[1752, 597]),
    ("dancing", &[1752, 597]),
    ("sing", &[1621, 597]),
    ("educational", &[1036, 597]),
    ("quiz", &[10437, 597]),
    ("gambling", &[16250, 597]),
    ("cooking", &[3920, 597]),
    ("pinball", &[6621, 597]),
    ("hunting and fishing", &[701]),
    ("sports with animals", &[701]),
    ("basketball", &[1746, 701]),
    ("tennis", &[5914, 701]),
    ("boxing", &[12190, 701]),
    ("wrestling", &[47827, 701]),
    ("football", &[701]),
    ("visual novel", &[3799, 21]),
    ("sound novel", &[3799, 21]),
    ("interactive comic", &[3799, 21]),
    ("interactive fiction", &[11014, 21]),
    ("interactive movie", &[18594, 21]),
    ("dating", &[9551]),
    ("role-playing", &[122]),
    ("japanese role-playing", &[4434, 122]),
    ("tactical role-playing", &[21725, 122, 9]),
    ("massively multiplayer online role-playing", &[1754, 128, 122]),
    ("action-adventure", &[4106, 19, 21]),
    ("first-person shooter", &[1663, 19]),
    ("third-person shooter", &[3814, 19]),
    ("run and gun", &[1774, 19]),
    ("shoot 'em up", &[4255, 19]),
    ("stealth", &[1687, 19]),
    ("metroidvania", &[1628, 19, 21]),
    ("open world", &[1695]),
    ("real-time strategy", &[1676, 9]),
    ("turn-based strategy", &[1741, 9]),
    ("social simulation", &[10235, 599]),
    ("life simulation", &[10235, 599]),
    ("farm life sim", &[87918, 10235, 599]),
    ("city-building", &[4328, 599]),
    ("vehicle simulation", &[599]),
    ("sim racing", &[699, 599]),
    ("kart racing", &[699]),
    ("arcade racing", &[699]),
    ("association football", &[701]),
    ("horror", &[1667]),
    ("graphic adventure", &[1698, 21]),
    ("point-and-click adventure", &[1698, 21]),
    ("falling block puzzle", &[1664, 597]),
];

pub fn tags(genres: &[String]) -> Vec<u32> {
    let known: Vec<&[u32]> = genres
        .iter()
        .flat_map(|g| g.split(['/', ',', ';']))
        .filter_map(|g| {
            let lower = g.trim().to_lowercase();
            let name = [" video game", " game", " video"].iter().find_map(|end| lower.strip_suffix(end)).unwrap_or(&lower);
            GENRE_TAGS.iter().find(|(n, _)| *n == name).map(|(_, t)| *t)
        })
        .collect();
    let mut out: Vec<u32> = Vec::new();
    for tag in known.iter().filter_map(|t| t.first()).chain(known.iter().flat_map(|t| t.iter().skip(1))) {
        if !out.contains(tag) {
            out.push(*tag);
        }
    }
    out
}

#[cfg(test)]
pub mod tests {
    use super::*;

    fn text(out: &mut Vec<u8>, s: &str) {
        if s.len() < 32 {
            out.push(0xa0 | s.len() as u8);
        } else {
            out.extend([0xd9, s.len() as u8]);
        }
        out.extend(s.as_bytes());
    }

    pub fn database(rows: &[&[(&str, &str)]]) -> Vec<u8> {
        let mut out = MAGIC.to_vec();
        out.extend([0; 8]);
        for fields in rows {
            out.push(0x80 | fields.len() as u8);
            for (key, value) in *fields {
                text(&mut out, key);
                match value.parse::<u16>() {
                    Ok(n) => {
                        out.push(0xcd);
                        out.extend(n.to_be_bytes());
                    }
                    Err(_) => text(&mut out, value),
                }
            }
        }
        out.push(0xc0);
        out
    }

    #[test]
    fn groups_the_versions_of_a_game() {
        let data = database(&[
            &[("name", "Legend of Zelda, The - The Wind Waker (USA)"), ("genre", "Action / Adventure"), ("releaseyear", "2003"), ("releasemonth", "3"), ("developer", "Nintendo"), ("users", "1")],
            &[("name", "The Legend of Zelda: The Wind Waker (Japan)"), ("genre", "Action / Adventure"), ("releaseyear", "2002"), ("releasemonth", "12"), ("publisher", "Nintendo / Capcom")],
            &[("name", "The Legend of Zelda: The Wind Waker (USA) (Demo)"), ("genre", "Compilation"), ("releaseyear", "2001")],
            &[("name", "Rien (USA)"), ("serial", "ABC")],
            &[("name", "Inconnu (USA)"), ("releaseyear", "1"), ("developer", "Unknown")],
        ]);
        let games = parse(&data).unwrap();
        assert_eq!(games.len(), 1);
        let facts = &games["thelegendofzeldathewindwaker"];
        assert_eq!((facts.year, facts.month), (Some(2002), Some(12)));
        assert_eq!(facts.genres, ["Action", "Adventure"]);
        assert_eq!(facts.developers, ["Nintendo"]);
        assert_eq!(facts.publishers, ["Nintendo", "Capcom"]);
        assert_eq!(facts.players, Some(1));
    }

    #[test]
    fn refuses_broken_databases() {
        let good = database(&[&[("name", "Tetris (World)"), ("releaseyear", "1989")]]);
        assert!(parse(&good).is_ok());
        assert!(parse(b"").is_err());
        assert!(parse(b"<html>").is_err());
        assert!(parse(&good[..good.len() - 1]).is_err());
        assert!(parse(&good[..good.len() - 4]).is_err());
        let mut deep = good[..HEADER].to_vec();
        deep.extend([0x81, 0xa1, b'x']);
        deep.extend([0x91; 64]);
        assert!(parse(&deep).is_err());
        let mut huge = good[..HEADER].to_vec();
        huge.extend([0xdf, 0xff, 0xff, 0xff, 0xff]);
        assert!(parse(&huge).is_err());
    }

    #[test]
    fn turns_genres_into_steam_tags() {
        let tags = |list: &[&str]| tags(&list.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        assert_eq!(tags(&["Action", "Adventure"]), [19, 21]);
        assert_eq!(tags(&["Platform", "Puzzle"]), [1625, 1664, 19, 597]);
        assert_eq!(tags(&["Role-playing (RPG)"]), [122]);
        assert_eq!(tags(&["Beat'em Up", "Miscellaneous"]), [4158, 19]);
        assert!(tags(&["Compilation"]).is_empty());
        assert!(GENRE_TAGS.iter().all(|(name, tags)| *name == name.to_lowercase() && !tags.is_empty()));
    }
}
