//! Lecture d'un fichier LiteDB 4 (format de fichier 7), celui des bases de Playnite. Lecture
//! seule : rien n'est jamais écrit, ni journal, ni réparation.
//!
//! Le fichier est une suite de pages de 4 096 octets. Les documents (BSON) sont dans les pages de
//! données ; un document trop long pour sa page continue dans une chaîne de pages d'extension. Une
//! page de données ne garde que ses documents vivants, donc les lire toutes suffit : ni les index,
//! ni les pages de collection ne servent. Les fichiers de Playnite n'ont qu'une collection utile
//! chacun ; les autres documents s'écartent par leurs champs.
//!
//! Un fichier peut être abîmé ou piégé : toute lecture est bornée, tout écart est une erreur.

use std::io::{self, Read, Seek, SeekFrom};

const PAGE: usize = 4096;
/// En-tête commun : numéro, type, page précédente, page suivante, nombre d'éléments, place libre.
const PAGE_HEADER: usize = 25;
const MAGIC: &[u8] = b"** This is a LiteDB file **";
const FILE_VERSION: u8 = 7;
const NO_PAGE: u32 = u32::MAX;
const KIND_DATA: u8 = 4;
const KIND_EXTEND: u8 = 5;
/// Une bibliothèque de 10 000 jeux avec leurs descriptions tient dans une centaine de Mo.
const MAX_FILE: u64 = 1024 * 1024 * 1024;
const MAX_DOC: usize = 16 * 1024 * 1024;

#[derive(Debug)]
pub enum Error {
    Io(io::Error),
    /// Pas un fichier LiteDB 4, ou fichier abîmé.
    Format,
    /// Écriture interrompue : LiteDB termine le travail à la prochaine ouverture par Playnite.
    Unfinished,
}

impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        // Fichier plus court que ce qu'il annonce : abîmé, pas une panne de disque.
        if e.kind() == io::ErrorKind::UnexpectedEof { Error::Format } else { Error::Io(e) }
    }
}

/// Curseur borné sur des octets : `None` dès qu'une lecture sortirait.
struct Bytes<'a> {
    data: &'a [u8],
    at: usize,
}

impl<'a> Bytes<'a> {
    fn new(data: &'a [u8], at: usize) -> Self {
        Bytes { data, at }
    }

    fn take(&mut self, len: usize) -> Option<&'a [u8]> {
        let end = self.at.checked_add(len)?;
        let out = self.data.get(self.at..end)?;
        self.at = end;
        Some(out)
    }

    fn array<const N: usize>(&mut self) -> Option<[u8; N]> {
        self.take(N)?.try_into().ok()
    }

    fn u8(&mut self) -> Option<u8> {
        self.array::<1>().map(|b| b[0])
    }

    fn u16(&mut self) -> Option<u16> {
        self.array().map(u16::from_le_bytes)
    }

    fn u32(&mut self) -> Option<u32> {
        self.array().map(u32::from_le_bytes)
    }

    /// Longueur BSON : entier signé, jamais négatif.
    fn len(&mut self) -> Option<usize> {
        usize::try_from(i32::from_le_bytes(self.array()?)).ok()
    }

    /// Texte terminé par un zéro (noms de champs).
    fn cstr(&mut self) -> Option<&'a str> {
        let rest = self.data.get(self.at..)?;
        let end = rest.iter().position(|&b| b == 0)?;
        self.at += end + 1;
        std::str::from_utf8(&rest[..end]).ok()
    }
}

struct PageHead {
    id: u32,
    kind: u8,
    next: u32,
    items: usize,
}

fn head(page: &[u8]) -> Option<PageHead> {
    let mut b = Bytes::new(page, 0);
    let (id, kind, _previous, next, items) = (b.u32()?, b.u8()?, b.u32()?, b.u32()?, b.u16()?);
    Some(PageHead { id, kind, next, items: items.into() })
}

