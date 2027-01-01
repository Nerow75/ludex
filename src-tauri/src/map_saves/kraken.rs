//! Décompression Oodle Kraken, pour les sauvegardes de Hogwarts Legacy. Réécrite depuis
//! oozextract et hogwarts-legacy-save-map (MIT, voir `LICENCES.md`). Tout accès est vérifié :
//! un fichier abîmé donne `None`, jamais un arrêt de Ludex.

const BLOCK: usize = 0x40000;
const CHUNK: usize = 0x20000;
/// Plus grand morceau intermédiaire que le format prévoit.
const PART: usize = 1 << 20;
/// Un morceau peut en contenir d'autres : au-delà, le fichier est piégé.
const DEPTH: u8 = 8;

fn check(ok: bool) -> Option<()> {
    ok.then_some(())
}

fn be(s: &[u8], p: usize, n: usize) -> Option<usize> {
    Some(s.get(p..p.checked_add(n)?)?.iter().fold(0, |v, b| v << 8 | usize::from(*b)))
}

fn le16(s: &[u8], p: usize) -> Option<usize> {
    Some(usize::from(*s.get(p)?) | usize::from(*s.get(p + 1)?) << 8)
}

fn zigzag(v: i64) -> i64 {
    -(v & 1) ^ (v >> 1)
}

/// Bits lus depuis le haut de chaque octet ; `back` part de la fin. Des zéros après le bout.
struct Bits<'a> {
    s: &'a [u8],
    back: bool,
    pos: usize,
}

impl<'a> Bits<'a> {
    fn new(s: &'a [u8], back: bool) -> Self {
        Bits { s, back, pos: 0 }
    }

    fn byte(&self, i: usize) -> u64 {
        let at = if self.back { self.s.len().wrapping_sub(i + 1) } else { i };
        self.s.get(at).copied().unwrap_or(0).into()
    }

    fn peek(&self) -> u32 {
        let i = self.pos >> 3;
        let v = (0..5).fold(0, |v, k| v << 8 | self.byte(i + k));
        (v << (self.pos & 7) >> 8) as u32
    }

    fn read(&mut self, n: u32) -> i64 {
        if n == 0 {
            return 0;
        }
        let v = self.peek() >> 32u32.saturating_sub(n);
        self.pos += n as usize;
        v.into()
    }

    fn zeros(&self, max: u32) -> Option<u32> {
        Some(self.peek().leading_zeros()).filter(|n| *n <= max)
    }

    fn gamma(&mut self) -> Option<i64> {
        let n = self.zeros(7)?;
        Some(self.read(2 * n + 2) - 1)
    }

    fn length(&mut self) -> Option<i64> {
        let n = self.zeros(12)?;
        self.pos += n as usize;
        Some(self.read(n + 7) - 64)
    }

    fn distance(&mut self, v: u8) -> i64 {
        let code = i64::from(v);
        if v >= 0xf0 {
            let n = u32::from(v) - 0xec;
            let top = (1 << n) + self.read(n);
            return 8_322_816 + top * 4096 + self.read(12);
        }
        let n = (u32::from(v) >> 4) + 4;
        ((1 << n) + self.read(n)) * 16 + (code & 15) - 248
    }

    fn scaled(&mut self, v: u8) -> Option<i64> {
        let n = u32::from(v >> 3);
        check(n <= 26)?;
        Some(((8 + i64::from(v & 7)) << n) + self.read(n) - 8)
    }

    fn used(&self) -> usize {
        (self.pos + 7) >> 3
    }

    fn over(&self) -> bool {
        self.pos >= self.s.len() * 8
    }
}

/// Bits lus depuis le bas de chaque octet.
struct LowBits<'a> {
    s: &'a [u8],
    at: usize,
    back: bool,
    buf: u32,
    n: u32,
    count: usize,
}

