use std::collections::BTreeSet;
use std::sync::Mutex;

use tauri::{AppHandle, Manager, Runtime, Webview, WebviewWindow};

static RESTING: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());

fn managed(label: &str) -> bool {
    label == crate::MAIN_WINDOW || label == crate::quick::LABEL
}

fn change(resting: &mut BTreeSet<String>, label: &str, rest: bool) -> bool {
    if rest { resting.insert(label.to_string()) } else { resting.remove(label) }
}

fn set<R: Runtime>(window: &WebviewWindow<R>, rest: bool) {
    if !RESTING.lock().is_ok_and(|mut r| change(&mut r, window.label(), rest)) {
        return;
    }
    let webview: &Webview<R> = window.as_ref();
    if rest {
        let _ = webview.hide();
        set_memory(window, true);
    } else {
        set_memory(window, false);
        let _ = webview.show();
        if window.is_focused().unwrap_or(false) {
            let _ = webview.set_focus();
        }
    }
}

pub fn hide<R: Runtime>(window: &WebviewWindow<R>) {
    let _ = window.hide();
    set(window, true);
}

pub fn wake<R: Runtime>(window: &WebviewWindow<R>) {
    set(window, false);
}

pub fn sync<R: Runtime>(app: &AppHandle<R>, label: &str) {
    if !managed(label) {
        return;
    }
    let Some(window) = app.get_webview_window(label) else { return };
    set(&window, !window.is_visible().unwrap_or(true) || window.is_minimized().unwrap_or(false));
}

#[cfg(windows)]
fn set_memory<R: Runtime>(window: &WebviewWindow<R>, low: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL, ICoreWebView2_19,
    };
    use windows::core::Interface;
    let level = if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
    let _ = window.with_webview(move |webview| {
        let done = unsafe { webview.controller().CoreWebView2() }
            .and_then(|core| core.cast::<ICoreWebView2_19>())
            .and_then(|core| unsafe { core.SetMemoryUsageTargetLevel(level) });
        if let Err(e) = done {
            log::warn!("Mémoire de l'interface non réduite : {e}");
        }
    });
}

#[cfg(not(windows))]
fn set_memory<R: Runtime>(_window: &WebviewWindow<R>, _low: bool) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_two_ludex_windows_rest() {
        assert!(managed(crate::MAIN_WINDOW));
        assert!(managed(crate::quick::LABEL));
        assert!(!managed(crate::gog_online::LOGIN_LABEL));
    }

    #[test]
    fn a_window_changes_state_once() {
        let mut resting = BTreeSet::new();
        assert!(!change(&mut resting, "main", false));
        assert!(change(&mut resting, "main", true));
        assert!(!change(&mut resting, "main", true));
        assert!(change(&mut resting, "quick", true));
        assert!(change(&mut resting, "main", false));
        assert!(!change(&mut resting, "main", false));
    }
}
