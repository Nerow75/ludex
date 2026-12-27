//! Extraits vidéo des jeux : quelques secondes de jeu, sans son, jouées derrière le jeu sur lequel
//! l'utilisateur s'arrête.
//!
//! Source : les `microtrailer` de la boutique Steam (WebM ou MP4, 6 à 8 s, environ 2 Mo), lus par
//! `IStoreBrowseService/GetItems` avec `include_trailers`, sans compte. Demandés à la demande, un jeu
//! à la fois (`Game.steam_appid`), jamais pendant un scan ni pour toute la bibliothèque.
//!
//! Sécurité : le front n'envoie qu'un id de jeu. L'adresse est reconstruite ici : hôte fixe, nom de
//! fichier passé au crible (`clean`), redirections refusées, taille plafonnée, type vérifié par
//! signature. La vidéo est servie par le protocole `ludex`, jamais par une adresse distante.
//!
//! Fichiers : `<données>/images/clips/<appid>.<webm|mp4>` (ils suivent donc le déplacement des données
//! lourdes) et `index.json`. 400 Mo au plus : les extraits vus il y a le plus longtemps partent d'abord.
//! Un jeu sans extrait est noté et redemandé au bout de 7 jours.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// Dossier des extraits dans celui des images.
pub const DIR: &str = "clips";
const ITEMS: &str = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/";
const CDN: &str = "https://video.akamai.steamstatic.com/store_trailers";
const MAX_BODY: u64 = 2 * 1024 * 1024;
const MAX_CLIP: u64 = 8 * 1024 * 1024;
const MAX_TOTAL: u64 = 400 * 1024 * 1024;
const RETRY_MISSING: u64 = 7 * 24 * 3600;
/// Avertissements de Steam des jeux réservés aux adultes : jamais d'extrait, il démarre tout seul.
const ADULT: [u64; 2] = [3, 4];
/// Date du dernier passage réécrite sur disque une fois par jour au plus.
const DAY: u64 = 24 * 3600;
/// Après un échec réseau, plus aucune demande pendant ce temps (hors ligne, on passe de jeu en jeu).
const PAUSE: Duration = Duration::from_secs(60);
const INDEX_VERSION: u32 = 1;

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    Webm,
    Mp4,
}

impl Format {
    fn ext(self) -> &'static str {
        match self {
            Format::Webm => "webm",
            Format::Mp4 => "mp4",
        }
    }

    pub fn mime(self) -> &'static str {
        match self {
            Format::Webm => "video/webm",
            Format::Mp4 => "video/mp4",
        }
    }

    /// Format d'après la signature du fichier.
    fn sniff(bytes: &[u8]) -> Option<Self> {
        if bytes.starts_with(&[0x1A, 0x45, 0xDF, 0xA3]) {
            Some(Format::Webm)
        } else if bytes.get(4..8) == Some(b"ftyp") {
            Some(Format::Mp4)
        } else {
            None
        }
    }
}

/// Résultat d'une demande à Steam.
#[derive(Debug, PartialEq, Eq)]
pub enum Fetch {
    Clip(Vec<u8>, Format),
    /// Pas d'extrait pour ce jeu, ou un fichier inutilisable : redemandé au bout de 7 jours.
    Missing,
    /// Réseau ou serveur : rien n'est noté.
    Failed(String),
}

/// Nom de fichier accepté : `<appid>/<…>/microtrailer.<webm|mp4>`, segments simples (ni `..`, ni
/// caractère encodé, ni requête).
fn clean(name: &str) -> bool {
    let parts: Vec<&str> = name.split('/').collect();
    let simple = |s: &&str| !s.is_empty() && s.len() <= 80 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    let Some((file, dirs)) = parts.split_last() else { return false };
    (1..=6).contains(&dirs.len())
        && dirs.iter().all(simple)
        && dirs[0].bytes().all(|b| b.is_ascii_digit())
        && matches!(*file, "microtrailer.webm" | "microtrailer.mp4")
}