/// Dernière page du fichier d'après la page d'en-tête, vérifiée.
fn last_page(page: &[u8]) -> Result<u32, Error> {
    let mut b = Bytes::new(page, PAGE_HEADER);
    let version = (b.take(MAGIC.len()) == Some(MAGIC)).then(|| b.u8()).flatten();
    if version != Some(FILE_VERSION) {
        return Err(Error::Format);
    }
    // Numéro de modification (2 octets) et première page vide (4 octets) : sans intérêt ici.
    let last = b.take(6).and_then(|_| b.u32()).ok_or(Error::Format)?;
    if page[PAGE - 1] != 0 {
        return Err(Error::Unfinished);
    }
    Ok(last)
}

fn read_page<R: Read + Seek>(input: &mut R, id: u32, page: &mut [u8; PAGE]) -> Result<(), Error> {
    input.seek(SeekFrom::Start(u64::from(id) * PAGE as u64))?;
    input.read_exact(page)?;
    Ok(())
}

/// Document réparti sur une chaîne de pages d'extension.
fn read_extended<R: Read + Seek>(input: &mut R, first: u32) -> Result<Vec<u8>, Error> {
    let mut page = [0u8; PAGE];
    let mut out = Vec::new();
    let mut id = first;
    while id != NO_PAGE {
        read_page(input, id, &mut page)?;
        let h = head(&page).filter(|h| h.id == id && h.kind == KIND_EXTEND && h.items > 0).ok_or(Error::Format)?;
        out.extend_from_slice(page.get(PAGE_HEADER..PAGE_HEADER + h.items).ok_or(Error::Format)?);
        // Borne aussi une chaîne qui boucle : chaque page ajoute au moins un octet.
        if out.len() > MAX_DOC {
            return Err(Error::Format);
        }
        id = h.next;
    }
    Ok(out)
}

/// Donne à `each` les octets BSON de chaque document du fichier, toutes collections confondues.
pub fn documents<R: Read + Seek>(mut input: R, mut each: impl FnMut(&[u8])) -> Result<(), Error> {
    if input.seek(SeekFrom::End(0))? > MAX_FILE {
        return Err(Error::Format);
    }
    let mut page = [0u8; PAGE];
    read_page(&mut input, 0, &mut page)?;
    let last = last_page(&page)?;
    for id in 1..=last {
        read_page(&mut input, id, &mut page)?;
        let h = head(&page).ok_or(Error::Format)?;
        if h.kind != KIND_DATA {
            continue;
        }
        if h.id != id {
            return Err(Error::Format);
        }
        let mut b = Bytes::new(&page, PAGE_HEADER);
        for _ in 0..h.items {
            let block = (|| {
                let (_index, extend, len) = (b.u16()?, b.u32()?, b.u16()?);
                Some((extend, b.take(len.into())?))
            })();
            let (extend, inline) = block.ok_or(Error::Format)?;
            if extend == NO_PAGE {
                each(inline);
            } else {
                each(&read_extended(&mut input, extend)?);
            }
        }
    }
    Ok(())
}

/// Valeur d'un champ. Celles dont Ludex ne se sert pas sont sautées sans être lues.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Value<'a> {
    Text(&'a str),
    Int(i64),
    Bool(bool),
    Guid([u8; 16]),
    Other,
}

/// Champs de premier niveau d'un document BSON. `None` : document illisible.
pub fn fields(doc: &[u8]) -> Option<Vec<(&str, Value<'_>)>> {
    let mut b = Bytes::new(doc, 0);
    if b.len()? != doc.len() {
        return None;
    }
    let mut out = Vec::new();
    loop {
        let kind = b.u8()?;
        if kind == 0 {
            return Some(out);
        }
        let name = b.cstr()?;
        out.push((name, value(&mut b, kind)?));
    }
}

