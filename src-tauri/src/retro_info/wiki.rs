use super::rdb::Facts;
use super::{Failure, emulated, key, now, usable};
use crate::i18n::{self, Lang};
use crate::library::Game;
use crate::library::emulation::EmuInfo;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

const VERSION: u32 = 1;
const FILE: &str = "wikipedia.json";
const MAX_CACHE: u64 = 32 << 20;
const FOUND_STALE: u64 = 180 * 86_400;
const MISSING_STALE: u64 = 45 * 86_400;
const REFUSED_PAUSE: u64 = 86_400;
const MAX_REFUSED: usize = 3;
const MAX_ANSWER: u64 = 16 << 20;
const PAUSE: Duration = Duration::from_millis(1100);
const LONGEST_WAIT: u64 = 90;
const TRIES: usize = 4;
const BATCH: usize = 10;
const HITS: usize = 5;
const LABELS: usize = 50;
const EXTRACTS: usize = 20;
const MAX_PEOPLE: usize = 3;
const MAX_WORDS: usize = 100;
const LONGEST: usize = 520;
const DATA: &str = "www.wikidata.org";

const PLATFORMS: &[(&str, u32)] = &[
    ("nes", 172_742),
    ("snes", 183_259),
    ("n64", 184_839),
    ("gb", 186_437),
    ("gbc", 203_992),
    ("gba", 188_642),
    ("nds", 170_323),
    ("n3ds", 203_597),
    ("gc", 182_172),
    ("wii", 8_079),
    ("wiiu", 56_942),
    ("switch", 19_610_114),
    ("ps1", 10_677),
    ("ps2", 10_680),
    ("ps3", 10_683),
    ("ps4", 5_014_725),
    ("psp", 170_325),
    ("psvita", 188_808),
    ("xbox", 132_020),
    ("xbox360", 48_263),
    ("sms", 209_868),
    ("gg", 751_719),
    ("md", 10_676),
    ("segacd", 1_047_516),
    ("saturn", 200_912),
    ("dreamcast", 184_198),
    ("pce", 1_057_377),
    ("a2600", 206_261),
    ("3do", 229_429),
];

