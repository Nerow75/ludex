#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Value<'a> {
    Int(u64),
    Bytes(&'a [u8]),
    Fixed,
}

fn varint(data: &[u8], at: &mut usize) -> Option<u64> {
    let mut value = 0u64;
    for shift in (0..64).step_by(7) {
        let byte = *data.get(*at)?;
        *at += 1;
        value |= u64::from(byte & 0x7f) << shift;
        if byte & 0x80 == 0 {
            return Some(value);
        }
    }
    None
}

fn take<'a>(data: &'a [u8], at: &mut usize, len: usize) -> Option<&'a [u8]> {
    let end = at.checked_add(len)?;
    let slice = data.get(*at..end)?;
    *at = end;
    Some(slice)
}

pub fn fields(data: &[u8]) -> Option<Vec<(u64, Value<'_>)>> {
    let mut at = 0;
    let mut list = Vec::new();
    while at < data.len() {
        let tag = varint(data, &mut at)?;
        let value = match tag & 7 {
            0 => Value::Int(varint(data, &mut at)?),
            1 => take(data, &mut at, 8).map(|_| Value::Fixed)?,
            2 => {
                let len = usize::try_from(varint(data, &mut at)?).ok()?;
                Value::Bytes(take(data, &mut at, len)?)
            }
            5 => take(data, &mut at, 4).map(|_| Value::Fixed)?,
            _ => return None,
        };
        if tag >> 3 == 0 {
            return None;
        }
        list.push((tag >> 3, value));
    }
    Some(list)
}

pub fn int(list: &[(u64, Value<'_>)], field: u64) -> Option<u64> {
    list.iter().find_map(|(n, v)| match v {
        Value::Int(i) if *n == field => Some(*i),
        _ => None,
    })
}

pub fn bytes<'a>(list: &[(u64, Value<'a>)], field: u64) -> Option<&'a [u8]> {
    list.iter().find_map(|(n, v)| match v {
        Value::Bytes(b) if *n == field => Some(*b),
        _ => None,
    })
}

#[cfg(test)]
pub mod write {
    pub fn varint(mut value: u64) -> Vec<u8> {
        let mut out = Vec::new();
        while value >= 0x80 {
            out.push((value as u8 & 0x7f) | 0x80);
            value >>= 7;
        }
        out.push(value as u8);
        out
    }

    pub fn int(field: u64, value: u64) -> Vec<u8> {
        [varint(field << 3), varint(value)].concat()
    }

    pub fn bytes(field: u64, value: &[u8]) -> Vec<u8> {
        [varint(field << 3 | 2), varint(value.len() as u64), value.to_vec()].concat()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_every_wire_type() {
        let data = [write::int(1, 4865), write::bytes(3, b"abc"), vec![5 << 3 | 5, 1, 2, 3, 4], vec![6 << 3 | 1, 1, 2, 3, 4, 5, 6, 7, 8]].concat();
        let list = fields(&data).unwrap();
        assert_eq!(list.len(), 4);
        assert_eq!(int(&list, 1), Some(4865));
        assert_eq!(bytes(&list, 3), Some(b"abc".as_slice()));
        assert_eq!(int(&list, 3), None);
    }

    #[test]
    fn cut_or_hostile_data_never_panics() {
        let data = [write::int(1, 4865), write::bytes(3, b"abc")].concat();
        for end in 0..data.len() {
            let _ = fields(&data[..end]);
        }
        assert!(fields(&[3 << 3 | 2, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01]).is_none());
        assert!(fields(&[0x80; 12]).is_none());
        assert!(fields(&[1 << 3 | 3]).is_none());
        assert!(fields(&[0, 1]).is_none());
    }
}
