use crate::gog_online::vault::HubKey;
use crate::library::manual::clean_text;
use crate::net;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::io::Read;
use std::time::Duration;

const TIMEOUT: Duration = Duration::from_secs(8);
const MAX_BODY: u64 = 2 * 1024 * 1024;
const KEY_HEADER: &str = "X-Ludex-Key";
const SERVICE: &str = "ludex-hub";
pub const PROTOCOL: u32 = 1;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Failure {
    Offline,
    Outdated,
    Refused(String),
}

impl Failure {
    pub fn gone(&self) -> bool {
        matches!(self, Failure::Refused(code) if code == "unknown_key")
    }

    pub fn message(&self) -> String {
        let code = match self {
            Failure::Offline => return tr!("L'espace en ligne ne répond pas. Le reste de Ludex marche normalement.", "The online space isn't responding. The rest of Ludex works normally."),
            Failure::Outdated => return tr!("Mets Ludex à jour pour utiliser l'espace en ligne.", "Update Ludex to use the online space."),
            Failure::Refused(code) => code.as_str(),
        };
        match code {
            "name_invalid" => tr!("Pseudo de 3 à 20 signes : lettres, chiffres, espace, point, tiret.", "Nickname of 3 to 20 characters: letters, digits, space, dot, hyphen."),
            "name_refused" => tr!("Ce pseudo n'est pas accepté.", "This nickname isn't accepted."),
            "name_taken" => tr!("Ce pseudo est déjà pris.", "This nickname is already taken."),
            "bio_too_long" => tr!("Présentation trop longue : 160 signes au plus.", "Introduction too long: 160 characters at most."),
            "bio_link" => tr!("Pas de lien dans la présentation.", "No links in the introduction."),
            "invite_invalid" => tr!("Cette invitation n'existe pas, a expiré ou a déjà servi.", "This invitation doesn't exist, has expired or was already used."),
            "signup_closed" => tr!("Les inscriptions sont fermées pour le moment.", "Sign-ups are closed for now."),
            "too_young" => tr!("Il faut avoir 15 ans ou plus.", "You must be 15 or older."),
            "unknown_key" | "signed_out" => tr!("Ce profil n'existe plus sur le serveur.", "This profile no longer exists on the server."),
            "suspended" => tr!("Ton profil est suspendu.", "Your profile is suspended."),
            "not_found" => tr!("Ce joueur est introuvable.", "This player can't be found."),
            "yourself" => tr!("C'est ton propre profil.", "This is your own profile."),
            "not_allowed" => tr!("Action réservée aux modérateurs.", "Moderators only."),
            "reason_needed" => tr!("Écris une raison : elle sera montrée au joueur.", "Write a reason: it will be shown to the player."),
            "too_many" => tr!("Trop de demandes aujourd'hui. Réessaie demain.", "Too many requests today. Try again tomorrow."),
            "too_many_invites" => tr!("Tu as déjà toutes tes invitations en cours.", "All your invitations are already in use."),
            "too_many_friends" => tr!("Liste d'amis pleine.", "Friends list full."),
            _ => tr!("Demande refusée par le serveur.", "Request refused by the server."),
        }
    }
}