impl<'a> LowBits<'a> {
    fn new(s: &'a [u8], at: usize, back: bool) -> Self {
        LowBits { s, at, back, buf: 0, n: 0, count: 0 }
    }

    fn fill(&mut self) {
        while self.n < 12 {
            if self.back {
                self.at = self.at.wrapping_sub(1);
            }
            self.buf |= u32::from(self.s.get(self.at).copied().unwrap_or(0)) << self.n;
            if !self.back {
                self.at += 1;
            }
            self.n += 8;
        }
    }

    /// `n` ne dépasse jamais 11, et `fill` garde au moins 12 bits.
    fn skip(&mut self, n: u8) {
        self.buf >>= n;
        self.n = self.n.saturating_sub(n.into());
        self.count += usize::from(n);
    }

    fn read(&mut self, n: u8) -> usize {
        self.fill();
        let v = self.buf & ((1 << n) - 1);
        self.skip(n);
        v as usize
    }

    fn used(&self) -> usize {
        (self.count + 7) >> 3
    }
}

fn fluff(b: &mut Bits, n: usize) -> usize {
    if n >= 256 {
        return 0;
    }
    let x = 2 * (257 - n).min(n) as u32;
    let y = 32 - (x - 1).leading_zeros();
    let v = b.peek() >> (32 - y);
    let z = (1 << y) - x;
    if v >> 1 >= z {
        b.pos += y as usize;
        return (v - z) as usize;
    }
    b.pos += y as usize - 1;
    (v >> 1) as usize
}

fn rice(b: &mut Bits, n: usize) -> Option<Vec<u32>> {
    let mut out = Vec::with_capacity(n);
    while out.len() < n {
        let mut v = 0;
        while b.read(1) == 0 {
            v += 1;
            check(!b.over())?;
        }
        out.push(v);
    }
    Some(out)
}

/// Les symboles présents, dans l'ordre.
fn symbols(b: &mut Bits, n: usize, extra: &[u32]) -> Option<Vec<u8>> {
    fn gap(b: &mut Bits, v: u32) -> Option<usize> {
        check(v < 8)?;
        Some(b.read(v + 1) as usize + (2 << v) - 1)
    }
    fn run(out: &mut Vec<u8>, sym: &mut usize, count: usize) -> Option<()> {
        check(count > 0 && *sym + count <= 256)?;
        out.extend((*sym..*sym + count).map(|s| s as u8));
        *sym += count;
        Some(())
    }
    let (mut out, mut sym, mut rest) = (Vec::new(), 0, extra);
    if let (1, Some((first, tail))) = (extra.len() & 1, extra.split_first()) {
        sym = gap(b, *first)?;
        rest = tail;
    }
    for pair in rest.chunks_exact(2) {
        check(pair[0] < 9)?;
        let count = b.read(pair[0]) as usize + (1 << pair[0]);
        run(&mut out, &mut sym, count)?;
        sym += gap(b, pair[1])?;
    }
    let left = n.checked_sub(out.len())?;
    run(&mut out, &mut sym, left)?;
    Some(out)
}

