use crate::diagnostic::{Privacy, anonymize};
use crate::library::{Game, Launch, Platform};
use crate::relocate::{Places, check_root, copy_all, plan, prune_list, remove_sources};
use crate::saves::{self, Entry, Env, Reason, Rule, Scope, Stamp};
use crate::{deeplink, jumplist, launch_args, logfile, shortcut};
use std::fs;
use std::path::{Path, PathBuf};

const NAMES: [&str; 5] = ["Éloïse d'Été", "Jean Dupont", "山田 太郎", "Олег [PC]", "İbrahim 100%"];

fn in_each_user_folder(test: &str, run: impl Fn(&str, &Path)) {
    let base = std::env::temp_dir().join(format!("ludex-profils-{test}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&base);
    for name in NAMES {
        let home = base.join(name);
        fs::create_dir_all(&home).unwrap();
        run(name, &home);
    }
    fs::remove_dir_all(&base).unwrap();
}

fn write(path: &Path, text: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, text).unwrap();
}

fn game(home: &Path) -> Game {
    let exe = home.join("Jeux").join("L'Été").join("Jeu.exe");
    write(&exe, "");
    let mut game = Game::new(Platform::Other, "l'été 100% ⚔", "L'Été", Launch::Exec { path: exe.clone(), args: Vec::new() });
    game.install_dir = exe.parent().map(|dir| dir.to_string_lossy().into_owned());
    game
}

#[test]
fn saves_are_copied_and_restored() {
    in_each_user_folder("sauvegardes", |name, home| {
        let documents = home.join("Documents");
        let slot = documents.join("My Games").join("Été").join("partie.sav");
        write(&slot, "niveau 1");
        let env = Env { home: Some(home.to_path_buf()), documents: Some(documents.clone()), ..Env::default() };
        let game = game(home);
        let rule = Rule { pattern: "<winDocuments>/My Games/Été".into(), save: true, ..Rule::default() };
        let scope = Scope::new(&Entry { name: "L'Été".into(), files: vec![rule], ..Entry::default() }, &game, &env);
        let root = documents.join("Ludex").join("Sauvegardes");
        let stamp = |n: u64| Stamp { unix: n, label: format!("2026-12-21_10-00-0{n}") };
        let copy = saves::backup(&root, &game.id, &game.title, &scope.locate(Some(&root)), Reason::Manual, &stamp(1)).unwrap().copy;
        assert_eq!(copy.files, 1, "{name}");
        fs::write(&slot, "perdu").unwrap();
        saves::restore(&root, &game.id, &game.title, &copy.id, &scope, &stamp(2)).unwrap();
        assert_eq!(fs::read_to_string(&slot).unwrap(), "niveau 1", "{name}");
    });
}

#[test]
fn heavy_data_moves_there_and_back() {
    in_each_user_folder("déplacement", |name, home| {
        let app = Places { cache: home.join("AppData"), copies: home.join("Documents").join("Ludex").join("Sauvegardes") };
        let root = home.join("Données d'à côté").join("Ludex");
        let moved = Places { cache: root.join("Cache"), copies: root.join("Sauvegardes") };
        let cover = Path::new("images").join("été").join("cover.jpg");
        write(&app.cache.join(&cover), "image");
        write(&app.copies.join("L'Été").join("copie.json"), "{}");
        check_root(&root).unwrap();
        fs::create_dir_all(&root).unwrap();
        for (from, to) in [(&app, &moved), (&moved, &app)] {
            let parts = plan(from, to, true).unwrap();
            assert_eq!(copy_all(&parts, &mut |a, b| fs::copy(a, b)).unwrap().files, 2, "{name}");
            assert!(remove_sources(&parts, &prune_list(None, from, &parts)).is_empty(), "{name}");
            assert!(to.cache.join(&cover).is_file() && !from.cache.join(&cover).exists(), "{name}");
        }
    });
}

#[test]
fn journal_is_written_without_the_user_name() {
    in_each_user_folder("journal", |name, home| {
        let privacy = Privacy { home: Some(home.to_string_lossy().into_owned()), user: Some(name.to_string()) };
        let dir = home.join("AppData").join("com.ludex.app");
        let line = format!("Lecture impossible : {} et D:\\{name}\\Jeux\n", dir.display());
        logfile::Writer::new(dir.clone(), 1000).write(&anonymize(&line, &privacy)).unwrap();
        assert_eq!(logfile::tail(&dir, 5), [r"Lecture impossible : %USERPROFILE%\AppData\com.ludex.app et D:\%USERNAME%\Jeux"], "{name}");
    });
}

#[test]
fn shortcuts_links_jump_list_and_options_keep_the_game() {
    in_each_user_folder("raccourcis", |name, home| {
        let mut game = game(home);
        let link = deeplink::launch_url(&game.id);
        assert!(link.is_ascii());
        assert_eq!(deeplink::parse(&link).unwrap(), game.id);

        let desktop = home.join("Bureau");
        fs::create_dir_all(&desktop).unwrap();
        let text = shortcut::contents(&link, shortcut::icon_for(&game, None).as_deref());
        let file = shortcut::write(&desktop, &shortcut::file_stem(&game.title), &text).unwrap();
        assert!(fs::read_to_string(desktop.join(file)).unwrap().contains(&format!("URL={link}\r\n")), "{name}");

        let items = jumplist::items(&[&game], &home.join("ludex.exe"));
        assert_eq!(items.len(), 1);

        game.launch_args = Some(r#"-profil "Été d'İzmir" -x"#.into());
        let Launch::Exec { path, args } = launch_args::launch_for(&game).unwrap() else { panic!("{name}") };
        assert_eq!(path, PathBuf::from(game.install_dir.as_deref().unwrap()).join("Jeu.exe"));
        assert_eq!(args, ["-profil", "Été d'İzmir", "-x"]);
    });
}
