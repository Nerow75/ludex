use std::collections::HashSet;
use std::fs;
use std::path::Path;

const MAX_ENTRIES: usize = 4_000;

const FILES: &[(&str, &str)] = &[
    ("unityplayer.dll", "Unity"),
    ("gameassembly.dll", "Unity"),
    ("manifest_nonufsfiles_win64.txt", "Unreal Engine"),
    ("data.win", "GameMaker"),
    ("love.dll", "LÖVE"),
    ("rgss102e.dll", "RPG Maker"),
    ("rgss202e.dll", "RPG Maker"),
    ("rgss300.dll", "RPG Maker"),
    ("rgss301.dll", "RPG Maker"),
    ("game.rgssad", "RPG Maker"),
    ("game.rgss2a", "RPG Maker"),
    ("game.rgss3a", "RPG Maker"),
    ("rpg_rt.exe", "RPG Maker"),
    ("monogame.framework.dll", "MonoGame"),
    ("fna.dll", "FNA"),
    ("steam_api64.dll", "Steamworks"),
    ("steam_api.dll", "Steamworks"),
    ("raylib.dll", "raylib"),
    ("fmod.dll", "FMOD"),
    ("fmodex.dll", "FMOD"),
    ("fmodex64.dll", "FMOD"),
    ("bink2w64.dll", "Bink"),
    ("binkw32.dll", "Bink"),
    ("binkw64.dll", "Bink"),
];

pub fn detect(dir: &Path) -> Option<&'static str> {
    let names: HashSet<String> = fs::read_dir(dir).ok()?.flatten().take(MAX_ENTRIES).map(|e| e.file_name().to_string_lossy().to_lowercase()).collect();
    let programs: Vec<&str> = names.iter().filter_map(|n| n.strip_suffix(".exe")).collect();
    if programs.is_empty() {
        return None;
    }
    if let Some((_, engine)) = FILES.iter().find(|(file, _)| names.contains(*file)) {
        return Some(engine);
    }
    if programs.iter().any(|p| names.contains(&format!("{p}_data"))) {
        return Some("Unity");
    }
    if names.contains("engine") && dir.join("Engine").join("Binaries").is_dir() {
        return Some("Unreal Engine");
    }
    if names.iter().any(|n| n.ends_with(".pck")) {
        return Some("Godot");
    }
    if names.contains("renpy") && dir.join("renpy").is_dir() {
        return Some("Ren'Py");
    }
    let scripts = [dir.join("www").join("js"), dir.join("js")];
    if scripts.iter().any(|js| js.join("rpg_core.js").is_file() || js.join("rmmz_core.js").is_file()) {
        return Some("RPG Maker");
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::folders::testing::tree;

    #[test]
    fn recognizes_the_engine_of_a_game_folder() {
        let root = tree(
            "engines",
            &[
                "unity/Jeu.exe",
                "unity/UnityPlayer.dll",
                "vieux unity/Jeu.exe",
                "vieux unity/Jeu_Data/level0",
                "unreal/Jeu.exe",
                "unreal/Engine/Binaries/x.dll",
                "godot/Jeu.exe",
                "godot/Jeu.pck",
                "renpy/Jeu.exe",
                "renpy/renpy/main.py",
                "mv/Game.exe",
                "mv/www/js/rpg_core.js",
                "gm/Jeu.exe",
                "gm/data.win",
                "appli/Appli.exe",
                "appli/resources.pak",
                "sans exe/UnityPlayer.dll",
            ],
        );
        let of = |name: &str| detect(&root.join(name));
        assert_eq!(of("unity"), Some("Unity"));
        assert_eq!(of("vieux unity"), Some("Unity"));
        assert_eq!(of("unreal"), Some("Unreal Engine"));
        assert_eq!(of("godot"), Some("Godot"));
        assert_eq!(of("renpy"), Some("Ren'Py"));
        assert_eq!(of("mv"), Some("RPG Maker"));
        assert_eq!(of("gm"), Some("GameMaker"));
        assert_eq!(of("appli"), None);
        assert_eq!(of("sans exe"), None);
        assert_eq!(of("absent"), None);
        let _ = fs::remove_dir_all(&root);
    }
}
