use crate::library::manual::clean_text;
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Criterion {
    Story,
    Gameplay,
    Visuals,
    Sound,
    Atmosphere,
    Content,
}

pub const MAX_SCORE: u8 = 100;
pub const SCORE_STEP: u8 = 5;
pub const MAX_TEXT: usize = 280;
pub const MAX_SPOILER: usize = 1000;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Review {
    #[serde(deserialize_with = "known_scores")]
    pub scores: BTreeMap<Criterion, u8>,
    #[serde(deserialize_with = "known", skip_serializing_if = "Option::is_none")]
    pub overall: Option<u8>,
    #[serde(deserialize_with = "known", skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(deserialize_with = "known", skip_serializing_if = "Option::is_none")]
    pub spoiler: Option<String>,
    #[serde(deserialize_with = "known")]
    pub updated: u64,
}

fn clean_score(score: u8) -> Option<u8> {
    (score <= MAX_SCORE).then(|| (score + SCORE_STEP / 2) / SCORE_STEP * SCORE_STEP)
}

impl Review {
    pub fn clean(self) -> Option<Self> {
        let scores: BTreeMap<Criterion, u8> = self.scores.into_iter().filter_map(|(c, s)| Some((c, clean_score(s)?))).collect();
        let overall = self.overall.and_then(clean_score);
        if scores.is_empty() && overall.is_none() {
            return None;
        }
        Some(Review { scores, overall, text: self.text.and_then(|t| clean_text(&t, MAX_TEXT)), spoiler: self.spoiler.and_then(|t| clean_text(&t, MAX_SPOILER)), updated: self.updated })
    }

    pub fn global(&self) -> Option<u8> {
        let given = self.scores.len() as u32;
        self.overall.or_else(|| (given > 0).then(|| ((self.scores.values().map(|s| u32::from(*s)).sum::<u32>() * 2 + given) / (given * 2)) as u8))
    }
}

fn known<'de, D: Deserializer<'de>, T: Default + serde::de::DeserializeOwned>(d: D) -> Result<T, D::Error> {
    let raw = serde_json::Value::deserialize(d)?;
    Ok(serde_json::from_value(raw).unwrap_or_default())
}

fn known_scores<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<Criterion, u8>, D::Error> {
    let raw: BTreeMap<String, serde_json::Value> = known(d)?;
    Ok(raw
        .into_iter()
        .filter_map(|(c, s)| Some((serde_json::from_value(serde_json::Value::String(c)).ok()?, serde_json::from_value(s).ok()?)))
        .collect())
}

pub fn read_map<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, Review>, D::Error> {
    let raw: BTreeMap<String, serde_json::Value> = known(d)?;
    Ok(raw.into_iter().filter_map(|(id, v)| Some((id, serde_json::from_value::<Review>(v).ok()?.clean()?))).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(text: &str) -> Option<Review> {
        serde_json::from_str::<Review>(text).unwrap().clean()
    }

    #[test]
    fn rounds_to_half_points_and_drops_impossible_scores() {
        let r = read(r#"{"scores":{"story":83,"gameplay":100,"sound":101},"overall":92,"text":"  Un\n grand  jeu ","updated":7}"#).unwrap();
        assert_eq!(r.scores, BTreeMap::from([(Criterion::Story, 85), (Criterion::Gameplay, 100)]));
        assert_eq!((r.overall, r.text.as_deref(), r.updated), (Some(90), Some("Un grand jeu"), 7));
    }

    #[test]
    fn unknown_values_never_lose_the_rest() {
        let r = read(r#"{"scores":{"story":80,"replay":70,"sound":"fort","visuals":-5},"overall":"dix","text":4,"later":true}"#).unwrap();
        assert_eq!(r.scores, BTreeMap::from([(Criterion::Story, 80)]));
        assert_eq!((r.overall, r.text, r.updated), (None, None, 0));
        assert_eq!(read(r#"{"scores":[1,2],"overall":60}"#).unwrap().overall, Some(60));
    }

    #[test]
    fn a_review_without_any_score_is_nothing() {
        assert_eq!(read(r#"{"text":"Bien"}"#), None);
        assert_eq!(read(r#"{"scores":{"story":250}}"#), None);
        assert!(read(r#"{"scores":{"story":0}}"#).is_some());
    }

    #[test]
    fn long_texts_are_cut() {
        let r = Review { overall: Some(50), text: Some("é".repeat(400)), ..Review::default() }.clean().unwrap();
        assert_eq!(r.text.unwrap().chars().count(), MAX_TEXT);
        let r = Review { overall: Some(50), spoiler: Some("é".repeat(1200)), ..Review::default() }.clean().unwrap();
        assert_eq!((r.text, r.spoiler.unwrap().chars().count()), (None, MAX_SPOILER));
    }

    #[test]
    fn global_score_matches_the_interface() {
        assert_eq!(read(r#"{"scores":{"story":85,"sound":80}}"#).unwrap().global(), Some(83));
        assert_eq!(read(r#"{"scores":{"story":85},"overall":40}"#).unwrap().global(), Some(40));
        assert_eq!(Review::default().global(), None);
    }
}