/// Longueurs des codes de Huffman : une liste de symboles par longueur.
fn codes(b: &mut Bits) -> Option<[Vec<u8>; 12]> {
    let mut by: [Vec<u8>; 12] = Default::default();
    let mut add = |len: i64, sym: u8| {
        check((1..=11).contains(&len))?;
        by[len as usize].push(sym);
        Some(())
    };
    if b.read(1) == 1 {
        check(b.read(1) == 0)?;
        let low = b.read(2) as u32;
        let n = b.read(8) as usize + 1;
        let f = fluff(b, n);
        let r = rice(b, n + f)?;
        let (codes, extra) = r.split_at_checked(n)?;
        let raw: Vec<i64> = codes.iter().map(|v| i64::from(*v) << low | b.read(low)).collect();
        let mut sum = 30;
        for (v, sym) in raw.into_iter().map(zigzag).zip(symbols(b, n, extra)?) {
            add(v + (sum >> 2) + 1, sym)?;
            sum += v;
        }
    } else if b.read(1) == 1 {
        let low = b.read(2) as u32;
        let min = 1u32 << (31 - (20 >> low));
        let (mut sym, mut avg, mut skip) = (0i64, 32i64, b.read(1) == 1);
        while sym < 256 {
            if !skip {
                sym += b.gamma()?;
                if sym >= 256 {
                    break;
                }
            }
            skip = false;
            let n = b.gamma()?;
            check(n > 0 && sym + n <= 256)?;
            for _ in 0..n {
                check(b.peek() >= min)?;
                let z = b.zeros(31)?;
                let v = b.read(z + low + 1) + (i64::from(z) - 1) * (1 << low);
                let len = zigzag(v) + ((avg + 2) >> 2);
                avg = len + ((3 * avg + 2) >> 2);
                add(len, sym as u8)?;
                sym += 1;
            }
        }
        check(sym == 256)?;
    } else {
        let n = b.read(8);
        check(n > 0)?;
        if n == 1 {
            add(1, b.read(8) as u8)?;
        } else {
            let w = b.read(3) as u32;
            check(w <= 4)?;
            for _ in 0..n {
                let sym = b.read(8) as u8;
                add(b.read(w) + 1, sym)?;
            }
        }
    }
    Some(by)
}

fn huffman(s: &[u8], size: usize, four: bool) -> Option<Vec<u8>> {
    let mut b = Bits::new(s, false);
    let by = codes(&mut b)?;
    let mut out = vec![0; size];
    let mut all = by.iter().flatten();
    if let (Some(only), None) = (all.next(), all.next()) {
        out.fill(*only);
        return Some(out);
    }
    // Longueur et symbole de chaque suite de 11 bits.
    let mut table = [(0u8, 0u8); 2048];
    let mut slot = 0u16;
    for (n, list) in by.iter().enumerate() {
        for sym in list {
            for _ in 0..2048 >> n {
                check(slot < 2048)?;
                *table.get_mut(usize::from(slot.reverse_bits() >> 5))? = (n as u8, *sym);
                slot += 1;
            }
        }
    }
    check(slot == 2048)?;
    // Trois suites mêlées : en avant depuis `a`, en arrière depuis `z`, en avant depuis `m`.
    let mut part = |a: usize, m: usize, z: usize, from: usize, to: usize| {
        check(a <= m && m <= z && z <= s.len())?;
        let mut used = [0; 3];
        for (k, (at, back)) in [(a, false), (z, true), (m, false)].into_iter().enumerate() {
            let mut r = LowBits::new(s, at, back);
            for o in out.get_mut(from..to)?.iter_mut().skip(k).step_by(3) {
                r.fill();
                let (len, sym) = table[(r.buf & 2047) as usize];
                *o = sym;
                r.skip(len);
            }
            used[k] = r.used();
        }
        check(a + used[0] == m && m + used[2] + used[1] == z)
    };
    let p = b.used();
    if four {
        let half = size.div_ceil(2);
        let mid = p + 3 + (le16(s, p)? | usize::from(*s.get(p + 2)?) << 16);
        part(p + 5, p + 5 + le16(s, p + 3)?, mid, 0, half)?;
        part(mid + 2, mid + 2 + le16(s, mid)?, s.len(), half, size)?;
    } else {
        part(p + 2, p + 2 + le16(s, p)?, s.len(), 0, size)?;
    }
    Some(out)
}

#[derive(Clone, Copy, Default)]
struct State {
    sym: u8,
    bits: u8,
    base: u16,
}

