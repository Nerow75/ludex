use std::path::{Path, PathBuf};
use std::process::Command;
use std::{env, fs};

const MAPS: &str = "../src/maps";

fn main() {
    maps();
    tauri_build::build()
}

/// Relevé des images de cartes (`map_images.rs`) : elles ne sont pas dans l'app, seulement leur
/// empreinte, et le commit où Ludex les télécharge.
fn maps() {
    println!("cargo:rerun-if-changed={MAPS}");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-env-changed=GITHUB_SHA");
    let mut files = Vec::new();
    webp(Path::new(MAPS), &mut files);
    files.sort();
    let list: String = files
        .iter()
        .map(|file| {
            let bytes = fs::read(file).expect("image de carte illisible");
            let name = file.strip_prefix(MAPS).unwrap().with_extension("").to_string_lossy().replace('\\', "/");
            let hash: String = ring::digest::digest(&ring::digest::SHA256, &bytes).as_ref().iter().map(|b| format!("{b:02x}")).collect();
            format!("    ({name:?}, {}, {hash:?}),\n", bytes.len())
        })
        .collect();
    let commit = env::var("GITHUB_SHA").ok().or_else(head).filter(|c| c.len() == 40 && c.bytes().all(|b| b.is_ascii_hexdigit())).unwrap_or_else(|| "main".into());
    let out = PathBuf::from(env::var("OUT_DIR").unwrap()).join("map_images.rs");
    fs::write(out, format!("const COMMIT: &str = {commit:?};\nconst IMAGES: &[(&str, u64, &str)] = &[\n{list}];\n")).unwrap();
}

fn webp(dir: &Path, files: &mut Vec<PathBuf>) {
    for path in fs::read_dir(dir).expect("dossier des cartes absent").flatten().map(|e| e.path()) {
        if path.is_dir() {
            println!("cargo:rerun-if-changed={}", path.display());
            webp(&path, files);
        } else if path.extension().is_some_and(|e| e == "webp") {
            files.push(path);
        }
    }
}

fn head() -> Option<String> {
    let out = Command::new("git").args(["rev-parse", "HEAD"]).output().ok().filter(|o| o.status.success())?;
    Some(String::from_utf8(out.stdout).ok()?.trim().to_string())
}
