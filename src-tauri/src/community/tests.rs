use super::client::{GuideReason, GuideText, PlayerReview, Relation, ReviewReason, Role, Visibility};
use super::*;
use crate::collections::Status;
use crate::library::{AchievementStore, Achievements, Launch};
use std::io::Write;
use std::net::TcpListener;

const ID: &str = "0b9f6a0e-1c2d-4e3f-8a9b-0c1d2e3f4a5b";

fn game(platform: Platform, id: &str, title: &str, minutes: u64) -> Game {
    let mut g = Game::new(platform, id, title, Launch::Uri("steam://run/1".into()));
    g.playtime_minutes = Some(minutes);
    g
}

fn serve(status: &'static str, body: &'static str) -> (String, std::thread::JoinHandle<String>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let seen = std::thread::spawn(move || answer(&listener, status, body));
    (base, seen)
}

fn answer(listener: &TcpListener, status: &str, body: &str) -> String {
    let (mut stream, _) = listener.accept().unwrap();
    let mut text = String::new();
    let mut buf = [0u8; 4096];
    loop {
        let n = stream.read(&mut buf).unwrap();
        text.push_str(&String::from_utf8_lossy(&buf[..n]));
        let Some((head, sent)) = text.split_once("\r\n\r\n") else { continue };
        let length = head.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length: ").and_then(|v| v.parse::<usize>().ok())).unwrap_or(0);
        if n == 0 || sent.len() >= length {
            break;
        }
    }
    write!(stream, "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
    text
}

fn serve_each(answers: &'static [(&'static str, &'static str)]) -> (String, std::thread::JoinHandle<Vec<String>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let seen = std::thread::spawn(move || answers.iter().map(|(status, body)| answer(&listener, status, body)).collect());
    (base, seen)
}

fn key() -> HubKey {
    HubKey("ab".repeat(32))
}

#[test]
fn play_counts_visible_games_once() {
    let mut hades = game(Platform::Steam, "1", "Hades", 100);
    hades.status = Some(Status::Done);
    hades.achievements = Some(Achievements { store: AchievementStore::Steam, unlocked: 49, total: 49, last_unlocked: None, unlock_times: Vec::new(), manual: Vec::new() });
    let mut hidden = game(Platform::Steam, "2", "Secret", 9000);
    hidden.hidden = true;
    let mut tool = game(Platform::Steam, "3", "Outil", 9000);
    tool.is_tool = true;
    let games = vec![hades, game(Platform::Epic, "4", "HADES ", 50), hidden, tool, game(Platform::Other, "5", "Build perso", 700), game(Platform::Steam, "6", "Jamais joué", 0)];
    let sent = play(&games, true);
    assert_eq!((sent.minutes, sent.games, sent.finished, sent.perfect), (850, 3, 1, 1));
    assert_eq!(sent.top, vec![TopGame { title: "Hades".into(), minutes: Some(150) }]);
    assert!(play(&games, false).top.is_empty());
    let quiet = hide_time(play(&games, true), false);
    assert_eq!((quiet.minutes, quiet.top[0].minutes), (0, None));
}

#[test]
fn only_a_plain_https_address_is_accepted() {
    assert_eq!(client::valid_base("https://ludex.example/", false).as_deref(), Some("https://ludex.example"));
    for bad in ["", "http://ludex.example", "https://ludex.example/api", "https://a:b@ludex.example", "https://ludex.example/?x=1", "file:///c:/x", "http://127.0.0.1:8099"] {
        assert_eq!(client::valid_base(bad, false), None, "{bad}");
    }
    assert_eq!(client::valid_base("http://127.0.0.1:8099", true).as_deref(), Some("http://127.0.0.1:8099"));
    assert_eq!(client::valid_base("http://192.168.1.5", true), None);
}

#[test]
fn key_file_round_trip() {
    let made = client::new_key().unwrap();
    assert!(client::valid_key(&made.0));
    assert_ne!(made, client::new_key().unwrap());
    assert_eq!(key_in(&key_text("Zoé", &made)), Some(made));
    assert_eq!(key_in("rien ici"), None);
    assert_eq!(format!("{:?}", key()), "HubKey(..)");
}

#[test]
fn a_key_change_survives_a_lost_answer() {
    const ME: &str = r#"{"id":"0b9f6a0e-1c2d-4e3f-8a9b-0c1d2e3f4a5b","name":"Zoé","relation":"self","moderator":false,"stats":null,"friendCode":"ABCD2345","role":"member","visibility":"friends","shareTime":true,"shareTop":true,"hidden":false,"notice":null,"suspension":null}"#;
    const LOST: (&str, &str) = ("530 Origin Down", "");
    const UNKNOWN: (&str, &str) = ("401 Unauthorized", r#"{"code":"PT401","message":"unknown_key"}"#);
    let next = HubKey("cd".repeat(32));
    let switch = |answers| {
        let (base, seen) = serve_each(answers);
        let result = switch_key(&Client::new(base), &key(), &next);
        (result, seen.join().unwrap())
    };
    let (result, asked) = switch(&[LOST, ("200 OK", ME)]);
    assert_eq!(result, Ok(()));
    assert!(asked[1].starts_with("POST /rpc/me ") && asked[1].contains(&next.0));
    assert_eq!(switch(&[UNKNOWN, ("200 OK", ME)]).0, Ok(()));
    assert_eq!(switch(&[LOST, UNKNOWN]).0, Err(Failure::Offline));
    assert_eq!(switch(&[("409 Conflict", r#"{"code":"PT409","message":"key_taken"}"#)]).0, Err(Failure::Refused("key_taken".into())));
}

#[test]
fn ids_are_checked_before_any_request() {
    assert!(client::valid_id(ID));
    assert!(!client::valid_id("0b9f6a0e-1c2d-4e3f-8a9b-0c1d2e3f4a5B"));
    assert!(!client::valid_id("../rpc/me"));
}

#[test]
fn profile_is_read_and_cleaned() {
    let (base, seen) = serve(
        "200 OK",
        r#"{"id":"0b9f6a0e-1c2d-4e3f-8a9b-0c1d2e3f4a5b","name":"Zoé\u202e","bio":"  Bonjour\n toi ","relation":"self","moderator":false,"stats":{"minutes":60,"games":2,"finished":null,"perfect":0,"top":[{"title":"Hades","minutes":60},{"title":"\u200b","minutes":1}],"syncedAt":null},"friendCode":"ABCD2345","role":"member","visibility":"friends","shareTime":true,"shareTop":true,"hidden":false,"notice":null,"suspension":null,"later":1}"#,
    );
    let me = Client::new(base).me(&key()).unwrap();
    assert_eq!((me.person.name.as_str(), me.person.bio.as_deref(), me.person.relation), ("Zoé", Some("Bonjour toi"), Relation::Me));
    assert_eq!((me.role, me.visibility, me.suspension), (Role::Member, Visibility::Friends, None));
    assert_eq!(me.person.stats.unwrap().top.len(), 1);
    let request = seen.join().unwrap();
    assert!(request.starts_with("POST /rpc/me HTTP/1.1\r\n"));
    assert!(request.contains(&"ab".repeat(32)));
}

#[test]
fn refusals_and_outages_are_told_apart() {
    let ask = |status, body| {
        let (base, seen) = serve(status, body);
        let failure = Client::new(base).me(&key()).unwrap_err();
        seen.join().unwrap();
        failure
    };
    assert_eq!(ask("409 Conflict", r#"{"code":"PT409","message":"name_taken"}"#), Failure::Refused("name_taken".into()));
    assert!(ask("401 Unauthorized", r#"{"code":"PT401","message":"unknown_key"}"#).gone());
    assert_eq!(ask("404 Not Found", r#"{"code":"PGRST202","message":"Could not find"}"#), Failure::Outdated);
    assert_eq!(ask("400 Bad Request", r#"{"code":"22P02","message":"<b>texte du serveur</b>"}"#), Failure::Refused(String::new()));
    assert_eq!(ask("530 Origin Down", "<html>cloudflare</html>"), Failure::Offline);
    assert_eq!(ask("302 Found", ""), Failure::Offline);
    assert_eq!(ask("200 OK", "<html>portail wifi</html>"), Failure::Offline);
    assert_eq!(Client::new("http://127.0.0.1:9".into()).me(&key()).unwrap_err(), Failure::Offline);
}

#[test]
fn without_an_address_nothing_is_available() {
    let dir = std::env::temp_dir().join(format!("ludex-hub-{}", std::process::id()));
    let state = State { client: None, vault: dir.join("comptes.bin"), cache: dir.join(CACHE), key: Mutex::default(), pending: Mutex::default(), snapshot: Mutex::default() };
    let view = state.view(None).unwrap();
    assert!(!view.available && !view.signed_in && view.snapshot.is_none());
    assert!(state.session().is_err());
}

#[test]
#[ignore = "serveur local : LUDEX_HUB_URL et LUDEX_HUB_INVITE (trois places)"]
fn full_exchange_with_a_local_server() {
    let base = client::valid_base(&std::env::var("LUDEX_HUB_URL").unwrap(), true).unwrap();
    let invite = std::env::var("LUDEX_HUB_INVITE").unwrap();
    let hub = Client::new(base);
    assert_eq!(hub.invite_needed(), Ok(true));
    let mark = &client::new_key().unwrap().0[..8];
    let profile = |who: &str| Profile { name: format!("{who}-{mark}"), bio: None, visibility: Visibility::Friends, share_time: true, share_top: true };
    let (ana, bob, eve) = (client::new_key().unwrap(), client::new_key().unwrap(), client::new_key().unwrap());
    assert_eq!(hub.sign_up(&ana, &profile("Ana"), &invite, false), Err(Failure::Refused("too_young".into())));
    let me = hub.sign_up(&ana, &profile("Ana"), &invite, true).unwrap();
    assert_eq!(hub.sign_up(&ana, &profile("Ana"), &invite, true).unwrap().person.id, me.person.id);
    let other = hub.sign_up(&bob, &profile("Bob"), &invite, true).unwrap();
    hub.sign_up(&eve, &profile("Eve"), &invite, true).unwrap();
    let sent = play(&[game(Platform::Steam, "1", "Hades", 120)], true);
    assert_eq!(hub.sync_play(&ana, &sent).unwrap().person.stats.unwrap().minutes, Some(120));
    let found = hub.find(&bob, &me.friend_code).unwrap().unwrap();
    assert_eq!((found.id.as_str(), found.relation, found.stats), (me.person.id.as_str(), Relation::None, None));
    assert_eq!(hub.find(&bob, "personne-ici"), Ok(None));
    hub.ask(&bob, &me.person.id).unwrap();
    hub.answer(&ana, &other.person.id, true).unwrap();
    let friends = hub.people(&bob).unwrap().people;
    assert_eq!((friends.len(), friends[0].relation), (1, Relation::Friend));
    assert_eq!(friends[0].stats.as_ref().unwrap().top[0], TopGame { title: "Hades".into(), minutes: Some(120) });
    let edited = hub.update_profile(&ana, &Profile { bio: Some("Bonjour".into()), share_time: false, ..profile("Ana") }).unwrap();
    assert_eq!((edited.person.bio.as_deref(), edited.person.stats.unwrap().minutes), (Some("Bonjour"), None));
    hub.report(&bob, &me.person.id, Reason::Spam, Some("essai")).unwrap();
    assert_eq!(hub.queue(&bob), Err(Failure::Refused("not_allowed".into())));
    let about = guides::subject(&game(Platform::Steam, "1145360", "Hades™ Deluxe Edition", 1), None).unwrap();
    let body = format!("Garde un appel de la mort pour le boss.\n\nEssai {mark}.");
    let text = GuideText { title: "Bien finir".into(), body: body.clone(), lang: "fr".into() };
    let guide = hub.write_guide(&ana, &about, &text).unwrap();
    assert_eq!((guide.body.as_str(), guide.mine, guide.useful), (body.as_str(), true, 0));
    assert_eq!(hub.write_guide(&bob, &about, &text), Err(Failure::Refused("guide_exists".into())));
    assert_eq!(hub.vote_guide(&bob, &guide.id, true).unwrap().useful, 1);
    let elsewhere = guides::subject(&game(Platform::Gog, "9", "Hades", 1), None).unwrap();
    assert!(hub.game_guides(None, &elsewhere).unwrap().iter().any(|g| g.id == guide.id && g.useful == 1 && !g.voted && !g.mine));
    hub.report_guide(&bob, &guide.id, GuideReason::Copied, None).unwrap();
    assert_eq!(hub.edit_guide(&ana, &guide.id, &GuideText { title: "Mieux finir".into(), ..text }).unwrap().title, "Mieux finir");
    assert_eq!(hub.my_guides(&ana).unwrap().len(), 1);
    hub.delete_guide(&ana, &guide.id).unwrap();
    assert!(hub.my_guides(&ana).unwrap().is_empty());
    let mut rated = game(Platform::Steam, "1145360", "Hades", 300);
    rated.status = Some(Status::Done);
    rated.review = serde_json::from_str::<crate::review::Review>(r#"{"scores":{"story":90,"sound":85},"text":"Un grand jeu","spoiler":"La fin"}"#).unwrap().clean();
    let note = reviews::text_of(&rated, Visibility::Friends, true).unwrap();
    assert_eq!((note.overall, note.minutes, note.finished), (88, Some(300), true));
    let mine = hub.save_review(&ana, &about, &note).unwrap();
    assert_eq!((mine.mine, mine.minutes, mine.spoiler.as_deref()), (true, None, Some("La fin")));
    assert!(hub.game_reviews(None, &elsewhere).unwrap().reviews.iter().all(|r| r.id != mine.id));
    let seen = hub.friend_reviews(&bob).unwrap();
    assert_eq!((seen.len(), seen[0].overall, seen[0].friend), (1, 88, true));
    let open = hub.save_review(&ana, &elsewhere, &client::ReviewText { audience: Visibility::Everyone, ..note }).unwrap();
    assert_eq!(open.id, mine.id);
    let all = hub.game_reviews(None, &elsewhere).unwrap();
    assert!(all.count >= 1 && all.average.is_some() && all.reviews.iter().any(|r| r.id == mine.id));
    assert_eq!(hub.vote_review(&bob, &mine.id, true).unwrap().useful, 1);
    hub.report_review(&bob, &mine.id, ReviewReason::Spoiler, None).unwrap();
    let theirs = hub.member_reviews(&bob, Some(&me.person.id)).unwrap();
    assert_eq!((theirs.reviews.len(), theirs.common, theirs.agreement), (1, 0, None));
    hub.delete_review(&ana, &mine.id).unwrap();
    assert!(hub.member_reviews(&ana, None).unwrap().reviews.is_empty());
    hub.block(&ana, &other.person.id, true).unwrap();
    assert_eq!(hub.find(&bob, &me.friend_code), Ok(None));
    assert_eq!(hub.people(&ana).unwrap().blocked.len(), 1);
    assert_eq!(hub.invite(&ana).unwrap().code.len(), 10);
    let next = client::new_key().unwrap();
    hub.change_key(&ana, &next).unwrap();
    assert!(hub.me(&ana).unwrap_err().gone());
    assert_eq!(hub.export(&next).unwrap()["profile"]["bio"], "Bonjour");
    for k in [&next, &bob, &eve] {
        hub.delete(k).unwrap();
        assert!(hub.me(k).unwrap_err().gone());
    }
}

#[test]
fn a_guide_finds_the_same_game_in_another_store() {
    let of = |platform, id: &str, title: &str| guides::subject(&game(platform, id, title, 0), None);
    let steam = of(Platform::Steam, "1145360", "Hades™ Deluxe Edition").unwrap();
    assert_eq!((steam.steam, steam.title_key.as_str(), steam.game.as_str()), (Some(1145360), "hades", "Hades™ Deluxe Edition"));
    let gog = of(Platform::Gog, "77", "HADES").unwrap();
    assert_eq!((gog.steam, gog.title_key.as_str()), (None, "hades"));
    assert_eq!(of(Platform::Other, "x", "™ !"), None);
}

#[test]
fn received_guides_are_cleaned() {
    let (base, seen) = serve(
        "200 OK",
        r#"[{"id":"11111111-1111-1111-1111-111111111111","author":"Ana","mine":false,"game":"Hades","achievement":"A","achievementName":"Fuite","title":" Bien   finir ","body":"Un\u0007  pas.\n\nDeux.","lang":"fr<","useful":3,"voted":false,"hidden":false,"removedReason":null,"updatedAt":5},
            {"id":"../x","author":"Ana","mine":false,"game":"Hades","title":"T","body":"b","lang":"fr","useful":0,"voted":false,"hidden":false,"updatedAt":5}]"#,
    );
    let list = Client::new(base).game_guides(None, &guides::subject(&game(Platform::Steam, "1", "Hades", 0), None).unwrap()).unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!((list[0].title.as_str(), list[0].body.as_str(), list[0].lang.as_str()), ("Bien finir", "Un pas.\n\nDeux.", "fr"));
    let request = seen.join().unwrap();
    assert!(request.starts_with("POST /rpc/game_guides ") && !request.contains("X-Ludex-Key"));
}

fn received(steam: Option<i32>, title_key: &str) -> PlayerReview {
    serde_json::from_value(serde_json::json!({
        "id": ID, "author": "Ana", "mine": false, "friend": true, "steam": steam, "titleKey": title_key, "game": "Hades", "audience": "everyone",
        "overall": 90, "bodySpoiler": false, "hidden": false, "lang": "fr", "finished": true, "useful": 0, "voted": false, "updatedAt": 5
    }))
    .unwrap()
}

#[test]
fn a_review_is_tied_to_my_own_copy_of_the_game() {
    let mut hidden = game(Platform::Steam, "7", "Secret", 0);
    hidden.hidden = true;
    let games = vec![game(Platform::Gog, "9", "Hades", 0), game(Platform::Steam, "1145360", "Hades", 0), game(Platform::Steam, "20", "Doom", 0), hidden];
    let mut found = vec![received(Some(1145360), "hades"), received(None, "hades"), received(Some(21), "doom"), received(None, "secret"), received(None, "autre")];
    reviews::place(&mut found, &games);
    let ids: Vec<Option<&str>> = found.iter().map(|r| r.game_id.as_deref()).collect();
    assert_eq!(ids, vec![Some(games[1].id.as_str()), Some(games[0].id.as_str()), None, None, None]);
}

#[test]
fn a_review_without_any_score_is_not_sent() {
    let mut g = game(Platform::Steam, "1", "Hades", 60);
    assert_eq!(reviews::text_of(&g, Visibility::Everyone, true), None);
    g.review = crate::review::Review { overall: Some(70), ..Default::default() }.clean();
    let sent = reviews::text_of(&g, Visibility::Everyone, false).unwrap();
    assert_eq!((sent.overall, sent.minutes, sent.finished, sent.body), (70, None, false, None));
}

#[test]
fn received_reviews_are_cleaned() {
    let (base, seen) = serve(
        "200 OK",
        r#"{"count":1,"average":250,"scores":{"story":80,"sound":101},"reviews":[{"id":"11111111-1111-1111-1111-111111111111","author":"Ana\u202e","mine":false,"friend":false,"steam":1,"titleKey":"hades","game":"Hades","audience":"everyone","overall":90,"scores":{"story":90},"body":" Un\u0007  pas ","spoiler":null,"bodySpoiler":true,"hidden":false,"removedReason":null,"lang":"fr<","minutes":null,"finished":false,"useful":2,"voted":false,"updatedAt":5,"later":1}]}"#,
    );
    let found = Client::new(base).game_reviews(None, &guides::subject(&game(Platform::Steam, "1", "Hades", 0), None).unwrap()).unwrap();
    assert_eq!((found.average, found.scores.len()), (None, 1));
    let r = &found.reviews[0];
    assert_eq!((r.author.as_str(), r.body.as_deref(), r.lang.as_str(), r.body_spoiler), ("Ana", Some("Un pas"), "fr", true));
    assert!(seen.join().unwrap().starts_with("POST /rpc/game_reviews "));
    let shown = serde_json::to_value(r).unwrap();
    assert!(shown.get("titleKey").is_none() && shown.get("steam").is_none());
}
