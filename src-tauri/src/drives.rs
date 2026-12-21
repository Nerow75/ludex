use std::path::{Path, PathBuf};

#[cfg(windows)]
use windows::Win32::System::Diagnostics::Debug::{GetThreadErrorMode, SEM_FAILCRITICALERRORS, SetThreadErrorMode, THREAD_ERROR_MODE};

#[cfg(windows)]
struct ErrorMode(THREAD_ERROR_MODE);

#[cfg(windows)]
impl Drop for ErrorMode {
    fn drop(&mut self) {
        let _ = unsafe { SetThreadErrorMode(self.0, None) };
    }
}

pub fn without_media_dialog<T>(probe: impl FnOnce() -> T) -> T {
    #[cfg(windows)]
    let _restored = {
        let before = THREAD_ERROR_MODE(unsafe { GetThreadErrorMode() });
        let _ = unsafe { SetThreadErrorMode(before | SEM_FAILCRITICALERRORS, None) };
        ErrorMode(before)
    };
    probe()
}

pub fn ready() -> Vec<PathBuf> {
    #[cfg(all(test, windows))]
    if std::env::var_os(crate::fresh_pc::PROFILE).is_some() {
        return Vec::new();
    }
    ready_among(Path::is_dir)
}

fn ready_among(is_ready: impl Fn(&Path) -> bool) -> Vec<PathBuf> {
    without_media_dialog(|| (b'A'..=b'Z').map(|letter| PathBuf::from(format!("{}:\\", letter as char))).filter(|root| is_ready(root)).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_single_disk_or_none_is_enough() {
        assert_eq!(ready_among(|root| root == Path::new(r"C:\")), [PathBuf::from(r"C:\")]);
        assert!(ready_among(|_| false).is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn empty_readers_are_probed_without_a_windows_dialog() {
        let mode = || THREAD_ERROR_MODE(unsafe { GetThreadErrorMode() });
        unsafe { SetThreadErrorMode(THREAD_ERROR_MODE(0), None) }.unwrap();
        ready_among(|_| {
            assert!(mode().contains(SEM_FAILCRITICALERRORS));
            false
        });
        assert_eq!(mode(), THREAD_ERROR_MODE(0));
    }
}
