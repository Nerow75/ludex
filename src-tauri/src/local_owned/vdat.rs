use super::wire;
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM};
use std::path::Path;

const KEY_ID_LEN: usize = 32;
const TAG_LEN: usize = 16;
const MAX_KEY_FILE: u64 = 64 * 1024;

struct Sealed<'a> {
    key_id: &'a str,
    nonce: [u8; 12],
    tag: &'a [u8],
    data: &'a [u8],
}

fn envelope(raw: &[u8]) -> Option<Sealed<'_>> {
    let top = wire::fields(raw)?;
    let envelope = wire::fields(wire::bytes(&top, 1)?)?;
    let header = wire::fields(wire::bytes(&envelope, 1)?)?;
    let crypto = wire::fields(wire::bytes(&header, 2)?)?;
    if wire::int(&header, 1)? != 1 || wire::int(&crypto, 1)? != 1 {
        return None;
    }
    let key_id = std::str::from_utf8(wire::bytes(&crypto, 2)?).ok()?;
    if key_id.len() != KEY_ID_LEN || !key_id.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let tag = wire::bytes(&crypto, 4).filter(|t| t.len() == TAG_LEN)?;
    Some(Sealed { key_id, nonce: wire::bytes(&crypto, 3)?.try_into().ok()?, tag, data: wire::bytes(&envelope, 2)? })
}

pub fn is_sealed(raw: &[u8]) -> bool {
    envelope(raw).is_some()
}

pub fn open(raw: &[u8], keys: &Path, unprotect: impl FnOnce(&[u8]) -> Option<Vec<u8>>) -> Option<Vec<u8>> {
    let sealed = envelope(raw)?;
    let file = keys.join(format!("{}.bin", sealed.key_id));
    if std::fs::metadata(&file).ok()?.len() > MAX_KEY_FILE {
        return None;
    }
    let key = unprotect(&std::fs::read(file).ok()?)?;
    let key = LessSafeKey::new(UnboundKey::new(&AES_256_GCM, &key).ok()?);
    let mut data = [sealed.data, sealed.tag].concat();
    let len = key.open_in_place(Nonce::assume_unique_for_key(sealed.nonce), Aad::empty(), &mut data).ok()?.len();
    data.truncate(len);
    Some(data)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use wire::write;

    pub const KEY_ID: &str = "0640adc5590d47b6a556f0d2e5dcd4e0";
    pub const KEY: [u8; 32] = [7; 32];

    pub fn seal(plain: &[u8], key_id: &str) -> Vec<u8> {
        let nonce = [9u8; 12];
        let key = LessSafeKey::new(UnboundKey::new(&AES_256_GCM, &KEY).unwrap());
        let mut data = plain.to_vec();
        let tag = key.seal_in_place_separate_tag(Nonce::assume_unique_for_key(nonce), Aad::empty(), &mut data).unwrap();
        let crypto = [write::int(1, 1), write::bytes(2, key_id.as_bytes()), write::bytes(3, &nonce), write::bytes(4, tag.as_ref())].concat();
        let header = [write::int(1, 1), write::bytes(2, &crypto)].concat();
        write::bytes(1, &[write::bytes(1, &header), write::bytes(2, &data)].concat())
    }

    #[test]
    fn opens_a_sealed_cache_with_the_key_it_names() {
        let dir = std::env::temp_dir().join(format!("ludex-vdat-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(format!("{KEY_ID}.bin")), KEY).unwrap();
        let raw = seal(b"contenu du cache", KEY_ID);
        assert!(is_sealed(&raw));
        assert_eq!(open(&raw, &dir, |k| Some(k.to_vec())).unwrap(), b"contenu du cache");

        let mut damaged = raw.clone();
        *damaged.last_mut().unwrap() ^= 1;
        assert!(open(&damaged, &dir, |k| Some(k.to_vec())).is_none());
        assert!(open(&raw, &dir, |_| None).is_none());
        assert!(open(&raw, &dir, |_| Some(vec![7; 5])).is_none());
        assert!(open(&raw, &dir.join("absent"), |k| Some(k.to_vec())).is_none());
        for end in 0..raw.len() {
            assert!(!is_sealed(&raw[..end]));
        }
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn key_name_cannot_leave_its_folder() {
        assert!(!is_sealed(&seal(b"x", "../../../../windows/system32/abc")));
        assert!(!is_sealed(&seal(b"x", "0640adc5")));
        assert!(!is_sealed(b"version: 2.0"));
    }

    #[cfg(windows)]
    #[test]
    fn opens_with_a_key_protected_by_windows() {
        use crate::gog_online::vault;
        let dir = std::env::temp_dir().join(format!("ludex-vdat-dpapi-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(format!("{KEY_ID}.bin")), vault::protect_foreign(&KEY)).unwrap();
        assert_eq!(open(&seal(b"contenu", KEY_ID), &dir, vault::unprotect_foreign).unwrap(), b"contenu");
        let _ = std::fs::remove_dir_all(dir);
    }
}
