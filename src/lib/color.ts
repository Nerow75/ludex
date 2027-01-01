/** Couleur stable dérivée du titre, utilisée quand aucune jaquette n'est lisible. */
export function titleColor(title: string): string {
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 62% 64%)`;
}

function pixels(img: HTMLImageElement, size: number): Uint8ClampedArray | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, size, size);
  try {
    return ctx.getImageData(0, 0, size, size).data; // lève une erreur si l'image n'autorise pas CORS
  } catch {
    return null;
  }
}

/** Teinte dominante d'une image, éclaircie pour rester lisible sous un texte sombre. */
function dominant(img: HTMLImageElement): string | null {
  const data = pixels(img, 24);
  if (!data) return null;

  let x = 0, y = 0, sat = 0, weight = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d < 0.08 || l < 0.12 || l > 0.92) continue;
    const s = d / (1 - Math.abs(2 * l - 1));
    let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hue = (hue * 60 + 360) % 360;
    const w = s * s;
    x += Math.cos((hue * Math.PI) / 180) * w;
    y += Math.sin((hue * Math.PI) / 180) * w;
    sat += s * w;
    weight += w;
  }
  if (weight < 0.5) return null;
  const hue = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const s = Math.min(0.85, Math.max(0.5, sat / weight));
  return `hsl(${Math.round(hue)} ${Math.round(s * 100)}% 66%)`;
}

function readImage<T>(url: string, read: (img: HTMLImageElement) => T | null): Promise<T | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => void img.decode().catch(() => {}).then(() => resolve(read(img)));
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export const ambientStyle = (color: string | null) => (color ? { ["--lx-ambient" as string]: color } : undefined);

export const AMBIENT_DELAY_MS = 140;
const AMBIENT_KEPT = 500;
const ambients = new Map<string, string>();

export const knownAmbient = (url: string): string | null => ambients.get(url) ?? null;

export function keepAmbient(url: string, color: string) {
  ambients.delete(url);
  ambients.set(url, color);
  if (ambients.size > AMBIENT_KEPT) ambients.delete(ambients.keys().next().value!);
}

export function ambientFromImage(url: string): Promise<string | null> {
  const known = knownAmbient(url);
  if (known) return Promise.resolve(known);
  return readImage(url, (img) => {
    const color = dominant(img);
    if (color) keepAmbient(url, color);
    return color;
  });
}

export type LogoTone = "dark" | "light" | "mixed";

const linear = (v: number) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);

const NIGHT = 0.0085;
const READABLE = 3;
const ENOUGH = 0.3;

export function logoTone(data: ArrayLike<number>): LogoTone {
  let solid = 0, onDark = 0, onLight = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const l = 0.2126 * linear(data[i]) + 0.7152 * linear(data[i + 1]) + 0.0722 * linear(data[i + 2]);
    solid++;
    if ((l + 0.05) / (NIGHT + 0.05) >= READABLE) onDark++;
    if (1.05 / (l + 0.05) >= READABLE) onLight++;
  }
  if (!solid) return "mixed";
  if (onDark / solid < ENOUGH) return "dark";
  return onLight / solid < ENOUGH ? "light" : "mixed";
}

const tones = new Map<string, LogoTone>();

export function knownLogoTone(url: string | null): LogoTone | null {
  return url === null ? null : tones.get(url) ?? null;
}

export async function readLogoTone(url: string): Promise<LogoTone> {
  const tone = await readImage(url, (img) => {
    const data = pixels(img, 64);
    return data && logoTone(data);
  });
  tones.set(url, tone ?? "mixed");
  return tone ?? "mixed";
}
