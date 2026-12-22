use super::files::{bad_id, collect, exe_in, existing_dir, inside, installed, json, no_dir, no_exe, valid_id};
use super::{Game, Launch, Platform, local};
use serde::Deserialize;
use std::path::{Path, PathBuf};

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Manifest {
    canonical_name: Option<String>,
    launch_file: Option<String>,
}

fn build(library: &Path, manifest: &Manifest) -> Result<Game, &'static str> {
    let name = manifest.canonical_name.as_deref().filter(|n| valid_id(n)).ok_or(bad_id())?;
    let dir = inside(&library.join("Software"), name).filter(|d| d.is_dir()).ok_or(no_dir())?;
    let exe = manifest.launch_file.as_deref().and_then(|f| exe_in(&dir, f)).ok_or(no_exe())?;
    let title = local::product_name(&exe).unwrap_or_else(|| local::pretty_folder(name));
    Ok(installed(Platform::Meta, name, &title, &dir, Launch::Exec { path: exe, args: Vec::new() }))
}

fn manifests(library: &Path) -> Vec<Manifest> {
    let mut files: Vec<PathBuf> =
        std::fs::read_dir(library.join("Manifests")).map(|it| it.flatten().map(|e| e.path()).collect()).unwrap_or_default();
    files.retain(|f| f.to_string_lossy().to_lowercase().ends_with(".json.mini"));
    files.sort();
    files.iter().filter_map(|f| json::<Manifest>(f).ok()).filter(|m| m.launch_file.as_deref().is_some_and(|f| !f.is_empty())).collect()
}

fn scan_in(libraries: &[String]) -> Vec<Game> {
    let found = libraries.iter().filter_map(|l| existing_dir(l)).flat_map(|library| {
        let built: Vec<_> = manifests(&library).iter().map(|m| (m.canonical_name.clone().unwrap_or_default(), build(&library, m))).collect();
        built
    });
    collect(found)
}

pub(super) const LIBRARIES: &str = r"Software\Oculus VR, LLC\Oculus\Libraries";
pub(super) const APP: &str = r"SOFTWARE\WOW6432Node\Oculus VR, LLC\Oculus";

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    #[cfg(windows)]
    {
        use super::reg;
        let app = reg::hklm(APP).or_else(|| reg::hklm(r"SOFTWARE\Oculus VR, LLC\Oculus"));
        let user = reg::hkcu(LIBRARIES);
        if app.is_none() && user.is_none() {
            return Ok(None);
        }
        let mut libraries: Vec<String> =
            user.map(|k| reg::children(&k).into_iter().filter_map(|(_, lib)| reg::string(&lib, "OriginalPath")).collect()).unwrap_or_default();
        libraries.extend(app.and_then(|k| reg::string(&k, "Base")));
        Ok(Some(scan_in(&libraries)))
    }
    #[cfg(not(windows))]
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::super::files::{temp, write};
    use super::*;

    #[test]
    fn reads_the_manifests_of_each_library() {
        let root = temp("meta");
        let manifest = |name: &str, content: &str| write(&root.join("Manifests").join(name), content);
        manifest("beat.json.mini", r#"{"appId":"1304877726278670","canonicalName":"hyperbolic-magnetism-beat-saber","launchFile":"Beat Saber.exe","launchParameters":""}"#);
        manifest("beat_assets.json.mini", r#"{"canonicalName":"hyperbolic-magnetism-beat-saber_assets","launchFile":""}"#);
        manifest("beat.json", r#"{"canonicalName":"complet","launchFile":"x.exe"}"#);
        manifest("piege.json.mini", r#"{"canonicalName":"..","launchFile":"x.exe"}"#);
        write(&root.join("Software").join("hyperbolic-magnetism-beat-saber").join("Beat Saber.exe"), "");
        let library = root.to_string_lossy().into_owned();
        let games = scan_in(&[library.clone(), library, "/absent".into()]);
        assert_eq!(games.len(), 1);
        assert_eq!((games[0].id.as_str(), games[0].launch_label.as_str()), ("meta:hyperbolic-magnetism-beat-saber", "Beat Saber.exe"));
        assert!(!games[0].title.is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }
}
