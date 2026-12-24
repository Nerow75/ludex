use crate::covers::{self, Crop, Kind};
use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::PngEncoder;
use image::imageops::FilterType;
use image::{DynamicImage, ImageDecoder, ImageEncoder, ImageReader, Limits};
use std::io::Cursor;

const QUALITY: u8 = 90;
const MAX_ALLOC: u64 = 768 * 1024 * 1024;

fn target(kind: Kind) -> (u32, u32) {
    match kind {
        Kind::Cover => (1200, 1800),
        Kind::Hero => (3840, 1240),
        Kind::Logo => (1280, 720),
    }
}

fn unreadable() -> String {
    tr!("Image illisible ou abîmée.", "Unreadable or damaged image.")
}

fn decode(bytes: &[u8]) -> Result<DynamicImage, String> {
    let mut reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format().map_err(|_| unreadable())?;
    let mut limits = Limits::default();
    limits.max_alloc = Some(MAX_ALLOC);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().map_err(|_| unreadable())?;
    if decoder.total_bytes() > MAX_ALLOC {
        return Err(tr!("Image trop grande pour être ouverte.", "Image too large to open."));
    }
    let orientation = decoder.orientation().ok();
    let mut picture = DynamicImage::from_decoder(decoder).map_err(|_| unreadable())?;
    if let Some(orientation) = orientation {
        picture.apply_orientation(orientation);
    }
    Ok(picture)
}

fn see_through(picture: &DynamicImage) -> bool {
    picture.color().has_alpha() && picture.to_rgba8().pixels().any(|p| p.0[3] < 255)
}

fn encode(picture: &DynamicImage) -> Result<(Vec<u8>, &'static str), String> {
    let mut out = Vec::new();
    let failed = |_| tr!("Image impossible à enregistrer.", "Couldn't save the image.");
    if see_through(picture) {
        let pixels = picture.to_rgba8();
        PngEncoder::new(&mut out)
            .write_image(&pixels, pixels.width(), pixels.height(), image::ExtendedColorType::Rgba8)
            .map_err(failed)?;
        return Ok((out, "png"));
    }
    JpegEncoder::new_with_quality(&mut out, QUALITY).encode_image(&picture.to_rgb8()).map_err(failed)?;
    Ok((out, "jpg"))
}

fn reduced(width: u32, height: u32, kind: Kind) -> Option<(u32, u32)> {
    let (tw, th) = target(kind);
    let (w, h) = (f64::from(width), f64::from(height));
    let (fw, fh) = (f64::from(tw) / w, f64::from(th) / h);
    let scale = if kind == Kind::Logo { fw.min(fh) } else { fw.max(fh) };
    let side = |v: f64| ((v * scale).round() as u32).max(1);
    (scale < 0.95).then(|| (side(w), side(h)))
}

pub fn fit(bytes: Vec<u8>, ext: &'static str, kind: Kind) -> Result<(Vec<u8>, &'static str), String> {
    let (w, h) = covers::dimensions(&bytes).ok_or_else(unreadable)?;
    if reduced(w, h, kind).is_none() {
        return Ok((bytes, ext));
    }
    let picture = decode(&bytes)?;
    match reduced(picture.width(), picture.height(), kind) {
        Some((w, h)) => encode(&picture.resize_exact(w, h, FilterType::CatmullRom)),
        None => Ok((bytes, ext)),
    }
}

pub fn crop(bytes: &[u8], area: Crop, kind: Kind) -> Result<(Vec<u8>, &'static str), String> {
    let area = area.checked()?;
    let picture = decode(bytes)?;
    let part = |side: u32, share: u32| (u64::from(side) * u64::from(share) / u64::from(Crop::FULL)) as u32;
    let (x, y) = (part(picture.width(), area.x), part(picture.height(), area.y));
    let w = part(picture.width(), area.w).clamp(1, picture.width() - x);
    let h = part(picture.height(), area.h).clamp(1, picture.height() - y);
    let cut = picture.crop_imm(x, y, w, h);
    match reduced(w, h, kind) {
        Some((w, h)) => encode(&cut.resize_exact(w, h, FilterType::CatmullRom)),
        None => encode(&cut),
    }
}

pub fn square(bytes: &[u8], side: u32) -> Result<Vec<u8>, String> {
    let picture = decode(bytes)?;
    let side = side.min(picture.width()).min(picture.height()).max(1);
    let mut out = Vec::new();
    PngEncoder::new(&mut out)
        .write_image(&picture.resize_to_fill(side, side, FilterType::CatmullRom).to_rgba8(), side, side, image::ExtendedColorType::Rgba8)
        .map_err(|_| unreadable())?;
    Ok(out)
}