pub static BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Article {
    pub title: String,
    pub text: String,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Page {
    checked: u64,
    #[serde(skip_serializing_if = "is_zero")]
    refused: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Facts::is_empty")]
    pub facts: Facts,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    articles: BTreeMap<String, Article>,
}

fn is_zero(value: &u64) -> bool {
    *value == 0
}

impl Page {
    pub fn article(&self) -> Option<(&'static str, &Article)> {
        let order = if i18n::current() == Lang::Fr { ["fr", "en"] } else { ["en", "fr"] };
        order.into_iter().find_map(|lang| self.articles.get(lang).map(|a| (lang, a)))
    }

    fn fresh(&self, now: u64) -> bool {
        let limit = if self.name.is_some() { FOUND_STALE } else { MISSING_STALE };
        now.saturating_sub(self.checked) <= limit || now.saturating_sub(self.refused) <= REFUSED_PAUSE
    }
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Pages {
    version: u32,
    pages: BTreeMap<String, Page>,
    #[serde(skip)]
    dir: PathBuf,
}

static STATE: Mutex<Option<Pages>> = Mutex::new(None);

fn load(dir: &Path) -> Pages {
    let path = dir.join(super::FOLDER).join(FILE);
    let small = fs::metadata(&path).is_ok_and(|m| m.len() <= MAX_CACHE);
    let read = small.then(|| fs::read(&path).ok()).flatten().and_then(|b| serde_json::from_slice::<Pages>(&b).ok());
    Pages { dir: dir.to_path_buf(), ..read.filter(|p| p.version == VERSION).unwrap_or_default() }
}

fn with_pages<T>(dir: &Path, f: impl FnOnce(&mut Pages) -> T) -> T {
    let mut state = STATE.lock().unwrap_or_else(|e| e.into_inner());
    if state.as_ref().is_none_or(|p| p.dir != dir) {
        *state = None;
    }
    f(state.get_or_insert_with(|| load(dir)))
}

fn save(pages: &mut Pages) -> Result<(), String> {
    pages.version = VERSION;
    let folder = pages.dir.join(super::FOLDER);
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let tmp = folder.join(format!("{FILE}.tmp"));
    fs::write(&tmp, serde_json::to_vec(pages).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    fs::rename(&tmp, folder.join(FILE)).map_err(|e| e.to_string())
}

fn platform(system: &str) -> Option<u32> {
    PLATFORMS.iter().find(|(id, _)| *id == system).map(|(_, q)| *q)
}

fn page_id(info: &EmuInfo, title: &str) -> Option<String> {
    let key = key(title);
    (platform(info.system).is_some() && usable(&key)).then(|| format!("{}/{key}", info.system))
}

pub fn known(info: &EmuInfo, title: &str, dir: &Path) -> Option<Page> {
    let id = page_id(info, title)?;
    with_pages(dir, |p| p.pages.get(&id).cloned())
}

pub fn awaited(game: &Game, dir: &Path) -> bool {
    BUSY.load(Ordering::SeqCst) && emulated(game).and_then(|info| page_id(info, &game.title)).is_some_and(|id| with_pages(dir, |p| !p.pages.contains_key(&id)))
}

#[derive(Clone, Debug, PartialEq)]
struct Query {
    id: String,
    key: String,
    words: String,
    platform: u32,
}

pub struct Work {
    queries: Vec<Query>,
}

fn without_version(title: &str) -> String {
    let words: Vec<&str> = title.split_whitespace().filter(|w| !w.eq_ignore_ascii_case("version")).collect();
    words.join(" ")
}

fn name_key(name: &str) -> String {
    key(&without_version(name))
}

fn words(title: &str) -> String {
    let plain: String = title.chars().map(|c| if c.is_alphanumeric() || c == '\'' { c } else { ' ' }).collect();
    without_version(&plain).chars().take(MAX_WORDS).collect()
}

fn queries(games: &[Game], dir: &Path) -> Vec<Query> {
    let now = now();
    let mut seen = BTreeSet::new();
    let all = games.iter().filter_map(|g| {
        let info = emulated(g)?;
        Some(Query { id: page_id(info, &g.title)?, key: name_key(&g.title), words: words(&g.title), platform: platform(info.system)? })
    });
    let all: Vec<Query> = all.filter(|q| seen.insert(q.id.clone())).collect();
    with_pages(dir, |p| all.into_iter().filter(|q| !p.pages.get(&q.id).is_some_and(|page| page.fresh(now))).collect())
}

pub fn start(games: &[Game], dir: &Path) -> Option<Work> {
    let queries = queries(games, dir);
    (!queries.is_empty() && !BUSY.swap(true, Ordering::SeqCst)).then_some(Work { queries })
}

pub fn run(work: Work, dir: &Path, mut done: impl FnMut()) {
    let mut client = Client { agent: crate::net::agent(Duration::from_secs(20)), started: false };
    let result = each(&work.queries, |batch| read(batch, |host, params| client.ask(host, params)), |pages| {
        let saved = with_pages(dir, |p| {
            store(p, pages);
            save(p)
        });
        if let Err(e) = saved {
            log::warn!("Descriptions Wikipédia non enregistrées : {e}");
        }
        done();
    });
    match result {
        Ok(()) => crate::diagnostic::ok(crate::diagnostic::Service::Wikipedia),
        Err(e) => {
            crate::diagnostic::failed(crate::diagnostic::Service::Wikipedia, &e);
            log::warn!("Descriptions Wikipédia interrompues : {e}");
        }
    }
    BUSY.store(false, Ordering::SeqCst);
}

fn store(pages: &mut Pages, read: Vec<(String, Page)>) {
    for (id, page) in read {
        match pages.pages.get_mut(&id) {
            Some(known) if page.refused > 0 => known.refused = page.refused,
            _ => drop(pages.pages.insert(id, page)),
        }
    }
}

fn each(queries: &[Query], mut read: impl FnMut(&[Query]) -> Result<Vec<(String, Page)>, Failure>, mut keep: impl FnMut(Vec<(String, Page)>)) -> Result<(), String> {
    let mut in_a_row = 0;
    for batch in queries.chunks(BATCH) {
        match read(batch) {
            Ok(pages) => {
                in_a_row = 0;
                keep(pages);
                continue;
            }
            Err(Failure::Down(e)) => return Err(e),
            Err(Failure::Refused(e)) => log::warn!("Descriptions Wikipédia, lot refusé, repris jeu par jeu : {e}"),
        }
        for query in batch {
            match read(std::slice::from_ref(query)) {
                Ok(pages) => {
                    in_a_row = 0;
                    keep(pages);
                }
                Err(Failure::Down(e)) => return Err(e),
                Err(Failure::Refused(e)) => {
                    in_a_row += 1;
                    keep(vec![(query.id.clone(), Page { refused: now(), ..Page::default() })]);
                    if in_a_row >= MAX_REFUSED {
                        return Err(e);
                    }
                }
            }
        }
    }
    Ok(())
}

struct Client {
    agent: ureq::Agent,
    started: bool,
}

impl Client {
    fn ask(&mut self, host: &str, params: &[(&str, &str)]) -> Result<Value, Failure> {
        for _ in 0..TRIES {
            if self.started {
                std::thread::sleep(PAUSE);
            }
            self.started = true;
            let mut request = self.agent.get(&format!("https://{host}/w/api.php")).query("format", "json").query("formatversion", "2");
            for (name, value) in params {
                request = request.query(name, value);
            }
            let answer = match request.call() {
                Ok(response) => {
                    let body = crate::net::checked(response, &[]).map_err(Failure::Down)?.into_reader().take(MAX_ANSWER);
                    serde_json::from_reader::<_, Value>(body).map_err(|e| if e.is_io() { Failure::Down(e.to_string()) } else { Failure::Refused(e.to_string()) })?
                }
                Err(ureq::Error::Status(429, response)) => {
                    let wait = response.header("Retry-After").and_then(|v| v.trim().parse::<u64>().ok()).unwrap_or(30);
                    if wait > LONGEST_WAIT {
                        break;
                    }
                    std::thread::sleep(Duration::from_secs(wait + 1));
                    continue;
                }
                Err(ureq::Error::Status(code, _)) => return Err(Failure::Refused(tr!("réponse {code} de {host}", "{host} answered {code}"))),
                Err(e) => return Err(Failure::Down(e.to_string())),
            };
            return match answer["error"]["code"].as_str() {
                Some(code) => Err(Failure::Refused(tr!("{host} a refusé la demande : {code}", "{host} refused the request: {code}"))),
                None => Ok(answer),
            };
        }
        Err(Failure::Down(tr!("{host} demande d'attendre", "{host} asks to wait")))
    }
}

fn read(batch: &[Query], mut ask: impl FnMut(&str, &[(&str, &str)]) -> Result<Value, Failure>) -> Result<Vec<(String, Page)>, Failure> {
    let mut hits: Vec<Vec<String>> = Vec::new();
    for q in batch {
        let search = format!("{} haswbstatement:P400=Q{}", q.words, q.platform);
        let answer = ask(DATA, &[("action", "query"), ("list", "search"), ("srsearch", &search), ("srlimit", &HITS.to_string())])?;
        hits.push(items(&answer["query"]["search"]).filter_map(|hit| item_id(hit["title"].as_str()?)).take(HITS).collect());
    }

    let ids = distinct(hits.iter().flatten());
    let entities = match ids.is_empty() {
        true => Value::Null,
        false => ask(
            DATA,
            &[
                ("action", "wbgetentities"),
                ("ids", &ids.join("|")),
                ("props", "labels|aliases|claims|sitelinks"),
                ("languages", "fr|en|mul"),
                ("sitefilter", "frwiki|enwiki"),
            ],
        )?,
    };
    let matches: Vec<Vec<&Value>> = batch.iter().zip(&hits).map(|(q, hits)| pick(q, hits.iter().map(|id| &entities["entities"][id.as_str()]))).collect();
    let chosen: Vec<&Value> = matches.iter().filter_map(|m| m.first().copied()).collect();

    let related = distinct(chosen.iter().flat_map(|e| ["P136", "P178", "P123"].into_iter().flat_map(|p| linked(e, p))).collect::<Vec<_>>().iter());
    let mut names: BTreeMap<String, String> = BTreeMap::new();
    for part in related.chunks(LABELS) {
        let answer = ask(DATA, &[("action", "wbgetentities"), ("ids", &part.join("|")), ("props", "labels"), ("languages", "en|mul|fr")])?;
        names.extend(part.iter().filter_map(|id| Some((id.clone(), label(&answer["entities"][id.as_str()])?))));
    }

    let mut texts: BTreeMap<(&str, String), String> = BTreeMap::new();
    for lang in ["fr", "en"] {
        let mut titles = distinct(matches.iter().flatten().filter_map(|e| site(e, lang)).collect::<Vec<_>>().iter());
        if titles.is_empty() {
            continue;
        }
        titles.truncate(EXTRACTS);
        let answer = ask(
            &format!("{lang}.wikipedia.org"),
            &[("action", "query"), ("prop", "extracts"), ("exintro", "1"), ("explaintext", "1"), ("exlimit", "max"), ("redirects", "1"), ("titles", &titles.join("|"))],
        )?;
        for page in items(&answer["query"]["pages"]) {
            if let (Some(title), Some(text)) = (page["title"].as_str(), page["extract"].as_str().and_then(shorten)) {
                texts.insert((lang, title.to_string()), text);
            }
        }
        for moved in items(&answer["query"]["redirects"]) {
            let (Some(from), Some(to)) = (moved["from"].as_str(), moved["to"].as_str()) else { continue };
            if let Some(text) = texts.get(&(lang, to.to_string())).cloned() {
                texts.insert((lang, from.to_string()), text);
            }
        }
    }

    let checked = now();
    Ok(batch
        .iter()
        .zip(matches)
        .map(|(q, matches)| {
            let article = |lang: &str, e: &Value| {
                let title = site(e, lang)?;
                let text = texts.iter().find(|((l, t), _)| *l == lang && *t == title)?.1.clone();
                Some((lang.to_string(), Article { title, text }))
            };
            let page = matches.first().map(|e| Page {
                checked,
                refused: 0,
                name: label(e),
                facts: facts(e, q.platform, &names),
                articles: ["fr", "en"].into_iter().filter_map(|lang| matches.iter().find_map(|e| article(lang, e))).collect(),
            });
            (q.id.clone(), page.unwrap_or(Page { checked, ..Page::default() }))
        })
        .collect())
}

fn items(value: &Value) -> impl Iterator<Item = &Value> {
    value.as_array().into_iter().flatten()
}

fn distinct<'a>(ids: impl Iterator<Item = &'a String>) -> Vec<String> {
    let mut seen = BTreeSet::new();
    ids.filter(|id| seen.insert(id.as_str())).cloned().collect()
}

fn item_id(text: &str) -> Option<String> {
    let digits = text.strip_prefix('Q')?;
    (!digits.is_empty() && digits.len() <= 12 && digits.bytes().all(|b| b.is_ascii_digit())).then(|| text.to_string())
}

fn label(entity: &Value) -> Option<String> {
    ["en", "mul", "fr"].into_iter().find_map(|lang| entity["labels"][lang]["value"].as_str()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

fn site(entity: &Value, lang: &str) -> Option<String> {
    entity["sitelinks"][format!("{lang}wiki")]["title"].as_str().filter(|t| !t.contains('|')).map(str::to_string)
}

fn pick<'a>(q: &Query, entities: impl Iterator<Item = &'a Value>) -> Vec<&'a Value> {
    let mut found: Vec<((bool, bool, bool), &Value)> = Vec::new();
    for entity in entities {
        let labels = || entity["labels"].as_object().into_iter().flat_map(|l| l.values()).filter_map(|v| v["value"].as_str());
        let aliases = || entity["aliases"].as_object().into_iter().flat_map(|l| l.values().flat_map(items)).filter_map(|v| v["value"].as_str());
        let labelled = labels().any(|t| name_key(t) == q.key);
        let named = labelled || aliases().any(|t| name_key(t) == q.key);
        if named || labels().any(|t| halves(t).iter().any(|h| name_key(h) == q.key)) {
            let linked = entity["sitelinks"].as_object().is_some_and(|s| !s.is_empty());
            found.push(((!named, !linked, !labelled), entity));
        }
    }
    found.sort_by_key(|(rank, _)| *rank);
    found.into_iter().map(|(_, e)| e).collect()
}

fn halves(name: &str) -> Vec<String> {
    let Some((first, second)) = [" and ", " et ", " & "].iter().find_map(|word| name.split_once(word)) else { return Vec::new() };
    let start: Vec<&str> = first.split_whitespace().collect();
    if start.len() < 2 {
        return Vec::new();
    }
    let ends = (1..start.len()).map(|n| format!("{} {second}", start[..n].join(" ")));
    std::iter::once(first.to_string()).chain(ends).collect()
}

fn statements<'a>(entity: &'a Value, property: &str) -> Vec<&'a Value> {
    let usable: Vec<&Value> = items(&entity["claims"][property]).filter(|s| s["rank"].as_str() != Some("deprecated")).collect();
    let preferred: Vec<&Value> = usable.iter().copied().filter(|s| s["rank"].as_str() == Some("preferred")).collect();
    if preferred.is_empty() { usable } else { preferred }
}

