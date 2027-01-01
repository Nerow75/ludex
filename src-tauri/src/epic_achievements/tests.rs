use super::*;
use std::io::{BufRead, BufReader, Read, Write};

/// Vraie réponse d'Epic du 1er janvier 2027 (deux succès de Hades, un caché de Cyberpunk 2077).
const LIST: &str = include_str!("../epic_achievements_samples/list.json");
/// Réponse inventée d'après les champs que l'API accepte : aucun compte réel.
const PLAYER: &str = include_str!("../epic_achievements_samples/player.json");
const USER: &str = "0123456789abcdef0123456789abcdef";

fn game(uri: &str) -> Game {
    Game::new(Platform::Epic, "Min", "Hades", Launch::Uri(uri.into()))
}

fn hades() -> Game {
    game("com.epicgames.launcher://apps/min%3Aitem%3AMin?action=launch&silent=true")
}

fn steam(key: &str, name: &str) -> lists::Item {
    lists::Item { key: key.into(), name: name.into(), description: None, icon: None, icon_gray: None, hidden: false, percent: None }
}

fn item(key: &str, name: &str) -> Item {
    Item {
        key: key.into(),
        name: name.into(),
        description: None,
        locked_name: None,
        locked_description: None,
        icon: None,
        icon_locked: None,
        hidden: false,
        rarity: None,
        alias: None,
    }
}

fn linked(ours: &[(&str, &str)], theirs: &[(&str, &str)]) -> Vec<Option<String>> {
    let mut items: Vec<Item> = ours.iter().map(|(k, n)| item(k, n)).collect();
    link(&mut items, &theirs.iter().map(|(k, n)| steam(k, n)).collect::<Vec<_>>());
    items.into_iter().map(|i| i.alias).collect()
}

fn todo() -> Todo {
    Todo { id: "epic:Min".into(), namespace: "min".into(), appid: Some(1_145_360), list: true, player: true }
}

fn filled() -> Cache {
    let mut cache = Cache::default();
    cache.claim(Some(USER));
    cache.record_list(&todo(), parse_list(LIST).unwrap(), Some(&[]), 1_000, "fr");
    cache
}

fn progress() -> Progress {
    match parse_player(PLAYER, USER, "min").unwrap() {
        Player::Progress(p) => p,
        other => panic!("{other:?}"),
    }
}

