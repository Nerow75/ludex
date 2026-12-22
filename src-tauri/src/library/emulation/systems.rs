//! Consoles reconnues : extensions propres, mots de dossier et dépôt d'images libretro.

/// Une console émulée.
#[derive(Debug)]
pub struct System {
    /// Identifiant stable (ids des jeux, réglages) : `snes`, `ps2`, `switch`…
    pub id: &'static str,
    /// Nom affiché, le même en français et en anglais (noms propres).
    pub name: &'static str,
    /// Extensions qui ne désignent que cette console (en minuscules, sans le point).
    pub exts: &'static [&'static str],
    /// Mots d'un nom de dossier qui annoncent cette console (lettres et chiffres en minuscules).
    pub hints: &'static [&'static str],
    /// Dépôt `libretro-thumbnails` de ses jaquettes (`retro_art.rs`).
    pub repo: Option<&'static str>,
}

pub const SYSTEMS: &[System] = &[
    System { id: "nes", name: "NES", exts: &["nes", "fds", "unf", "unif"], hints: &["nes", "famicom", "nintendoentertainmentsystem", "fds", "famicomdisksystem"], repo: Some("Nintendo_-_Nintendo_Entertainment_System") },
    System { id: "snes", name: "Super Nintendo", exts: &["sfc", "smc", "fig", "swc", "bs"], hints: &["snes", "superfamicom", "supernintendo", "supernes", "sfc", "snesna", "supernintendoentertainmentsystem"], repo: Some("Nintendo_-_Super_Nintendo_Entertainment_System") },
    System { id: "n64", name: "Nintendo 64", exts: &["n64", "z64", "v64"], hints: &["n64", "nintendo64"], repo: Some("Nintendo_-_Nintendo_64") },
    System { id: "gb", name: "Game Boy", exts: &["gb"], hints: &["gb", "gameboy", "sgb"], repo: Some("Nintendo_-_Game_Boy") },
    System { id: "gbc", name: "Game Boy Color", exts: &["gbc"], hints: &["gbc", "gameboycolor", "gameboycolour"], repo: Some("Nintendo_-_Game_Boy_Color") },
    System { id: "gba", name: "Game Boy Advance", exts: &["gba"], hints: &["gba", "gameboyadvance"], repo: Some("Nintendo_-_Game_Boy_Advance") },
    System { id: "nds", name: "Nintendo DS", exts: &["nds", "dsi"], hints: &["nds", "ds", "nintendods", "nintendodsi", "dsi"], repo: Some("Nintendo_-_Nintendo_DS") },
    System { id: "n3ds", name: "Nintendo 3DS", exts: &["3ds", "cci", "cxi"], hints: &["3ds", "n3ds", "nintendo3ds"], repo: Some("Nintendo_-_Nintendo_3DS") },
    System { id: "gc", name: "GameCube", exts: &["gcm"], hints: &["gc", "gcn", "ngc", "gamecube"], repo: Some("Nintendo_-_GameCube") },
    System { id: "wii", name: "Wii", exts: &["wbfs"], hints: &["wii"], repo: Some("Nintendo_-_Wii") },
    System { id: "wiiu", name: "Wii U", exts: &["wua", "wud", "wux", "rpx"], hints: &["wiiu"], repo: Some("Nintendo_-_Wii_U") },
    System { id: "switch", name: "Nintendo Switch", exts: &["nsp", "xci", "nsz", "xcz"], hints: &["switch", "nsw", "nintendoswitch"], repo: None },
    System { id: "ps1", name: "PlayStation", exts: &[], hints: &["ps1", "psx", "psone", "playstation", "playstation1"], repo: Some("Sony_-_PlayStation") },
    System { id: "ps2", name: "PlayStation 2", exts: &[], hints: &["ps2", "playstation2"], repo: Some("Sony_-_PlayStation_2") },
    System { id: "psp", name: "PSP", exts: &[], hints: &["psp", "playstationportable"], repo: Some("Sony_-_PlayStation_Portable") },
    System { id: "ps3", name: "PlayStation 3", exts: &[], hints: &["ps3", "playstation3"], repo: Some("Sony_-_PlayStation_3") },
    System { id: "xbox", name: "Xbox", exts: &[], hints: &["xbox", "ogxbox"], repo: Some("Microsoft_-_Xbox") },
    System { id: "md", name: "Mega Drive", exts: &["md", "gen", "smd"], hints: &["md", "megadrive", "genesis", "megadrivegenesis"], repo: Some("Sega_-_Mega_Drive_-_Genesis") },
    System { id: "sms", name: "Master System", exts: &["sms"], hints: &["sms", "mastersystem", "mark3"], repo: Some("Sega_-_Master_System_-_Mark_III") },
    System { id: "gg", name: "Game Gear", exts: &["gg"], hints: &["gg", "gamegear"], repo: Some("Sega_-_Game_Gear") },
    System { id: "saturn", name: "Saturn", exts: &[], hints: &["saturn", "segasaturn"], repo: Some("Sega_-_Saturn") },
    System { id: "dreamcast", name: "Dreamcast", exts: &["gdi", "cdi"], hints: &["dc", "dreamcast"], repo: Some("Sega_-_Dreamcast") },
    System { id: "pce", name: "PC Engine", exts: &["pce"], hints: &["pce", "pcengine", "turbografx", "turbografx16", "tg16", "tgcd", "pcenginecd", "turbografxcd"], repo: Some("NEC_-_PC_Engine_-_TurboGrafx_16") },
    System { id: "a2600", name: "Atari 2600", exts: &["a26"], hints: &["atari2600", "a2600", "2600"], repo: Some("Atari_-_2600") },
    System { id: "supergrafx", name: "SuperGrafx", exts: &["sgx"], hints: &["supergrafx"], repo: Some("NEC_-_PC_Engine_SuperGrafx") },
    System { id: "pcfx", name: "PC-FX", exts: &[], hints: &["pcfx"], repo: Some("NEC_-_PC-FX") },
    System { id: "arcade", name: "Arcade", exts: &[], hints: &["=arcade", "jeuxarcade", "arcadegames", "arcaderoms", "romsarcade", "mame", "hbmame", "fbneo", "fbneoarcadegames", "finalburnneo", "fbalpha", "finalburnalpha", "fba", "cps", "cps1", "cps2", "cps3"], repo: Some("MAME") },
    System { id: "neogeo", name: "Neo Geo", exts: &["neo"], hints: &["neogeo", "neogeoaes", "neogeomvs"], repo: Some("SNK_-_Neo_Geo") },
    System { id: "neogeocd", name: "Neo Geo CD", exts: &[], hints: &["neogeocd"], repo: Some("SNK_-_Neo_Geo_CD") },
    System { id: "ngp", name: "Neo Geo Pocket", exts: &["ngp"], hints: &["ngp", "neogeopocket"], repo: Some("SNK_-_Neo_Geo_Pocket") },
    System { id: "ngpc", name: "Neo Geo Pocket Color", exts: &["ngc", "ngpc", "npc"], hints: &["ngpc", "neogeopocketcolor", "neogeopocketcolour"], repo: Some("SNK_-_Neo_Geo_Pocket_Color") },
    System { id: "naomi", name: "Naomi", exts: &[], hints: &["naomi", "naomi2", "naomigd"], repo: Some("Sega_-_Naomi") },
    System { id: "atomiswave", name: "Atomiswave", exts: &[], hints: &["atomiswave"], repo: Some("Atomiswave") },
    System { id: "model2", name: "Sega Model 2", exts: &[], hints: &["=model2", "segamodel2"], repo: Some("MAME") },
    System { id: "model3", name: "Sega Model 3", exts: &[], hints: &["=model3", "segamodel3"], repo: Some("MAME") },
    System { id: "segacd", name: "Mega-CD", exts: &[], hints: &["segacd", "megacd", "megacdsegacd", "megadrivecd"], repo: Some("Sega_-_Mega-CD_-_Sega_CD") },
    System { id: "s32x", name: "32X", exts: &["32x"], hints: &["32x", "sega32x", "megadrive32x", "genesis32x"], repo: Some("Sega_-_32X") },
    System { id: "sg1000", name: "SG-1000", exts: &["sg"], hints: &["sg1000"], repo: Some("Sega_-_SG-1000") },
    System { id: "vb", name: "Virtual Boy", exts: &["vb", "vboy"], hints: &["virtualboy"], repo: Some("Nintendo_-_Virtual_Boy") },
    System { id: "pokemini", name: "Pokémon Mini", exts: &[], hints: &["pokemini", "pokemonmini"], repo: Some("Nintendo_-_Pokemon_Mini") },
    System { id: "gw", name: "Game & Watch", exts: &["mgw"], hints: &["=gw", "gameandwatch", "gamewatch", "handheldelectronicgame"], repo: Some("Handheld_Electronic_Game") },
    System { id: "psvita", name: "PS Vita", exts: &[], hints: &["psvita", "=vita", "jeuxvita", "playstationvita"], repo: Some("Sony_-_PlayStation_Vita") },
    System { id: "ps4", name: "PlayStation 4", exts: &[], hints: &["ps4", "playstation4"], repo: Some("Sony_-_PlayStation_4") },
    System { id: "xbox360", name: "Xbox 360", exts: &["zar"], hints: &["xbox360", "x360"], repo: Some("Microsoft_-_Xbox_360") },
    System { id: "wswan", name: "WonderSwan", exts: &["ws", "pc2"], hints: &["wonderswan", "wswan"], repo: Some("Bandai_-_WonderSwan") },
    System { id: "wswanc", name: "WonderSwan Color", exts: &["wsc"], hints: &["wonderswancolor", "wonderswancolour", "wswanc"], repo: Some("Bandai_-_WonderSwan_Color") },
    System { id: "a5200", name: "Atari 5200", exts: &["a52"], hints: &["atari5200", "a5200", "=5200"], repo: Some("Atari_-_5200") },
    System { id: "a7800", name: "Atari 7800", exts: &["a78"], hints: &["atari7800", "a7800", "=7800"], repo: Some("Atari_-_7800") },
    System { id: "a800", name: "Atari 800", exts: &["atr", "atx"], hints: &["atari800", "atarixe", "atarixl", "atari8bit", "atari8bitfamily"], repo: Some("Atari_-_8-bit_Family") },
    System { id: "ast", name: "Atari ST", exts: &["msa", "stx"], hints: &["atarist"], repo: Some("Atari_-_ST") },
    System { id: "lynx", name: "Atari Lynx", exts: &["lyx"], hints: &["=lynx", "atarilynx"], repo: Some("Atari_-_Lynx") },
    System { id: "jaguar", name: "Atari Jaguar", exts: &["j64", "jag"], hints: &["=jaguar", "=jaguarcd", "atarijaguar", "atarijaguarcd"], repo: Some("Atari_-_Jaguar") },
    System { id: "coleco", name: "ColecoVision", exts: &["col"], hints: &["colecovision", "coleco"], repo: Some("Coleco_-_ColecoVision") },
    System { id: "intv", name: "Intellivision", exts: &[], hints: &["intellivision", "intv"], repo: Some("Mattel_-_Intellivision") },
    System { id: "vectrex", name: "Vectrex", exts: &["vec"], hints: &["vectrex"], repo: Some("GCE_-_Vectrex") },
    System { id: "o2em", name: "Videopac", exts: &[], hints: &["videopac", "odyssey2", "o2em"], repo: Some("Magnavox_-_Odyssey2") },
    System { id: "channelf", name: "Channel F", exts: &["chf"], hints: &["channelf", "fairchildchannelf"], repo: Some("Fairchild_-_Channel_F") },
    System { id: "supervision", name: "Supervision", exts: &[], hints: &["=supervision", "watarasupervision"], repo: Some("Watara_-_Supervision") },
    System { id: "3do", name: "3DO", exts: &[], hints: &["3do", "the3docompany3do"], repo: Some("The_3DO_Company_-_3DO") },
    System { id: "cdi", name: "CD-i", exts: &[], hints: &["cdi", "philipscdi", "cdimono1"], repo: Some("Philips_-_CD-i") },
    System { id: "c64", name: "Commodore 64", exts: &["d64", "g64", "t64", "d71", "d81", "crt", "p00"], hints: &["c64", "commodore64"], repo: Some("Commodore_-_64") },
    System { id: "vic20", name: "VIC-20", exts: &[], hints: &["vic20", "commodorevic20"], repo: Some("Commodore_-_VIC-20") },
    System { id: "plus4", name: "Commodore Plus/4", exts: &[], hints: &["=plus4", "commodoreplus4"], repo: Some("Commodore_-_Plus-4") },
    System { id: "amiga", name: "Amiga", exts: &["adf", "adz", "dms", "rp9"], hints: &["amiga", "commodoreamiga"], repo: Some("Commodore_-_Amiga") },
    System { id: "cd32", name: "Amiga CD32", exts: &[], hints: &["cd32", "amigacd32", "commodoreamigacd32"], repo: Some("Commodore_-_CD32") },
    System { id: "cdtv", name: "Commodore CDTV", exts: &[], hints: &["cdtv", "amigacdtv", "commodorecdtv", "commodoreamigacdtv"], repo: Some("Commodore_-_CDTV") },
    System { id: "cpc", name: "Amstrad CPC", exts: &["cpr", "cdt"], hints: &["cpc", "amstradcpc", "gx4000", "amstradgx4000"], repo: Some("Amstrad_-_CPC") },
    System { id: "zx", name: "ZX Spectrum", exts: &["tzx", "z80", "trd", "scl", "szx"], hints: &["=spectrum", "zxspectrum"], repo: Some("Sinclair_-_ZX_Spectrum") },
    System { id: "zx81", name: "ZX81", exts: &[], hints: &["zx81"], repo: Some("Sinclair_-_ZX_81") },
    System { id: "msx", name: "MSX", exts: &["mx1"], hints: &["msx", "msx1", "microsoftmsx"], repo: Some("Microsoft_-_MSX") },
    System { id: "msx2", name: "MSX2", exts: &["mx2"], hints: &["msx2", "msxturbor", "microsoftmsx2"], repo: Some("Microsoft_-_MSX2") },
    System { id: "thomson", name: "Thomson MO/TO", exts: &["k7", "m7", "m5"], hints: &["=moto", "thomson", "thomsonmoto", "=mo5", "=to7", "=to8"], repo: Some("Thomson_-_MOTO") },
    System { id: "apple2", name: "Apple II", exts: &["nib", "woz"], hints: &["apple2", "appleii"], repo: None },
    System { id: "bbc", name: "BBC Micro", exts: &["ssd", "dsd"], hints: &["bbcmicro"], repo: None },
    System { id: "x68000", name: "X68000", exts: &[], hints: &["x68000", "x68k", "sharpx68000"], repo: Some("Sharp_-_X68000") },
    System { id: "x1", name: "Sharp X1", exts: &[], hints: &["=x1", "sharpx1"], repo: Some("Sharp_-_X1") },
    System { id: "pc88", name: "PC-88", exts: &[], hints: &["pc88", "pc8800"], repo: Some("NEC_-_PC-88") },
    System { id: "pc98", name: "PC-98", exts: &["hdi", "nhd", "d98"], hints: &["pc98", "pc9800"], repo: Some("NEC_-_PC-98") },
    System { id: "dos", name: "DOS", exts: &["dosz"], hints: &["=dos", "=pcdos", "msdos", "jeuxdos", "dosgames"], repo: Some("DOS") },
    System { id: "scummvm", name: "ScummVM", exts: &["scummvm"], hints: &["scummvm"], repo: Some("ScummVM") },
    System { id: "flash", name: "Flash", exts: &["swf"], hints: &["=flash", "jeuxflash", "flashgames", "adobeflash"], repo: None },
    System { id: "vpinball", name: "Visual Pinball", exts: &["vpx", "vpt"], hints: &["vpinball", "visualpinball"], repo: None },
    System { id: "fpinball", name: "Future Pinball", exts: &["fpt"], hints: &["fpinball", "futurepinball"], repo: None },
    System { id: "pico8", name: "PICO-8", exts: &["p8"], hints: &["pico8"], repo: None },
    System { id: "tic80", name: "TIC-80", exts: &["tic"], hints: &["tic80"], repo: Some("TIC-80") },
    System { id: "wasm4", name: "WASM-4", exts: &["wasm"], hints: &["wasm4"], repo: Some("WASM-4") },
    System { id: "vircon32", name: "Vircon32", exts: &["v32"], hints: &["vircon32"], repo: Some("Vircon32") },
    System { id: "arduboy", name: "Arduboy", exts: &["arduboy"], hints: &["arduboy"], repo: Some("Arduboy_Inc_-_Arduboy") },
    System { id: "uzebox", name: "Uzebox", exts: &["uze"], hints: &["uzebox"], repo: None },
];

