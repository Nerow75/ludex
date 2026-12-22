use serde::{Deserialize, Serialize};
use std::cell::Cell;
use std::collections::{BTreeMap, HashMap};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU8, Ordering};

macro_rules! languages {
    ($($lang:ident, $code:literal, $steam:literal, $primary:literal, $catalog:expr;)+) => {
        #[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
        pub enum Language {
            #[default]
            #[serde(rename = "system")]
            System,
            $(#[serde(rename = $code)] $lang,)+
        }

        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
        pub enum Lang {
            $(#[serde(rename = $code)] $lang,)+
        }

        impl Lang {
            pub const ALL: &'static [Lang] = &[$(Lang::$lang,)+];

            pub fn steam(self) -> &'static str {
                match self { $(Lang::$lang => $steam,)+ }
            }

            pub fn code(self) -> &'static str {
                match self { $(Lang::$lang => $code,)+ }
            }

            fn primary(self) -> u16 {
                match self { $(Lang::$lang => $primary,)+ }
            }

            fn catalog_source(self) -> &'static str {
                match self { $(Lang::$lang => $catalog,)+ }
            }
        }

        pub fn resolve(language: Language) -> Lang {
            match language {
                Language::System => system(),
                $(Language::$lang => Lang::$lang,)+
            }
        }
    };
}

languages! {
    Fr, "fr", "french", 0x0C, "{}";
    En, "en", "english", 0x09, "{}";
    ZhCn, "zh-CN", "schinese", 0x04, include_str!("../locales/zh-CN.json");
    Ru, "ru", "russian", 0x19, include_str!("../locales/ru.json");
    Es, "es", "spanish", 0x0A, include_str!("../locales/es.json");
    PtBr, "pt-BR", "brazilian", 0x16, include_str!("../locales/pt-BR.json");
    De, "de", "german", 0x07, include_str!("../locales/de.json");
    Ja, "ja", "japanese", 0x11, include_str!("../locales/ja.json");
    Ko, "ko", "koreana", 0x12, include_str!("../locales/ko.json");
    Pl, "pl", "polish", 0x15, include_str!("../locales/pl.json");
    Tr, "tr", "turkish", 0x1F, include_str!("../locales/tr.json");
    ZhTw, "zh-TW", "tchinese", 0x7C04, include_str!("../locales/zh-TW.json");
    It, "it", "italian", 0x10, include_str!("../locales/it.json");
    Uk, "uk", "ukrainian", 0x22, include_str!("../locales/uk.json");
    Th, "th", "thai", 0x1E, include_str!("../locales/th.json");
    Cs, "cs", "czech", 0x05, include_str!("../locales/cs.json");
    Hu, "hu", "hungarian", 0x0E, include_str!("../locales/hu.json");
    Nl, "nl", "dutch", 0x13, include_str!("../locales/nl.json");
    Sv, "sv", "swedish", 0x1D, include_str!("../locales/sv.json");
    Vi, "vi", "vietnamese", 0x2A, include_str!("../locales/vi.json");
}