fn linked(entity: &Value, property: &str) -> Vec<String> {
    statements(entity, property).into_iter().filter_map(|s| item_id(s["mainsnak"]["datavalue"]["value"]["id"].as_str()?)).take(MAX_PEOPLE).collect()
}

fn released(entity: &Value, platform: u32) -> Option<(u16, u8)> {
    let wanted = format!("Q{platform}");
    let on = |s: &Value| -> Option<bool> {
        let list = s["qualifiers"]["P400"].as_array()?;
        Some(list.iter().any(|p| p["datavalue"]["value"]["id"].as_str() == Some(&wanted)))
    };
    let first = |keep: Option<bool>| {
        let dated = items(&entity["claims"]["P577"]).filter(|s| s["rank"].as_str() != Some("deprecated") && on(s) == keep);
        dated.filter_map(|s| date(&s["mainsnak"]["datavalue"]["value"])).min()
    };
    first(Some(true)).or_else(|| first(None))
}

fn date(value: &Value) -> Option<(u16, u8)> {
    let mut parts = value["time"].as_str()?.strip_prefix('+')?.split('-');
    let year = parts.next()?.parse::<u16>().ok().filter(|y| (1972..=2099).contains(y))?;
    let precision = value["precision"].as_u64()?;
    let month = parts.next().and_then(|m| m.parse::<u8>().ok()).filter(|m| precision >= 10 && (1..=12).contains(m));
    (precision >= 9).then_some((year, month.unwrap_or(13)))
}

