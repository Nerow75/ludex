import { locale, t } from "../lib/i18n";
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

export interface Block {
  height: number;
  draw: (y: number) => void;
}

export const heightOf = (blocks: readonly Block[], gap: number) => blocks.reduce((h, b) => h + b.height, 0) + gap * Math.max(0, blocks.length - 1);

export function fade(ctx: Ctx, width: number, height: number, from: number, to: number, stops: readonly (readonly [number, string])[]) {
  const g = ctx.createLinearGradient(0, from, 0, to);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, from, width, height - from);
}

const BLUR_SCALE = 10;

export function wash(ctx: Ctx, width: number, height: number, image: HTMLImageElement | null, tint: string) {
  const base = token("--lx-art-base", "black");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);
  if (image) {
    const small = document.createElement("canvas");
    small.width = width / BLUR_SCALE;
    small.height = height / BLUR_SCALE;
    const blurred = small.getContext("2d");
    if (blurred) {
      blurred.filter = "blur(9px) saturate(1.3) brightness(0.55)";
      coverFit(blurred, image, -18, -18, small.width + 36, small.height + 36);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(small, 0, 0, width, height);
    }
  } else {
    fade(ctx, width, height, 0, height, [[0, alpha(ctx, tint, 0.45)], [1, alpha(ctx, tint, 0.08)]]);
  }
  fade(ctx, width, height, 0, height, [[0, alpha(ctx, base, 0.1)], [1, alpha(ctx, base, 0.62)]]);
}

export class Sheet {
  readonly font = token("--lx-font-body", "sans-serif");

  constructor(
    readonly ctx: Ctx,
    readonly left: number,
  ) {}

  set(size: number, weight: number, spacing = 0) {
    this.ctx.font = `${weight} ${size}px ${this.font}`;
    this.ctx.letterSpacing = `${spacing * size}px`;
  }

  write(text: string, x: number, y: number, size: number, weight: number, color: string, spacing = 0) {
    this.set(size, weight, spacing);
    this.ctx.fillStyle = color;
    this.ctx.fillText(text, x, y);
    this.ctx.letterSpacing = "0px";
  }

  measure(text: string, size: number, weight: number, spacing = 0): number {
    this.set(size, weight, spacing);
    const { width } = this.ctx.measureText(text);
    this.ctx.letterSpacing = "0px";
    return width;
  }

  paragraph(text: string, sizes: readonly number[], weight: number, color: string, width: number, lines: number, leading: number, spacing = 0): Block {
    let size = sizes[0];
    let rows: string[] = [];
    for (const s of sizes) {
      size = s;
      this.set(size, weight, spacing);
      rows = wrap(this.ctx, text, width, 99);
      if (rows.length <= lines) break;
    }
    if (rows.length > lines) rows = wrap(this.ctx, text, width, lines);
    this.ctx.letterSpacing = "0px";
    const step = size * leading;
    return { height: rows.length * step, draw: (y) => rows.forEach((row, i) => this.write(row, this.left, y + step * i + (step + size * 0.72) / 2, size, weight, color, spacing)) };
  }

  round(x: number, y: number, width: number, height: number, radius: number, color: string) {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, width, height, radius);
    this.ctx.fill();
  }

  picture(img: HTMLImageElement | null, x: number, y: number, width: number, height: number, radius: number, empty: { tint: string; title: string }) {
    const { ctx } = this;
    ctx.save();
    ctx.shadowColor = alpha(ctx, token("--lx-shadow", "black"), 0.5);
    ctx.shadowBlur = 60;
    ctx.shadowOffsetY = 24;
    this.round(x, y, width, height, radius, token("--lx-art-base", "black"));
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.clip();
    if (img) coverFit(ctx, img, x, y, width, height);
    else {
      ctx.fillStyle = alpha(ctx, empty.tint, 0.5);
      ctx.fillRect(x, y, width, height);
      this.set(height * 0.09, 600);
      const lines = wrap(ctx, empty.title, width * 0.8, 4);
      lines.forEach((line, i) => this.write(line, x + width * 0.1, y + height * (0.88 - 0.1 * (lines.length - 1 - i)), height * 0.09, 600, token("--lx-on-art", "white")));
    }
    ctx.restore();
  }

  stack(blocks: readonly Block[], top: number, gap: number) {
    let y = top;
    for (const b of blocks) {
      b.draw(y);
      y += b.height + gap;
    }
  }
}

export async function canvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error(t.review.share.imageFailed);
  return blob;
}