fn value<'a>(b: &mut Bytes<'a>, kind: u8) -> Option<Value<'a>> {
    let skip = |b: &mut Bytes<'a>, len: usize| b.take(len).map(|_| Value::Other);
    match kind {
        // Texte : longueur (zéro final compris), octets, zéro.
        0x02 => {
            let len = b.len()?;
            let text = b.take(len)?.split_last()?.1;
            Some(std::str::from_utf8(text).map_or(Value::Other, Value::Text))
        }
        // Document et tableau : leur longueur se compte elle-même.
        0x03 | 0x04 => {
            let rest = b.len()?.checked_sub(4)?;
            skip(b, rest)
        }
        // Binaire : sous-type 4 = Guid, dans l'ordre d'octets de .NET.
        0x05 => {
            let (len, subtype) = (b.len()?, b.u8()?);
            let raw = b.take(len)?;
            Some(match (subtype, raw.try_into()) {
                (4, Ok(guid)) => Value::Guid(guid),
                _ => Value::Other,
            })
        }
        0x07 => skip(b, 12),
        0x08 => b.u8().map(|v| Value::Bool(v != 0)),
        // Double, date.
        0x01 | 0x09 => skip(b, 8),
        0x10 => b.array().map(|v| Value::Int(i32::from_le_bytes(v).into())),
        0x12 => b.array().map(|v| Value::Int(i64::from_le_bytes(v))),
        // Décimal.
        0x13 => skip(b, 16),
        // Null, valeur minimale, valeur maximale.
        0x0A | 0xFF | 0x7F => Some(Value::Other),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    const GAMES: &[u8] = include_bytes!("../playnite_samples/games.db");

    fn read(bytes: &[u8]) -> Result<Vec<Vec<u8>>, Error> {
        let mut out = Vec::new();
        documents(Cursor::new(bytes), |d| out.push(d.to_vec()))?;
        Ok(out)
    }

    fn name(doc: &[u8]) -> String {
        match fields(doc).unwrap().iter().find(|(n, _)| *n == "Name") {
            Some((_, Value::Text(t))) => t.to_string(),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn reads_live_documents_only() {
        let docs = read(GAMES).unwrap();
        let mut names: Vec<String> = docs.iter().map(|d| name(d)).collect();
        names.sort();
        // « Jeu supprimé » a été effacé de la base, « Portal 2 » réécrit : ni l'un ni l'autre en trop.
        assert_eq!(names, ["Cyberpunk 2077™", "Hades", "Jamais lancé", "Portal 2", "StarCraft II", "Statut perso", "Éclat d'Été"]);
    }

    #[test]
    fn follows_documents_longer_than_a_page() {
        let docs = read(GAMES).unwrap();
        let hades = docs.iter().find(|d| name(d) == "Hades").unwrap();
        assert!(hades.len() > 2 * PAGE, "{} octets", hades.len());
        let fields = fields(hades).unwrap();
        assert!(fields.contains(&("Playtime", Value::Int(90_061))));
        assert!(fields.contains(&("Favorite", Value::Bool(true))));
        assert!(fields.iter().any(|(n, v)| *n == "Description" && matches!(v, Value::Text(t) if t.ends_with("Ligne 699 é. "))));
    }

    #[test]
    fn refuses_other_files_and_other_versions() {
        assert!(matches!(read(b""), Err(Error::Format)));
        assert!(matches!(read(&[0; 3 * PAGE]), Err(Error::Format)));
        let mut newer = GAMES.to_vec();
        newer[PAGE_HEADER + MAGIC.len()] = 8;
        assert!(matches!(read(&newer), Err(Error::Format)));
    }

    #[test]
    fn refuses_a_write_left_unfinished() {
        let mut bytes = GAMES.to_vec();
        bytes[PAGE - 1] = 1;
        assert!(matches!(read(&bytes), Err(Error::Unfinished)));
    }

    #[test]
    fn a_damaged_file_is_an_error_never_a_panic() {
        for cut in (0..GAMES.len()).step_by(509) {
            let _ = read(&GAMES[..cut]);
        }
        for at in (0..GAMES.len()).step_by(37) {
            let mut bytes = GAMES.to_vec();
            bytes[at] = 0xFF;
            let _ = documents(Cursor::new(&bytes), |d| drop(fields(d)));
        }
    }

    #[test]
    fn a_looping_chain_of_pages_stops() {
        let mut bytes = GAMES.to_vec();
        for page in bytes.as_chunks_mut::<PAGE>().0.iter_mut().filter(|p| p[4] == KIND_EXTEND) {
            let id: [u8; 4] = page[..4].try_into().unwrap();
            page[9..13].copy_from_slice(&id);
        }
        assert!(matches!(read(&bytes), Err(Error::Format)));
    }
}