#[cfg(any(windows, test))]
pub fn png_of(width: usize, height: usize, rgba: &[u8]) -> Result<Vec<u8>, String> {
    let (w, h) = (u32::try_from(width).map_err(|_| unreadable())?, u32::try_from(height).map_err(|_| unreadable())?);
    if rgba.len() as u64 != u64::from(w) * u64::from(h) * 4 {
        return Err(unreadable());
    }
    let mut out = Vec::new();
    PngEncoder::new(&mut out).write_image(rgba, w, h, image::ExtendedColorType::Rgba8).map_err(|_| unreadable())?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgb, RgbImage, Rgba, RgbaImage};

    fn halves(w: u32, h: u32) -> Vec<u8> {
        let picture = RgbImage::from_fn(w, h, |x, _| if x < w / 2 { Rgb([250, 0, 0]) } else { Rgb([0, 0, 250]) });
        let mut out = Vec::new();
        PngEncoder::new(&mut out).write_image(&picture, w, h, image::ExtendedColorType::Rgb8).unwrap();
        out
    }

    #[test]
    fn a_picture_that_would_fill_the_memory_is_refused() {
        let mut bytes = Vec::new();
        PngEncoder::new(&mut bytes).write_image(&[0; 4], 1, 1, image::ExtendedColorType::Rgba8).unwrap();
        bytes[16..20].copy_from_slice(&16_384u32.to_be_bytes());
        bytes[20..24].copy_from_slice(&16_384u32.to_be_bytes());
        let mut crc = flate2::Crc::new();
        crc.update(&bytes[12..29]);
        bytes[29..33].copy_from_slice(&crc.sum().to_be_bytes());
        assert!(covers::check_bytes("piege.png", &bytes).is_ok());
        assert_eq!(decode(&bytes).unwrap_err(), "Image trop grande pour être ouverte.");
    }

    #[test]
    fn a_small_image_is_kept_as_it_is() {
        let bytes = halves(600, 900);
        assert_eq!(fit(bytes.clone(), "png", Kind::Cover).unwrap(), (bytes, "png"));
    }

    #[test]
    fn a_huge_image_is_reduced_but_still_fills_its_frame() {
        assert_eq!(reduced(3840, 2160, Kind::Cover), Some((3200, 1800)));
        assert_eq!(reduced(2400, 3600, Kind::Cover), Some((1200, 1800)));
        assert_eq!(reduced(1200, 1800, Kind::Cover), None);
        assert_eq!(reduced(2560, 1440, Kind::Logo), Some((1280, 720)));
        let (bytes, ext) = fit(halves(1500, 2250), "png", Kind::Cover).unwrap();
        assert_eq!((covers::dimensions(&bytes), ext), (Some((1200, 1800)), "jpg"));
    }

    #[test]
    fn a_crop_keeps_only_the_chosen_part() {
        let (bytes, ext) = crop(&halves(800, 400), Crop { x: 5_000, y: 0, w: 5_000, h: 10_000 }, Kind::Cover).unwrap();
        assert_eq!((covers::dimensions(&bytes), ext), (Some((400, 400)), "jpg"));
        let picture = decode(&bytes).unwrap().to_rgb8();
        assert!(picture.pixels().all(|p| p.0[2] > 200 && p.0[0] < 60));
        assert!(crop(&halves(800, 400), Crop { x: 9_000, y: 0, w: 5_000, h: 10_000 }, Kind::Cover).is_err());
    }

    #[test]
    fn a_profile_picture_is_a_centered_square() {
        assert_eq!(covers::dimensions(&square(&halves(1000, 600), 384).unwrap()), Some((384, 384)));
        assert_eq!(covers::dimensions(&square(&halves(90, 200), 384).unwrap()), Some((90, 90)));
        let picture = decode(&square(&halves(800, 400), 200).unwrap()).unwrap().to_rgb8();
        assert!(picture.get_pixel(5, 100).0[0] > 200 && picture.get_pixel(195, 100).0[2] > 200);
        assert!(square(b"pas une image", 384).is_err());
    }

    #[test]
    fn transparency_survives() {
        let logo = RgbaImage::from_fn(2000, 1000, |x, _| Rgba([255, 255, 255, if x < 1000 { 0 } else { 255 }]));
        let bytes = png_of(2000, 1000, &logo).unwrap();
        let (bytes, ext) = fit(bytes, "png", Kind::Logo).unwrap();
        assert_eq!((covers::dimensions(&bytes), ext), (Some((1280, 640)), "png"));
        assert_eq!(decode(&bytes).unwrap().to_rgba8().get_pixel(10, 10).0[3], 0);
    }

    #[test]
    fn damaged_files_are_refused() {
        let mut bytes = halves(1500, 2250);
        bytes.truncate(200);
        assert_eq!(fit(bytes, "png", Kind::Cover).unwrap_err(), "Image illisible ou abîmée.");
        assert!(png_of(10, 10, &[0; 12]).is_err());
    }
}
