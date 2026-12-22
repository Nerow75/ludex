use crate::custom_theme::{self, Base, Corners, CustomTheme, TitleFont};
use crate::library::ART_ORIGIN;
use crate::settings::{self, SettingsInfo};
use crate::store::{Settings, or_default};
use crate::{AppState, blocking, i18n, images};
use minisign_verify::{PublicKey, Signature};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use zip::ZipArchive;

const PUBLIC_KEY: &str = "";
const TEST_KEY_VAR: &str = "LUDEX_EDITIONS_KEY";
const FILE: &str = "editions.ludexpack";
const EXTENSION: &str = "ludexpack";
const PAYLOAD: &str = "pack.zip";
const SIGNATURE: &str = "pack.zip.minisig";
const MANIFEST: &str = "pack.json";
const MANIFEST_VERSION: u32 = 1;
const ID_PREFIX: &str = "e-";
const MAX_FILE: u64 = 64 * 1024 * 1024;
const MAX_IMAGE: u64 = 12 * 1024 * 1024;
const MAX_TEXT: u64 = 64 * 1024;
const MAX_EDITIONS: usize = 16;

static INSTALLED: RwLock<Option<Arc<Pack>>> = RwLock::new(None);

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Motion {
    #[default]
    Still,
    Drift,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Anchor {
    #[default]
    Top,
    Center,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CardFinish {
    Platinum,
    Holo,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    version: u32,
    editions: Vec<Entry>,
    #[serde(default)]
    platinum_frame: bool,
    #[serde(default)]
    card_finishes: Vec<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    id: String,
    name: BTreeMap<String, String>,
    base: Base,
    bg: String,
    surface: String,
    text: String,
    accent: String,
    #[serde(default, deserialize_with = "or_default")]
    corners: Corners,
    #[serde(default, deserialize_with = "or_default")]
    font: TitleFont,
    image: String,
    veil: u8,
    #[serde(default, deserialize_with = "or_default")]
    anchor: Anchor,
    #[serde(default, deserialize_with = "or_default")]
    motion: Motion,
}

#[derive(Debug)]
struct Edition {
    theme: CustomTheme,
    names: BTreeMap<String, String>,
    veil: u8,
    anchor: Anchor,
    motion: Motion,
    image: Vec<u8>,
    mime: &'static str,
}

#[derive(Debug)]
struct Pack {
    editions: Vec<Edition>,
    platinum_frame: bool,
    card_finishes: Vec<CardFinish>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditionInfo {
    #[serde(flatten)]
    theme: CustomTheme,
    image: String,
    veil: u8,
    anchor: Anchor,
    motion: Motion,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Editions {
    installed: bool,
    list: Vec<EditionInfo>,
    platinum_frame: bool,
    card_finishes: Vec<CardFinish>,
}

fn key() -> Option<String> {
    let test = if cfg!(debug_assertions) { std::env::var(TEST_KEY_VAR).ok() } else { None };
    test.or_else(|| Some(PUBLIC_KEY.to_string())).filter(|k| !k.is_empty())
}

fn installed() -> Option<Arc<Pack>> {
    INSTALLED.read().ok()?.clone()
}

fn replace(pack: Option<Pack>) {
    if let Ok(mut slot) = INSTALLED.write() {
        *slot = pack.map(Arc::new);
    }
}

fn invalid() -> String {
    tr!("Ce fichier n'est pas un pack d'éditions valide.", "This file isn't a valid editions pack.")
}

fn too_large() -> String {
    tr!("Fichier trop lourd : {} Mo au plus.", "File too large: {} MB at most.", MAX_FILE / (1024 * 1024))
}

fn entry(archive: &mut ZipArchive<Cursor<&[u8]>>, name: &str, limit: u64) -> Option<Vec<u8>> {
    let file = archive.by_name(name).ok()?;
    let mut bytes = Vec::new();
    file.take(limit + 1).read_to_end(&mut bytes).ok()?;
    (bytes.len() as u64 <= limit).then_some(bytes)
}

fn image_name(name: &str) -> bool {
    !name.is_empty() && name.len() <= 64 && name.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"-.".contains(&b))
}

fn mime(bytes: &[u8]) -> Option<&'static str> {
    Some(match images::sniff(bytes)? {
        "jpg" => "image/jpeg",
        "png" => "image/png",
        _ => "image/webp",
    })
}

fn edition(raw: Entry, archive: &mut ZipArchive<Cursor<&[u8]>>) -> Option<Edition> {
    let suffix = raw.id.strip_prefix(ID_PREFIX)?;
    if suffix.is_empty() || suffix.len() > 24 || !suffix.bytes().all(|b| b.is_ascii_lowercase()) || raw.veil > 100 || !image_name(&raw.image) {
        return None;
    }
    let names: BTreeMap<String, String> = raw.name.into_iter().filter_map(|(lang, name)| Some((lang, custom_theme::clean_name(&name)?))).collect();
    let image = entry(archive, &raw.image, MAX_IMAGE)?;
    Some(Edition {
        theme: CustomTheme {
            name: names.get("en")?.clone(),
            id: raw.id,
            base: raw.base,
            bg: custom_theme::clean_hex(&raw.bg)?,
            surface: custom_theme::clean_hex(&raw.surface)?,
            text: custom_theme::clean_hex(&raw.text)?,
            accent: custom_theme::clean_hex(&raw.accent)?,
            corners: raw.corners,
            font: raw.font,
        },
        names,
        veil: raw.veil,
        anchor: raw.anchor,
        motion: raw.motion,
        mime: mime(&image)?,
        image,
    })
}

fn finishes(raw: Vec<serde_json::Value>) -> Vec<CardFinish> {
    let mut known: Vec<CardFinish> = Vec::new();
    for finish in raw.into_iter().filter_map(|v| serde_json::from_value(v).ok()) {
        if !known.contains(&finish) {
            known.push(finish);
        }
    }
    known
}

fn read(bytes: &[u8], key: &str) -> Result<Pack, String> {
    let mut outer = ZipArchive::new(Cursor::new(bytes)).map_err(|_| invalid())?;
    let signature = entry(&mut outer, SIGNATURE, MAX_TEXT).and_then(|b| String::from_utf8(b).ok()).ok_or_else(invalid)?;
    let payload = entry(&mut outer, PAYLOAD, MAX_FILE).ok_or_else(invalid)?;
    let key = PublicKey::from_base64(key).map_err(|_| invalid())?;
    let signature = Signature::decode(&signature).map_err(|_| invalid())?;
    key.verify(&payload, &signature, false)
        .map_err(|_| tr!("Ce pack a été modifié ou ne vient pas de Ludex.", "This pack was modified or doesn't come from Ludex."))?;

    let mut inner = ZipArchive::new(Cursor::new(payload.as_slice())).map_err(|_| invalid())?;
    let manifest: Manifest = entry(&mut inner, MANIFEST, MAX_TEXT).and_then(|b| serde_json::from_slice(&b).ok()).ok_or_else(invalid)?;
    if manifest.version > MANIFEST_VERSION {
        return Err(tr!("Ce pack demande une version plus récente de Ludex.", "This pack needs a newer version of Ludex."));
    }
    let mut editions: Vec<Edition> = Vec::new();
    for raw in manifest.editions.into_iter().take(MAX_EDITIONS) {
        let Some(found) = edition(raw, &mut inner) else { return Err(invalid()) };
        if editions.iter().any(|e| e.theme.id == found.theme.id) {
            return Err(invalid());
        }
        editions.push(found);
    }
    if editions.is_empty() {
        return Err(invalid());
    }
    Ok(Pack { editions, platinum_frame: manifest.platinum_frame, card_finishes: finishes(manifest.card_finishes) })
}

fn read_file(path: &Path, key: &str) -> Result<(Vec<u8>, Pack), String> {
    let size = fs::metadata(path).map_err(|_| tr!("Fichier introuvable.", "File not found."))?.len();
    if size > MAX_FILE {
        return Err(too_large());
    }
    let bytes = fs::read(path).map_err(|e| tr!("Lecture impossible : {e}", "Couldn't read the file: {e}"))?;
    let pack = read(&bytes, key)?;
    Ok((bytes, pack))
}

fn keep(dir: &Path, bytes: &[u8]) -> Result<(), String> {
    let path = dir.join(FILE);
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)
        .and_then(|()| fs::rename(&tmp, &path))
        .map_err(|e| tr!("Enregistrement impossible : {e}", "Couldn't save: {e}"))
}

pub fn load(dir: &Path) {
    let Some(key) = key() else { return };
    let path = dir.join(FILE);
    if !path.is_file() {
        return;
    }
    match read_file(&path, &key) {
        Ok((_, pack)) => replace(Some(pack)),
        Err(e) => log::warn!("Pack d'éditions ignoré : {e}"),
    }
}

fn named(edition: &Edition) -> CustomTheme {
    let name = edition.names.get(i18n::current().code()).unwrap_or(&edition.theme.name).clone();
    CustomTheme { name, ..edition.theme.clone() }
}

pub fn active(s: &Settings) -> Option<CustomTheme> {
    let id = s.custom_theme.as_deref().filter(|id| id.starts_with(ID_PREFIX))?;
    installed()?.editions.iter().find(|e| e.theme.id == id).map(named)
}

pub fn known(id: &str) -> bool {
    installed().is_some_and(|p| p.editions.iter().any(|e| e.theme.id == id))
}

pub fn info() -> Option<Editions> {
    key()?;
    let Some(pack) = installed() else { return Some(Editions::default()) };
    Some(Editions {
        installed: true,
        list: pack
            .editions
            .iter()
            .map(|e| EditionInfo {
                theme: named(e),
                image: format!("{ART_ORIGIN}/edition/{}", e.theme.id),
                veil: e.veil,
                anchor: e.anchor,
                motion: e.motion,
            })
            .collect(),
        platinum_frame: pack.platinum_frame,
        card_finishes: pack.card_finishes.clone(),
    })
}

pub fn image(id: &str) -> Option<(Vec<u8>, &'static str)> {
    installed()?.editions.iter().find(|e| e.theme.id == id).map(|e| (e.image.clone(), e.mime))
}

#[tauri::command]
pub async fn add_editions(app: AppHandle, window: WebviewWindow) -> Result<Option<SettingsInfo>, String> {
    blocking(move || {
        let key = key().ok_or_else(invalid)?;
        let picked: Option<PathBuf> = window
            .dialog()
            .file()
            .set_title(tr_str!("Ajouter un pack d'éditions", "Add an editions pack"))
            .add_filter(tr_str!("Pack d'éditions Ludex", "Ludex editions pack"), &[EXTENSION])
            .set_parent(&window)
            .blocking_pick_file()
            .and_then(|f| f.into_path().ok());
        let Some(path) = picked else { return Ok(None) };
        let (bytes, pack) = read_file(&path, &key)?;
        keep(&app.state::<AppState>().data_dir, &bytes)?;
        replace(Some(pack));
        settings::publish(&app).map(Some)
    })
    .await
}

#[tauri::command]
pub fn remove_editions(app: AppHandle) -> Result<SettingsInfo, String> {
    let path = app.state::<AppState>().data_dir.join(FILE);
    if path.exists() {
        fs::remove_file(&path).map_err(|e| tr!("Suppression impossible : {e}", "Couldn't delete: {e}"))?;
    }
    replace(None);
    custom_theme::change(&app, |s| {
        if s.custom_theme.as_deref().is_some_and(|id| id.starts_with(ID_PREFIX)) {
            s.custom_theme = None;
        }
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::CompressionMethod;
    use zip::write::{SimpleFileOptions, ZipWriter};

    const SAMPLE: &[u8] = include_bytes!("editions_samples/sample.ludexpack");
    const SAMPLE_KEY: &str = include_str!("editions_samples/sample.pub");

    fn zip(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut out = ZipWriter::new(Cursor::new(Vec::new()));
        for (name, bytes) in files {
            out.start_file(*name, SimpleFileOptions::default().compression_method(CompressionMethod::Stored)).unwrap();
            out.write_all(bytes).unwrap();
        }
        out.finish().unwrap().into_inner()
    }

    fn parts() -> (Vec<u8>, Vec<u8>) {
        let mut archive = ZipArchive::new(Cursor::new(SAMPLE)).unwrap();
        (entry(&mut archive, PAYLOAD, MAX_FILE).unwrap(), entry(&mut archive, SIGNATURE, MAX_TEXT).unwrap())
    }

    #[test]
    fn reads_a_signed_pack() {
        let pack = read(SAMPLE, SAMPLE_KEY.trim()).unwrap();
        assert!(pack.platinum_frame);
        assert_eq!(pack.editions.len(), 1);
        let e = &pack.editions[0];
        assert_eq!((e.theme.id.as_str(), e.theme.bg.as_str(), e.mime), ("e-sample", "#101418", "image/png"));
        assert_eq!((e.veil, e.motion, e.anchor), (60, Motion::Drift, Anchor::Center));
        assert_eq!(e.names["fr"], "Exemple");
    }

    #[test]
    fn refuses_a_changed_payload() {
        let (mut payload, signature) = parts();
        let last = payload.len() - 1;
        payload[last] ^= 1;
        assert!(read(&zip(&[(PAYLOAD, &payload), (SIGNATURE, &signature)]), SAMPLE_KEY.trim()).is_err());
    }

    #[test]
    fn refuses_another_key_and_a_missing_signature() {
        let (payload, _) = parts();
        assert!(read(SAMPLE, "RWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3").is_err());
        assert!(read(&zip(&[(PAYLOAD, &payload)]), SAMPLE_KEY.trim()).is_err());
        assert!(read(b"not a zip", SAMPLE_KEY.trim()).is_err());
    }

    #[test]
    fn checks_each_edition() {
        let png = b"\x89PNG\r\n\x1a\nrest";
        let archive = zip(&[("a.png", png), ("b.txt", b"text")]);
        let mut archive = ZipArchive::new(Cursor::new(archive.as_slice())).unwrap();
        let raw = |id: &str, bg: &str, image: &str, veil: u8| -> Entry {
            serde_json::from_value(serde_json::json!({
                "id": id, "name": { "en": "Dawn" }, "base": "dark", "bg": bg, "surface": "#101010", "text": "#FFFFFF",
                "accent": "#14B8A6", "image": image, "veil": veil, "corners": "later", "motion": "later"
            }))
            .unwrap()
        };
        let good = edition(raw("e-dawn", "#000000", "a.png", 40), &mut archive).unwrap();
        assert_eq!((good.motion, good.theme.corners), (Motion::Still, Corners::Standard));
        for bad in [
            raw("dawn", "#000000", "a.png", 40),
            raw("e-Dawn/..", "#000000", "a.png", 40),
            raw("e-dawn", "red", "a.png", 40),
            raw("e-dawn", "#000000", "../a.png", 40),
            raw("e-dawn", "#000000", "b.txt", 40),
            raw("e-dawn", "#000000", "missing.png", 40),
            raw("e-dawn", "#000000", "a.png", 101),
        ] {
            assert!(edition(bad, &mut archive).is_none());
        }
    }

    #[test]
    fn published_key_is_empty_or_valid() {
        assert!(PUBLIC_KEY.is_empty() || PublicKey::from_base64(PUBLIC_KEY).is_ok());
    }

    #[test]
    fn keeps_known_card_finishes_once() {
        let raw = serde_json::from_str(r#"["holo", "velours", 3, "platinum", "holo"]"#).unwrap();
        assert_eq!(finishes(raw), [CardFinish::Holo, CardFinish::Platinum]);
        assert!(finishes(Vec::new()).is_empty());
    }
}