fn tans(s: &[u8], size: usize) -> Option<Vec<u8>> {
    check(s.len() >= 8 && size >= 5)?;
    let mut b = Bits::new(s, false);
    check(b.read(1) == 0)?;
    let log = b.read(2) as u32 + 8;
    let all = 1i64 << log;
    let (mut ones, mut more, mut sum) = (Vec::new(), Vec::new(), 0i64);
    let mut add = |sym: u8, w: i64, sum: &mut i64| {
        check(w > 0 && w <= all)?;
        if w == 1 { ones.push(sym) } else { more.push((sym, w as u32)) }
        *sum += w;
        Some(())
    };
    if b.read(1) == 1 {
        let q = b.read(3) as u32;
        let n = b.read(8) as usize + 1;
        let f = fluff(&mut b, n);
        let r = rice(&mut b, n + f)?;
        let (codes, extra) = r.split_at_checked(n)?;
        let mut avg = 6i64;
        for (sym, e) in symbols(&mut b, n, extra)?.into_iter().zip(codes) {
            let e = e.checked_add(q)?;
            check(e <= 15)?;
            let mut v = b.read(e) + (1 << e) - (1 << q);
            let d = avg >> 2;
            let lim = 2 * d;
            if v <= lim {
                v = d + zigzag(v);
            }
            avg += lim.min(v) - d;
            add(sym, v + 1, &mut sum)?;
        }
    } else {
        let n = b.read(3) + 1;
        let w = b.read(log.ilog2() + 1) as u32;
        check(w > 0 && w <= log)?;
        let mut weight = 0;
        for _ in 0..n {
            let sym = b.read(8) as u8;
            weight += b.read(w);
            add(sym, weight, &mut sum)?;
        }
        let last = b.read(8) as u8;
        add(last, all - sum, &mut sum)?;
        ones.sort_unstable();
        more.sort_by_key(|(sym, _)| *sym);
    }
    check(sum == all)?;

    let mut table = vec![State::default(); all as usize];
    let mut put = |i: usize, sym: u8, bits: u32, w: u32| {
        *table.get_mut(i)? = State { sym, bits: bits as u8, base: (w & (all as u32 - 1)) as u16 };
        Some(())
    };
    let free = (all as usize).checked_sub(ones.len())?;
    for (i, sym) in ones.iter().enumerate() {
        put(free + i, *sym, log, 0)?;
    }
    let mut at = [0usize; 4];
    for j in 1..4 {
        at[j] = at[j - 1] + (free >> 2) + usize::from((free & 3) >= j);
    }
    let mut seen = 0u32;
    for (sym, w) in more {
        if w > 4 {
            let mut z = log - w.ilog2();
            let mut left = (2 << w.ilog2()) - w;
            let mut v = w << z;
            for (j, at) in at.iter_mut().enumerate() {
                for _ in 0..(w + (seen.wrapping_sub(j as u32 + 1) & 3)) >> 2 {
                    if left == 0 {
                        z = z.checked_sub(1)?;
                        v = 0;
                    }
                    left = left.wrapping_sub(1);
                    put(*at, sym, z, v)?;
                    *at += 1;
                    v += 1 << z;
                }
            }
        } else {
            let mut m = ((1u32 << w) - 1) << (seen & 3);
            m |= m >> 4;
            for i in w..2 * w {
                let n = log - i.ilog2();
                let at = at.get_mut(m.trailing_zeros() as usize)?;
                put(*at, sym, n, i << n)?;
                *at += 1;
                m &= m.wrapping_sub(1);
            }
        }
        seen += w;
    }

    let p = b.used();
    let (mut f, mut r) = (LowBits::new(s, p, false), LowBits::new(s, s.len(), true));
    let log = log as u8;
    let mut st = [f.read(log), r.read(log), f.read(log), r.read(log), f.read(log)];
    let mut out = vec![0; size];
    let (body, tail) = out.split_at_mut(size - 5);
    for (i, o) in body.iter_mut().enumerate() {
        let state = table.get(st[i % 5])?;
        *o = state.sym;
        let from = if i % 10 < 5 { &mut f } else { &mut r };
        st[i % 5] = usize::from(state.base) + from.read(state.bits);
    }
    check(p + f.used() + r.used() == s.len())?;
    for (o, state) in tail.iter_mut().zip(st) {
        *o = state.try_into().ok()?;
    }
    Some(out)
}

