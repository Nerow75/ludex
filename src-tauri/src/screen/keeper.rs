use super::{Output, ScreenPrefs};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::path::{Path, PathBuf};

const FILE: &str = "ecran-en-cours.json";
const LOCK: &str = "ecran-en-cours.lock";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Display {
    pub id: String,
    pub hdr: Option<bool>,
    pub rate: u32,
    pub saved_rate: u32,
    pub rates: Vec<u32>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RateChange {
    Temporary(u32),
    Saved(u32),
    Reset,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Console,
    Multimedia,
}

pub const ROLES: [Role; 2] = [Role::Console, Role::Multimedia];

pub trait Device: Send + Sync {
    fn display(&self, id: Option<&str>) -> Option<Display>;
    fn set_hdr(&self, id: &str, on: bool) -> Result<(), String>;
    fn set_rate(&self, id: &str, change: RateChange) -> Result<(), String>;
    fn outputs(&self) -> Vec<Output>;
    fn output(&self, role: Role) -> Option<String>;
    fn set_output(&self, role: Role, id: &str) -> Result<(), String>;
    fn at_next_logon(&self, wanted: bool);
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Owner {
    pub game_id: String,
    pub launched: u64,
    pub roots: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Hdr {
    display: String,
    before: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Rate {
    display: String,
    before: u32,
    saved: u32,
    applied: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Sound {
    role: Role,
    before: String,
    applied: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Journal {
    owners: Vec<Owner>,
    hdr: Vec<Hdr>,
    rate: Vec<Rate>,
    sound: Vec<Sound>,
}

impl Journal {
    fn changed(&self) -> bool {
        !(self.hdr.is_empty() && self.rate.is_empty() && self.sound.is_empty())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Untouched,
    Restored,
    Partly,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Entered {
    pub fresh: bool,
    pub problems: Vec<String>,
}

pub struct Keeper {
    dir: PathBuf,
    device: Box<dyn Device>,
}

impl Keeper {
    pub fn new(dir: &Path, device: Box<dyn Device>) -> Self {
        Keeper { dir: dir.to_path_buf(), device }
    }

    pub fn device(&self) -> &dyn Device {
        self.device.as_ref()
    }

    fn file(&self) -> PathBuf {
        self.dir.join(FILE)
    }

    pub fn pending(&self) -> bool {
        self.file().exists()
    }

    fn hold(&self) -> Result<File, String> {
        let _ = fs::create_dir_all(&self.dir);
        let file = File::options().create(true).truncate(false).write(true).open(self.dir.join(LOCK)).map_err(|e| e.to_string())?;
        file.lock().map_err(|e| e.to_string())?;
        Ok(file)
    }

    fn load(&self) -> Journal {
        fs::read(self.file()).ok().and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or_default()
    }

    fn save(&self, journal: &Journal) -> Result<(), String> {
        let file = self.file();
        if !journal.changed() {
            return match fs::remove_file(&file) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
                _ => Ok(()),
            };
        }
        let write = || -> std::io::Result<()> {
            let tmp = file.with_extension("json.tmp");
            let mut out = File::create(&tmp)?;
            std::io::Write::write_all(&mut out, &serde_json::to_vec(journal)?)?;
            out.sync_all()?;
            fs::rename(&tmp, &file)
        };
        write().map_err(|e| e.to_string())
    }

    pub fn owners(&self) -> Vec<Owner> {
        if self.pending() { self.load().owners } else { Vec::new() }
    }

    pub fn enter(&self, owner: Owner, prefs: &ScreenPrefs) -> Result<Entered, String> {
        let _held = self.hold()?;
        let mut journal = self.load();
        if journal.owners.is_empty() && journal.changed() {
            self.restore(&mut journal);
        }
        let mut problems = Vec::new();
        let fresh = !journal.owners.iter().any(|o| o.game_id == owner.game_id);
        journal.owners.retain(|o| o.game_id != owner.game_id);
        journal.owners.push(owner);

        let display = if prefs.hdr.is_some() || prefs.rate.is_some() { self.device.display(None) } else { None };
        let mut hdr = None;
        let mut rate = None;
        if let Some(wanted) = prefs.hdr {
            match display.as_ref().and_then(|d| Some((d, d.hdr?))) {
                Some((d, now)) if now != wanted => {
                    if !journal.hdr.iter().any(|h| h.display == d.id) {
                        journal.hdr.push(Hdr { display: d.id.clone(), before: now });
                    }
                    hdr = Some((d.id.clone(), wanted));
                }
                None if wanted => problems.push(tr!("L'écran principal n'a pas de HDR.", "The main display has no HDR.")),
                _ => {}
            }
        }
        if let Some(wanted) = prefs.rate {
            match &display {
                Some(d) if d.rates.contains(&wanted) => {
                    if d.rate != wanted {
                        match journal.rate.iter_mut().find(|r| r.display == d.id) {
                            Some(r) => r.applied = wanted,
                            None => journal.rate.push(Rate { display: d.id.clone(), before: d.rate, saved: d.saved_rate, applied: wanted }),
                        }
                        rate = Some((d.id.clone(), wanted));
                    }
                }
                _ => problems.push(tr!("L'écran principal ne propose plus {wanted} Hz.", "The main display no longer offers {wanted} Hz.")),
            }
        }
        let mut sound = Vec::new();
        if let Some(wanted) = &prefs.output {
            if self.device.outputs().iter().any(|o| o.id == wanted.id) {
                for role in ROLES {
                    let Some(now) = self.device.output(role).filter(|now| *now != wanted.id) else { continue };
                    match journal.sound.iter_mut().find(|s| s.role == role) {
                        Some(s) => s.applied = wanted.id.clone(),
                        None => journal.sound.push(Sound { role, before: now, applied: wanted.id.clone() }),
                    }
                    sound.push(role);
                }
            } else {
                problems.push(tr!("La sortie audio {} n'est pas branchée.", "The audio output {} isn't connected.", wanted.name));
            }
        }

        self.save(&journal)?;
        if !(journal.hdr.is_empty() && journal.sound.is_empty()) {
            self.device.at_next_logon(true);
        }
        if let Some((id, on)) = hdr
            && let Err(e) = self.device.set_hdr(&id, on)
        {
            problems.push(tr!("HDR non modifié : {e}", "HDR not changed: {e}"));
        }
        if let Some((id, hz)) = rate
            && let Err(e) = self.device.set_rate(&id, RateChange::Temporary(hz))
        {
            problems.push(tr!("Fréquence de l'écran non modifiée : {e}", "Refresh rate not changed: {e}"));
        }
        if let Some(wanted) = &prefs.output {
            for role in sound {
                if let Err(e) = self.device.set_output(role, &wanted.id) {
                    problems.push(tr!("Sortie audio non modifiée : {e}", "Audio output not changed: {e}"));
                    break;
                }
            }
        }
        Ok(Entered { fresh, problems })
    }

    pub fn leave(&self, game_id: &str, launched: u64) -> Result<Outcome, String> {
        self.close(|o| o.game_id == game_id && o.launched == launched)
    }

    pub fn leave_all(&self) -> Result<Outcome, String> {
        self.close(|_| true)
    }

    pub fn settle(&self) -> Result<Outcome, String> {
        self.close(|_| false)
    }

    fn close(&self, gone: impl Fn(&Owner) -> bool) -> Result<Outcome, String> {
        if !self.pending() {
            return Ok(Outcome::Untouched);
        }
        let _held = self.hold()?;
        let mut journal = self.load();
        let before = journal.clone();
        journal.owners.retain(|o| !gone(o));
        if !journal.owners.is_empty() {
            if journal != before {
                self.save(&journal)?;
            }
            return Ok(Outcome::Untouched);
        }
        self.restore(&mut journal);
        self.save(&journal)?;
        if journal.changed() {
            return Ok(Outcome::Partly);
        }
        self.device.at_next_logon(false);
        Ok(if before.changed() { Outcome::Restored } else { Outcome::Untouched })
    }

    fn restore(&self, journal: &mut Journal) {
        journal.rate.retain(|r| !self.restore_rate(r));
        journal.hdr.retain(|h| !self.restore_hdr(h));
        journal.sound.retain(|s| !self.restore_sound(s));
    }

    fn restore_rate(&self, r: &Rate) -> bool {
        let Some(d) = self.device.display(Some(&r.display)) else { return false };
        let change = if d.saved_rate == r.saved {
            if d.rate == r.before {
                return true;
            }
            if d.saved_rate == r.before { RateChange::Reset } else { RateChange::Temporary(r.before) }
        } else if d.saved_rate == r.applied {
            RateChange::Saved(r.saved)
        } else {
            return true;
        };
        done(self.device.set_rate(&r.display, change))
    }

    fn restore_hdr(&self, h: &Hdr) -> bool {
        match self.device.display(Some(&h.display)).and_then(|d| d.hdr) {
            None => false,
            Some(now) => now == h.before || done(self.device.set_hdr(&h.display, h.before)),
        }
    }

    fn restore_sound(&self, s: &Sound) -> bool {
        if self.device.output(s.role).is_some_and(|now| now != s.applied) && self.device.outputs().iter().any(|o| o.id == s.applied) {
            return true;
        }
        self.device.outputs().iter().any(|o| o.id == s.before) && done(self.device.set_output(s.role, &s.before))
    }
}

fn done(result: Result<(), String>) -> bool {
    result.inspect_err(|e| log::warn!("Réglage d'écran non remis : {e}")).is_ok()
}