impl From<Failure> for String {
    fn from(f: Failure) -> String {
        f.message()
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopGame {
    pub title: String,
    #[serde(default)]
    pub minutes: Option<u64>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    #[serde(default)]
    pub minutes: Option<u64>,
    #[serde(default)]
    pub games: Option<u32>,
    #[serde(default)]
    pub finished: Option<u32>,
    #[serde(default)]
    pub perfect: Option<u32>,
    #[serde(default)]
    pub top: Vec<TopGame>,
    #[serde(default)]
    pub synced_at: Option<u64>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Relation {
    #[serde(rename = "self")]
    Me,
    Friend,
    Asked,
    Asking,
    None,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub bio: Option<String>,
    pub relation: Relation,
    #[serde(default)]
    pub moderator: bool,
    #[serde(default)]
    pub stats: Option<Stats>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Visibility {
    Friends,
    Everyone,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Role {
    Member,
    Moderator,
    Admin,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Suspension {
    #[serde(default)]
    pub until: Option<u64>,
    #[serde(default)]
    pub reason: Option<String>,
    #[serde(default)]
    pub appealed: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Me {
    #[serde(flatten)]
    pub person: Person,
    pub friend_code: String,
    pub role: Role,
    pub visibility: Visibility,
    pub share_time: bool,
    pub share_top: bool,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default)]
    pub notice: Option<String>,
    #[serde(default)]
    pub suspension: Option<Suspension>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Blocked {
    pub id: String,
    pub name: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct People {
    pub people: Vec<Person>,
    pub blocked: Vec<Blocked>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Invite {
    pub code: String,
    pub expires_at: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Reason {
    Insult,
    Hate,
    Sexual,
    Spam,
    Impersonation,
    #[serde(other)]
    Other,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Report {
    pub reason: String,
    #[serde(default)]
    pub detail: Option<String>,
    pub at: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Reported {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub bio: Option<String>,
    #[serde(default)]
    pub top: Vec<TopGame>,
    pub role: Role,
    pub hidden: bool,
    pub suspended: bool,
    pub earlier: u32,
    pub reports: Vec<Report>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Decision {
    #[serde(default)]
    pub moderator: Option<String>,
    #[serde(default)]
    pub target: Option<String>,
    pub target_id: String,
    pub action: String,
    #[serde(default)]
    pub reason: Option<String>,
    pub at: u64,
    pub suspended: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Queue {
    pub reported: Vec<Reported>,
    pub log: Vec<Decision>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Action {
    Keep,
    Clear,
    Rename,
    Suspend,
    Ban,
    Lift,
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub name: String,
    pub bio: Option<String>,
    pub visibility: Visibility,
    pub share_time: bool,
    pub share_top: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Play {
    pub minutes: u64,
    pub games: u32,
    pub finished: u32,
    pub perfect: u32,
    pub top: Vec<TopGame>,
}

fn short(text: &mut Option<String>, max: usize) {
    *text = text.take().and_then(|t| clean_text(&t, max));
}

fn tidy_top(top: &mut Vec<TopGame>) {
    top.truncate(5);
    top.retain_mut(|g| match clean_text(&g.title, 120) {
        Some(title) => {
            g.title = title;
            true
        }
        None => false,
    });
}

fn tidy_person(mut p: Person) -> Option<Person> {
    if !valid_id(&p.id) {
        return None;
    }
    p.name = clean_text(&p.name, 20)?;
    short(&mut p.bio, 160);
    if let Some(stats) = &mut p.stats {
        tidy_top(&mut stats.top);
    }
    Some(p)
}

pub fn valid_id(id: &str) -> bool {
    id.len() == 36 && id.bytes().enumerate().all(|(i, b)| if matches!(i, 8 | 13 | 18 | 23) { b == b'-' } else { b.is_ascii_digit() || (b'a'..=b'f').contains(&b) })
}

pub fn valid_key(key: &str) -> bool {
    key.len() == 64 && key.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

pub fn new_key() -> Result<HubKey, String> {
    use ring::rand::{SecureRandom, SystemRandom};
    let mut bytes = [0u8; 32];
    SystemRandom::new().fill(&mut bytes).map_err(|_| tr!("Clé impossible à créer.", "Couldn't create the key."))?;
    Ok(HubKey(bytes.iter().map(|b| format!("{b:02x}")).collect()))
}

pub fn valid_base(raw: &str, local: bool) -> Option<String> {
    let url = url::Url::parse(raw.trim()).ok()?;
    let loopback = url.host_str() == Some("127.0.0.1");
    let ok = (url.scheme() == "https" || (local && loopback && url.scheme() == "http"))
        && url.host_str().is_some()
        && url.username().is_empty()
        && url.password().is_none()
        && url.path() == "/"
        && url.query().is_none()
        && url.fragment().is_none();
    ok.then(|| url.as_str().trim_end_matches('/').to_string())
}

pub struct Client {
    base: String,
    agent: ureq::Agent,
}

impl Client {
    pub fn new(base: String) -> Self {
        Client { base, agent: net::agent(TIMEOUT) }
    }

    pub fn base(&self) -> &str {
        &self.base
    }

    fn send(&self, key: Option<&HubKey>, name: &str, body: &Value) -> Result<Value, Failure> {
        let mut request = self.agent.post(&format!("{}/rpc/{name}", self.base)).set("Content-Type", "application/json");
        if let Some(key) = key {
            request = request.set(KEY_HEADER, &key.0);
        }
        let response = match request.send_string(&body.to_string()) {
            Ok(r) if (200..300).contains(&r.status()) => r,
            Ok(_) => return Err(Failure::Offline),
            Err(ureq::Error::Status(status, r)) => return Err(refusal(status, r)),
            Err(ureq::Error::Transport(_)) => return Err(Failure::Offline),
        };
        if response.status() == 204 {
            return Ok(Value::Null);
        }
        let mut text = String::new();
        response.into_reader().take(MAX_BODY).read_to_string(&mut text).map_err(|_| Failure::Offline)?;
        if text.trim().is_empty() {
            return Ok(Value::Null);
        }
        serde_json::from_str(&text).map_err(|_| Failure::Offline)
    }

    fn call<T: DeserializeOwned>(&self, key: &HubKey, name: &str, body: Value) -> Result<T, Failure> {
        serde_json::from_value(self.send(Some(key), name, &body)?).map_err(|_| Failure::Outdated)
    }

    fn run(&self, key: &HubKey, name: &str, body: Value) -> Result<(), Failure> {
        self.send(Some(key), name, &body).map(|_| ())
    }

    fn own(&self, key: &HubKey, name: &str, body: Value) -> Result<Me, Failure> {
        let mut me: Me = self.call(key, name, body)?;
        me.person = tidy_person(me.person).ok_or(Failure::Outdated)?;
        me.friend_code = clean_text(&me.friend_code, 16).ok_or(Failure::Outdated)?;
        short(&mut me.notice, 300);
        if let Some(s) = &mut me.suspension {
            short(&mut s.reason, 300);
        }
        Ok(me)
    }

    fn person(&self, key: &HubKey, name: &str, body: Value) -> Result<Option<Person>, Failure> {
        Ok(self.call::<Option<Person>>(key, name, body)?.and_then(tidy_person))
    }

    pub fn invite_needed(&self) -> Result<bool, Failure> {
        let about = self.send(None, "about", &json!({}))?;
        if about["service"] != SERVICE {
            return Err(Failure::Offline);
        }
        if about["version"].as_u64() != Some(PROTOCOL.into()) {
            return Err(Failure::Outdated);
        }
        match about["signup"].as_str() {
            Some("open") => Ok(false),
            Some("invite") => Ok(true),
            _ => Err(Failure::Refused("signup_closed".into())),
        }
    }

    pub fn sign_up(&self, key: &HubKey, p: &Profile, invite: &str, old_enough: bool) -> Result<Me, Failure> {
        self.own(key, "sign_up", json!({ "name": p.name, "invite": invite, "adult_enough": old_enough, "visibility": p.visibility, "share_time": p.share_time, "share_top": p.share_top }))
    }

    pub fn me(&self, key: &HubKey) -> Result<Me, Failure> {
        self.own(key, "me", json!({}))
    }

    pub fn update_profile(&self, key: &HubKey, p: &Profile) -> Result<Me, Failure> {
        self.own(key, "update_profile", json!({ "name": p.name, "bio": p.bio, "visibility": p.visibility, "share_time": p.share_time, "share_top": p.share_top }))
    }

    pub fn sync_play(&self, key: &HubKey, play: &Play) -> Result<Me, Failure> {
        self.own(key, "sync_play", json!(play))
    }

    pub fn find(&self, key: &HubKey, query: &str) -> Result<Option<Person>, Failure> {
        self.person(key, "find_member", json!({ "query": query }))
    }

    pub fn people(&self, key: &HubKey) -> Result<People, Failure> {
        let raw: People = self.call(key, "friends", json!({}))?;
        Ok(People {
            people: raw.people.into_iter().filter_map(tidy_person).collect(),
            blocked: raw.blocked.into_iter().filter_map(|b| Some(Blocked { name: clean_text(&b.name, 20)?, id: valid_id(&b.id).then_some(b.id)? })).collect(),
        })
    }

    pub fn ask(&self, key: &HubKey, id: &str) -> Result<(), Failure> {
        self.run(key, "ask_friend", json!({ "member": id }))
    }

    pub fn answer(&self, key: &HubKey, id: &str, accept: bool) -> Result<(), Failure> {
        self.run(key, "answer_friend", json!({ "member": id, "accept": accept }))
    }

    pub fn remove(&self, key: &HubKey, id: &str) -> Result<(), Failure> {
        self.run(key, "remove_friend", json!({ "member": id }))
    }

    pub fn block(&self, key: &HubKey, id: &str, blocked: bool) -> Result<(), Failure> {
        self.run(key, "set_block", json!({ "member": id, "blocked": blocked }))
    }

    pub fn report(&self, key: &HubKey, id: &str, reason: Reason, detail: Option<&str>) -> Result<(), Failure> {
        self.run(key, "report", json!({ "member": id, "reason": reason, "detail": detail }))
    }

    pub fn appeal(&self, key: &HubKey, detail: &str) -> Result<Me, Failure> {
        self.own(key, "appeal", json!({ "detail": detail }))
    }

    pub fn invite(&self, key: &HubKey) -> Result<Invite, Failure> {
        self.call(key, "create_invite", json!({}))
    }

    pub fn change_key(&self, key: &HubKey, next: &HubKey) -> Result<(), Failure> {
        self.run(key, "change_key", json!({ "new_key": next.0 }))
    }

    pub fn export(&self, key: &HubKey) -> Result<Value, Failure> {
        self.send(Some(key), "export_account", &json!({}))
    }

    pub fn delete(&self, key: &HubKey) -> Result<(), Failure> {
        self.run(key, "delete_account", json!({}))
    }

    pub fn queue(&self, key: &HubKey) -> Result<Queue, Failure> {
        let mut queue: Queue = self.call(key, "mod_queue", json!({}))?;
        queue.reported.retain_mut(|r| {
            short(&mut r.bio, 160);
            tidy_top(&mut r.top);
            for report in &mut r.reports {
                short(&mut report.detail, 300);
            }
            r.name = clean_text(&r.name, 20).unwrap_or_default();
            valid_id(&r.id) && !r.name.is_empty()
        });
        for d in &mut queue.log {
            short(&mut d.moderator, 20);
            short(&mut d.target, 20);
            short(&mut d.reason, 300);
        }
        Ok(queue)
    }

    pub fn moderate(&self, key: &HubKey, id: &str, action: Action, reason: Option<&str>, days: Option<u32>) -> Result<(), Failure> {
        self.run(key, "mod_act", json!({ "member": id, "action": action, "reason": reason, "days": days }))
    }

    pub fn set_moderator(&self, key: &HubKey, id: &str, moderator: bool) -> Result<(), Failure> {
        self.run(key, "mod_set_moderator", json!({ "member": id, "moderator": moderator }))
    }
}

fn refusal(status: u16, response: ureq::Response) -> Failure {
    let mut text = String::new();
    let read = response.into_reader().take(16 * 1024).read_to_string(&mut text);
    let body: Option<Value> = read.ok().and_then(|_| serde_json::from_str(&text).ok());
    let code = body.as_ref().and_then(|b| b["code"].as_str()).unwrap_or_default();
    let message = body.as_ref().and_then(|b| b["message"].as_str()).unwrap_or_default();
    if code == "PGRST202" {
        return Failure::Outdated;
    }
    if status < 500 && code == format!("PT{status}") && message.len() <= 40 && message.bytes().all(|b| b.is_ascii_lowercase() || b == b'_') {
        return Failure::Refused(message.into());
    }
    if status < 500 && !code.is_empty() { Failure::Refused(String::new()) } else { Failure::Offline }
}