fn runs(s: &[u8], size: usize, depth: u8) -> Option<Vec<u8>> {
    let first = *s.first()?;
    if s.len() == 1 {
        return Some(vec![first; size]);
    }
    let unpacked;
    let (s, mut p) = if first == 0 {
        (s, 1)
    } else {
        let (mut head, used) = entropy(s, PART, depth)?;
        head.extend(s.get(used..)?);
        unpacked = head;
        (unpacked.as_slice(), 0)
    };
    let (mut out, mut end, mut fill) = (Vec::with_capacity(size), s.len(), 0);
    while p < end {
        let c = usize::from(*s.get(end - 1)?);
        if c == 1 {
            fill = *s.get(p)?;
            p += 1;
            end -= 1;
            continue;
        }
        let (copy, rep);
        if c == 0 || c > 0x2f {
            end -= 1;
            (copy, rep) = (!c & 15, c >> 4);
        } else {
            end = end.checked_sub(2)?;
            let v = le16(s, end)?;
            (copy, rep) = match c {
                16.. => ((v - 4096) & 63, (v - 4096) >> 6),
                9.. => (0, (v - 0x8ff) * 128),
                _ => ((v - 511) * 64, 0),
            };
        }
        check(p + copy <= end && out.len() + copy + rep <= size)?;
        out.extend(s.get(p..p + copy)?);
        p += copy;
        out.resize(out.len() + rep, fill);
    }
    check(p == end && out.len() == size)?;
    Some(out)
}

fn nested(s: &[u8], size: usize, depth: u8) -> Option<Vec<u8>> {
    let mut p = 1;
    let next = |p: &mut usize, max: usize| {
        let (part, used) = entropy(s.get(*p..)?, max, depth)?;
        *p += used;
        Some(part)
    };
    let first = *s.first()?;
    let mut out = Vec::with_capacity(size);
    if first < 128 {
        check(first >= 2)?;
        for _ in 0..first {
            let part = next(&mut p, size - out.len())?;
            out.extend(part);
        }
        check(p == s.len())?;
        return Some(out);
    }
    let n = usize::from(first & 63);
    if n == 0 {
        let part = next(&mut p, size)?;
        check(p == s.len())?;
        return Some(part);
    }
    let parts = (0..n).map(|_| next(&mut p, PART)).collect::<Option<Vec<_>>>()?;
    let q = le16(s, p)?;
    p += 2;
    let mut which = next(&mut p, PART)?;
    let lens: Vec<u8> = if q >> 15 == 1 {
        let lens = which.iter().map(|x| x >> 4).collect();
        which.iter_mut().for_each(|x| *x &= 15);
        lens
    } else {
        let lens = next(&mut p, which.len())?;
        check(lens.len() + 1 == which.len())?;
        lens
    };
    check(p + (q & 0x3fff) == s.len())?;
    let (mut f, mut r) = (Bits::new(&s[p..], false), Bits::new(&s[p..], true));
    let mut sizes = Vec::with_capacity(lens.len());
    for (i, x) in lens.into_iter().enumerate() {
        check(x <= 16)?;
        let from = if i & 1 == 1 { &mut r } else { &mut f };
        sizes.push((1usize << x) + from.read(x.into()) as usize);
    }
    let mut left: Vec<&[u8]> = parts.iter().map(Vec::as_slice).collect();
    for (i, w) in which.iter().enumerate() {
        let Some(w) = usize::from(*w).checked_sub(1) else {
            check(i + 1 == which.len())?;
            continue;
        };
        let from = left.get_mut(w)?;
        let (taken, rest) = from.split_at_checked(*sizes.get(i)?)?;
        check(out.len() + taken.len() <= size)?;
        out.extend(taken);
        *from = rest;
    }
    check(left.iter().all(|l| l.is_empty()))?;
    Some(out)
}

