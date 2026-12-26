use crate::{AppState, epic_free, ggdeals, giveaways, lock, wishlist};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::sync::atomic::{AtomicUsize, Ordering};
use tauri::{AppHandle, Manager};

const SYSTEM: &str = "system";
const FALLBACK: &str = "US";

const CURRENCIES: &[(&str, &str)] = &[
    ("EUR", "AD AL AT AX BA BE BG CY CZ DE DK EE ES FI FO FR GF GI GP GR HR HU IE IT LT LU LV MC ME MK MQ MT NC NL PF PT RE RO RS SE SI SJ SK SM VA"),
    (
        "USD",
        "AF AG AI AM AO AR AS AW AZ BB BD BF BH BI BJ BM BN BO BS BT BW BY BZ CC CD CF CG CI CK CM CV CX DJ DM DO DZ EC EG EH ER ET FJ FK FM GA GD GE GH GL GM GN GQ GT GU GW GY HN HT IQ IS \
         JM JO KE KG KH KI KM KN KY LA LB LC LK LR LS LY MA MD MG MH ML MM MN MO MP MR MS MU MV MW MZ NA NE NF NG NI NP NR NU OM PA PG PK PM PN PR PS PW PY RW SB SC SD SH SL SN SO SR ST SV \
         SY SZ TC TD TG TJ TK TL TM TN TO TR TT TV TZ UG US UZ VC VE VG VI VU WF WS YE YT ZM ZW",
    ),
    ("GBP", "GB GG IM JE"),
    ("CHF", "CH LI"),
    ("AED", "AE"),
    ("AUD", "AU"),
    ("BRL", "BR"),
    ("CAD", "CA"),
    ("CLP", "CL"),
    ("CNY", "CN"),
    ("COP", "CO"),
    ("CRC", "CR"),
    ("HKD", "HK"),
    ("IDR", "ID"),
    ("ILS", "IL"),
    ("INR", "IN"),
    ("JPY", "JP"),
    ("KRW", "KR"),
    ("KWD", "KW"),
    ("KZT", "KZ"),
    ("MXN", "MX"),
    ("MYR", "MY"),
    ("NOK", "NO"),
    ("NZD", "NZ"),
    ("PEN", "PE"),
    ("PHP", "PH"),
    ("PLN", "PL"),
    ("QAR", "QA"),
    ("RUB", "RU"),
    ("SAR", "SA"),
    ("SGD", "SG"),
    ("THB", "TH"),
    ("TWD", "TW"),
    ("UAH", "UA"),
    ("UYU", "UY"),
    ("VND", "VN"),
    ("ZAR", "ZA"),
];

const WHOLE: [&str; 13] = ["CLP", "COP", "CRC", "IDR", "INR", "JPY", "KRW", "KZT", "PHP", "RUB", "TWD", "UYU", "VND"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Country {
    pub code: &'static str,
    pub currency: &'static str,
}

fn all() -> impl Iterator<Item = Country> {
    CURRENCIES.iter().flat_map(|&(currency, codes)| codes.split_ascii_whitespace().map(move |code| Country { code, currency }))
}

pub fn codes() -> Vec<&'static str> {
    all().map(|c| c.code).collect()
}

pub fn find(code: &str) -> Option<Country> {
    all().find(|c| c.code == code)
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Choice {
    #[default]
    System,
    Fixed(Country),
}

impl Choice {
    fn resolve(self) -> Country {
        match self {
            Choice::System => of_region(system().as_deref()),
            Choice::Fixed(country) => country,
        }
    }
}

impl Serialize for Choice {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(match self {
            Choice::System => SYSTEM,
            Choice::Fixed(country) => country.code,
        })
    }
}

impl<'de> Deserialize<'de> for Choice {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Choice, D::Error> {
        let code = String::deserialize(d)?;
        if code == SYSTEM {
            return Ok(Choice::System);
        }
        find(&code).map(Choice::Fixed).ok_or_else(|| serde::de::Error::custom("unknown country"))
    }
}

fn of_region(region: Option<&str>) -> Country {
    region.and_then(find).or_else(|| find(FALLBACK)).unwrap_or(Country { code: FALLBACK, currency: "USD" })
}

#[cfg(windows)]
fn system() -> Option<String> {
    use windows::Win32::Globalization::{GEO_ISO2, GEOCLASS_NATION, GetGeoInfoW, GetUserGeoID};
    let mut text = [0u16; 8];
    // SAFETY : aucune ressource à libérer ; Windows écrit au plus la taille du tampon, zéro final compris.
    let written = unsafe { GetGeoInfoW(GetUserGeoID(GEOCLASS_NATION), GEO_ISO2, Some(&mut text), 0) };
    let length = usize::try_from(written).ok()?.checked_sub(1)?;
    String::from_utf16(text.get(..length)?).ok()
}

#[cfg(not(windows))]
fn system() -> Option<String> {
    Some("FR".to_string())
}

static CURRENT: AtomicUsize = AtomicUsize::new(usize::MAX);

pub fn current() -> Country {
    all().nth(CURRENT.load(Ordering::Relaxed)).unwrap_or_else(|| of_region(Some("FR")))
}

