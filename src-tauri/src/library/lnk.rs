use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};

const MAX_SIZE: u64 = 1024 * 1024;
const HEADER: usize = 0x4C;
const CLSID: [u8; 16] = [0x01, 0x14, 0x02, 0, 0, 0, 0, 0, 0xC0, 0, 0, 0, 0, 0, 0, 0x46];
const HAS_ID_LIST: u32 = 0x1;
const HAS_LINK_INFO: u32 = 0x2;
const STRINGS_BEFORE_ARGUMENTS: [u32; 3] = [0x4, 0x8, 0x10];
const HAS_ARGUMENTS: u32 = 0x20;
const IS_UNICODE: u32 = 0x80;
const LOCAL_BASE_PATH: u32 = 0x1;

#[derive(Debug, PartialEq, Eq)]
pub struct Shortcut {
    pub target: PathBuf,
    pub args: String,
}

fn u16_at(data: &[u8], at: usize) -> Option<usize> {
    Some(usize::from(u16::from_le_bytes(data.get(at..at.checked_add(2)?)?.try_into().ok()?)))
}

fn u32_at(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(data.get(at..at.checked_add(4)?)?.try_into().ok()?))
}

fn offset_at(data: &[u8], at: usize) -> Option<usize> {
    usize::try_from(u32_at(data, at)?).ok()
}

fn ansi(data: &[u8], at: usize) -> Option<String> {
    let rest = data.get(at..)?;
    Some(rest[..rest.iter().position(|&b| b == 0)?].iter().map(|&b| char::from(b)).collect())
}

fn wide(bytes: &[u8]) -> String {
    let units: Vec<u16> = bytes.as_chunks::<2>().0.iter().map(|b| u16::from_le_bytes(*b)).collect();
    String::from_utf16_lossy(&units)
}

fn wide_until_zero(data: &[u8], at: usize) -> Option<String> {
    let rest = data.get(at..)?;
    let end = rest.as_chunks::<2>().0.iter().position(|b| b == &[0, 0])? * 2;
    Some(wide(&rest[..end]))
}

fn local_path(info: &[u8]) -> Option<String> {
    if u32_at(info, 8)? & LOCAL_BASE_PATH == 0 {
        return None;
    }
    let unicode = offset_at(info, 4)? >= 0x24;
    let (base, suffix) = if unicode {
        (wide_until_zero(info, offset_at(info, 28)?)?, wide_until_zero(info, offset_at(info, 32)?)?)
    } else {
        (ansi(info, offset_at(info, 16)?)?, ansi(info, offset_at(info, 24)?)?)
    };
    Some(base + &suffix)
}

fn parse(data: &[u8]) -> Option<Shortcut> {
    if offset_at(data, 0)? != HEADER || data.get(4..20)? != CLSID {
        return None;
    }
    let flags = u32_at(data, 0x14)?;
    let mut at = HEADER;
    if flags & HAS_ID_LIST != 0 {
        at = at.checked_add(2)?.checked_add(u16_at(data, at)?)?;
    }
    if flags & HAS_LINK_INFO == 0 {
        return None;
    }
    let size = offset_at(data, at)?;
    let target = local_path(data.get(at..at.checked_add(size)?)?)?;
    at += size;
    let width = if flags & IS_UNICODE != 0 { 2 } else { 1 };
    for _ in STRINGS_BEFORE_ARGUMENTS.iter().filter(|&&f| flags & f != 0) {
        at = at.checked_add(2)?.checked_add(u16_at(data, at)?.checked_mul(width)?)?;
    }
    let args = if flags & HAS_ARGUMENTS != 0 {
        let start = at.checked_add(2)?;
        let bytes = data.get(start..start.checked_add(u16_at(data, at)?.checked_mul(width)?)?)?;
        if width == 2 { wide(bytes) } else { bytes.iter().map(|&b| char::from(b)).collect() }
    } else {
        String::new()
    };
    Some(Shortcut { target: PathBuf::from(target), args: args.trim().to_string() })
}

pub fn is_shortcut(path: &Path) -> bool {
    path.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("lnk"))
}

pub fn read(path: &Path) -> Option<Shortcut> {
    let mut data = Vec::new();
    File::open(path).ok()?.take(MAX_SIZE).read_to_end(&mut data).ok()?;
    parse(&data)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn utf16(text: &str) -> Vec<u8> {
        text.encode_utf16().flat_map(u16::to_le_bytes).collect()
    }

    fn sample(target: &str, args: Option<&str>, unicode_info: bool) -> Vec<u8> {
        let mut flags = HAS_ID_LIST | HAS_LINK_INFO | IS_UNICODE | 0x4 | 0x10;
        if args.is_some() {
            flags |= HAS_ARGUMENTS;
        }
        let mut out = vec![0u8; HEADER];
        out[0] = HEADER as u8;
        out[4..20].copy_from_slice(&CLSID);
        out[0x14..0x18].copy_from_slice(&flags.to_le_bytes());
        out.extend([4, 0, 9, 9, 9, 9]);

        let header: usize = if unicode_info { 0x24 } else { 0x1C };
        let mut strings: Vec<u8> = target.chars().map(|c| if c.is_ascii() { c as u8 } else { b'?' }).chain([0]).collect();
        let suffix = header + strings.len();
        strings.push(0);
        let base_wide = header + strings.len();
        if unicode_info {
            strings.extend(utf16(target));
            strings.extend([0, 0, 0, 0]);
        }
        let suffix_wide = header + strings.len() - 2;
        let mut info = vec![0u8; header];
        let mut put = |at: usize, value: usize| info[at..at + 4].copy_from_slice(&(value as u32).to_le_bytes());
        put(0, header + strings.len());
        put(4, header);
        put(8, 1);
        put(16, header);
        put(24, suffix);
        if unicode_info {
            put(28, base_wide);
            put(32, suffix_wide);
        }
        out.extend(info);
        out.extend(strings);
        for text in [Some("Un jeu"), Some(r"D:\Jeux"), args].into_iter().flatten() {
            out.extend((text.encode_utf16().count() as u16).to_le_bytes());
            out.extend(utf16(text));
        }
        out
    }

    #[test]
    fn reads_target_and_arguments() {
        let link = parse(&sample(r"D:\Jeux\Été\Jeu.exe", Some("-windowed -w 1280"), true)).unwrap();
        assert_eq!(link, Shortcut { target: PathBuf::from(r"D:\Jeux\Été\Jeu.exe"), args: "-windowed -w 1280".into() });
        let old = parse(&sample(r"C:\Jeux\Jeu.exe", None, false)).unwrap();
        assert_eq!(old, Shortcut { target: PathBuf::from(r"C:\Jeux\Jeu.exe"), args: String::new() });
    }

    #[test]
    fn damaged_shortcuts_are_refused() {
        let good = sample(r"D:\Jeux\Jeu.exe", Some("-a"), true);
        for cut in 0..good.len() {
            assert!(parse(&good[..cut]).is_none(), "{cut}");
        }
        for at in HEADER..good.len() {
            let mut bad = good.clone();
            bad[at] = 0xFF;
            let _ = parse(&bad);
        }
        assert!(parse(b"[InternetShortcut]\r\nURL=steam://run/1").is_none());
        let mut other = good;
        other[4] = 0;
        assert!(parse(&other).is_none());
    }
}
