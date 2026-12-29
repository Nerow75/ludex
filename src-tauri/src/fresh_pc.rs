use crate::library::{self, Platform};
use std::ffi::c_void;
use std::path::PathBuf;
use std::process::Command;
use winreg::RegKey;

pub const PROFILE: &str = "LUDEX_TEST_FRESH_PROFILE";
const HKCU: isize = 0x8000_0001_u32 as i32 as isize;
const HKLM: isize = 0x8000_0002_u32 as i32 as isize;

#[link(name = "advapi32")]
unsafe extern "system" {
    fn RegOverridePredefKey(key: *mut c_void, replacement: *mut c_void) -> i32;
}

fn scan_with_empty_registry(profile: PathBuf) {
    let hive = RegKey::load_app_key(profile.join("vide.dat"), true).unwrap();
    for root in [HKCU, HKLM] {
        assert_eq!(unsafe { RegOverridePredefKey(root as *mut c_void, hive.raw_handle().cast()) }, 0);
    }
    let result = library::scan();
    for source in &result.sources {
        assert_eq!(source.error, None, "{:?}", source.platform);
        assert_eq!(source.count, 0, "{:?}", source.platform);
        assert_eq!(source.installed, source.platform == Platform::Other, "{:?}", source.platform);
    }
    assert!(result.games.is_empty() && result.sources.len() > 10);
    println!("{} sources sans erreur", result.sources.len());
}

#[test]
fn no_launcher_means_no_game_and_no_error() {
    if let Some(profile) = std::env::var_os(PROFILE) {
        return scan_with_empty_registry(PathBuf::from(profile));
    }
    let profile = std::env::temp_dir().join(format!("ludex-pc-neuf-Éloïse d'Été-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&profile);
    std::fs::create_dir_all(&profile).unwrap();
    let mut child = Command::new(std::env::current_exe().unwrap());
    child.args(["fresh_pc::no_launcher_means_no_game_and_no_error", "--exact", "--nocapture"]).env(PROFILE, &profile);
    for name in ["USERPROFILE", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "ProgramFiles", "ProgramFiles(x86)", "WINDIR"] {
        child.env(name, profile.join(name));
    }
    let out = child.output().unwrap();
    let _ = std::fs::remove_dir_all(&profile);
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    assert!(String::from_utf8_lossy(&out.stdout).contains("sources sans erreur"));
}
