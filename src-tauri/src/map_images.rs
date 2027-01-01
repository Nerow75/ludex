//! Images des cartes interactives : trop lourdes pour l'installeur, téléchargées une par une à la
//! première ouverture, puis gardées dans `<données>/images/maps`. L'adresse vise le dépôt public de
//! Ludex au commit de cette version ; taille et empreinte, relevées à la compilation (`build.rs`),
//! sont vérifiées avant d'écrire le fichier. En debug, l'image du dossier de travail est servie.

use crate::library::ART_ORIGIN;
use crate::net;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

include!(concat!(env!("OUT_DIR"), "/map_images.rs"));

type Image = (&'static str, u64, &'static str);

const DIR: &str = "maps";
const HOST: &str = "https://raw.githubusercontent.com/Nerow75/ludex";
const TIMEOUT: Duration = Duration::from_secs(120);
/// Morceau de l'empreinte gardé dans le nom du fichier et dans l'adresse montrée au front.
const MARK: usize = 12;
/// Un téléchargement à la fois : la même carte est demandée par la grande vue et la vue rapprochée.
static GATE: Mutex<()> = Mutex::new(());

/// `<appid>/<plan>`, ou `<appid>` pour un jeu à une seule image.
fn find(appid: u32, plan: &str) -> Option<&'static Image> {
    let (many, one) = (format!("{appid}/{plan}"), appid.to_string());
    IMAGES.iter().find(|(name, ..)| *name == many).or_else(|| IMAGES.iter().find(|(name, ..)| *name == one))
}

/// Adresse montrée par le front, `None` sans image connue.
pub fn url(appid: u32, plan: &str) -> Option<String> {
    find(appid, plan).map(|(_, _, hash)| format!("{ART_ORIGIN}/map/{appid}/{plan}?v={}", &hash[..MARK]))
}

/// Fichier demandé par `/map/<appid>/<plan>`, téléchargé s'il manque. `root` : le dossier des images.
pub fn file(root: &Path, rest: &str) -> Option<PathBuf> {
    let (appid, plan) = rest.split_once('/')?;
    let image = find(appid.parse().ok()?, plan)?;
    if cfg!(debug_assertions) {
        return Some(Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/maps").join(format!("{}.webp", image.0)));
    }
    get(&net::agent(TIMEOUT), &format!("{HOST}/{COMMIT}/src/maps"), &root.join(DIR), image).map_err(|e| log::warn!("Carte {} non téléchargée : {e}", image.0)).ok()
}

fn get(agent: &ureq::Agent, base: &str, dir: &Path, &(name, size, hash): &Image) -> Result<PathBuf, String> {
    let stem = name.replace('/', "-");
    let file = dir.join(format!("{stem}-{}.webp", &hash[..MARK]));
    let _gate = GATE.lock().unwrap_or_else(|e| e.into_inner());
    if fs::metadata(&file).is_ok_and(|m| m.len() == size) {
        return Ok(file);
    }
    let response = net::checked(agent.get(&format!("{base}/{name}.webp")).call().map_err(|e| e.to_string())?, &[])?;
    let mut bytes = Vec::new();
    response.into_reader().take(size + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() as u64 != size || digest(&bytes) != hash {
        return Err("ce n'est pas l'image attendue".into());
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let tmp = file.with_extension("tmp");
    fs::write(&tmp, &bytes).and_then(|()| fs::rename(&tmp, &file)).map_err(|e| e.to_string())?;
    drop_older(dir, &stem, &file);
    Ok(file)
}

fn digest(bytes: &[u8]) -> String {
    ring::digest::digest(&ring::digest::SHA256, bytes).as_ref().iter().map(|b| format!("{b:02x}")).collect()
}

/// Retire l'image d'une version précédente de la même carte.
fn drop_older(dir: &Path, stem: &str, keep: &Path) {
    for path in fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()) {
        let same = path.file_stem().and_then(|s| s.to_str()).and_then(|s| s.rsplit_once('-')).is_some_and(|(s, _)| s == stem);
        if same && path != keep {
            let _ = fs::remove_file(path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ludex-test-map-images-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn serve(head: &'static str, body: &'static [u8]) -> (String, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let asked = Arc::new(AtomicUsize::new(0));
        let count = asked.clone();
        std::thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                count.fetch_add(1, Ordering::SeqCst);
                let _ = stream.read(&mut [0; 2048]);
                let _ = write!(stream, "HTTP/1.1 {head}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                let _ = stream.write_all(body);
            }
        });
        (base, asked)
    }

    fn image(bytes: &[u8]) -> Image {
        ("7/zone-1", bytes.len() as u64, Box::leak(digest(bytes).into_boxed_str()))
    }

    #[test]
    fn une_carte_se_telecharge_une_seule_fois_et_remplace_l_ancienne() {
        let (dir, body) = (folder("une-fois"), b"une image");
        let (base, asked) = serve("200 OK", body);
        fs::create_dir_all(&dir).unwrap();
        for old in ["7-zone-1-000000000000.webp", "7-zone-10-000000000000.webp"] {
            fs::write(dir.join(old), b"ancienne").unwrap();
        }
        let agent = net::agent(Duration::from_secs(5));
        let file = get(&agent, &base, &dir, &image(body)).unwrap();
        assert_eq!(fs::read(&file).unwrap(), body);
        assert_eq!(get(&agent, &base, &dir, &image(body)).unwrap(), file);
        assert_eq!(asked.load(Ordering::SeqCst), 1);
        assert!(!dir.join("7-zone-1-000000000000.webp").exists());
        assert!(dir.join("7-zone-10-000000000000.webp").exists(), "une autre carte du jeu reste");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn une_reponse_inattendue_n_ecrit_rien() {
        let dir = folder("refus");
        let agent = net::agent(Duration::from_secs(5));
        for (head, body) in [("200 OK", &b"autre img"[..]), ("200 OK", b"une image trop longue"), ("404 Not Found", b"une image"), ("302 Found\r\nLocation: http://127.0.0.1:1/", b"une image")] {
            let (base, _) = serve(head, body);
            assert!(get(&agent, &base, &dir, &image(b"une image")).is_err(), "{head}");
            assert!(fs::read_dir(&dir).map_or(0, |d| d.count()) == 0, "{head}");
        }
    }

    #[test]
    fn seule_une_carte_connue_a_une_adresse() {
        assert_eq!(COMMIT.len(), 40, "compilé hors du dépôt");
        assert!(url(1_030_300, "main").unwrap().contains("/map/1030300/main?v="));
        for unknown in ["", "1", "x/main", "1/main", "1/../../secret", "../1030300/main"] {
            assert_eq!(file(Path::new(""), unknown), None, "{unknown}");
        }
    }
}