pub fn set(choice: Choice) {
    let country = choice.resolve();
    CURRENT.store(all().position(|c| c == country).unwrap_or(usize::MAX), Ordering::Relaxed);
}

pub fn before_choice() -> String {
    "FR".to_string()
}

pub fn apply(app: &AppHandle) {
    let Some(state) = app.try_state::<AppState>() else { return };
    let Ok(choice) = lock(&state.data).map(|d| d.settings.country) else { return };
    if choice.resolve() == current() {
        return;
    }
    set(choice);
    ggdeals::settle();
    state.wishlist.settle();
    wishlist::publish(app);
    wishlist::resolve(app.clone());
    epic_free::resolve(app.clone());
    giveaways::resolve(app.clone());
}

fn sign(currency: &str) -> Option<&'static str> {
    Some(match currency {
        "EUR" => "€",
        "USD" => "$",
        "GBP" => "£",
        "BRL" => "R$",
        "JPY" | "CNY" => "¥",
        "KRW" => "₩",
        "INR" => "₹",
        "ILS" => "₪",
        "KZT" => "₸",
        "PHP" => "₱",
        "PLN" => "zł",
        "RUB" => "₽",
        "THB" => "฿",
        "UAH" => "₴",
        "VND" => "₫",
        _ => return None,
    })
}

pub fn money(cents: u32, currency: &str) -> String {
    use crate::i18n::Lang;
    let lang = crate::i18n::current();
    let digits = (cents / 100).to_string();
    let mut amount = String::new();
    for (i, c) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            amount.push(lang.thousands());
        }
        amount.push(c);
    }
    if !(cents.is_multiple_of(100) && WHOLE.contains(&currency)) {
        amount.push(lang.decimal());
        amount.push_str(&format!("{:02}", cents % 100));
    }
    match (sign(currency), lang) {
        (Some(sign), Lang::En | Lang::ZhCn | Lang::ZhTw | Lang::Ja | Lang::Ko | Lang::Th | Lang::Tr) => format!("{sign}{amount}"),
        (Some(sign), Lang::PtBr | Lang::Nl) => format!("{sign}\u{a0}{amount}"),
        (sign, _) => format!("{amount}\u{a0}{}", sign.unwrap_or(currency)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::i18n::{Lang, with};
    use std::collections::BTreeSet;

    #[test]
    fn each_country_once_with_its_steam_currency() {
        let codes = codes();
        assert_eq!(codes.iter().collect::<BTreeSet<_>>().len(), codes.len());
        assert!(codes.iter().all(|c| c.len() == 2 && c.bytes().all(|b| b.is_ascii_uppercase())));
        for (code, currency) in [("FR", "EUR"), ("DE", "EUR"), ("BR", "BRL"), ("JP", "JPY"), ("CH", "CHF"), ("SE", "EUR"), ("TR", "USD"), ("AR", "USD"), ("US", "USD"), ("GB", "GBP")] {
            assert_eq!(find(code).unwrap().currency, currency, "{code}");
        }
    }

    #[test]
    fn only_known_countries_are_accepted() {
        let read = |text: &str| serde_json::from_str::<Choice>(text);
        assert_eq!(read(r#""system""#).unwrap(), Choice::System);
        assert_eq!(read(r#""BR""#).unwrap().resolve().currency, "BRL");
        for odd in [r#""br""#, r#""ZZ""#, r#""""#, r#""FR&x=1""#, "3", "null"] {
            assert!(read(odd).is_err(), "{odd}");
        }
        assert_eq!(serde_json::to_string(&Choice::System).unwrap(), r#""system""#);
        assert_eq!(serde_json::to_string(&read(r#""DE""#).unwrap()).unwrap(), r#""DE""#);
    }

    #[test]
    fn unknown_windows_region_reads_prices_in_dollars() {
        assert_eq!(of_region(Some("DE")).code, "DE");
        for region in [None, Some(""), Some("001"), Some("CU")] {
            assert_eq!(of_region(region).code, "US");
        }
    }

    #[test]
    fn amounts_follow_language_and_currency() {
        assert_eq!(money(799, "EUR"), "7,99\u{a0}€");
        assert_eq!(money(123456, "EUR"), "1\u{a0}234,56\u{a0}€");
        assert_eq!(money(5, "USD"), "0,05\u{a0}$");
        assert_eq!(money(86000, "JPY"), "860\u{a0}¥");
        assert_eq!(money(5499, "CAD"), "54,99\u{a0}CAD");
        with(Lang::En, || {
            assert_eq!(money(123456, "EUR"), "€1,234.56");
            assert_eq!(money(5499, "CAD"), "54.99\u{a0}CAD");
            assert_eq!(money(3999, "USD"), "$39.99");
        });
        with(Lang::PtBr, || assert_eq!(money(19900, "BRL"), "R$\u{a0}199,00"));
        with(Lang::Vi, || assert_eq!(money(79_000_000, "VND"), "790.000\u{a0}₫"));
    }

    #[test]
    #[ignore]
    fn country_this_pc() {
        println!("Région de Windows : {:?}, prix lus pour {:?}", system(), Choice::System.resolve());
    }
}
