use super::keeper::{Display, RateChange, ROLES};
use super::*;
use std::collections::HashMap;
use std::path::PathBuf;

#[derive(Clone, Debug, PartialEq)]
struct Pc {
    displays: Vec<Display>,
    plugged: Vec<String>,
    sound: HashMap<&'static str, String>,
    logon: bool,
    frozen: bool,
}

#[derive(Clone)]
struct Fake(Arc<Mutex<Pc>>);

fn key(role: Role) -> &'static str {
    if role == Role::Console { "console" } else { "multimedia" }
}

impl Fake {
    fn pc(&self) -> std::sync::MutexGuard<'_, Pc> {
        self.0.lock().unwrap()
    }

    fn edit(&self, id: &str, change: impl FnOnce(&mut Display)) -> Result<(), String> {
        let mut pc = self.pc();
        if pc.frozen {
            return Err("figé".into());
        }
        change(pc.displays.iter_mut().find(|d| d.id == id).ok_or("absent")?);
        Ok(())
    }
}

impl Device for Fake {
    fn display(&self, id: Option<&str>) -> Option<Display> {
        self.pc().displays.iter().find(|d| id.is_none_or(|id| d.id == id)).cloned()
    }
    fn set_hdr(&self, id: &str, on: bool) -> Result<(), String> {
        self.edit(id, |d| d.hdr = Some(on))
    }
    fn set_rate(&self, id: &str, change: RateChange) -> Result<(), String> {
        self.edit(id, |d| match change {
            RateChange::Temporary(hz) => d.rate = hz,
            RateChange::Saved(hz) => (d.rate, d.saved_rate) = (hz, hz),
            RateChange::Reset => d.rate = d.saved_rate,
        })
    }
    fn outputs(&self) -> Vec<Output> {
        self.pc().plugged.iter().map(|id| Output { id: id.clone(), name: id.clone() }).collect()
    }
    fn output(&self, role: Role) -> Option<String> {
        self.pc().sound.get(key(role)).cloned()
    }
    fn set_output(&self, role: Role, id: &str) -> Result<(), String> {
        self.pc().sound.insert(key(role), id.to_string());
        Ok(())
    }
    fn at_next_logon(&self, wanted: bool) {
        self.pc().logon = wanted;
    }
}

struct Bench {
    dir: PathBuf,
    fake: Fake,
    before: Pc,
}

