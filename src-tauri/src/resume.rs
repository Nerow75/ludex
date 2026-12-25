use crate::history::LATEST;
use crate::library::manual::clean_text;
use crate::{AppState, collections, update_data};
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::BTreeMap;
use tauri::State;

pub const MAX_TEXT: usize = 300;
pub const MAX_ENTRIES: usize = 20;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Entry {
    pub at: u64,
    pub text: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Notebook {
    #[serde(deserialize_with = "known_entries")]
    pub entries: Vec<Entry>,
    #[serde(deserialize_with = "known_quiet", skip_serializing_if = "std::ops::Not::not")]
    pub quiet: bool,
}

fn known_entries<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<Entry>, D::Error> {
    let raw = serde_json::Value::deserialize(d)?;
    let list = raw.as_array().cloned().unwrap_or_default();
    Ok(list.into_iter().filter_map(|v| serde_json::from_value(v).ok()).collect())
}

fn known_quiet<'de, D: Deserializer<'de>>(d: D) -> Result<bool, D::Error> {
    Ok(serde_json::Value::deserialize(d)?.as_bool().unwrap_or(false))
}

fn valid_date(at: u64) -> bool {
    (1..=LATEST).contains(&at)
}

impl Notebook {
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty() && !self.quiet
    }

    pub fn clean(self) -> Self {
        let mut book = Notebook { entries: Vec::new(), quiet: self.quiet };
        for entry in self.entries {
            if valid_date(entry.at)
                && let Some(text) = clean_text(&entry.text, MAX_TEXT)
                && !book.has(entry.at)
            {
                book.entries.push(Entry { at: entry.at, text });
            }
        }
        book.arrange();
        book
    }

    pub fn merge(&mut self, other: Notebook) {
        self.quiet |= other.quiet;
        self.entries.extend(other.entries);
        *self = std::mem::take(self).clean();
    }

    pub fn write(&mut self, at: Option<u64>, now: u64, text: Option<String>) {
        let at = at.unwrap_or_else(|| (now..).find(|&t| !self.has(t)).unwrap_or(now));
        self.entries.retain(|e| e.at != at);
        if let Some(text) = text {
            self.entries.push(Entry { at, text });
        }
        self.arrange();
    }

    fn has(&self, at: u64) -> bool {
        self.entries.iter().any(|e| e.at == at)
    }

    fn arrange(&mut self) {
        self.entries.sort_by_key(|e| std::cmp::Reverse(e.at));
        self.entries.truncate(MAX_ENTRIES);
    }
}

pub fn read_map<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, Notebook>, D::Error> {
    let raw = serde_json::Value::deserialize(d)?;
    let books = raw.as_object().cloned().unwrap_or_default();
    Ok(books
        .into_iter()
        .filter_map(|(id, v)| Some((id, serde_json::from_value::<Notebook>(v).ok()?.clean())))
        .filter(|(_, book)| !book.is_empty())
        .collect())
}

fn change(state: &AppState, id: &str, edit: impl FnOnce(&mut Notebook)) -> Result<Notebook, String> {
    let mut saved = Notebook::default();
    update_data(state, id, |data, game| {
        let mut book = data.resume.get(&game.id).cloned().unwrap_or_default();
        edit(&mut book);
        saved = book.clone();
        data.set_resume(&game.id, book);
    })?;
    Ok(saved)
}

#[tauri::command]
pub fn write_resume(state: State<'_, AppState>, id: String, at: Option<u64>, text: String) -> Result<Notebook, String> {
    collections::check_input(&text)?;
    if at.is_some_and(|at| !valid_date(at)) {
        return Err(tr!("Date invalide.", "Invalid date."));
    }
    change(&state, &id, |book| book.write(at, crate::session::unix_now(), clean_text(&text, MAX_TEXT)))
}

#[tauri::command]
pub fn quiet_resume(state: State<'_, AppState>, id: String, value: bool) -> Result<Notebook, String> {
    change(&state, &id, |book| book.quiet = value)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(at: u64, text: &str) -> Entry {
        Entry { at, text: text.to_string() }
    }

    fn book(entries: &[(u64, &str)]) -> Notebook {
        Notebook { entries: entries.iter().map(|&(at, text)| entry(at, text)).collect(), quiet: false }
    }

    #[test]
    fn a_new_entry_goes_first_and_never_replaces_another() {
        let mut b = book(&[(100, "avant")]);
        b.write(None, 100, Some("même seconde".into()));
        b.write(None, 200, Some("après".into()));
        assert_eq!(b, book(&[(200, "après"), (101, "même seconde"), (100, "avant")]));
    }

    #[test]
    fn a_dated_entry_is_edited_removed_and_put_back() {
        let mut b = book(&[(300, "c"), (200, "b"), (100, "a")]);
        b.write(Some(200), 900, Some("corrigé".into()));
        assert_eq!(b.entries[1], entry(200, "corrigé"));
        b.write(Some(200), 900, None);
        assert_eq!(b, book(&[(300, "c"), (100, "a")]));
        b.write(Some(200), 900, Some("corrigé".into()));
        assert_eq!(b, book(&[(300, "c"), (200, "corrigé"), (100, "a")]));
    }

    #[test]
    fn only_the_latest_entries_are_kept() {
        let mut b = Notebook::default();
        for i in 1..=MAX_ENTRIES as u64 + 5 {
            b.write(None, i, Some(format!("note {i}")));
        }
        assert_eq!(b.entries.len(), MAX_ENTRIES);
        assert_eq!((b.entries[0].at, b.entries[MAX_ENTRIES - 1].at), (25, 6));
    }

    #[test]
    fn unreadable_parts_are_dropped_alone() {
        #[derive(Deserialize)]
        struct File {
            #[serde(deserialize_with = "read_map")]
            resume: BTreeMap<String, Notebook>,
        }
        let read = |text: &str| serde_json::from_str::<File>(text).unwrap().resume;
        let all = read(
            r#"{"resume":{
                "a":{"entries":[{"at":5,"text":" au \n pont "},{"at":"hier","text":"x"},12,{"at":0,"text":"sans date"},{"at":7,"text":"  "},{"at":9999999999,"text":"loin"},{"at":5,"text":"doublon"},{"at":8,"text":"plus loin"}],"quiet":"oui"},
                "b":{"quiet":true},
                "c":{"entries":"?"},
                "d":4
            }}"#,
        );
        assert_eq!(all.len(), 2);
        assert_eq!(all["a"], book(&[(8, "plus loin"), (5, "au pont")]));
        assert!(all["b"].quiet && all["b"].entries.is_empty());
        assert!(read(r#"{"resume":[1]}"#).is_empty());
    }

    #[test]
    fn a_merge_keeps_this_pc_for_the_same_date() {
        let mut mine = book(&[(20, "ici"), (10, "vieux")]);
        mine.merge(Notebook { quiet: true, ..book(&[(30, "neuf"), (20, "ailleurs")]) });
        assert_eq!(mine, Notebook { quiet: true, ..book(&[(30, "neuf"), (20, "ici"), (10, "vieux")]) });
    }
}
