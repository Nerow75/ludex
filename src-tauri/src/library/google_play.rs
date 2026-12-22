use super::files::{self, local_data, roaming};
use super::{Game, Launch, Platform};
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};

const LINK: &str = "googleplaygames://launch/?id=";
const MAX_SIZE: u64 = 1024 * 1024;

pub(super) fn root_dir() -> PathBuf {
    local_data().join("Google").join("Play Games")
}

pub(super) fn shortcuts_dir() -> PathBuf {
    files::start_menu(&roaming()).join("Google Play Games")
}

fn package(data: &[u8]) -> Option<String> {
    let after = |width: usize| {
        let link: Vec<u8> = LINK.bytes().flat_map(|b| std::iter::once(b).chain(std::iter::repeat_n(0, width - 1))).collect();
        let start = data.windows(link.len()).position(|w| w == link)? + link.len();
        let letters = data[start..].chunks_exact(width).map(|c| if c[1..].iter().all(|&b| b == 0) { c[0] } else { 0 });
        let id: String = letters.take_while(|b| b.is_ascii_alphanumeric() || b"._".contains(b)).map(char::from).collect();
        (id.contains('.') && id.len() <= 128).then_some(id)
    };
    after(1).or_else(|| after(2))
}

fn build(shortcut: &Path) -> Result<Game, &'static str> {
    let mut data = Vec::new();
    let read = File::open(shortcut).and_then(|f| f.take(MAX_SIZE).read_to_end(&mut data));
    let id = read.ok().and_then(|_| package(&data)).ok_or(tr_str!("Raccourci sans jeu Google Play", "Shortcut without a Google Play game"))?;
    let title = shortcut.file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    Ok(Game::new(Platform::Googleplay, &id, &title, Launch::Uri(format!("{LINK}{id}&lid=1&pid=1"))))
}

fn scan_in(root: &Path, shortcuts: &Path) -> Option<Vec<Game>> {
    if !root.is_dir() && !shortcuts.is_dir() {
        return None;
    }
    let list = files::shortcuts(shortcuts);
    Some(files::collect(list.iter().map(|p| (p.file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), build(p)))))
}

pub fn scan() -> Result<Option<Vec<Game>>, String> {
    Ok(scan_in(&root_dir(), &shortcuts_dir()))
}

#[cfg(test)]
mod tests {
    use super::super::files::temp;
    use super::*;

    #[test]
    fn reads_the_game_behind_each_shortcut() {
        let root = temp("google-play");
        let wide: Vec<u8> = format!("{LINK}com.supercell.clashofclans&lid=1&pid=1").encode_utf16().flat_map(u16::to_le_bytes).collect();
        std::fs::write(root.join("Clash of Clans.lnk"), [&[0x4C, 0, 0, 0, 1][..], &wide, &[0, 0, 0]].concat()).unwrap();
        std::fs::write(root.join("Eversoul.lnk"), format!("xx{LINK}com.kakaogames.eversoul&lid=1&pid=1\0")).unwrap();
        std::fs::write(root.join("Google Play Games.lnk"), "Bootstrapper.exe").unwrap();
        std::fs::write(root.join("note.txt"), format!("{LINK}com.a.b")).unwrap();
        let games = scan_in(&root.join("absent"), &root).unwrap();
        assert_eq!(games.iter().map(|g| (g.id.as_str(), g.title.as_str())).collect::<Vec<_>>(), [("googleplay:com.supercell.clashofclans", "Clash of Clans"), ("googleplay:com.kakaogames.eversoul", "Eversoul")]);
        assert_eq!(games[0].launch_label, "googleplaygames://launch/?id=com.supercell.clashofclans&lid=1&pid=1");
        assert!(scan_in(&root.join("absent"), &root.join("absent")).is_none());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn refuses_a_link_without_a_package() {
        assert_eq!(package(format!("{LINK}&lid=1").as_bytes()), None);
        assert_eq!(package(format!("{LINK}calc").as_bytes()), None);
        assert_eq!(package(b""), None);
    }
}