/// Un tableau compressé au début de `s` : ce qu'il contient, et sa place dans `s`.
fn entropy(s: &[u8], max: usize, depth: u8) -> Option<(Vec<u8>, usize)> {
    let depth = depth.checked_sub(1)?;
    let first = usize::from(*s.first()?);
    let (kind, short) = (first >> 4 & 7, first >= 128);
    if kind == 0 {
        let (n, p) = if short { (be(s, 0, 2)? & 0xfff, 2) } else { (be(s, 0, 3)?, 3) };
        check(n <= max)?;
        return Some((s.get(p..p + n)?.to_vec(), p + n));
    }
    let (n, size, p);
    if short {
        let v = be(s, 0, 3)?;
        n = v & 1023;
        size = n + (v >> 10 & 1023) + 1;
        p = 3;
    } else {
        let v = be(s, 1, 4)?;
        n = v & 0x3ffff;
        size = ((v >> 18 | first << 14) & 0x3ffff) + 1;
        p = 5;
        check(n < size)?;
    }
    check(n > 0 && size <= max)?;
    let body = s.get(p..p + n)?;
    let out = match kind {
        1 => tans(body, size),
        2 => huffman(body, size, false),
        3 => runs(body, size, depth),
        4 => huffman(body, size, true),
        5 => nested(body, size, depth),
        _ => None,
    }?;
    check(out.len() == size)?;
    Some((out, p + n))
}

/// Un morceau de 128 Ko au plus, écrit dans `out` à partir de `o`. `fresh` : il commence par huit octets tels quels.
fn chunk(s: &[u8], out: &mut [u8], mut o: usize, size: usize, mode: usize, fresh: bool) -> Option<()> {
    check(mode < 2 && s.len() >= 13)?;
    let stop = o + size;
    let out = out.get_mut(..stop)?;
    let mut p = 0;
    if fresh {
        out.get_mut(o..o + 8)?.copy_from_slice(s.get(..8)?);
        (o, p) = (o + 8, 8);
    }
    let next = |p: &mut usize, max: usize| {
        let (part, used) = entropy(s.get(*p..)?, max, DEPTH)?;
        *p += used;
        Some(part)
    };
    let literals = next(&mut p, size)?;
    let commands = next(&mut p, size)?;
    let mut scale = 0;
    if let Some(v) = s.get(p).filter(|v| **v >= 128) {
        scale = i64::from(*v) - 127;
        p += 1;
    }
    let far = next(&mut p, commands.len())?;
    let low = if scale > 1 { Some(next(&mut p, far.len())?) } else { None };
    check(low.as_ref().is_none_or(|l| l.len() == far.len()))?;
    let lengths = next(&mut p, size >> 2)?;
    let rest = s.get(p..)?;
    let (mut f, mut r) = (Bits::new(rest, false), Bits::new(rest, true));
    let z = r.zeros(18)?;
    r.pos += z as usize;
    let long_count = r.read(z + 1) - 1;
    check(long_count <= 512)?;

    let mut offsets = Vec::with_capacity(far.len());
    for (i, v) in far.iter().enumerate() {
        let from = if i & 1 == 1 { &mut r } else { &mut f };
        let d = match (&low, scale) {
            (_, 0) => from.distance(*v),
            (Some(low), _) => from.scaled(*v)? * scale + i64::from(low[i]),
            (None, _) => from.scaled(*v)?,
        };
        offsets.push(usize::try_from(d).ok()?);
    }
    let mut long = Vec::new();
    for i in 0..long_count {
        long.push(usize::try_from(if i & 1 == 1 { r.length()? } else { f.length()? }).ok()?);
    }
    check(f.used() + r.used() == rest.len())?;
    let mut long = long.into_iter();
    let lengths = lengths.iter().map(|v| if *v == 255 { Some(long.next()? + 258) } else { Some(usize::from(*v) + 3) }).collect::<Option<Vec<_>>>()?;
    check(long.next().is_none())?;

    let (mut lit, mut offsets, mut lengths) = (literals.as_slice(), offsets.into_iter(), lengths.into_iter());
    let mut recent = [8usize; 3];
    let put = |out: &mut [u8], o: &mut usize, lit: &mut &[u8], n: usize, last: usize| {
        let (taken, rest) = lit.split_at_checked(n)?;
        *lit = rest;
        if mode == 1 {
            out.get_mut(*o..*o + n)?.copy_from_slice(taken);
        } else {
            check(last <= *o && *o + n <= out.len())?;
            for (i, v) in taken.iter().enumerate() {
                out[*o + i] = v.wrapping_add(out[*o + i - last]);
            }
        }
        *o += n;
        Some(())
    };
    for x in commands {
        let n = if x & 3 == 3 { lengths.next()? } else { usize::from(x & 3) };
        put(out, &mut o, &mut lit, n, recent[0])?;
        let d = match x >> 6 {
            3 => {
                let d = offsets.next()?;
                recent = [d, recent[0], recent[1]];
                d
            }
            k => {
                recent[..=usize::from(k)].rotate_right(1);
                recent[0]
            }
        };
        let m = usize::from(x >> 2 & 15);
        let n = if m == 15 { 14 + lengths.next()? } else { m + 2 };
        check(d > 0 && d <= o && o + n <= stop)?;
        if d >= n {
            out.copy_within(o - d..o - d + n, o);
        } else {
            for i in o..o + n {
                out[i] = out[i - d];
            }
        }
        o += n;
    }
    check(offsets.next().is_none() && lengths.next().is_none() && lit.len() == stop - o)?;
    let n = stop - o;
    put(out, &mut o, &mut lit, n, recent[0])
}