const LOOSE: &[(&str, &[&str])] = &[
    ("supergrafx", &["pce", "cue", "chd", "zip", "7z"]),
    ("pcfx", &["cue", "chd", "ccd"]),
    ("arcade", &["zip", "7z"]),
    ("neogeo", &["zip", "7z"]),
    ("neogeocd", &["cue", "chd"]),
    ("ngp", &["zip", "7z"]),
    ("ngpc", &["ngp", "zip", "7z"]),
    ("naomi", &["zip", "7z", "lst"]),
    ("atomiswave", &["zip", "7z", "lst"]),
    ("model2", &["zip"]),
    ("model3", &["zip"]),
    ("segacd", &["cue", "chd", "iso"]),
    ("s32x", &["md", "bin", "smd", "zip", "7z"]),
    ("sg1000", &["bin", "zip", "7z"]),
    ("vb", &["zip", "7z"]),
    ("pokemini", &["min", "zip", "7z"]),
    ("gw", &["zip", "7z"]),
    ("xbox360", &["iso", "xex"]),
    ("wswan", &["zip", "7z"]),
    ("wswanc", &["ws", "zip", "7z"]),
    ("a5200", &["bin", "car", "atr", "xex", "zip", "7z"]),
    ("a7800", &["bin", "zip", "7z"]),
    ("a800", &["xex", "car", "cas", "xfd", "zip", "7z"]),
    ("ast", &["st", "dim", "ipf", "zip"]),
    ("lynx", &["lnx", "zip", "7z"]),
    ("jaguar", &["rom", "bin", "abs", "cof", "cue", "cdi", "zip", "7z"]),
    ("coleco", &["rom", "bin", "cv", "zip", "7z"]),
    ("intv", &["int", "rom", "bin", "zip", "7z"]),
    ("vectrex", &["bin", "gam", "zip", "7z"]),
    ("o2em", &["bin", "zip", "7z"]),
    ("channelf", &["bin", "zip", "7z"]),
    ("supervision", &["sv", "bin", "zip", "7z"]),
    ("3do", &["iso", "cue", "chd"]),
    ("cdi", &["chd", "cue", "iso"]),
    ("c64", &["prg", "tap", "nib", "zip", "7z"]),
    ("vic20", &["prg", "d64", "g64", "t64", "crt", "tap", "zip", "7z"]),
    ("plus4", &["prg", "d64", "g64", "t64", "crt", "tap", "zip", "7z"]),
    ("amiga", &["ipf", "hdf", "hdz", "lha", "uae", "zip", "7z"]),
    ("cd32", &["cue", "chd", "iso"]),
    ("cdtv", &["cue", "chd", "iso"]),
    ("cpc", &["dsk", "sna", "tap", "zip", "7z"]),
    ("zx", &["tap", "sna", "dsk", "zip", "7z"]),
    ("zx81", &["p", "tzx", "81", "zip"]),
    ("msx", &["rom", "dsk", "cas", "zip", "7z"]),
    ("msx2", &["rom", "dsk", "mx1", "zip", "7z"]),
    ("thomson", &["fd", "sap", "rom", "zip", "7z"]),
    ("apple2", &["dsk", "do", "po", "zip"]),
    ("bbc", &["img", "zip"]),
    ("x68000", &["dim", "hdm", "xdf", "hdf", "2hd", "zip", "7z"]),
    ("x1", &["2d", "2hd", "d88", "dx1", "tap", "zip"]),
    ("pc88", &["d88", "t88"]),
    ("pc98", &["fdi", "hdm", "d88", "fdd", "zip", "7z"]),
    ("dos", &["conf", "zip"]),
    ("arduboy", &["hex"]),
    ("tic80", &["zip"]),
    ("wasm4", &["zip"]),
    ("vircon32", &["zip"]),
    ("uzebox", &["zip"]),
];