/// À retirer le jour où `ENABLED` repasse à `true`.
#[test]
fn coupe_rien_n_est_lu_et_l_ancien_cache_part() {
    let dir = std::env::temp_dir().join(format!("ludex-epic-off-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let mut cache = filled();
    cache.path = dir.join(FILE);
    cache.record_player("min", Some(progress()), 2_000);
    cache.save();
    assert!(dir.join(FILE).exists());
    init(&dir, Some(USER));
    assert!(!dir.join(FILE).exists());
    assert!(get().is_none());
    let mut games = [hades()];
    apply(&mut games);
    assert!(games[0].achievements.is_none() && details(&games[0]).is_none());
    std::fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn lit_la_vraie_liste_d_epic() {
    let items = parse_list(LIST).unwrap();
    assert_eq!(items.len(), 3);
    assert_eq!((items[0].key.as_str(), items[0].name.as_str(), items[0].rarity), ("AchAccessAdminChamber", "Au Travail", Some(38.0)));
    assert!(items.iter().all(|i| i.icon.is_some() && i.icon_locked.is_some()));
    assert!(items[2].hidden && items[2].locked_name.is_none());
    let none = r#"{"data":{"Achievement":{"productAchievementsRecordBySandbox":{"achievements":null}}}}"#;
    assert_eq!(parse_list(none), Ok(Vec::new()), "jeu sans succès chez Epic");
    assert!(parse_list("<html>").is_err());
    assert!(parse_list(r#"{"errors":[{"message":"x"}],"data":null}"#).is_err());
}

#[test]
fn ne_garde_que_les_succes_de_ce_compte_et_de_ce_jeu() {
    assert_eq!(progress(), Progress::from([("AchAccessAdminChamber".to_string(), Some(1_623_196_075))]));
    let records = |r: &str| format!(r#"{{"data":{{"PlayerAchievement":{{"playerAchievementGameRecordsBySandbox":{{"records":{r}}}}}}}}}"#);
    for silent in ["null", "[]"] {
        assert_eq!(parse_player(&records(silent), USER, "min"), Ok(Player::Unknown), "{silent}");
    }
    assert_eq!(parse_player(r#"{"errors":[{"message":"non"}],"data":null}"#, USER, "min"), Ok(Player::Refused));
    assert!(parse_player("<html>", USER, "min").is_err());
}

#[test]
fn sans_reponse_sur_le_joueur_le_jeu_reste_a_cocher() {
    let mut cache = filled();
    assert_eq!(cache.summary("min"), None);
    cache.record_player("min", None, 2_000);
    assert_eq!(cache.summary("min"), None);
    assert!(cache.details("min", false).is_none());

    cache.record_player("min", Some(progress()), 3_000);
    let s = cache.summary("min").unwrap();
    assert_eq!((s.store, s.unlocked, s.total, s.last_unlocked), (AchievementStore::Epic, 1, 3, Some(1_623_196_075)));
    cache.record_player("min", None, 4_000);
    assert_eq!(cache.summary("min"), Some(s), "une réponse muette n'efface rien");
}

#[test]
fn un_succes_cache_ne_dit_rien_avant_d_etre_revele() {
    let mut cache = filled();
    cache.record_player("min", Some(progress()), 2_000);
    let list = cache.details("min", false).unwrap();
    assert!(list[0].unlocked && list[0].unlocked_at.is_some());
    let secret = &list[2];
    assert!(secret.hidden && secret.name.is_empty() && secret.description.is_none() && secret.icon.is_none() && secret.icon_gray.is_none());
    assert_eq!(secret.api_name, "epic:BornToBeWild");
    assert_eq!(cache.details("min", true).unwrap()[2].name, "Aux mauvaises décisions !");
}

#[test]
fn retrouve_le_succes_de_steam_par_son_nom() {
    let found = linked(&[("1", "Au travail !"), ("2", "Seul chez Epic"), ("3", "Double"), ("4", "double")], &[("1", "Seul chez Steam"), ("ACH_A", "Au Travail"), ("ACH_D", "Double")]);
    assert_eq!(found, [Some("ACH_A".into()), None, None, None], "la clé « 1 » est un autre succès chez Steam");
}

#[test]
fn la_cle_commune_sert_si_un_nom_la_confirme() {
    let some = |k: &str| Some(k.to_string());
    let theirs = [("WIN", "Victoire"), ("RUN", "Cours"), ("END", "La fin")];
    assert_eq!(linked(&[("WIN", "Victoire"), ("RUN", "Run"), ("END", "The end")], &theirs), [some("WIN"), some("RUN"), some("END")]);
    assert_eq!(linked(&[("WIN", "Win"), ("RUN", "Run"), ("END", "The end")], &theirs), [None, None, None], "aucun nom ne confirme");
    assert_eq!(linked(&[("WIN", "Cours"), ("RUN", "Run"), ("END", "La fin")], &theirs), [some("RUN"), None, some("END")], "un nom contredit");
}

#[test]
fn la_cle_trouvee_reste_quand_steam_ne_repond_plus() {
    let mut cache = filled();
    cache.record_list(&todo(), parse_list(LIST).unwrap(), Some(&[steam("S1", "Au travail")]), 2_000, "fr");
    let alias = |c: &Cache| c.games["min"].items[0].alias.clone();
    assert_eq!(alias(&cache).as_deref(), Some("S1"));
    cache.record_list(&todo(), parse_list(LIST).unwrap(), None, 3_000, "fr");
    assert_eq!(alias(&cache).as_deref(), Some("S1"));
    assert!(cache.todo(&hades(), 3_100, "fr", false).is_some_and(|t| t.list), "redemandée au passage suivant");
}

#[test]
fn relit_au_bon_moment() {
    let mut cache = filled();
    cache.games.get_mut("min").unwrap().appid = None;
    let mut g = hades();
    let due = |c: &Cache, g: &Game, at: u64, lang: &str, opened: bool| c.todo(g, at, lang, opened).map(|t| (t.list, t.player));
    cache.record_player("min", None, 1_000);
    assert_eq!(due(&cache, &g, 1_500, "fr", false), None);
    assert_eq!(due(&cache, &g, 1_500, "fr", true), None, "moins de 10 minutes");
    assert_eq!(due(&cache, &g, 1_601, "fr", true), Some((false, true)));
    assert_eq!(due(&cache, &g, 1_500, "de", false), Some((true, false)));
    assert_eq!(due(&cache, &g, 1_001 + PLAYER_AFTER, "fr", false), Some((false, true)));
    g.last_played = Some(1_200);
    assert_eq!(due(&cache, &g, 1_500, "fr", false), Some((false, true)));
    // Jeu sans succès chez Epic : le compte n'est jamais interrogé pour lui.
    cache.games.get_mut("min").unwrap().items.clear();
    assert_eq!(due(&cache, &g, 1_001 + PLAYER_AFTER, "fr", false), None);
}

#[test]
fn un_autre_compte_ne_voit_pas_les_succes_du_precedent() {
    let mut cache = filled();
    cache.record_player("min", Some(progress()), 2_000);
    assert!(!cache.claim(Some(USER)));
    assert!(cache.summary("min").is_some());
    assert!(cache.claim(Some("ffffffffffffffffffffffffffffffff")));
    assert_eq!(cache.summary("min"), None);
    assert!(!cache.games["min"].items.is_empty(), "la liste du jeu est publique");
}

#[test]
fn relit_son_fichier_avec_les_memes_filtres() {
    let dir = std::env::temp_dir().join(format!("ludex-epic-ach-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let mut cache = Cache::load(&dir);
    cache.claim(Some(USER));
    cache.record_list(&todo(), parse_list(LIST).unwrap(), Some(&[]), 1_000, "fr");
    cache.record_player("min", Some(progress()), 1_000);
    cache.save();
    let text = std::fs::read_to_string(dir.join(FILE)).unwrap();
    let icon = cache.games["min"].items[0].icon.clone().unwrap();
    std::fs::write(dir.join(FILE), text.replace(&icon, "https://evil.example/x.png")).unwrap();
    let again = Cache::load(&dir);
    assert_eq!(again.summary("min"), cache.summary("min"));
    assert_eq!(again.games["min"].items[0].icon, None);
    let mut gone = again;
    gone.erase();
    assert!(!dir.join(FILE).exists() && gone.games.is_empty() && gone.user.is_none());
    std::fs::write(dir.join(FILE), r#"{"version":0,"games":{"min":{}}}"#).unwrap();
    assert!(Cache::load(&dir).games.is_empty());
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn les_icones_restent_sur_le_cdn_d_epic() {
    let ok = "https://shared-static-prod.epicgames.com/epic-achievements/prod-min/min/icons/751d8150a881ee8b92526d9c9559aa7c";
    assert_eq!(icon_url(ok).as_deref(), Some(ok));
    for bad in [
        "http://shared-static-prod.epicgames.com/epic-achievements/a",
        "https://shared-static-prod.epicgames.com.evil.com/epic-achievements/a",
        "https://shared-static-prod.epicgames.com/autre/a",
        "https://shared-static-prod.epicgames.com/epic-achievements/a?x=1",
        "https://shared-static-prod.epicgames.com:8443/epic-achievements/a",
        "https://user@shared-static-prod.epicgames.com/epic-achievements/a",
        "https://shared-static-prod.epicgames.com/epic-achievements/../a",
        "javascript:alert(1)",
    ] {
        assert_eq!(icon_url(bad), None, "{bad}");
    }
}

#[test]
fn l_espace_de_noms_vient_du_manifeste() {
    assert_eq!(namespace_of(&hades()).as_deref(), Some("min"));
    for bad in [
        "com.epicgames.launcher://apps/Min?action=launch&silent=true",
        "com.epicgames.launcher://apps/min%3Aitem%3AAutre?action=launch",
        "com.epicgames.launcher://apps/mi%22n%3Aitem%3AMin?action=launch",
        "https://exemple.fr/min%3Aitem%3AMin",
    ] {
        assert_eq!(namespace_of(&game(bad)), None, "{bad}");
    }
    let other = Game { platform: Platform::Gog, ..hades() };
    assert_eq!(namespace_of(&other), None);
}

/// Serveur local : une réponse par connexion, renvoie l'autorisation reçue et le corps.
fn server(replies: Vec<(u16, &'static str)>) -> (String, std::thread::JoinHandle<Vec<(String, String)>>) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let handle = std::thread::spawn(move || {
        let mut seen = Vec::new();
        for (status, body) in replies {
            let (mut stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let (mut auth, mut length) = (String::new(), 0);
            loop {
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                let (name, value) = line.trim().split_once(':').unwrap_or_default();
                match name.to_ascii_lowercase().as_str() {
                    "authorization" => auth = value.trim().to_string(),
                    "content-length" => length = value.trim().parse().unwrap(),
                    _ => {}
                }
                if line == "\r\n" || line.is_empty() {
                    break;
                }
            }
            let mut sent = vec![0; length];
            reader.read_exact(&mut sent).unwrap();
            seen.push((auth, String::from_utf8(sent).unwrap()));
            let _ = write!(stream, "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nLocation: http://127.0.0.1:1/\r\nConnection: close\r\n\r\n{body}", body.len());
        }
        seen
    });
    (base, handle)
}

#[test]
fn seule_la_question_sur_le_joueur_porte_le_jeton() {
    let (base, handle) = server(vec![(200, LIST), (200, PLAYER), (401, "{}"), (403, "{}"), (302, ""), (500, "{}")]);
    let agent = api::agent();
    assert_eq!(request_list(&agent, &base, "min", "fr").unwrap().len(), 3);
    let ask = || request_player(&agent, &base, "jeton", USER, "min");
    assert_eq!(ask(), Ok(Player::Progress(progress())));
    assert_eq!(ask(), Ok(Player::Refused), "401 : le compte n'est pas marqué à reconnecter");
    assert_eq!(ask(), Ok(Player::Refused));
    assert_eq!(ask(), Err(Failure::Status(302)), "redirection jamais suivie");
    let error = ask().unwrap_err();
    assert!(error == Failure::Status(500) && !error.message().contains("127.0.0.1"));
    let seen = handle.join().unwrap();
    assert_eq!(seen[0].0, "");
    assert!(!seen[0].1.contains(USER));
    assert_eq!(seen[1].0, "bearer jeton");
    let sent: Value = serde_json::from_str(&seen[1].1).unwrap();
    assert_eq!(sent["variables"], json!({ "epicAccountId": USER, "sandboxId": "min" }));
}

/// Vraie liste publique, sans compte : `cargo test epic_list_this_pc -- --ignored --nocapture`.
#[test]
#[ignore]
fn epic_list_this_pc() {
    let items = request_list(&api::agent(), ENDPOINT, "min", "fr").unwrap();
    println!("Hades : {} succès, {} icônes", items.len(), items.iter().filter(|i| i.icon.is_some()).count());
    assert!(items.len() >= 49);
}