impl Bench {
    fn new(name: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("ludex-ecran-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let screen = |id: &str| Display { id: id.into(), hdr: Some(false), rate: 60, saved_rate: 60, rates: vec![60, 120, 144] };
        let before = Pc {
            displays: vec![screen("tv"), screen("bureau")],
            plugged: vec!["enceintes".into(), "casque".into(), "tele".into()],
            sound: HashMap::from([("console", "enceintes".into()), ("multimedia", "casque".into())]),
            logon: false,
            frozen: false,
        };
        Bench { dir, fake: Fake(Arc::new(Mutex::new(before.clone()))), before }
    }

    fn keeper(&self) -> Keeper {
        Keeper::new(&self.dir, Box::new(self.fake.clone()))
    }

    fn enter(&self, id: &str, launched: u64, prefs: &ScreenPrefs) -> Entered {
        self.keeper().enter(Owner { game_id: id.into(), launched, roots: Vec::new() }, prefs).unwrap()
    }

    fn back_to_before(&self) {
        assert_eq!(*self.fake.pc(), self.before);
        assert!(!self.keeper().pending());
    }
}

impl Drop for Bench {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn prefs(hdr: Option<bool>, rate: Option<u32>, output: Option<&str>) -> ScreenPrefs {
    ScreenPrefs { hdr, rate, output: output.map(|id| Output { id: id.into(), name: id.into() }) }
}

fn all() -> ScreenPrefs {
    prefs(Some(true), Some(144), Some("tele"))
}

#[test]
fn everything_changes_then_comes_back() {
    let b = Bench::new("aller-retour");
    assert_eq!(b.enter("a", 1, &all()), Entered { fresh: true, problems: Vec::new() });
    {
        let pc = b.fake.pc();
        assert_eq!((pc.displays[0].hdr, pc.displays[0].rate, pc.displays[0].saved_rate), (Some(true), 144, 60));
        assert_eq!(pc.displays[1], b.before.displays[1]);
        assert!(pc.sound.values().all(|id| id == "tele"));
        assert!(pc.logon);
    }
    assert_eq!(b.keeper().leave("a", 1), Ok(Outcome::Restored));
    b.back_to_before();
    assert_eq!(b.keeper().leave("a", 1), Ok(Outcome::Untouched));
}

#[test]
fn what_already_matches_is_left_alone() {
    let b = Bench::new("deja-bon");
    b.enter("a", 1, &prefs(Some(false), Some(60), None));
    b.back_to_before();
}

#[test]
fn a_second_game_never_becomes_the_state_to_restore() {
    let b = Bench::new("deux-jeux");
    b.enter("a", 1, &all());
    b.enter("b", 2, &prefs(Some(false), Some(120), Some("casque")));
    assert_eq!(b.keeper().leave("a", 1), Ok(Outcome::Untouched));
    assert_eq!(b.fake.pc().displays[0].rate, 120);
    assert_eq!(b.keeper().leave("b", 2), Ok(Outcome::Restored));
    b.back_to_before();
}

#[test]
fn a_late_end_does_not_close_a_new_launch_of_the_same_game() {
    let b = Bench::new("relance");
    b.enter("a", 1, &all());
    assert!(!b.enter("a", 2, &all()).fresh);
    assert_eq!(b.keeper().leave("a", 1), Ok(Outcome::Untouched));
    assert_eq!(b.fake.pc().displays[0].rate, 144);
    assert_eq!(b.keeper().leave("a", 2), Ok(Outcome::Restored));
    b.back_to_before();
}

#[test]
fn a_restart_of_the_pc_only_leaves_hdr_and_sound_to_restore() {
    let b = Bench::new("redemarrage");
    b.enter("a", 1, &all());
    b.fake.pc().displays[0].rate = 60;
    b.fake.pc().logon = false;
    guard::recover(&b.keeper());
    b.back_to_before();
}

#[test]
fn a_choice_made_during_the_game_is_kept() {
    let b = Bench::new("choix");
    b.enter("a", 1, &all());
    {
        let mut pc = b.fake.pc();
        pc.sound.insert("console", "casque".into());
        (pc.displays[0].rate, pc.displays[0].saved_rate) = (120, 120);
    }
    assert_eq!(b.keeper().leave("a", 1), Ok(Outcome::Restored));
    let pc = b.fake.pc();
    assert_eq!((pc.displays[0].rate, pc.displays[0].hdr), (120, Some(false)));
    assert_eq!((pc.sound["console"].as_str(), pc.sound["multimedia"].as_str()), ("casque", "casque"));
}

#[test]
fn a_rate_that_windows_saved_by_itself_is_undone() {
    let b = Bench::new("enregistree");
    b.enter("a", 1, &prefs(None, Some(144), None));
    b.fake.pc().displays[0].saved_rate = 144;
    assert_eq!(b.keeper().leave("a", 1), Ok(Outcome::Restored));
    b.back_to_before();
}

#[test]
fn a_display_or_output_gone_is_restored_when_it_returns() {
    let b = Bench::new("debranche");
    b.enter("a", 1, &all());
    let tv = b.fake.pc().displays.remove(0);
    b.fake.pc().plugged.retain(|id| id != "enceintes");
    assert_eq!(b.keeper().leave("a", 1), Ok(Outcome::Partly));
    assert!(b.keeper().pending());
    assert_eq!(b.fake.pc().sound["multimedia"], "casque");

    b.fake.pc().displays.insert(0, tv);
    b.fake.pc().plugged.insert(0, "enceintes".into());
    assert_eq!(b.keeper().settle(), Ok(Outcome::Restored));
    b.back_to_before();
}

#[test]
fn a_refused_change_is_reported_and_leaves_nothing_behind() {
    let b = Bench::new("refus");
    b.fake.pc().frozen = true;
    assert_eq!(b.enter("a", 1, &prefs(Some(true), Some(144), None)).problems.len(), 2);
    assert_eq!(b.keeper().leave("a", 1), Ok(Outcome::Restored));
    b.fake.pc().frozen = false;
    b.back_to_before();
}

#[test]
fn what_this_pc_cannot_do_is_said_and_skipped() {
    let b = Bench::new("impossible");
    b.fake.pc().displays[0].hdr = None;
    let entered = b.enter("a", 1, &prefs(Some(true), Some(240), Some("autre")));
    assert_eq!(entered.problems.len(), 3);
    assert!(!b.keeper().pending());
    assert!(b.enter("a", 1, &prefs(Some(false), None, None)).problems.is_empty());
}

#[test]
fn an_unreadable_journal_changes_nothing() {
    let b = Bench::new("abime");
    b.enter("a", 1, &all());
    let file = std::fs::read_dir(&b.dir).unwrap().flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|e| e == "json")).unwrap();
    std::fs::write(&file, b"{\"owners\":[").unwrap();
    assert_eq!(b.keeper().settle(), Ok(Outcome::Untouched));
    assert!(!b.keeper().pending());
    assert_eq!(ROLES.map(|r| b.fake.output(r).unwrap()), ["tele", "tele"]);
}

#[test]
fn rates_are_sorted_without_the_near_twins() {
    let found = [60, 59, 60, 144, 143, 120, 119, 24, 23, 12, 0];
    assert_eq!(playable_rates(found.into_iter(), 60), [24, 60, 120, 144]);
    assert_eq!(playable_rates(found.into_iter(), 59), [24, 59, 60, 120, 144]);
}

#[test]
fn unknown_values_in_the_file_do_not_lose_the_rest() {
    let raw = serde_json::json!({
        "a": { "hdr": "oui", "rate": 144 },
        "b": { "rate": 999_999, "output": { "id": "x y", "name": "Casque" } },
        "c": { "output": { "id": "{0.0.0.00000000}.{ab}", "name": "Casque\u{0007} (USB)" } },
        "d": 3
    });
    let map = read_map(raw).unwrap();
    assert_eq!(map.keys().collect::<Vec<_>>(), ["a", "c"]);
    assert_eq!(map["a"], prefs(None, Some(144), None));
    assert_eq!(map["c"].output.as_ref().unwrap().name, "Casque (USB)");
}

#[test]
fn only_listed_choices_are_accepted() {
    let from = ScreenChoices {
        prefs: prefs(None, Some(165), Some("ancien")),
        refusal: None,
        hdr: None,
        rate: 60,
        rates: vec![60, 144],
        output: None,
        outputs: vec![Output { id: "casque".into(), name: "Casque".into() }],
        changed: false,
    };
    assert_eq!(picked(None, Some(144), Some("casque"), &from).unwrap().output.unwrap().name, "Casque");
    assert_eq!(picked(None, Some(165), Some("ancien"), &from).unwrap(), from.prefs);
    assert!(picked(Some(true), None, None, &from).is_err());
    assert!(picked(None, Some(75), None, &from).is_err());
    assert!(picked(None, None, Some(r"C:\x"), &from).is_err());
    assert!(picked(None, Some(144), None, &ScreenChoices { refusal: Some("non".into()), ..from }).is_err());
}