fn facts(entity: &Value, platform: u32, names: &BTreeMap<String, String>) -> Facts {
    let named = |property: &str| linked(entity, property).iter().filter_map(|id| names.get(id).cloned()).collect::<Vec<_>>();
    let release = released(entity, platform);
    Facts {
        year: release.map(|(y, _)| y),
        month: release.map(|(_, m)| m).filter(|m| *m <= 12),
        genres: named("P136"),
        developers: named("P178"),
        publishers: named("P123"),
        players: None,
    }
}

fn shorten(text: &str) -> Option<String> {
    let text = without_scripts(&text.split_whitespace().collect::<Vec<_>>().join(" "));
    if text.chars().count() < 40 {
        return None;
    }
    if text.chars().count() <= LONGEST {
        return Some(text);
    }
    let end = text.char_indices().nth(LONGEST).map_or(text.len(), |(i, _)| i);
    let head = &text[..end];
    let sentence = head.match_indices(". ").map(|(i, _)| i).filter(|i| sentence_end(head, *i)).last().filter(|i| *i >= 120);
    match sentence {
        Some(i) => Some(head[..=i].to_string()),
        None => head.rfind(' ').map(|i| format!("{}…", head[..i].trim_end_matches([',', ';', ':', ' ']))),
    }
}

fn sentence_end(text: &str, dot: usize) -> bool {
    let word = text[..dot].rsplit([' ', '(', '\u{a0}']).next().unwrap_or_default();
    word.chars().count() > 2 && !["Inc", "Ltd", "Bros", "vol", "Vol", "Corp", "Co"].contains(&word)
}