const ARCADE: &[&str] = &["arcade", "neogeo", "naomi", "atomiswave", "model2", "model3"];

impl System {
    pub fn takes(&self, ext: &str) -> bool {
        LOOSE.iter().any(|(id, exts)| *id == self.id && exts.contains(&ext))
    }

    pub fn is_arcade(&self) -> bool {
        ARCADE.contains(&self.id)
    }
}

pub fn find(id: &str) -> Option<&'static System> {
    SYSTEMS.iter().find(|s| s.id == id)
}

/// Console d'une extension qui n'appartient qu'à elle.
pub fn by_ext(ext: &str) -> Option<&'static System> {
    let ext = ext.to_ascii_lowercase();
    SYSTEMS.iter().find(|s| s.exts.contains(&ext.as_str()))
}

/// Lettres et chiffres en minuscules, accents retirés pour les lettres courantes.
pub fn compact(s: &str) -> String {
    s.chars().filter_map(fold).filter(char::is_ascii_alphanumeric).collect()
}

/// Lettre ASCII minuscule d'un caractère (accents usuels retirés), `None` sinon.
pub fn fold(c: char) -> Option<char> {
    let c = c.to_lowercase().next().unwrap_or(c);
    Some(match c {
        'à' | 'â' | 'ä' | 'á' | 'ã' | 'å' => 'a',
        'é' | 'è' | 'ê' | 'ë' => 'e',
        'î' | 'ï' | 'í' | 'ì' => 'i',
        'ô' | 'ö' | 'ó' | 'ò' | 'õ' => 'o',
        'û' | 'ü' | 'ú' | 'ù' => 'u',
        'ç' => 'c',
        'ñ' => 'n',
        'ÿ' => 'y',
        'œ' => 'o',
        'æ' => 'a',
        c if c.is_ascii() => c,
        _ => return None,
    })
}

