//! Emplacements que chaque source lit (dossiers, fichiers, clés du registre), pour la page de
//! diagnostic. Relus à la demande, sans scanner : seulement des tests d'existence.

use super::{
    amazon, arc, bigfish, dmm, epic, gamejolt, geforce_now, google_play, heroic, hoyoplay, humble, indiegala, itch, legacy, local, meta, minecraft, modpacks, moonlight,
    nexon, plarium, program_data, riot, steam, stove, viveport, wargaming, wegame, Platform,
};
use serde::Serialize;
use std::path::Path;

const UNINSTALL: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall";

/// Un dossier, un fichier ou une clé du registre lu par une source.
#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct Location {
    /// Ce que c'est, dans la langue de Ludex (« Bibliothèque Steam », « Manifestes »…).
    pub label: String,
    /// Chemin complet, ou clé du registre préfixée par `HKLM\` ou `HKCU\`.
    pub path: String,
    /// Présent sur ce PC.
    pub found: bool,
}

fn path(label: &str, p: &Path) -> Location {
    Location { label: label.to_string(), path: p.to_string_lossy().into_owned(), found: p.exists() }
}

/// Clé du registre : `hive` = `HKLM` ou `HKCU`.
fn key(label: &str, hive: &str, sub: &str) -> Location {
    #[cfg(windows)]
    let found = match hive {
        "HKLM" => super::reg::hklm(sub).is_some(),
        _ => super::reg::hkcu(sub).is_some(),
    };
    #[cfg(not(windows))]
    let found = false;
    Location { label: label.to_string(), path: format!(r"{hive}\{sub}"), found }
}

