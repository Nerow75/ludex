use crate::library::ART_ORIGIN;
use crate::player_card::{self, Avatar};
use crate::{AppState, blocking, covers, image_edit, store};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const PHOTO: &str = "profile.png";
const DRAFT: &str = "profile-new.png";
const SIDE: u32 = 384;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Profile {
    name: String,
    avatar: Avatar,
    photo: Option<String>,
}

fn address(dir: &Path, file: &str) -> Option<String> {
    let modified = fs::metadata(dir.join(file)).ok()?.modified().ok()?;
    let stamp = modified.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis();
    let which = if file == DRAFT { "new" } else { "current" };
    Some(format!("{ART_ORIGIN}/profile/{which}?v={stamp}"))
}

fn view(dir: &Path, name: String, avatar: Avatar) -> Profile {
    let photo = address(dir, PHOTO);
    let avatar = if avatar == Avatar::Photo && photo.is_none() { Avatar::default() } else { avatar };
    Profile { name, avatar, photo }
}

fn keep_draft(dir: &Path, avatar: Avatar) -> Result<(), String> {
    let draft = dir.join(DRAFT);
    if !draft.is_file() {
        return Ok(());
    }
    if avatar == Avatar::Photo {
        fs::rename(&draft, dir.join(PHOTO)).map_err(|e| tr!("Image impossible à enregistrer : {e}", "Couldn't save the image: {e}"))
    } else {
        let _ = fs::remove_file(&draft);
        Ok(())
    }
}

pub fn file(dir: &Path, which: &str) -> Option<PathBuf> {
    let name = match which {
        "current" => PHOTO,
        "new" => DRAFT,
        _ => return None,
    };
    Some(dir.join(name)).filter(|f| f.is_file())
}

fn dir_of(app: &AppHandle) -> PathBuf {
    app.state::<AppState>().data_dir.clone()
}

#[tauri::command]
pub async fn profile(app: AppHandle) -> Result<Profile, String> {
    blocking(move || {
        let dir = dir_of(&app);
        let _ = fs::remove_file(dir.join(DRAFT));
        let (name, avatar) = app.state::<player_card::State>().profile()?;
        Ok(view(&dir, name, avatar))
    })
    .await
}

#[tauri::command]
pub async fn save_profile(app: AppHandle, name: String, avatar: Avatar) -> Result<Profile, String> {
    blocking(move || {
        let dir = dir_of(&app);
        keep_draft(&dir, avatar)?;
        let (name, avatar) = app.state::<player_card::State>().set_profile(&name, avatar)?;
        Ok(view(&dir, name, avatar))
    })
    .await
}

#[tauri::command]
pub async fn choose_profile_photo(window: WebviewWindow) -> Result<Option<Profile>, String> {
    blocking(move || {
        let picked = window
            .dialog()
            .file()
            .set_title(tr!("Choisir ton image de profil", "Choose your profile picture"))
            .add_filter("Image (PNG, JPEG, WebP)", &covers::EXTENSIONS)
            .set_parent(&window)
            .blocking_pick_file()
            .and_then(|f| f.into_path().ok());
        let Some(path) = picked else { return Ok(None) };
        let (bytes, _) = covers::check_image(&path)?;
        let picture = image_edit::square(&bytes, SIDE)?;
        let app = window.app_handle();
        let dir = dir_of(app);
        store::write_synced(&dir.join(DRAFT), &picture).map_err(|e| tr!("Image impossible à enregistrer : {e}", "Couldn't save the image: {e}"))?;
        let (name, _) = app.state::<player_card::State>().profile()?;
        Ok(Some(Profile { name, avatar: Avatar::Photo, photo: address(&dir, DRAFT) }))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ludex-profile-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_missing_photo_falls_back_to_the_first_cat() {
        let dir = temp_dir("missing");
        assert_eq!(view(&dir, "Ana".into(), Avatar::Photo), Profile { name: "Ana".into(), avatar: Avatar::Mint, photo: None });
        fs::write(dir.join(PHOTO), b"png").unwrap();
        let shown = view(&dir, String::new(), Avatar::Photo);
        assert_eq!(shown.avatar, Avatar::Photo);
        assert!(shown.photo.unwrap().starts_with(&format!("{ART_ORIGIN}/profile/current?v=")));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_new_photo_replaces_the_old_one_only_when_the_profile_is_saved_with_it() {
        let dir = temp_dir("draft");
        fs::write(dir.join(PHOTO), b"old").unwrap();
        fs::write(dir.join(DRAFT), b"new").unwrap();
        keep_draft(&dir, Avatar::Gold).unwrap();
        assert!(!dir.join(DRAFT).exists());
        assert_eq!(fs::read(dir.join(PHOTO)).unwrap(), b"old");
        fs::write(dir.join(DRAFT), b"new").unwrap();
        keep_draft(&dir, Avatar::Photo).unwrap();
        assert!(!dir.join(DRAFT).exists());
        assert_eq!(fs::read(dir.join(PHOTO)).unwrap(), b"new");
        keep_draft(&dir, Avatar::Photo).unwrap();
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_the_two_known_pictures_are_served() {
        let dir = temp_dir("served");
        fs::write(dir.join(PHOTO), b"png").unwrap();
        fs::write(dir.join("user-data.json"), b"{}").unwrap();
        assert_eq!(file(&dir, "current"), Some(dir.join(PHOTO)));
        assert_eq!(file(&dir, "new"), None);
        for other in ["user-data.json", "../user-data.json", "profile.png", ""] {
            assert_eq!(file(&dir, other), None, "{other}");
        }
        fs::remove_dir_all(&dir).unwrap();
    }
}