/// Console annoncée par un nom de dossier (« Jeux Switch », « PS2 », « Game Boy Advance »).
/// Mot exact, ou nom collé qui contient un mot de 5 lettres au moins ; le plus long l'emporte
/// (« wiiu » plutôt que « wii », « gameboyadvance » plutôt que « gameboy »). Un mot précédé de `=`
/// doit être le nom entier (« jaguar », « spectrum » : aussi des titres de jeux).
pub fn by_folder(name: &str) -> Option<&'static System> {
    let whole = compact(name);
    let words: Vec<String> = name
        .split(|c: char| !c.is_alphanumeric())
        .map(compact)
        .filter(|w| !w.is_empty())
        .collect();
    // Mots consécutifs collés (« Game Boy Advance » → « gameboyadvance »).
    let mut joined = Vec::new();
    for i in 0..words.len() {
        let mut acc = String::new();
        for w in &words[i..] {
            acc.push_str(w);
            joined.push(acc.clone());
        }
    }
    let mut best: Option<(&'static System, usize)> = None;
    for system in SYSTEMS {
        for hint in system.hints {
            let (hint, hit) = match hint.strip_prefix('=') {
                Some(exact) => (exact, whole == exact),
                None => (*hint, whole == *hint || joined.iter().any(|w| w == hint) || (hint.len() >= 5 && whole.contains(hint))),
            };
            if hit && best.is_none_or(|(_, len)| hint.len() > len) {
                best = Some((system, hint.len()));
            }
        }
    }
    best.map(|(s, _)| s)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_folder_names() {
        let id = |n: &str| by_folder(n).map(|s| s.id);
        assert_eq!(id("Jeux Switch"), Some("switch"));
        assert_eq!(id("Wii U"), Some("wiiu"));
        assert_eq!(id("Wii"), Some("wii"));
        assert_eq!(id("Game Boy Advance"), Some("gba"));
        assert_eq!(id("gameboy"), Some("gb"));
        assert_eq!(id("PlayStation 2"), Some("ps2"));
        assert_eq!(id("PS2"), Some("ps2"));
        assert_eq!(id("psx"), Some("ps1"));
        assert_eq!(id("n3ds"), Some("n3ds"));
        assert_eq!(id("nds"), Some("nds"));
        assert_eq!(id("Mega Drive"), Some("md"));
        assert_eq!(id("Pokemon Scarlet"), None);
        assert_eq!(id("rom"), None);
        assert_eq!(id("Jeux"), None);
    }

    #[test]
    fn reads_names_used_by_front_ends() {
        let id = |n: &str| by_folder(n).map(|s| s.id);
        for (name, system) in [
            ("Super Nintendo Entertainment System", "snes"),
            ("Nintendo Entertainment System", "nes"),
            ("Sony Playstation Vita", "psvita"),
            ("Sony Playstation 4", "ps4"),
            ("Microsoft Xbox 360", "xbox360"),
            ("Microsoft Xbox", "xbox"),
            ("SNK Neo Geo AES", "neogeo"),
            ("SNK Neo Geo Pocket Color", "ngpc"),
            ("SNK Neo Geo Pocket", "ngp"),
            ("SNK Neo Geo CD", "neogeocd"),
            ("Sega CD", "segacd"),
            ("Sega 32X", "s32x"),
            ("sega32x", "s32x"),
            ("Sega Genesis", "md"),
            ("Sega Naomi 2", "naomi"),
            ("Commodore Amiga", "amiga"),
            ("Commodore Amiga CD32", "cd32"),
            ("Commodore 64", "c64"),
            ("Magnavox Odyssey 2", "o2em"),
            ("Philips CD-i", "cdi"),
            ("3DO Interactive Multiplayer", "3do"),
            ("Microsoft MSX2", "msx2"),
            ("MS-DOS", "dos"),
            ("NEC TurboGrafx-CD", "pce"),
            ("tg-cd", "pce"),
            ("WonderSwan Color", "wswanc"),
            ("Jeux Arcade", "arcade"),
            ("mame", "arcade"),
            ("cps2", "arcade"),
            ("model2", "model2"),
            ("Jaguar", "jaguar"),
            ("spectrum", "zx"),
        ] {
            assert_eq!(id(name), Some(system), "{name}");
        }
        assert_eq!(id("Full Spectrum Warrior"), None);
        assert_eq!(id("Jaguar Racing"), None);
        assert_eq!(id("Arcade Paradise"), None);
        assert_eq!(id("La Dolce Vita"), None);
        assert_eq!(id("XboxGames"), None);
    }

    #[test]
    fn each_image_repository_names_its_own_console() {
        for s in SYSTEMS.iter().filter(|s| !matches!(s.id, "arcade" | "model2" | "model3")) {
            if let Some(repo) = s.repo {
                assert_eq!(by_folder(&repo.replace('_', " ")).map(|f| f.id), Some(s.id), "{repo}");
            }
        }
    }

    #[test]
    fn tables_name_known_consoles_once() {
        let mut ids = std::collections::HashSet::new();
        assert!(SYSTEMS.iter().all(|s| ids.insert(s.id)));
        let mut loose = std::collections::HashSet::new();
        assert!(LOOSE.iter().all(|(id, _)| find(id).is_some() && loose.insert(*id)));
        assert!(ARCADE.iter().all(|id| find(id).is_some()));
    }

    #[test]
    fn extensions_are_unique() {
        let mut seen = std::collections::HashSet::new();
        for s in SYSTEMS {
            for e in s.exts {
                assert!(seen.insert(*e), "{e} en double");
            }
        }
        assert_eq!(by_ext("NSP").map(|s| s.id), Some("switch"));
        assert!(by_ext("iso").is_none());
    }
}