/// Un bloc entier, qui donne `size` octets.
pub fn unpack(s: &[u8], size: usize) -> Option<Vec<u8>> {
    let mut out = vec![0; size];
    let (mut p, mut o) = (0, 0);
    while o < size {
        let stop = size.min(o + BLOCK);
        let (h, t) = (*s.get(p)?, *s.get(p + 1)?);
        p += 2;
        check(h & 0x3f == 12 && t & 127 == 6)?;
        if h & 64 != 0 {
            out[o..stop].copy_from_slice(s.get(p..p + stop - o)?);
            p += stop - o;
            o = stop;
            continue;
        }
        let v = be(s, p, 3)?;
        let n = (v & 0x3ffff) + 1;
        p += 3;
        if n == BLOCK {
            check(v >> 18 == 1)?;
            out[o..stop].fill(*s.get(p)?);
            p += 1;
            o = stop;
            continue;
        }
        if t & 128 != 0 {
            p += 3; // somme de contrôle
        }
        let block = s.get(p..p + n)?;
        p += n;
        if n == stop - o {
            out[o..stop].copy_from_slice(block);
            o = stop;
            continue;
        }
        let (mut q, start) = (0, o);
        while o < stop {
            let size = (stop - o).min(CHUNK);
            let head = be(block, q, 3)?;
            if head < 0x80_0000 {
                let (part, used) = entropy(block.get(q..)?, size, DEPTH)?;
                out.get_mut(o..o + size).filter(|o| o.len() == part.len())?.copy_from_slice(&part);
                q += used;
            } else {
                let (used, mode) = (head & 0x7ffff, head >> 19 & 15);
                q += 3;
                let body = block.get(q..q + used)?;
                check(used <= size)?;
                if used < size {
                    let fresh = o == 0 || (h & 128 != 0 && o == start);
                    chunk(body, &mut out, o, size, mode, fresh)?;
                } else {
                    check(mode == 0)?;
                    out[o..o + size].copy_from_slice(body);
                }
                q += used;
            }
            o += size;
        }
        check(q == block.len())?;
    }
    Some(out)
}