impl Lang {
    pub fn locale(self) -> &'static str {
        match self {
            Lang::Fr => "fr-FR",
            Lang::En => "en-US",
            Lang::Ru => "ru-RU",
            Lang::Es => "es-ES",
            Lang::De => "de-DE",
            Lang::Ja => "ja-JP",
            Lang::Ko => "ko-KR",
            Lang::Pl => "pl-PL",
            Lang::Tr => "tr-TR",
            Lang::It => "it-IT",
            Lang::Uk => "uk-UA",
            Lang::Th => "th-TH",
            Lang::Cs => "cs-CZ",
            Lang::Hu => "hu-HU",
            Lang::Nl => "nl-NL",
            Lang::Sv => "sv-SE",
            Lang::Vi => "vi-VN",
            Lang::ZhCn | Lang::ZhTw | Lang::PtBr => self.code(),
        }
    }

    pub fn gog(self) -> &'static str {
        match self {
            Lang::ZhCn => "cn",
            Lang::ZhTw => "zh",
            Lang::PtBr => "br",
            Lang::Ja => "jp",
            Lang::Cs => "cz",
            _ => self.code(),
        }
    }

    pub fn decimal(self) -> char {
        match self {
            Lang::En | Lang::ZhCn | Lang::ZhTw | Lang::Ja | Lang::Ko | Lang::Th => '.',
            _ => ',',
        }
    }

    pub fn thousands(self) -> char {
        match self {
            _ if self.decimal() == '.' => ',',
            Lang::Es | Lang::PtBr | Lang::De | Lang::Tr | Lang::It | Lang::Nl | Lang::Vi => '.',
            _ => '\u{a0}',
        }
    }

    fn plural(self, n: u64) -> &'static str {
        let (unit, tens) = (n % 10, n % 100);
        let few = (2..=4).contains(&unit) && !(12..=14).contains(&tens);
        match self {
            Lang::ZhCn | Lang::ZhTw | Lang::Ja | Lang::Ko | Lang::Th | Lang::Vi => "other",
            Lang::Ru | Lang::Uk if unit == 1 && tens != 11 => "one",
            Lang::Fr | Lang::PtBr if n < 2 => "one",
            _ if n == 1 => "one",
            Lang::Ru | Lang::Uk | Lang::Pl => if few { "few" } else { "many" },
            Lang::Cs if (2..=4).contains(&n) => "few",
            _ => "other",
        }
    }
}

const TRADITIONAL_CHINESE: [u16; 4] = [0x0404, 0x0C04, 0x1404, 0x7C04];

static CURRENT: AtomicU8 = AtomicU8::new(Lang::Fr as u8);

thread_local! {
    static FORCED: Cell<Option<Lang>> = const { Cell::new(None) };
}

pub fn system() -> Lang {
    #[cfg(windows)]
    {
        // SAFETY : fonction sans argument ni effet, toujours disponible.
        let id = unsafe { windows::Win32::Globalization::GetUserDefaultUILanguage() };
        from_langid(id)
    }
    #[cfg(not(windows))]
    {
        Lang::Fr
    }
}

pub fn from_langid(id: u16) -> Lang {
    if TRADITIONAL_CHINESE.contains(&id) {
        return Lang::ZhTw;
    }
    Lang::ALL.iter().copied().find(|l| l.primary() == id & 0x3FF).unwrap_or(Lang::En)
}

pub fn set(lang: Lang) {
    CURRENT.store(lang as u8, Ordering::Relaxed);
}

pub fn current() -> Lang {
    FORCED.with(Cell::get).unwrap_or_else(|| Lang::ALL[CURRENT.load(Ordering::Relaxed) as usize])
}

pub fn french() -> bool {
    current() == Lang::Fr
}

pub fn french_or_english() -> Lang {
    if french() { Lang::Fr } else { Lang::En }
}

pub fn steam_language() -> &'static str {
    current().steam()
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum Text {
    Plain(String),
    Plural(BTreeMap<String, String>),
}

type Catalog = HashMap<String, Text>;

fn catalog(lang: Lang) -> &'static Catalog {
    static CATALOGS: [OnceLock<Catalog>; Lang::ALL.len()] = [const { OnceLock::new() }; Lang::ALL.len()];
    CATALOGS[lang as usize].get_or_init(|| serde_json::from_str(lang.catalog_source()).unwrap_or_default())
}

pub fn find(english: &str) -> Option<&'static Text> {
    let lang = current();
    if matches!(lang, Lang::Fr | Lang::En) {
        return None;
    }
    catalog(lang).get(english)
}

