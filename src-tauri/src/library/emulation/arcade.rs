use super::systems::compact;

const TABLE: &str = include_str!("arcade.tsv");

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Set {
    Game { family: &'static str, title: &'static str, parent: bool },
    Bios,
}

fn row(at: usize) -> (usize, &'static str) {
    let start = TABLE.as_bytes()[..at].iter().rposition(|&b| b == b'\n').map_or(0, |i| i + 1);
    let end = TABLE.as_bytes()[at..].iter().position(|&b| b == b'\n').map_or(TABLE.len(), |i| at + i);
    (start, TABLE.get(start..end).unwrap_or("").trim_end_matches('\r'))
}

pub fn find(set: &str) -> Option<Set> {
    let set = set.to_ascii_lowercase();
    let (mut low, mut high) = (0, TABLE.len());
    while low < high {
        let (start, line) = row(low + (high - low) / 2);
        let mut fields = line.splitn(3, '\t');
        let name = fields.next().unwrap_or("");
        match name.cmp(&set) {
            std::cmp::Ordering::Equal => {
                let parent = fields.next().unwrap_or("");
                let title = fields.next().unwrap_or("");
                if title.is_empty() {
                    return Some(Set::Bios);
                }
                return Some(Set::Game { family: if parent.is_empty() { name } else { parent }, title, parent: parent.is_empty() });
            }
            std::cmp::Ordering::Less => low = TABLE.as_bytes()[start..].iter().position(|&b| b == b'\n').map_or(high, |i| start + i + 1),
            std::cmp::Ordering::Greater => high = start,
        }
    }
    None
}

pub fn short_title(description: &str) -> &str {
    let mut depth = 0usize;
    for (i, c) in description.char_indices() {
        match c {
            '(' => depth += 1,
            ')' => depth = depth.saturating_sub(1),
            '/' if depth == 0 && i > 0 && description[..i].ends_with(' ') && description[i + 1..].starts_with(' ') => {
                let head = description[..i].trim_end();
                return if compact(head).len() >= 2 { head } else { description };
            }
            _ => {}
        }
    }
    description
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_arcade_sets() {
        assert_eq!(find("sf2"), Some(Set::Game { family: "sf2", title: "Street Fighter II: The World Warrior (World 910522)", parent: true }));
        assert_eq!(find("PacMan"), Some(Set::Game { family: "puckman", title: "Pac-Man (Midway)", parent: false }));
        assert_eq!(find("neogeo"), Some(Set::Bios));
        assert_eq!(find("qsound"), Some(Set::Bios));
        assert_eq!(find("jeuinconnu"), None);
        assert_eq!(find(""), None);
        assert_eq!(find("~~~~"), None);
    }

    #[test]
    fn table_is_sorted_and_complete() {
        let names: Vec<&str> = TABLE.lines().map(|l| l.split('\t').next().unwrap_or("")).collect();
        assert!(names.len() > 40_000);
        assert!(names.windows(2).all(|w| w[0] < w[1]));
        assert!(TABLE.lines().all(|l| l.split('\t').count() == 3));
        assert!(find(names[0]).is_some() && find(names[names.len() - 1]).is_some());
    }

    #[test]
    fn keeps_the_first_of_two_titles() {
        assert_eq!(short_title("The King of Fighters '98 - The Slugfest / King of Fighters '98 - Dream Match Never Ends (NGM-2420)"), "The King of Fighters '98 - The Slugfest");
        assert_eq!(short_title("'99: The Last War (Crux / Kyugo)"), "'99: The Last War (Crux / Kyugo)");
        assert_eq!(short_title("Metal Slug - Super Vehicle-001"), "Metal Slug - Super Vehicle-001");
    }
}