fn input(appid: u32) -> String {
    format!(r#"{{"ids":[{{"appid":{appid}}}],"context":{{"language":"english","country_code":"FR"}},"data_request":{{"include_trailers":true}}}}"#)
}

/// Premier extrait utilisable d'un jeu, WebM de préférence. `Err` : ce n'est pas une réponse de Steam.
fn parse(body: &str, appid: u32) -> Result<Option<String>, String> {
    let json: Value = serde_json::from_str(body).map_err(|e| e.to_string())?;
    let items = json["response"]["store_items"].as_array().ok_or_else(|| tr!("réponse illisible", "unreadable response"))?;
    let Some(item) = items.iter().find(|i| i["appid"].as_u64() == Some(u64::from(appid))) else { return Ok(None) };
    if item["content_descriptorids"].as_array().into_iter().flatten().filter_map(Value::as_u64).any(|d| ADULT.contains(&d)) {
        return Ok(None);
    }
    let highlights = item["trailers"]["highlights"].as_array().map(Vec::as_slice).unwrap_or_default();
    Ok(highlights.iter().find_map(|trailer| {
        let files = trailer["microtrailer"].as_array()?;
        let names = || files.iter().filter_map(|f| f["filename"].as_str()).filter(|n| clean(n));
        names().find(|n| n.ends_with(".webm")).or_else(|| names().next()).map(String::from)
    }))
}

/// Lit au plus `MAX_CLIP` et vérifie la signature.
fn read_clip(reader: impl Read) -> Fetch {
    let mut bytes = Vec::new();
    if let Err(e) = reader.take(MAX_CLIP + 1).read_to_end(&mut bytes) {
        return Fetch::Failed(e.to_string());
    }
    match Format::sniff(&bytes) {
        Some(format) if bytes.len() as u64 <= MAX_CLIP => Fetch::Clip(bytes, format),
        _ => Fetch::Missing,
    }
}

/// Demande l'extrait d'un jeu à Steam : la fiche, puis le fichier.
pub fn fetch(appid: u32) -> Fetch {
    fetch_from(&crate::net::agent(Duration::from_secs(20)), ITEMS, CDN, appid)
}

fn fetch_from(agent: &ureq::Agent, items: &str, cdn: &str, appid: u32) -> Fetch {
    let name = agent
        .get(items)
        .query("input_json", &input(appid))
        .call()
        .map_err(|e| e.to_string())
        .and_then(|r| crate::net::checked(r, &[]))
        .and_then(|r| {
            let mut body = String::new();
            r.into_reader().take(MAX_BODY).read_to_string(&mut body).map_err(|e| e.to_string())?;
            parse(&body, appid)
        });
    let name = match name {
        Ok(Some(name)) => name,
        Ok(None) => return Fetch::Missing,
        Err(e) => return Fetch::Failed(e),
    };
    match agent.get(&format!("{cdn}/{name}")).call() {
        Ok(r) => match crate::net::checked(r, &[]) {
            Ok(r) if r.header("Content-Length").and_then(|v| v.parse::<u64>().ok()).is_some_and(|n| n > MAX_CLIP) => Fetch::Missing,
            Ok(r) => read_clip(r.into_reader()),
            Err(e) => Fetch::Failed(e),
        },
        Err(ureq::Error::Status(403 | 404 | 410, _)) => Fetch::Missing,
        Err(e) => Fetch::Failed(e.to_string()),
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct Entry {
    /// `None` : Steam n'a pas d'extrait pour ce jeu.
    #[serde(default)]
    format: Option<Format>,
    #[serde(default)]
    bytes: u64,
    /// Dernière lecture d'un extrait, ou dernière demande sans résultat.
    #[serde(default)]
    at: u64,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct Index {
    #[serde(default)]
    version: u32,
    #[serde(default)]
    clips: BTreeMap<u32, Entry>,
}

/// Ce que l'on sait de l'extrait d'un jeu.
#[derive(Debug, PartialEq, Eq)]
pub enum Known {
    Ready,
    Missing,
    Unknown,
}

#[derive(Debug)]
pub struct ClipCache {
    root: PathBuf,
    index: Index,
    paused: Option<Instant>,
}

impl ClipCache {
    /// Extraits rangés dans `root` (`<données>/images/clips`).
    pub fn load(root: PathBuf) -> Self {
        let mut index: Index = fs::read(root.join("index.json")).ok().and_then(|t| serde_json::from_slice(&t).ok()).unwrap_or_default();
        if index.version != INDEX_VERSION {
            index = Index { version: INDEX_VERSION, ..Index::default() };
        }
        ClipCache { root, index, paused: None }
    }

    fn save(&self) -> Result<(), String> {
        fs::create_dir_all(&self.root).map_err(|e| e.to_string())?;
        let (path, tmp) = (self.root.join("index.json"), self.root.join("index.json.tmp"));
        fs::write(&tmp, serde_json::to_vec(&self.index).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        fs::rename(&tmp, &path).map_err(|e| e.to_string())
    }

    fn path(&self, appid: u32, format: Format) -> PathBuf {
        self.root.join(format!("{appid}.{}", format.ext()))
    }

    /// Fichier d'un extrait en cache et son type.
    pub fn file(&self, appid: u32) -> Option<(PathBuf, Format)> {
        let format = self.index.clips.get(&appid)?.format?;
        Some((self.path(appid, format), format)).filter(|(p, _)| p.is_file())
    }

    /// État d'un extrait ; celui qui est prêt compte comme regardé maintenant.
    pub fn known(&mut self, appid: u32) -> Known {
        let t = now();
        if self.file(appid).is_some() {
            if let Some(entry) = self.index.clips.get_mut(&appid)
                && t.saturating_sub(entry.at) > DAY
            {
                entry.at = t;
                let _ = self.save(); // au pire, l'extrait partira un peu plus tôt
            }
            return Known::Ready;
        }
        match self.index.clips.get(&appid) {
            Some(Entry { format: None, at, .. }) if t.saturating_sub(*at) < RETRY_MISSING => Known::Missing,
            _ => Known::Unknown,
        }
    }

    pub fn paused(&self) -> bool {
        self.paused.is_some_and(|at| at.elapsed() < PAUSE)
    }

    pub fn pause(&mut self) {
        self.paused = Some(Instant::now());
    }

    pub fn note_missing(&mut self, appid: u32) -> Result<(), String> {
        self.index.clips.insert(appid, Entry { format: None, bytes: 0, at: now() });
        self.save()
    }

    /// Range un extrait (fichier temporaire puis renommage), puis fait de la place si besoin.
    pub fn store(&mut self, appid: u32, bytes: &[u8], format: Format) -> Result<(), String> {
        fs::create_dir_all(&self.root).map_err(|e| e.to_string())?;
        let tmp = self.root.join(format!("{appid}.tmp"));
        fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
        fs::rename(&tmp, self.path(appid, format)).map_err(|e| e.to_string())?;
        self.index.clips.insert(appid, Entry { format: Some(format), bytes: bytes.len() as u64, at: now() });
        self.shrink(MAX_TOTAL, appid);
        self.save()
    }

    /// Supprime les extraits les plus anciens tant que le total dépasse `max` (jamais `keep`).
    fn shrink(&mut self, max: u64, keep: u32) {
        let mut total: u64 = self.index.clips.values().map(|e| e.bytes).sum();
        let mut oldest: Vec<(u64, u32)> = self.index.clips.iter().filter(|(id, e)| **id != keep && e.format.is_some()).map(|(&id, e)| (e.at, id)).collect();
        oldest.sort_unstable();
        for (_, id) in oldest {
            if total <= max {
                break;
            }
            total -= self.remove(id);
        }
    }

    /// Supprime le fichier d'un extrait. Un fichier en cours de lecture reste, avec son entrée.
    fn remove(&mut self, appid: u32) -> u64 {
        if let Some((file, _)) = self.file(appid)
            && fs::remove_file(file).is_err()
        {
            return 0;
        }
        self.index.clips.remove(&appid).map_or(0, |e| e.bytes)
    }

    /// Réglage coupé : les extraits gardés ne servent plus, leur place est rendue.
    pub fn clear(&mut self) -> Result<(), String> {
        for id in self.index.clips.keys().copied().collect::<Vec<_>>() {
            self.remove(id);
        }
        if self.root.is_dir() { self.save() } else { Ok(()) }
    }
}

/// Dossier des extraits, d'après celui des images.
pub fn root(images: &Path) -> PathBuf {
    images.join(DIR)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpListener;

    const WEBM: &[u8] = &[0x1A, 0x45, 0xDF, 0xA3, 1, 2, 3, 4];
    const HADES: &str = r#"{"response":{"store_items":[{"appid":1145360,"success":1,"visible":true,"name":"Hades","trailers":{"highlights":[
        {"trailer_name":"Vieux format"},
        {"trailer_name":"v1.0","microtrailer":[
            {"filename":"1145360/312686/b0312c49135823cc34946e98148abfb8da71f0fb/1750627549/microtrailer.mp4","type":"video/mp4"},
            {"filename":"1145360/312686/b0312c49135823cc34946e98148abfb8da71f0fb/1750627549/microtrailer.webm","type":"video/webm"}]}]}}]}}"#;

    fn temp_root(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ludex-test-clips-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn picks_the_first_usable_clip() {
        assert_eq!(parse(HADES, 1145360).unwrap().as_deref(), Some("1145360/312686/b0312c49135823cc34946e98148abfb8da71f0fb/1750627549/microtrailer.webm"));
        // Un autre jeu que celui demandé, un jeu sans bande-annonce, un jeu retiré de la boutique.
        assert_eq!(parse(HADES, 730), Ok(None));
        assert_eq!(parse(r#"{"response":{"store_items":[{"appid":10,"trailers":{}}]}}"#, 10), Ok(None));
        assert_eq!(parse(r#"{"response":{"store_items":[{"id":480,"success":15,"visible":false}]}}"#, 480), Ok(None));
        assert!(parse(r#"{"response":{}}"#, 10).is_err());
        assert!(parse("<html>", 10).is_err());
        // Jeu réservé aux adultes ; un simple avertissement de violence ne compte pas.
        let warned = |ids: &str| HADES.replace(r#""success":1"#, &format!(r#""success":1,"content_descriptorids":{ids}"#));
        assert_eq!(parse(&warned("[1,3,5]"), 1145360), Ok(None));
        assert!(parse(&warned("[1,2,5]"), 1145360).unwrap().is_some());
        // Seul le MP4 est utilisable.
        let odd = HADES.replace("1750627549/microtrailer.webm", "../microtrailer.webm");
        assert!(parse(&odd, 1145360).unwrap().unwrap().ends_with("microtrailer.mp4"));
    }

    #[test]
    fn refuses_unexpected_file_names() {
        assert!(clean("10/abc/microtrailer.webm"));
        for name in [
            "",
            "microtrailer.webm",
            "/10/microtrailer.webm",
            "10//microtrailer.webm",
            "10/../microtrailer.webm",
            "10/%2e%2e/microtrailer.webm",
            "10/a/microtrailer.webm?t=1",
            "10/a/microtrailer.exe",
            "10/a/autre.webm",
            "10\\a/microtrailer.webm",
            "a/b/microtrailer.webm",
            "https://evil.com/10/microtrailer.webm",
            "10/a@evil.com/microtrailer.webm",
            "10/1/2/3/4/5/6/microtrailer.webm",
        ] {
            assert!(!clean(name), "{name}");
        }
    }

    #[test]
    fn checks_type_and_size() {
        assert_eq!(read_clip(WEBM), Fetch::Clip(WEBM.to_vec(), Format::Webm));
        let mp4 = b"\0\0\0\x18ftypisom";
        assert_eq!(read_clip(&mp4[..]), Fetch::Clip(mp4.to_vec(), Format::Mp4));
        assert_eq!(read_clip(&b"<html>404</html>"[..]), Fetch::Missing);
        assert_eq!(read_clip(&b""[..]), Fetch::Missing);
        let mut huge = WEBM.to_vec();
        huge.resize(MAX_CLIP as usize + 1, 0);
        assert_eq!(read_clip(&huge[..]), Fetch::Missing);
    }

    /// Faux serveur local : une réponse par connexion. Renvoie son adresse et les chemins demandés.
    fn serve(replies: Vec<Vec<u8>>) -> (String, std::sync::mpsc::Receiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            for reply in replies {
                let Ok((mut stream, _)) = listener.accept() else { return };
                let mut buf = [0u8; 4096];
                let n = stream.read(&mut buf).unwrap_or(0);
                let _ = tx.send(String::from_utf8_lossy(&buf[..n]).lines().next().unwrap_or_default().to_string());
                let _ = stream.write_all(&reply);
            }
        });
        (format!("http://{addr}"), rx)
    }

    fn reply(head: &str, body: &[u8]) -> Vec<u8> {
        [format!("HTTP/1.1 {head}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).as_bytes(), body].concat()
    }

    fn ask(replies: Vec<Vec<u8>>) -> (Fetch, Vec<String>) {
        let (at, asked) = serve(replies);
        let got = fetch_from(&crate::net::agent(Duration::from_secs(5)), &format!("{at}/items"), &format!("{at}/cdn"), 1145360);
        (got, asked.try_iter().collect())
    }

    #[test]
    fn downloads_from_steam_without_following_redirects() {
        let (got, asked) = ask(vec![reply("200 OK", HADES.as_bytes()), reply("200 OK", WEBM)]);
        assert_eq!(got, Fetch::Clip(WEBM.to_vec(), Format::Webm));
        assert!(asked[0].starts_with("GET /items?input_json=") && asked[0].contains("1145360"));
        assert!(asked[1].starts_with("GET /cdn/1145360/312686/"), "{asked:?}");

        assert_eq!(ask(vec![reply("200 OK", HADES.as_bytes()), reply("404 Not Found", b"")]).0, Fetch::Missing);
        let away = reply("302 Found\r\nLocation: http://ailleurs.invalid/x", b"");
        assert!(matches!(ask(vec![reply("200 OK", HADES.as_bytes()), away.clone()]).0, Fetch::Failed(_)));
        assert!(matches!(ask(vec![away]).0, Fetch::Failed(_)));
        assert!(matches!(ask(vec![reply("503 Busy", b"")]).0, Fetch::Failed(_)));
    }

    #[test]
    fn keeps_clips_and_games_without_one() {
        let root = temp_root("cache");
        let mut cache = ClipCache::load(root.clone());
        assert_eq!(cache.known(10), Known::Unknown);
        cache.store(10, WEBM, Format::Webm).unwrap();
        cache.note_missing(20).unwrap();
        // Relu après un redémarrage.
        let mut cache = ClipCache::load(root.clone());
        assert_eq!(cache.file(10), Some((root.join("10.webm"), Format::Webm)));
        assert_eq!((cache.known(10), cache.known(20)), (Known::Ready, Known::Missing));
        cache.index.clips.get_mut(&20).unwrap().at = now() - RETRY_MISSING - 1;
        assert_eq!(cache.known(20), Known::Unknown);
        // Fichier effacé à la main : redemandé.
        fs::remove_file(root.join("10.webm")).unwrap();
        assert_eq!(cache.known(10), Known::Unknown);
        // Index abîmé, ou type inconnu : rien n'est servi.
        fs::write(root.join("index.json"), r#"{"version":1,"clips":{"10":{"format":"../../x"}}}"#).unwrap();
        assert_eq!(ClipCache::load(root.clone()).known(10), Known::Unknown);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn frees_the_oldest_clips_first() {
        let root = temp_root("shrink");
        let mut cache = ClipCache::load(root.clone());
        for (id, at) in [(1, 30), (2, 10), (3, 20)] {
            cache.store(id, WEBM, Format::Webm).unwrap();
            cache.index.clips.get_mut(&id).unwrap().at = at;
        }
        cache.shrink(2 * WEBM.len() as u64, 1);
        assert!(root.join("1.webm").is_file() && !root.join("2.webm").exists() && root.join("3.webm").is_file());
        // L'extrait qui vient d'arriver reste, même seul au-dessus du plafond.
        cache.shrink(0, 1);
        assert_eq!((cache.known(1), cache.known(3)), (Known::Ready, Known::Unknown));
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn clearing_removes_only_clips() {
        let root = temp_root("clear");
        let mut cache = ClipCache::load(root.clone());
        cache.clear().unwrap();
        assert!(!root.exists()); // rien à vider : aucun dossier créé
        cache.store(1, WEBM, Format::Webm).unwrap();
        fs::write(root.join("autre.txt"), "x").unwrap();
        cache.clear().unwrap();
        assert!(!root.join("1.webm").exists() && root.join("autre.txt").is_file());
        assert_eq!(ClipCache::load(root.clone()).known(1), Known::Unknown);
        let _ = fs::remove_dir_all(root);
    }

    /// Extraits des jeux de ce PC, dix au plus, dans un dossier temporaire :
    /// `cargo test clips_this_pc -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn clips_this_pc() {
        let root = std::env::temp_dir().join("ludex-clips-this-pc");
        let mut cache = ClipCache::load(root.clone());
        for (title, appid) in crate::library::scan().games.iter().filter(|g| !g.is_tool).filter_map(|g| Some((&g.title, g.steam_appid?))).take(10) {
            let started = Instant::now();
            let text = match fetch(appid) {
                Fetch::Clip(bytes, format) => {
                    cache.store(appid, &bytes, format).unwrap();
                    format!("{} Ko, {}", bytes.len() / 1024, format.mime())
                }
                Fetch::Missing => "pas d'extrait".into(),
                Fetch::Failed(e) => format!("échec : {e}"),
            };
            println!("{title} ({appid}) : {text}, {:.1} s", started.elapsed().as_secs_f64());
        }
        println!("Dossier : {}", root.display());
    }
}