/// Emplacements lus par une source, dans l'ordre où elle les lit.
pub fn locations(platform: Platform) -> Vec<Location> {
    match platform {
        Platform::Steam => {
            let mut list = vec![
                key(tr_str!("Steam (utilisateur)", "Steam (user)"), "HKCU", r"Software\Valve\Steam"),
                key("Steam (machine)", "HKLM", r"SOFTWARE\WOW6432Node\Valve\Steam"),
            ];
            if let Some(root) = steam::steam_root() {
                list.push(path(tr_str!("Dossier de Steam", "Steam folder"), &root));
                list.push(path(tr_str!("Liste des bibliothèques", "Library list"), &root.join(r"steamapps\libraryfolders.vdf")));
                for library in steam::library_paths(&root) {
                    list.push(path(tr_str!("Bibliothèque", "Library"), &library.join("steamapps")));
                }
                match steam::localconfig_path(&root) {
                    Some(config) => list.push(path(tr_str!("Temps de jeu du compte", "Account playtime"), &config)),
                    None => list.push(Location {
                        label: tr!("Temps de jeu du compte", "Account playtime"),
                        path: tr!("Aucun compte trouvé dans userdata", "No account found in userdata"),
                        found: false,
                    }),
                }
                list.push(path(tr_str!("Succès", "Achievements"), &root.join(r"appcache\stats")));
                list.push(path(tr_str!("Images de Steam", "Steam images"), &root.join(r"appcache\librarycache")));
            }
            list
        }
        Platform::Epic => vec![path("Epic Games Launcher", &program_data().join(r"Epic\EpicGamesLauncher")), path(tr_str!("Manifestes", "Manifests"), &epic::manifests_dir())],
        Platform::Gog => vec![
            key(tr_str!("Jeux", "Games"), "HKLM", r"SOFTWARE\WOW6432Node\GOG.com\Games"),
            key("GOG Galaxy", "HKLM", r"SOFTWARE\WOW6432Node\GOG.com\GalaxyClient\paths"),
            path(tr_str!("Temps de jeu de Galaxy", "Galaxy playtime"), &program_data().join(r"GOG.com\Galaxy\storage\galaxy-2.0.db")),
        ],
        Platform::Ubisoft => vec![
            key("Ubisoft Connect", "HKLM", r"SOFTWARE\WOW6432Node\Ubisoft\Launcher"),
            key(tr_str!("Jeux", "Games"), "HKLM", r"SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs"),
        ],
        Platform::Ea => vec![path(tr_str!("Appli EA", "EA app"), &program_data().join("EA Desktop")), path("Origin", &program_data().join("Origin"))],
        Platform::Battlenet => vec![path("Battle.net", &program_data().join(r"Battle.net\Agent"))],
        Platform::Rockstar => vec![key(tr_str!("Jeux", "Games"), "HKLM", r"SOFTWARE\WOW6432Node\Rockstar Games")],
        Platform::Xbox => vec![key(
            tr_str!("Paquets de l'utilisateur", "User packages"),
            "HKCU",
            r"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages",
        )],
        Platform::Riot => {
            let root = riot::root_dir();
            vec![path(tr_str!("Client Riot", "Riot Client"), &root.join("RiotClientInstalls.json")), path(tr_str!("Jeux", "Games"), &root.join("Metadata"))]
        }
        Platform::Amazon => {
            let root = amazon::root_dir();
            vec![path(tr_str!("Appli Amazon Games", "Amazon Games app"), &root), path(tr_str!("Jeux installés", "Installed games"), &amazon::database(&root))]
        }
        Platform::Itch => {
            let root = itch::root_dir();
            vec![path(tr_str!("Appli itch", "itch app"), &root), path(tr_str!("Jeux installés (butler)", "Installed games (butler)"), &itch::database(&root))]
        }
        Platform::Heroic => {
            let root = heroic::root_dir();
            vec![path("Heroic Games Launcher", &root), path(tr_str!("Temps de jeu", "Playtime"), &root.join(r"store\timestamp.json"))]
        }
        Platform::Minecraft => vec![
            path("Minecraft Launcher", &minecraft::official_exe()),
            path("Prism Launcher", &minecraft::prism_root()),
            path("ATLauncher", &minecraft::at_root()),
            path("CurseForge", &modpacks::curse_root()),
            path("Modrinth App", &modpacks::modrinth_root()),
        ],
        Platform::Hoyoplay => hoyoplay::ROOTS.iter().map(|root| key("HoYoPlay", "HKCU", root)).collect(),
        Platform::Wargaming => vec![path("Wargaming Game Center", &wargaming::root_dir()), path(tr_str!("Jeux", "Games"), &wargaming::root_dir().join("apps"))],
        Platform::Humble => {
            let root = humble::root_dir();
            vec![path("Humble App", &root), path(tr_str!("Jeux installés", "Installed games"), &humble::config(&root))]
        }
        Platform::Indiegala => {
            let root = indiegala::root_dir();
            vec![path("IndieGala Client", &root), path(tr_str!("Jeux installés", "Installed games"), &indiegala::installed_file(&root))]
        }
        Platform::Legacy => vec![path("Legacy Games Launcher", &legacy::root_dir()), key(tr_str!("Jeux", "Games"), "HKCU", legacy::KEY)],
        Platform::Gamejolt => {
            let root = gamejolt::root_dir();
            vec![path("Game Jolt", &root), path(tr_str!("Jeux installés", "Installed games"), &gamejolt::packages_file(&root))]
        }
        Platform::Meta => vec![key("Meta Quest Link", "HKLM", meta::APP), key(tr_str!("Bibliothèques", "Libraries"), "HKCU", meta::LIBRARIES)],
        Platform::Bigfish => vec![key("Big Fish Games", "HKLM", bigfish::KEY)],
        Platform::Arc => vec![key(tr_str!("Jeux", "Games"), "HKLM", arc::KEY)],
        Platform::Plarium => {
            let root = plarium::root_dir();
            vec![path("Plarium Play", &root), path(tr_str!("Jeux installés", "Installed games"), &plarium::storage(&root))]
        }
        Platform::Stove => vec![
            path("STOVE", &stove::root_dir()),
            path(tr_str!("Réglages de STOVE", "STOVE settings"), &stove::config()),
            key(tr_str!("Programmes installés", "Installed programs"), "HKLM", UNINSTALL),
        ],
        Platform::Dmm => {
            let root = dmm::root_dir();
            vec![path("DMM Game Player", &root), path(tr_str!("Jeux installés", "Installed games"), &dmm::config(&root))]
        }
        Platform::Nexon => {
            let root = nexon::root_dir();
            vec![path("Nexon Launcher", &root), path(tr_str!("Jeux installés", "Installed games"), &nexon::installed_file(&root))]
        }
        Platform::Gameforge => vec![key(tr_str!("Programmes installés", "Installed programs"), "HKLM", UNINSTALL)],
        Platform::Viveport => {
            let root = viveport::root_dir();
            vec![path("Viveport", &root), path(tr_str!("Jeux installés", "Installed games"), &viveport::installed_file(&root))]
        }
        Platform::Googleplay => vec![
            path(tr_str!("Google Play Jeux", "Google Play Games"), &google_play::root_dir()),
            path(tr_str!("Raccourcis des jeux", "Game shortcuts"), &google_play::shortcuts_dir()),
        ],
        Platform::Wegame => vec![key("WeGame", "HKCU", wegame::CLIENT), key(tr_str!("Jeux", "Games"), "HKCU", wegame::GAMES)],
        Platform::Geforcenow => {
            let shortcuts = geforce_now::shortcut_dirs();
            let shortcuts = shortcuts.iter().map(|d| path(tr_str!("Raccourcis des jeux", "Game shortcuts"), d));
            std::iter::once(path("GeForce NOW", &geforce_now::root_dir())).chain(shortcuts).collect()
        }
        Platform::Moonlight => vec![key(tr_str!("Jeux des autres PC", "Games on other PCs"), "HKCU", moonlight::KEY)],
        Platform::Emulation => {
            // Émulateurs et dossiers de ROMs du dernier scan (la recherche parcourt les disques).
            let mut list: Vec<Location> = super::emulation::summary()
                .map(|s| {
                    let emulators = s.emulators.into_iter().map(|e| Location { label: e.name.to_string(), path: e.path, found: true });
                    let folders = s.folders.into_iter().map(|f| Location {
                        label: match f.emulator {
                            Some(name) => tr!("Dossier de ROMs ({name})", "ROM folder ({name})"),
                            None if f.origin == "user" => tr!("Dossier de ROMs choisi", "Chosen ROM folder"),
                            None => tr!("Dossier de ROMs", "ROM folder"),
                        },
                        path: f.path,
                        found: f.found,
                    });
                    emulators.chain(folders).collect()
                })
                .unwrap_or_default();
            if list.is_empty() {
                list.push(Location {
                    label: tr!("Émulateurs", "Emulators"),
                    path: tr!("Aucun émulateur trouvé au dernier scan", "No emulator found in the last scan"),
                    found: false,
                });
            }
            list
        }
        Platform::Other => {
            let mut list: Vec<Location> = local::automatic_libraries().iter().map(|d| path(tr_str!("Dossier de jeux", "Game folder"), d)).collect();
            if list.is_empty() {
                list.push(Location {
                    label: tr!("Dossier de jeux", "Game folder"),
                    path: tr!("Aucun dossier « Jeux » ou « Games » à la racine des disques", "No \"Jeux\" or \"Games\" folder at the root of the drives"),
                    found: false,
                });
            }
            list.extend(super::folders::chosen().iter().map(|d| path(tr_str!("Dossier de jeux choisi", "Chosen game folder"), d)));
            list.push(key(tr_str!("Programmes installés", "Installed programs"), "HKLM", UNINSTALL));
            list.push(key(tr_str!("Programmes installés (32 bits)", "Installed programs (32-bit)"), "HKLM", r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"));
            list.push(key(tr_str!("Programmes de l'utilisateur", "User programs"), "HKCU", UNINSTALL));
            list
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_source_lists_where_it_reads() {
        for p in super::super::platforms() {
            let list = locations(p);
            // Steam absent : au moins ses deux clés du registre.
            assert!(!list.is_empty(), "{p:?}");
            assert!(list.iter().all(|l| !l.label.is_empty() && !l.path.is_empty()), "{p:?}");
        }
        let key = key("Clé", "HKLM", r"SOFTWARE\Ludex\Absente\Pour\Le\Test");
        assert_eq!(key.path, r"HKLM\SOFTWARE\Ludex\Absente\Pour\Le\Test");
        assert!(!key.found);
    }
}
