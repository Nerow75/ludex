use std::path::PathBuf;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Build {
    pub label: String,
    pub dir: Option<PathBuf>,
    pub exe: PathBuf,
}

impl Build {
    pub fn key(&self) -> String {
        exe_key(&self.exe)
    }
}

pub fn exe_key(exe: &std::path::Path) -> String {
    format!("{:016x}", crate::images::fnv(&super::dir_key(&exe.to_string_lossy())))
}

#[derive(Clone, Debug, Default, PartialEq, Eq, PartialOrd, Ord)]
pub struct Rank {
    full: bool,
    numbers: Vec<u64>,
    channel: u8,
    channel_number: u64,
    wide: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Name {
    pub base: String,
    pub label: Option<String>,
    pub sure: bool,
    pub rank: Rank,
}

const PLATFORM: &[&str] = &[
    "win", "windows", "win32", "win64", "x64", "x86", "64bit", "32bit", "64bits", "32bits", "amd64", "pc", "windowsnoeditor", "windowsclient", "standalone",
    "portable", "shipping",
];
const NARROW: &[&str] = &["win32", "x86", "32bit", "32bits"];
const FILLER: &[&str] = &["version", "ver", "final", "release"];
const STABLE: u8 = 5;
const CHANNELS: &[(&str, u8)] = &[
    ("debug", 0),
    ("prototype", 1),
    ("proto", 1),
    ("dev", 1),
    ("nightly", 1),
    ("snapshot", 1),
    ("alpha", 2),
    ("beta", 3),
    ("preview", 3),
    ("playtest", 3),
    ("rc", 4),
    ("demo", STABLE),
    ("build", STABLE),
];

fn is_separator(c: char) -> bool {
    c.is_whitespace() || matches!(c, '_' | '-' | '(' | ')' | '[' | ']' | '+')
}

struct Token {
    start: usize,
    text: String,
    copy: bool,
}

fn tokens(name: &str) -> Vec<Token> {
    let mut out: Vec<Token> = Vec::new();
    let mut start = None;
    for (i, c) in name.char_indices().chain([(name.len(), ' ')]) {
        match (is_separator(c), start) {
            (false, None) => start = Some(i),
            (true, Some(s)) => {
                let copy = c == ')' && name[..s].ends_with('(');
                out.push(Token { start: s, text: name[s..i].to_lowercase(), copy });
                start = None;
            }
            _ => {}
        }
    }
    out
}

fn integer(text: &str) -> Option<u64> {
    (!text.is_empty() && text.len() <= 12 && text.bytes().all(|b| b.is_ascii_digit())).then(|| text.parse().ok()).flatten()
}

fn version_numbers(text: &str) -> Option<Vec<u64>> {
    let marked = text.strip_prefix('v').filter(|rest| rest.starts_with(|c: char| c.is_ascii_digit()));
    let body = marked.unwrap_or(text);
    let digits = body.trim_end_matches(|c: char| c.is_ascii_lowercase());
    let suffix = &body[digits.len()..];
    if suffix.len() > 1 || (marked.is_none() && !digits.contains('.')) {
        return None;
    }
    let mut numbers: Vec<u64> = digits.split('.').map(integer).collect::<Option<_>>()?;
    numbers.extend(suffix.bytes().map(|b| u64::from(b - b'a') + 1));
    Some(numbers)
}

fn channel(text: &str) -> Option<(&'static str, u8, Option<u64>)> {
    CHANNELS.iter().find_map(|&(word, rank)| {
        let rest = text.strip_prefix(word)?;
        if rest.is_empty() {
            return Some((word, rank, None));
        }
        integer(rest.trim_start_matches('.')).map(|n| (word, rank, Some(n)))
    })
}

fn date(tokens: &[Token]) -> Option<Vec<u64>> {
    let [year, month, day] = tokens else { return None };
    let (y, m, d) = (integer(&year.text)?, integer(&month.text)?, integer(&day.text)?);
    ((1990..2100).contains(&y) && (1..=12).contains(&m) && (1..=31).contains(&d)).then(|| vec![y, m, d])
}

fn compact_date(text: &str) -> Option<Vec<u64>> {
    let n = integer(text).filter(|_| text.len() == 8)?;
    let (y, m, d) = (n / 10_000, n / 100 % 100, n % 100);
    ((1990..2100).contains(&y) && (1..=12).contains(&m) && (1..=31).contains(&d)).then(|| vec![y, m, d])
}

pub fn split(name: &str) -> Name {
    let list = tokens(name);
    let mut rank = Rank { full: true, channel: STABLE, wide: true, ..Rank::default() };
    let mut left = list.len();
    let mut sure = false;
    let mut platform = false;
    while left > 0 {
        let token = &list[left - 1];
        let text = token.text.as_str();
        if PLATFORM.contains(&text) {
            rank.wide &= !NARROW.contains(&text);
            platform = true;
            left -= 1;
            continue;
        }
        if let Some(numbers) = version_numbers(text).or_else(|| compact_date(text)) {
            rank.numbers = numbers;
            sure = true;
            left -= 1;
            continue;
        }
        if let Some((word, level, number)) = channel(text) {
            rank.full &= word != "demo";
            rank.channel = level;
            rank.channel_number = number.unwrap_or(rank.channel_number);
            sure |= number.is_some();
            left -= 1;
            continue;
        }
        if let Some(numbers) = left.checked_sub(3).and_then(|from| date(&list[from..left])) {
            rank.numbers = numbers;
            sure = true;
            left -= 3;
            continue;
        }
        if let Some(n) = integer(text) {
            if token.copy {
                sure = true;
                left -= 1;
                continue;
            }
            if left > 1 && channel(&list[left - 2].text).is_some_and(|(_, _, number)| number.is_none()) {
                rank.channel_number = n;
                sure = true;
                left -= 1;
                continue;
            }
        }
        if FILLER.contains(&text) && left < list.len() && sure {
            left -= 1;
            continue;
        }
        break;
    }
    let Some(first) = list.get(left) else {
        return Name { base: name.trim().to_string(), label: None, sure: false, rank };
    };
    let trim = |s: &str| {
        let mut text = s.trim_matches(|c: char| is_separator(c) || c == '.').to_string();
        for (open, close) in [('(', ')'), ('[', ']')] {
            if text.matches(open).count() > text.matches(close).count() {
                text.push(close);
            }
        }
        text
    };
    Name { base: trim(&name[..first.start]), label: Some(trim(&name[first.start..])), sure: sure || platform && left > 0, rank }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parts(name: &str) -> (String, Option<String>) {
        let n = split(name);
        (n.base, n.label)
    }

    fn versioned(base: &str, label: &str) -> (String, Option<String>) {
        (base.to_string(), Some(label.to_string()))
    }

    #[test]
    fn versions_leave_the_name_of_the_game() {
        assert_eq!(parts("MonJeu-1.2.0-win64"), versioned("MonJeu", "1.2.0-win64"));
        assert_eq!(parts("Mon Jeu v2"), versioned("Mon Jeu", "v2"));
        assert_eq!(parts("mon_jeu_beta_3"), versioned("mon_jeu", "beta_3"));
        assert_eq!(parts("MonJeu build 1234"), versioned("MonJeu", "build 1234"));
        assert_eq!(parts("MonJeu 2024-05-12"), versioned("MonJeu", "2024-05-12"));
        assert_eq!(parts("MonJeu_20240512"), versioned("MonJeu", "20240512"));
        assert_eq!(parts("celeste-windows (1)"), versioned("celeste", "windows (1)"));
        assert_eq!(parts("MonJeu [v1.0.3b]"), versioned("MonJeu", "v1.0.3b"));
        assert_eq!(parts("MonJeu-0.3.0-beta.2"), versioned("MonJeu", "0.3.0-beta.2"));
        assert_eq!(parts("MonJeu Final 1.0"), versioned("MonJeu", "Final 1.0"));
        assert_eq!(parts("1.0"), versioned("", "1.0"));
        assert_eq!(parts("win64"), versioned("", "win64"));
    }

    #[test]
    fn numbers_that_belong_to_a_title_stay() {
        for title in ["Portal 2", "Football Manager 2024", "2048", "Half-Life 2", "Area 51", "Crash Test", "Final", "Release", "Été 1", "FIFA 23", "Alphabet"] {
            assert_eq!(parts(title), (title.to_string(), None), "{title}");
        }
        assert_eq!(parts("Rayman 2 v1.1"), versioned("Rayman 2", "v1.1"));
    }

    #[test]
    fn a_lone_word_is_not_a_sure_version() {
        assert!(!split("Street Fighter Alpha").sure);
        assert!(!split("Hades Demo").sure);
        assert!(!split("win64").sure);
        assert!(split("MonJeu-win64").sure && split("MonJeu beta 2").sure && split("1.0").sure);
    }

    #[test]
    fn the_latest_version_comes_first() {
        let mut names = [
            "Jeu demo 9.0",
            "Jeu dev",
            "Jeu",
            "Jeu 1.0 beta 2",
            "Jeu 1.0 beta 10",
            "Jeu 1.0 rc1",
            "Jeu 1.0 win32",
            "Jeu 1.0 win64",
            "Jeu 1.9",
            "Jeu 1.10",
            "Jeu 1.10a",
            "Jeu 2024-05-12",
        ];
        let expected = names;
        names.reverse();
        names.sort_by_key(|n| split(n).rank);
        assert_eq!(names, expected);
    }

    #[test]
    fn keys_ignore_case_and_separators() {
        let a = exe_key(std::path::Path::new(r"D:\Builds\Jeu.exe"));
        assert_eq!(a, exe_key(std::path::Path::new("d:/builds/jeu.EXE")));
        assert_eq!(a.len(), 16);
    }
}