fn without_scripts(text: &str) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(open) = rest.find('(') {
        let mut depth = 0;
        let close = rest[open..].char_indices().find_map(|(i, c)| {
            match c {
                '(' => depth += 1,
                ')' => depth -= 1,
                _ => {}
            }
            (depth == 0).then_some(open + i + 1)
        });
        let Some(close) = close else { break };
        let foreign = rest[open..close].chars().any(|c| ('\u{2e80}'..='\u{9fff}').contains(&c) || ('\u{ac00}'..='\u{d7af}').contains(&c) || ('\u{f900}'..='\u{faff}').contains(&c));
        let empty = !rest[open..close].chars().any(char::is_alphanumeric);
        if foreign || empty {
            out.push_str(rest[..open].trim_end());
        } else {
            out.push_str(&rest[..close]);
        }
        rest = &rest[close..];
    }
    out.push_str(rest);
    out
}

pub fn address(lang: &str, title: &str) -> Option<String> {
    let lang = ["fr", "en"].into_iter().find(|l| *l == lang)?;
    let mut path = String::new();
    for byte in title.replace(' ', "_").bytes() {
        match byte {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => path.push(char::from(byte)),
            _ => path.push_str(&format!("%{byte:02X}")),
        }
    }
    (!path.is_empty()).then(|| format!("https://{lang}.wikipedia.org/wiki/{path}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::{Launch, Platform};
    use serde_json::json;

    fn game(system: &'static str, title: &str) -> Game {
        let mut g = Game::new(Platform::Emulation, title, title, Launch::Uri(String::new()));
        g.emulation = Some(EmuInfo { system, system_name: "", emulator: "", emulator_key: "", stem: title.to_string() });
        g
    }

    fn query(system: &'static str, title: &str) -> Query {
        Query { id: format!("{system}/{}", key(title)), key: name_key(title), words: words(title), platform: platform(system).unwrap() }
    }

    fn claim(id: &str) -> Value {
        json!({ "rank": "normal", "mainsnak": { "datavalue": { "value": { "id": id } } } })
    }

    fn release(time: &str, precision: u8, platform: Option<&str>) -> Value {
        let mut value = json!({ "rank": "normal", "mainsnak": { "datavalue": { "value": { "time": time, "precision": precision } } } });
        if let Some(p) = platform {
            value["qualifiers"] = json!({ "P400": [{ "datavalue": { "value": { "id": p } } }] });
        }
        value
    }

    fn entities() -> Value {
        json!({ "entities": {
            "Q1": {
                "labels": { "mul": { "value": "Pokémon Scarlet" } },
                "aliases": {},
                "sitelinks": {},
                "claims": {}
            },
            "Q2": {
                "labels": { "fr": { "value": "Jeu Écarlate" }, "en": { "value": "Scarlet Game" } },
                "aliases": { "fr": [{ "value": "Pokemon : Scarlet" }] },
                "sitelinks": { "frwiki": { "title": "Jeu écarlate" }, "enwiki": { "title": "Scarlet Game" } },
                "claims": {
                    "P136": [claim("Q10"), claim("Q11")],
                    "P178": [claim("Q12")],
                    "P577": [release("+2019-01-01T00:00:00Z", 11, Some("Q1")), release("+2022-11-18T00:00:00Z", 11, Some("Q19610114")), release("+2010-00-00T00:00:00Z", 9, None)]
                }
            },
            "Q10": { "labels": { "en": { "value": "role-playing video game" } } },
            "Q11": { "labels": { "mul": { "value": "action-adventure game" } } },
            "Q12": { "labels": { "en": { "value": "Game Freak" } } }
        } })
    }

    const INTRO: &str = "Jeu écarlate est un jeu vidéo de rôle développé par Game Freak et édité par Nintendo.";

    #[test]
    fn reads_a_page() {
        let mut asked = Vec::new();
        let pages = read(&[query("switch", "Pokemon Scarlet"), query("switch", "Hack Kameto")], |host, params| {
            asked.push(host.to_string());
            Ok(match params[1].1 {
                "search" if params[2].1.starts_with("Pokemon Scarlet haswbstatement:P400=Q19610114") => json!({ "query": { "search": [{ "title": "Q1" }, { "title": "Q2" }, { "title": "P31" }] } }),
                "search" => json!({ "query": { "search": [{ "title": "Q1" }] } }),
                "extracts" if host.starts_with("fr") => json!({ "query": { "pages": [{ "title": "Jeu écarlate", "extract": INTRO }] } }),
                "extracts" => json!({ "query": { "redirects": [{ "from": "Scarlet Game", "to": "Scarlet Series" }], "pages": [{ "title": "Scarlet Series", "extract": INTRO }] } }),
                _ => entities(),
            })
        })
        .unwrap();
        assert_eq!(asked, [DATA, DATA, DATA, DATA, "fr.wikipedia.org", "en.wikipedia.org"]);
        let page = &pages[0].1;
        assert_eq!(pages[0].0, "switch/pokemonscarlet");
        assert_eq!(page.name.as_deref(), Some("Scarlet Game"));
        assert_eq!((page.facts.year, page.facts.month), (Some(2022), Some(11)));
        assert_eq!(page.facts.developers, ["Game Freak"]);
        assert_eq!(super::super::rdb::tags(&page.facts.genres), [122, 4106, 19, 21]);
        for (lang, code, title) in [(Lang::Fr, "fr", "Jeu écarlate"), (Lang::En, "en", "Scarlet Game")] {
            i18n::with(lang, || assert_eq!(page.article(), Some((code, &Article { title: title.into(), text: INTRO.into() }))));
        }
        assert_eq!(pages[1].1.name, None);
        assert!(read(&[query("nes", "A b")], |_, _| Err(Failure::Down("coupé".into()))).is_err());
    }

    #[test]
    fn a_refused_game_no_longer_blocks_the_next_ones() {
        let all: Vec<Query> = (0..25).map(|n| query("snes", &format!("Jeu {n}"))).collect();
        let run = |bad: &[usize], down: Option<usize>| {
            let has = |batch: &[Query], n: usize| batch.iter().any(|q| q.id == all[n].id);
            let (mut found, mut refused, mut asked) = (0, Vec::new(), 0);
            let result = each(
                &all,
                |batch| {
                    asked += 1;
                    if down.is_some_and(|n| has(batch, n)) {
                        return Err(Failure::Down("coupé".into()));
                    }
                    if bad.iter().any(|&n| has(batch, n)) {
                        return Err(Failure::Refused("réponse 500".into()));
                    }
                    Ok(batch.iter().map(|q| (q.id.clone(), Page { checked: 1, ..Page::default() })).collect())
                },
                |pages| {
                    found += pages.iter().filter(|(_, p)| p.refused == 0).count();
                    refused.extend(pages.into_iter().filter(|(_, p)| p.refused > 0).map(|(id, _)| id));
                },
            );
            (found, refused, asked, result.is_ok())
        };
        assert_eq!(run(&[], None), (25, vec![], 3, true));
        assert_eq!(run(&[3], None), (24, vec!["snes/jeu3".to_string()], 13, true));
        assert_eq!(run(&[], Some(12)), (10, vec![], 2, false));
        let everything: Vec<usize> = (0..25).collect();
        let (found, refused, asked, whole) = run(&everything, None);
        assert_eq!((found, refused.len(), asked, whole), (0, MAX_REFUSED, 1 + MAX_REFUSED, false));
    }

    #[test]
    fn a_refusal_waits_a_day_and_keeps_the_known_page() {
        let known = Page { checked: 5, name: Some("Kirby".into()), ..Page::default() };
        let mut pages = Pages { pages: BTreeMap::from([("gb/kirby".to_string(), known)]), ..Pages::default() };
        let refusal = Page { refused: now(), ..Page::default() };
        store(&mut pages, vec![("gb/kirby".into(), refusal.clone()), ("gb/autre".into(), refusal)]);
        assert_eq!(pages.pages["gb/kirby"].name.as_deref(), Some("Kirby"));
        assert!(pages.pages.values().all(|p| p.fresh(now()) && !p.fresh(now() + REFUSED_PAUSE + 10)));
        store(&mut pages, vec![("gb/kirby".into(), Page { checked: 9, ..Page::default() })]);
        assert_eq!(pages.pages["gb/kirby"], Page { checked: 9, ..Page::default() });
    }

    #[test]
    fn asks_again_only_when_old() {
        let dir = std::env::temp_dir().join(format!("ludex-wiki-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        with_pages(&dir, |p| {
            p.pages.insert("snes/a1".into(), Page { checked: now(), ..Page::default() });
            p.pages.insert("snes/b2".into(), Page { checked: now() - MISSING_STALE - 10, ..Page::default() });
            p.pages.insert("snes/c3".into(), Page { checked: now() - MISSING_STALE - 10, name: Some("C3".into()), ..Page::default() });
            save(p).unwrap();
        });
        *STATE.lock().unwrap_or_else(|e| e.into_inner()) = None;
        let mut steam = game("snes", "G7");
        steam.steam_appid = Some(1);
        let games = [game("snes", "A1"), game("snes", "B2"), game("snes", "C3"), game("snes", "D4"), game("snes", "D-4"), game("dos", "E5"), steam];
        assert_eq!(queries(&games, &dir).iter().map(|q| q.id.as_str()).collect::<Vec<_>>(), ["snes/b2", "snes/d4"]);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn keeps_a_short_text() {
        assert_eq!(shorten("Trop court."), None);
        assert_eq!(without_scripts("Kirby (星のカービィ, Hoshi no Kābī) est un jeu (1992) ( ) de HAL."), "Kirby est un jeu (1992) de HAL.");
        let long = format!("{INTRO} Il sort chez Nintendo Co. Ltd. en novembre. {}", "mot ".repeat(200));
        assert_eq!(shorten(&long).unwrap(), format!("{INTRO} Il sort chez Nintendo Co. Ltd. en novembre."));
        let endless = shorten(&"mot, ".repeat(200)).unwrap();
        assert!(endless.ends_with("mot…") && endless.chars().count() <= LONGEST + 1);
    }

    #[test]
    fn finds_paired_versions() {
        let pair = json!({ "labels": { "en": { "value": "Pokémon Scarlet and Violet" }, "fr": { "value": "Pokémon Écarlate et Violet" } }, "sitelinks": { "frwiki": { "title": "Pokémon Écarlate et Violet" } } });
        let alone = json!({ "labels": { "mul": { "value": "Pokémon Violet" } } });
        let all = [pair.clone(), alone.clone()];
        assert_eq!(pick(&query("switch", "Pokemon Violet"), all.iter()), [&alone, &pair]);
        assert_eq!(pick(&query("switch", "Pokemon Ecarlate"), all.iter()), [&pair]);
        assert!(pick(&query("switch", "Violet"), all.iter()).is_empty());
        assert!(halves("Pokémon: Let's Go, Pikachu! and Let's Go, Eevee!").iter().any(|h| key(h) == key("Pokemon Let's Go Eevee")));
        assert!(halves("Ratchet and Clank").is_empty());
        let gold = json!({ "labels": { "en": { "value": "Pokémon Gold and Silver" }, "fr": { "value": "Pokémon Or et Argent" } } });
        for name in ["Pokemon - Version Or", "Pokemon - Version Argent", "Pokemon - Gold Version"] {
            assert_eq!(pick(&query("gbc", name), [&gold].into_iter()), [&gold]);
        }
        assert_eq!(words("Pokemon - Version Or"), "Pokemon Or");
    }

    #[test]
    fn builds_the_article_address() {
        assert_eq!(address("fr", "Pokémon Écarlate & Violet").as_deref(), Some("https://fr.wikipedia.org/wiki/Pok%C3%A9mon_%C3%89carlate_%26_Violet"));
        assert_eq!(address("evil.com/", "x"), None);
    }

    #[test]
    #[ignore]
    fn wikipedia_online() {
        let batch = [
            query("switch", "Animal Crossing New Horizons"),
            query("switch", "Pokemon Scarlet"),
            query("switch", "Pokemon Legends Z-A"),
            query("switch", "Pokemon Let's Go Eevee"),
            query("n64", "The Legend of Zelda - Ocarina of Time"),
            query("gbc", "Pokemon - Version Or"),
            query("dreamcast", "Jet Set Radio"),
            query("saturn", "Panzer Dragoon Saga"),
            query("xbox", "Halo 2"),
            query("snes", "HeartGold Kameto 1008"),
        ];
        let mut client = Client { agent: crate::net::agent(Duration::from_secs(20)), started: false };
        let pages = read(&batch, |host, params| {
            for _ in 0..12 {
                match client.ask(host, params) {
                    Ok(answer) => {
                        println!("{host} {:?} → {}", params[2], answer.to_string().chars().take(300).collect::<String>());
                        return Ok(answer);
                    }
                    Err(e) => println!("{host} : {e:?}"),
                }
            }
            Err(Failure::Down("abandon".into()))
        });
        for (id, page) in pages.unwrap() {
            println!("{id} → {page:#?}");
        }
    }
}
