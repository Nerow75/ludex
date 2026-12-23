use crate::settings::{self, SettingsInfo};
use crate::store::Settings;
use crate::{MAIN_WINDOW, quick, update_settings};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU32, Ordering};
use tauri::{AppHandle, Manager, Runtime};

static PERCENT: AtomicU32 = AtomicU32::new(100);

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum TextSize {
    #[default]
    #[serde(rename = "100")]
    P100,
    #[serde(rename = "115")]
    P115,
    #[serde(rename = "130")]
    P130,
    #[serde(rename = "150")]
    P150,
    #[serde(rename = "175")]
    P175,
    #[serde(rename = "200")]
    P200,
}

impl TextSize {
    fn percent(self) -> u32 {
        match self {
            Self::P100 => 100,
            Self::P115 => 115,
            Self::P130 => 130,
            Self::P150 => 150,
            Self::P175 => 175,
            Self::P200 => 200,
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Motion {
    #[default]
    System,
    Reduced,
}

pub fn zoom() -> f64 {
    f64::from(PERCENT.load(Ordering::Relaxed)) / 100.0
}

pub fn apply<R: Runtime>(app: &AppHandle<R>, settings: &Settings) {
    PERCENT.store(settings.text_size.percent(), Ordering::Relaxed);
    for label in [MAIN_WINDOW, quick::LABEL] {
        if let Some(window) = app.get_webview_window(label)
            && let Err(e) = window.set_zoom(zoom())
        {
            log::warn!("Taille du texte de la fenêtre « {label} » non appliquée : {e}");
        }
    }
}

#[tauri::command]
pub fn set_text_size(app: AppHandle, size: TextSize) -> Result<SettingsInfo, String> {
    let mut now = Settings::default();
    update_settings(&app, |s| {
        s.text_size = size;
        now = s.clone();
    });
    apply(&app, &now);
    settings::publish(&app)
}

#[tauri::command]
pub fn set_motion(app: AppHandle, motion: Motion) -> Result<SettingsInfo, String> {
    update_settings(&app, |s| s.motion = motion);
    settings::publish(&app)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::UserData;

    #[test]
    fn text_size_and_motion_survive_unknown_values() {
        let read = |raw: &str| serde_json::from_str::<UserData>(raw).unwrap().settings;
        let old = read(r#"{"settings":{"launchScreen":false}}"#);
        assert_eq!((old.text_size, old.motion), (TextSize::P100, Motion::System));
        let odd = read(r#"{"settings":{"textSize":"900","motion":"fast","launchScreen":false}}"#);
        assert_eq!((odd.text_size, odd.motion, odd.launch_screen), (TextSize::P100, Motion::System, false));
        let kept = read(r#"{"settings":{"textSize":"150","motion":"reduced"}}"#);
        assert_eq!((kept.text_size, kept.motion), (TextSize::P150, Motion::Reduced));
        let text = serde_json::to_string(&kept).unwrap();
        assert!(text.contains(r#""textSize":"150""#) && text.contains(r#""motion":"reduced""#), "{text}");
    }

    #[test]
    fn each_size_is_named_after_its_percentage() {
        for size in [TextSize::P100, TextSize::P115, TextSize::P130, TextSize::P150, TextSize::P175, TextSize::P200] {
            assert_eq!(serde_json::to_string(&size).unwrap(), format!("\"{}\"", size.percent()));
        }
    }
}
