use super::param_sfo;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

const PSP_LABEL: u64 = 0x8373;
const SECTOR: u64 = 0x800;
const MAX_SFO: u64 = 64 << 10;

fn read(path: &Path, at: u64, len: usize) -> Option<Vec<u8>> {
    let mut file = File::open(path).ok()?;
    file.seek(SeekFrom::Start(at)).ok()?;
    let mut data = vec![0; len];
    file.read_exact(&mut data).ok()?;
    Some(data)
}

fn le32(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(data.get(at..at + 4)?.try_into().ok()?))
}

fn plain(data: &[u8]) -> Option<String> {
    data.iter().all(u8::is_ascii_alphanumeric).then(|| String::from_utf8_lossy(data).into_owned())
}

pub fn nintendo(rom: &Path) -> Option<String> {
    let start = read(rom, 0, 4)?;
    let at = match start.as_slice() {
        b"RVZ\x01" | b"WIA\x01" => 0x58,
        b"WBFS" => 0x200,
        b"CISO" => 0x8000,
        [0x01, 0xc0, 0x0b, 0xb1] => return None,
        _ => 0,
    };
    plain(&read(rom, at, 6)?)
}

pub fn psp(rom: &Path) -> Option<String> {
    let start = read(rom, 0, 24)?;
    let id = match &start[..4] {
        b"CISO" => {
            let data = cso_sector(rom, &start, PSP_LABEL / SECTOR)?;
            data.get((PSP_LABEL % SECTOR) as usize..)?.get(..10)?.to_vec()
        }
        b"\0PBP" => return pbp(rom, &start),
        _ => read(rom, PSP_LABEL, 10)?,
    };
    let id: Vec<u8> = id.into_iter().filter(|b| *b != b'-').collect();
    (id.len() == 9).then(|| plain(&id)).flatten()
}

fn cso_sector(rom: &Path, head: &[u8], sector: u64) -> Option<Vec<u8>> {
    if le32(head, 16)? as u64 != SECTOR {
        return None;
    }
    let shift = *head.get(21)?;
    if shift > 16 {
        return None;
    }
    let index = read(rom, 24 + sector * 4, 8)?;
    let (from, to) = (le32(&index, 0)?, le32(&index, 4)?);
    let place = |entry: u32| u64::from(entry & 0x7fff_ffff) << shift;
    let len = place(to).checked_sub(place(from)).filter(|n| *n <= SECTOR * 2)?;
    let data = read(rom, place(from), usize::try_from(len).ok()?)?;
    if from >> 31 == 1 {
        return Some(data);
    }
    let mut out = Vec::new();
    let _ = flate2::read::DeflateDecoder::new(data.as_slice()).take(SECTOR).read_to_end(&mut out);
    Some(out)
}

fn pbp(rom: &Path, head: &[u8]) -> Option<String> {
    let (from, to) = (u64::from(le32(head, 8)?), u64::from(le32(head, 12)?));
    let len = to.checked_sub(from).filter(|n| *n <= MAX_SFO)?;
    let fields = param_sfo(&read(rom, from, usize::try_from(len).ok()?)?);
    let id = fields.into_iter().find(|(k, _)| k == "DISC_ID")?.1;
    (id.len() == 9).then(|| plain(id.as_bytes())).flatten()
}

pub fn n3ds(rom: &Path) -> Option<u64> {
    let head = read(rom, 0x100, 0x20)?;
    let at = match &head[..4] {
        b"NCSD" => 8,
        b"NCCH" => 0x18,
        _ => return None,
    };
    Some(u64::from_le_bytes(head.get(at..at + 8)?.try_into().ok()?))
}

pub fn n64(rom: &Path) -> Option<String> {
    let mut head = read(rom, 0, 0x34)?;
    match &head[..4] {
        [0x80, 0x37, ..] => {}
        [0x37, 0x80, ..] => head.as_chunks_mut::<2>().0.iter_mut().for_each(|pair| pair.reverse()),
        [_, _, 0x37, 0x80] => head.as_chunks_mut::<4>().0.iter_mut().for_each(|word| word.reverse()),
        _ => return None,
    }
    let name = &head[0x20..0x34];
    let end = name.iter().position(|b| *b == 0).unwrap_or(name.len());
    let name = std::str::from_utf8(&name[..end]).ok()?.trim_end_matches(' ');
    let name: String = name.chars().map(|c| if matches!(c, '/' | '\\') { '-' } else if c == ':' { ';' } else { c }).collect();
    (!name.is_empty() && !name.chars().any(|c| c.is_control() || "<>\"|?*".contains(c))).then_some(name)
}
