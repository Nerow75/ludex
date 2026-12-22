import { locale } from "../lib/i18n";
import { ellipsize, wrapLines } from "../lib/lines";

/** Une image qui ne répond pas ne bloque pas l'enregistrement. */
const IMAGE_TIMEOUT_MS = 5000;

export type Ctx = CanvasRenderingContext2D;

export const token = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

export function loadImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), IMAGE_TIMEOUT_MS);
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img.naturalWidth > 0 ? img : null);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

/** Couleur CSS quelconque (token, hsl…) avec une opacité, normalisée par le canvas lui-même. */
export function alpha(ctx: Ctx, color: string, a: number): string {
  ctx.fillStyle = "#000000";
  ctx.fillStyle = color;
  const c = String(ctx.fillStyle);
  if (c.startsWith("#") && c.length === 7) {
    const n = parseInt(c.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (!m) return c;
  const [r, g, b, base = "1"] = m[1].split(",").map((s) => s.trim());
  return `rgba(${r}, ${g}, ${b}, ${Number(base) * a})`;
}

/** Image recadrée au centre pour remplir le rectangle (comme `object-fit: cover`). */
export function coverFit(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

/** Lignes d'un texte coupé aux mots, `max` lignes au plus (la dernière finie par « … »). */
export const wrap = (ctx: Ctx, text: string, width: number, max: number): string[] =>
  wrapLines(text, width, max, (line) => ctx.measureText(line).width, locale());

export const ellipsis = (ctx: Ctx, text: string, width: number): string => ellipsize(text, width, (line) => ctx.measureText(line).width);

export interface MarkColors {
  fur: string;
  tail: string;
  eyes: string;
}

const MARK_BODY = "M7 57V10l9 7.5h12.5L37.5 10v22H44a13 13 0 0 1 13 13v12z";
const MARK_TAIL = "M56.5 53.5H31";

export function drawMark(ctx: Ctx, c: MarkColors, x: number, y: number, size: number) {
  const k = size / 64;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const body = new Path2D(MARK_BODY);
  ctx.fillStyle = c.fur;
  ctx.strokeStyle = c.fur;
  ctx.lineWidth = 6;
  ctx.fill(body);
  ctx.stroke(body);
  ctx.fillStyle = c.eyes;
  ctx.beginPath();
  ctx.roundRect(12.5, 25, 6, 10.5, 3);
  ctx.roundRect(26, 25, 6, 10.5, 3);
  ctx.fill();
  ctx.strokeStyle = c.tail;
  ctx.lineWidth = 7;
  ctx.stroke(new Path2D(MARK_TAIL));
  ctx.restore();
}