pub fn fixed(english: &'static str) -> &'static str {
    match find(english) {
        Some(Text::Plain(text)) => text,
        _ => english,
    }
}

impl Text {
    pub fn render(&self, values: &[(&str, String)]) -> String {
        match self {
            Text::Plain(text) => fill(text, values),
            Text::Plural(forms) => {
                let count = values.iter().find_map(|(_, v)| v.parse::<u64>().ok()).unwrap_or(0);
                let form = forms.get(current().plural(count)).or_else(|| forms.get("other"));
                form.map(|text| fill(text, values)).unwrap_or_default()
            }
        }
    }
}

fn fill(template: &str, values: &[(&str, String)]) -> String {
    let mut out = String::with_capacity(template.len() + 32);
    let mut next = 0;
    let mut chars = template.chars().peekable();
    while let Some(c) = chars.next() {
        if (c == '{' || c == '}') && chars.next_if_eq(&c).is_some() || c != '{' {
            out.push(c);
            continue;
        }
        let inside: String = chars.by_ref().take_while(|c| *c != '}').collect();
        let name = match inside.split(':').next().unwrap_or_default().trim() {
            "" => {
                next += 1;
                (next - 1).to_string()
            }
            name => name.to_string(),
        };
        out.extend(values.iter().find(|(n, _)| *n == name).map(|(_, v)| v.as_str()));
    }
    out
}

#[cfg(test)]
pub fn with<T>(lang: Lang, f: impl FnOnce() -> T) -> T {
    let before = FORCED.with(|c| c.replace(Some(lang)));
    let out = f();
    FORCED.with(|c| c.set(before));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_language_ids() {
        assert_eq!(from_langid(0x040C), Lang::Fr); // France
        assert_eq!(from_langid(0x0C0C), Lang::Fr); // Canada
        assert_eq!(from_langid(0x100C), Lang::Fr); // Suisse
        assert_eq!(from_langid(0x0409), Lang::En); // États-Unis
        assert_eq!(from_langid(0x0809), Lang::En); // Royaume-Uni
        assert_eq!(from_langid(0x0407), Lang::De);
        assert_eq!(from_langid(0x0416), Lang::PtBr);
        assert_eq!(from_langid(0x080A), Lang::Es);
        assert_eq!(from_langid(0x0804), Lang::ZhCn);
        assert_eq!(from_langid(0x0404), Lang::ZhTw);
        assert_eq!(from_langid(0x0C04), Lang::ZhTw);
        assert_eq!(from_langid(0x0439), Lang::En);
    }

    #[test]
    fn explicit_settings_win_over_windows() {
        assert_eq!(resolve(Language::Fr), Lang::Fr);
        assert_eq!(resolve(Language::En), Lang::En);
        assert_eq!(resolve(Language::PtBr), Lang::PtBr);
    }

    #[test]
    fn texts_follow_the_language() {
        let title = "Hades";
        let n = 3;
        with(Lang::Fr, || {
            assert_eq!(tr!("Jouer", "Play"), "Jouer");
            assert_eq!(tr!("Jeu « {title} » lancé", "{title} launched"), "Jeu « Hades » lancé");
            assert_eq!(tr!("{} jeux", "{} games", n), "3 jeux");
            assert_eq!(tr_str!("Annulé.", "Canceled."), "Annulé.");
            assert_eq!(steam_language(), "french");
        });
        with(Lang::En, || {
            assert_eq!(tr!("Jouer", "Play"), "Play");
            assert_eq!(tr!("Jeu « {title} » lancé", "{title} launched"), "Hades launched");
            assert_eq!(tr!("{n} jeux", "{n} games", n = n + 1), "4 games");
            assert_eq!(steam_language(), "english");
        });
    }

    #[test]
    fn language_setting_is_read_safely() {
        #[derive(Deserialize)]
        struct S {
            language: Language,
        }
        let read: S = serde_json::from_str(r#"{"language":"en"}"#).unwrap();
        assert_eq!(read.language, Language::En);
        assert_eq!(serde_json::to_string(&Language::System).unwrap(), r#""system""#);
        assert_eq!(serde_json::to_string(&Language::ZhCn).unwrap(), r#""zh-CN""#);
        assert_eq!(serde_json::to_string(&Lang::PtBr).unwrap(), r#""pt-BR""#);
    }

    #[test]
    fn missing_text_falls_back_to_english() {
        let title = "Hades";
        with(Lang::De, || {
            assert_eq!(tr!("Texte jamais traduit {title}", "Never translated {title}"), "Never translated Hades");
            assert_eq!(tr_str!("Texte jamais traduit", "Never translated"), "Never translated");
        });
    }

    #[test]
    fn macro_values_are_named_like_the_english_text() {
        let text = Text::Plain("{1} ({title}, {n}) {0} {{x}} {r}".into());
        let values = [("title", "Hades".to_string()), ("0", "a".into()), ("1", "b".into()), ("n", "3".into())];
        assert_eq!(text.render(&values), "b (Hades, 3) a {x} ");
        assert_eq!(Text::Plain("{} puis {}".into()).render(&[("0", "a".into()), ("1", "b".into())]), "a puis b");
    }

    #[test]
    fn plurals_follow_each_language() {
        let form = |lang: Lang, n: u64| lang.plural(n);
        for (n, ru, pl, cs, fr, de, ja) in [
            (0, "many", "many", "other", "one", "other", "other"),
            (1, "one", "one", "one", "one", "one", "other"),
            (3, "few", "few", "few", "other", "other", "other"),
            (12, "many", "many", "other", "other", "other", "other"),
            (21, "one", "many", "other", "other", "other", "other"),
            (23, "few", "few", "other", "other", "other", "other"),
        ] {
            assert_eq!(form(Lang::Ru, n), ru, "ru {n}");
            assert_eq!(form(Lang::Uk, n), ru, "uk {n}");
            assert_eq!(form(Lang::Pl, n), pl, "pl {n}");
            assert_eq!(form(Lang::Cs, n), cs, "cs {n}");
            assert_eq!(form(Lang::PtBr, n), fr, "pt-BR {n}");
            assert_eq!(form(Lang::De, n), de, "de {n}");
            assert_eq!(form(Lang::Ja, n), ja, "ja {n}");
        }
        let forms = [("one", "{n} игра"), ("few", "{n} игры"), ("many", "{n} игр")];
        let text = Text::Plural(forms.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect());
        with(Lang::Ru, || assert_eq!(text.render(&[("title", "Hades".into()), ("n", "22".into())]), "22 игры"));
    }

    #[test]
    fn catalogs_keep_the_values_of_the_english_text() {
        let names = |text: &str| {
            let mut next = 0;
            let mut found = Vec::new();
            let mut rest = text.replace("{{", "").replace("}}", "");
            while let Some(start) = rest.find('{') {
                let end = start + rest[start..].find('}').expect("accolade fermée");
                let name = rest[start + 1..end].split(':').next().unwrap().trim().to_string();
                found.push(if name.is_empty() { next += 1; (next - 1).to_string() } else { name });
                rest = rest[end + 1..].to_string();
            }
            found.sort();
            found.dedup();
            found
        };
        for lang in Lang::ALL {
            let parsed: Result<Catalog, _> = serde_json::from_str(lang.catalog_source());
            for (english, text) in parsed.unwrap_or_else(|e| panic!("{} : {e}", lang.code())) {
                let forms: Vec<String> = match text {
                    Text::Plain(t) => vec![t],
                    Text::Plural(forms) => {
                        assert!(forms.contains_key("other") || forms.contains_key("many"), "{} : {english}", lang.code());
                        forms.into_values().collect()
                    }
                };
                for form in forms {
                    assert!(!form.trim().is_empty() && !form.contains('—'), "{} : {english}", lang.code());
                    assert_eq!(names(&form), names(&english), "{} : {english}", lang.code());
                }
            }
        }
    }
}
