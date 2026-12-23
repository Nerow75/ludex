import { ambientFromImage, titleColor } from "../lib/color";
import { t } from "../lib/i18n";
import { amountText, hourName, type MonthCell, type RetroItem, type RetroPage, type RetroSheet } from "../lib/retro";
import { rarityText } from "../lib/story";
import { alpha, coverFit, drawMark, ellipsis, fade, heightOf, loadImage, Sheet, token, wash, type Block, type Ctx } from "./canvas";
import { CARD_SIZE, type CardFormat } from "./reviewImage";

const PAD = 72;
const GAP = 44;
const FOOTER = 56;
const NOTE = 30;
const COVER_RATIO = 1.5;
const STAGGER = 0.55;
const BLEED = 40;
const MONTH_COLUMNS = 4;
const FACT_COLUMNS = 3;

export interface RetroGame {
  title: string;
  coverUrl: string | null;
  heroUrl: string | null;
}
export type RetroLookup = (gameId: string) => RetroGame | null;

interface Picture {
  title: string;
  tint: string;
  cover: HTMLImageElement | null;
  hero: HTMLImageElement | null;
}
export interface RetroArt {
  pictures: ReadonlyMap<string, Picture>;
  icon: HTMLImageElement | null;
  tint: string;
}
export type RetroDrawing = (ctx: Ctx, progress: number) => void;

const loaded = new Map<string, Promise<HTMLImageElement | null>>();
function image(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  let pending = loaded.get(url);
  if (!pending) {
    pending = loadImage(url);
    loaded.set(url, pending);
  }
  return pending;
}
export const forgetRetroArt = () => loaded.clear();

function gamesOf(page: RetroPage): { covers: string[]; heroes: string[] } {
  switch (page.kind) {
    case "cover":
    case "genres":
    case "achievements": return { covers: page.covers, heroes: [] };
    case "game": return { covers: [page.gameId], heroes: [page.gameId] };
    case "longest": return { covers: [page.gameId], heroes: [page.gameId] };
    case "top":
    case "summary": return { covers: page.items.map((i) => i.gameId), heroes: [] };
    case "months": return { covers: page.cells.flatMap((c) => c.gameId ?? []), heroes: [] };
    default: return { covers: [], heroes: [] };
  }
}

export async function retroTint(gameId: string | undefined, lookup: RetroLookup): Promise<string> {
  const game = gameId ? lookup(gameId) : null;
  const url = game?.coverUrl ?? game?.heroUrl;
  return (url ? await ambientFromImage(url) : null) ?? titleColor(game?.title ?? "Ludex");
}

export async function loadRetroArt(page: RetroPage, lookup: RetroLookup, tint: string): Promise<RetroArt> {
  const { covers, heroes } = gamesOf(page);
  const ids = [...new Set([...covers, ...heroes])];
  const font = token("--lx-font-body", "sans-serif");
  const [pictures, icon] = await Promise.all([
    Promise.all(
      ids.map(async (id): Promise<[string, Picture]> => {
        const game = lookup(id);
        const [cover, hero] = await Promise.all([image(game?.coverUrl ?? null), heroes.includes(id) ? image(game?.heroUrl ?? null) : null]);
        const title = game?.title ?? t.activity.removedGame;
        return [id, { title, tint: titleColor(title), cover, hero }];
      }),
    ),
    page.kind === "achievements" ? image(page.rarest?.icon ?? null) : null,
    ...["500", "600"].map((w) => document.fonts.load(`${w} 40px ${font}`).catch(() => [])),
  ]);
  return { pictures: new Map(pictures), icon, tint };
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number) => 1 - (1 - clamp(n)) ** 3;
const turn = (i: number, count: number, p: number) => ease((p - (i / Math.max(1, count)) * STAGGER) / (1 - STAGGER));

function layer(width: number, height: number, paint: (ctx: Ctx) => void): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(t.review.share.canvasUnavailable);
  paint(ctx);
  return canvas;
}

class Page extends Sheet {
  readonly width: number;
  readonly text = token("--lx-on-art", "white");
  readonly soft = token("--lx-on-art-2", "white");
  readonly base = token("--lx-art-base", "black");
  readonly bottom: number;

  constructor(
    ctx: Ctx,
    readonly frame: { width: number; height: number; top: number; bottom: number },
    readonly art: RetroArt,
    readonly note: string | null,
  ) {
    super(ctx, PAD);
    this.width = frame.width - 2 * PAD;
    this.bottom = frame.bottom - FOOTER - GAP - (note ? NOTE + 24 : 0);
  }

  footer() {
    const y = this.frame.bottom - FOOTER;
    if (this.note) {
      const size = this.fit(this.note, NOTE, 500, this.width);
      this.write(this.note, PAD, y - 28, size, 500, this.soft);
    }
    drawMark(this.ctx, { tail: token("--lx-brand-deep", "teal"), fur: token("--lx-brand", "teal"), eyes: token("--lx-on-brand", "black") }, PAD, y, FOOTER);
    this.write(t.activity.retro.footer, PAD + FOOTER + 18, y + FOOTER / 2 + 11, 32, 500, this.soft);
  }

  fit(text: string, size: number, weight: number, width: number, spacing = 0): number {
    const wide = this.measure(text, size, weight, spacing);
    return wide > width ? Math.floor((size * width) / wide) : size;
  }

  eyebrow(text: string): Block {
    return this.paragraph(text, [44, 40, 36], 500, this.soft, this.width, 2, 1.2);
  }

  title(text: string, sizes: readonly number[] = [84, 74, 64, 56], lines = 2): Block {
    return this.paragraph(text, sizes, 600, this.text, this.width, lines, 1.1, -0.02);
  }

  detail(text: string): Block {
    return this.paragraph(text, [42, 38, 34], 500, this.soft, this.width, 2, 1.3);
  }

  amount(full: string, shown: string, biggest: number, color = this.text): Block {
    const size = this.fit(full, biggest, 600, this.width, -0.05);
    return { height: size * 0.86, draw: (y) => this.write(shown, PAD - size * 0.03, y + size * 0.79, size, 600, color, -0.05) };
  }

  tile(id: string | null, x: number, y: number, width: number, radius: number, shown: number) {
    if (shown <= 0) return;
    const p = id ? this.art.pictures.get(id) : undefined;
    this.ctx.save();
    this.ctx.globalAlpha *= shown;
    this.picture(p?.cover ?? null, x, y + (1 - shown) * 40, width, width * COVER_RATIO, radius, { tint: p?.tint ?? this.art.tint, title: p?.title ?? "" });
    this.ctx.restore();
  }

  line(text: string, x: number, y: number, size: number, weight: number, color: string, width: number) {
    this.set(size, weight);
    this.write(ellipsis(this.ctx, text, width), x, y, size, weight, color);
  }

  rise(blocks: readonly Block[], top: number, gap: number, p: number) {
    let y = top;
    blocks.forEach((b, i) => {
      const shown = turn(i, blocks.length, p);
      this.ctx.save();
      this.ctx.globalAlpha *= shown;
      b.draw(y + (1 - shown) * 40);
      this.ctx.restore();
      y += b.height + gap;
    });
  }
}

type Painter<K extends RetroPage["kind"]> = (page: Extract<RetroPage, { kind: K }>, art: RetroArt, frame: Page["frame"]) => { back: (ctx: Ctx) => void; front: (s: Page, p: number) => void };

const glow = (ctx: Ctx, frame: Page["frame"], tint: string, y: number, strength = 0.17) => {
  const { width, height } = frame;
  ctx.fillStyle = token("--lx-art-base", "black");
  ctx.fillRect(0, 0, width, height);
  const g = ctx.createRadialGradient(width / 2, height * y, 0, width / 2, height * y, height * 0.6);
  g.addColorStop(0, alpha(ctx, tint, strength));
  g.addColorStop(1, alpha(ctx, tint, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
};

const cover: Painter<"cover"> = (page, art, frame) => {
  const covers = page.covers.flatMap((id) => art.pictures.get(id)?.cover ?? []);
  const width = frame.width - 2 * PAD;
  let digits: HTMLCanvasElement | null = null;
  let digitsHeight = 0;
  const mosaic = (s: Page, room: number) => {
    const rows = [page.year.slice(0, 2), page.year.slice(2)];
    const cap = 0.71;
    const between = 36;
    const wide = Math.max(...rows.map((r) => s.measure(r, 1000, 600, -0.04)));
    const size = Math.min((width * 1000) / wide, (room - between) / (2 * cap));
    digitsHeight = Math.round(2 * size * cap + between);
    digits = layer(frame.width, digitsHeight + 2 * BLEED, (ctx) => {
      const pen = new Page(ctx, frame, art, null);
      const xs = rows.map((row) => PAD + (width - pen.measure(row, size, 600, -0.04)) / 2);
      rows.forEach((row, i) => pen.write(row, xs[i], size * cap + i * (size * cap + between) + BLEED, size, 600, art.tint, -0.04));
      ctx.globalCompositeOperation = "source-atop";
      if (covers.length === 0) return;
      const columns = 5;
      const w = frame.width / columns + 14;
      const h = w * COVER_RATIO;
      ctx.translate(frame.width / 2, digitsHeight / 2);
      ctx.rotate(-0.1);
      ctx.translate(-frame.width / 2 - 60, -digitsHeight / 2 - 160);
      ctx.filter = "brightness(1.18) saturate(1.1)";
      const lines = Math.ceil((digitsHeight + 320) / h) + 1;
      for (let row = 0; row < lines; row++) {
        for (let c = 0; c <= columns; c++) {
          const n = row * (columns + 1) + c + (covers.length <= columns + 1 ? row * 2 : 0);
          coverFit(ctx, covers[n % covers.length], c * (w + 6), row * (h + 6) - (c % 2) * h * 0.35, w, h);
        }
      }
      ctx.resetTransform();
      ctx.filter = "none";
      ctx.fillStyle = alpha(ctx, art.tint, 0.1);
      ctx.fillRect(0, 0, frame.width, digitsHeight + 2 * BLEED);
      ctx.strokeStyle = alpha(ctx, pen.text, 0.4);
      ctx.lineWidth = 8;
      ctx.lineJoin = "round";
      pen.set(size, 600, -0.04);
      rows.forEach((row, i) => ctx.strokeText(row, xs[i], size * cap + i * (size * cap + between) + BLEED));
    });
  };
  return {
    back: (ctx) => glow(ctx, frame, art.tint, 0.45),
    front: (s, p) => {
      const title = s.title(page.title, [120, 104, 88, 72], 1);
      const room = s.bottom - frame.top - title.height - 70;
      if (!digits) mosaic(s, room);
      const top = frame.top + (room - digitsHeight) / 2;
      const shown = ease(p / 0.7);
      s.ctx.save();
      s.ctx.globalAlpha = shown;
      s.ctx.translate(frame.width / 2, top + digitsHeight / 2);
      s.ctx.scale(1.08 - 0.08 * shown, 1.08 - 0.08 * shown);
      s.ctx.drawImage(digits!, -frame.width / 2, -digitsHeight / 2 - BLEED);
      s.ctx.restore();
      s.rise([title], s.bottom - title.height, 0, clamp((p - 0.35) / 0.65));
    },
  };
};

const time: Painter<"time"> = (page, art, frame) => ({
  back: (ctx) => glow(ctx, frame, art.tint, 0.2),
  front: (s, p) => {
    const head = [s.eyebrow(page.eyebrow), s.amount(amountText(page.amount), amountText(page.amount, ease(p)), 320), s.detail(page.detail)];
    s.rise(head, frame.top, 24, Math.min(1, p * 2));
    const legend = s.paragraph(page.legend, [30, 28], 500, s.soft, s.width, 2, 1.35);
    const top = frame.top + heightOf(head, 24) + 72;
    const bottom = s.bottom - legend.height - 28;
    const row = (bottom - top) / 12;
    const label = 62;
    const step = (s.width - label) / 31;
    const levels = [0.12, 0.38, 0.6, 0.8, 1];
    page.days.forEach((days, m) => {
      const y = top + m * row;
      const height = Math.min(60, row * 0.74);
      s.write(page.months[m], PAD, y + height / 2 + 12, 34, 500, s.soft);
      days.forEach((level, d) => {
        const x = PAD + label + d * step;
        const shown = clamp(p * 2.4 - (m * 31 + d) / 372 * 1.4);
        if (level === "before" || level === "future") {
          s.round(x + step / 2 - 3, y + height / 2 - 3, 6, 6, 3, alpha(s.ctx, s.text, level === "before" ? 0.2 : 0.1));
          return;
        }
        const color = level === 0 ? alpha(s.ctx, s.text, 0.13) : alpha(s.ctx, art.tint, levels[level]);
        const tall = level === 0 ? height : height * (0.4 + 0.6 * shown);
        s.round(x, y + (height - tall) / 2, step - 7, tall, 5, color);
      });
    });
    legend.draw(s.bottom - legend.height);
  },
});

const poster = (id: string, art: RetroArt, frame: Page["frame"], share: number) => (ctx: Ctx) => {
  const picture = art.pictures.get(id);
  const base = token("--lx-art-base", "black");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, frame.width, frame.height);
  const img = picture?.cover ?? picture?.hero ?? null;
  const height = frame.height * share;
  if (img) coverFit(ctx, img, 0, 0, frame.width, Math.max(height, img === picture?.cover ? frame.width * COVER_RATIO : 0));
  else fade(ctx, frame.width, frame.height, 0, frame.height, [[0, alpha(ctx, picture?.tint ?? art.tint, 0.6)], [1, alpha(ctx, art.tint, 0)]]);
  fade(ctx, frame.width, frame.height, height * 0.45, height, [[0, alpha(ctx, base, 0)], [0.5, alpha(ctx, base, 0.72)], [0.8, alpha(ctx, base, 0.93)], [1, base]]);
};

const game: Painter<"game"> = (page, art, frame) => ({
  back: poster(page.gameId, art, frame, 0.8),
  front: (s, p) => {
    const blocks = [
      s.eyebrow(page.eyebrow),
      s.title(page.title, [104, 92, 80, 68], 3),
      s.amount(amountText(page.amount), amountText(page.amount, ease(p)), 230, art.tint),
      s.detail(page.detail),
    ];
    s.rise(blocks, s.bottom - heightOf(blocks, 28), 28, p);
  },
});

const top: Painter<"top"> = (page, art, frame) => ({
  back: (ctx) => wash(ctx, frame.width, frame.height, art.pictures.get(page.items[0].gameId)?.cover ?? null, art.tint),
  front: (s, p) => {
    const title = s.title(page.title, [120, 100], 1);
    title.draw(frame.top);
    const [first, ...others] = page.items;
    const small = (s.width - 3 * 28) / 4;
    const caption = 150;
    const room = s.bottom - frame.top - title.height - 48 - (small * COVER_RATIO + caption) - 56;
    const big = Math.min(460, room / COVER_RATIO);
    const y = frame.top + title.height + 48;
    s.tile(first.gameId, PAD, y, big, 24, turn(0, 5, p));
    const x = PAD + big + 52;
    const space = frame.width - PAD - x;
    const name = new Sheet(s.ctx, x).paragraph(first.label, [68, 60, 52, 46, 40], 600, s.text, space, 3, 1.12, -0.02);
    const hours = amountText(first.amount);
    const size = s.fit(hours, 180, 600, space, -0.05);
    const start = y + (big * COVER_RATIO - (44 + 28 + name.height + 24 + size * 0.8)) / 2;
    s.write("1", x, start + 40, 56, 600, art.tint);
    name.draw(start + 44 + 28);
    s.write(amountText(first.amount, ease(p)), x - size * 0.03, start + 44 + 28 + name.height + 24 + size * 0.76, size, 600, art.tint, -0.05);
    others.forEach((item: RetroItem, i) => {
      const left = PAD + i * (small + 28);
      const line = y + big * COVER_RATIO + 56;
      const shown = turn(i + 1, 5, p);
      s.tile(item.gameId, left, line, small, 16, shown);
      s.ctx.save();
      s.ctx.globalAlpha = shown;
      const under = line + small * COVER_RATIO;
      s.write(String(i + 2), left, under + 58, 44, 600, art.tint);
      s.write(amountText(item.amount), left + 40, under + 57, 32, 500, s.soft);
      new Sheet(s.ctx, left).paragraph(item.label, [30], 600, s.text, small, 2, 1.2).draw(under + 74);
      s.ctx.restore();
    });
  },
});

const months: Painter<"months"> = (page, art, frame) => ({
  back: (ctx) => glow(ctx, frame, art.tint, 0.1),
  front: (s, p) => {
    const head = [s.title(page.title, [92, 80, 68], 1), ...(page.detail ? [s.detail(page.detail)] : [])];
    s.rise(head, frame.top, 16, Math.min(1, p * 2));
    const start = frame.top + heightOf(head, 16) + 44;
    const gap = 26;
    const caption = 88;
    const rows = page.cells.length / MONTH_COLUMNS;
    const cell = (s.bottom - start - (rows - 1) * 30) / rows;
    const width = Math.min((s.width - (MONTH_COLUMNS - 1) * gap) / MONTH_COLUMNS, (cell - caption) / COVER_RATIO);
    const step = (s.width - width) / (MONTH_COLUMNS - 1);
    page.cells.forEach((c: MonthCell, i) => {
      const x = PAD + (i % MONTH_COLUMNS) * step;
      const y = start + Math.floor(i / MONTH_COLUMNS) * (cell + 30);
      const height = width * COVER_RATIO;
      const shown = turn(i, 12, p);
      if (c.gameId) s.tile(c.gameId, x, y, width, 16, shown);
      else s.round(x, y, width, height, 16, alpha(s.ctx, s.text, 0.06));
      s.ctx.save();
      s.ctx.globalAlpha = c.gameId ? shown : 1;
      if (c.best) {
        s.ctx.strokeStyle = art.tint;
        s.ctx.lineWidth = 8;
        s.ctx.beginPath();
        s.ctx.roundRect(x - 10, y - 10 + (1 - shown) * 40, width + 20, height + 20, 24);
        s.ctx.stroke();
      }
      const room = Math.min(step, frame.width - x);
      s.line(c.label, x, y + height + 46, 32, 600, c.best ? art.tint : c.gameId ? s.text : s.soft, room);
      s.line(c.value, x, y + height + 82, 28, 500, s.soft, room);
      s.ctx.restore();
    });
  },
});

const genres: Painter<"genres"> = (page, art, frame) => ({
  back: (ctx) => glow(ctx, frame, art.tint, 0.35),
  front: (s, p) => {
    const eyebrow = s.eyebrow(page.title);
    eyebrow.draw(frame.top);
    const note = s.paragraph(page.detail, [32, 30], 500, s.soft, s.width, 2, 1.3);
    note.draw(s.bottom - note.height);
    const small = (s.width - 3 * 28) / 4;
    const covers = page.covers.length ? small * COVER_RATIO + 56 : 0;
    const start = frame.top + eyebrow.height + 24;
    const room = s.bottom - note.height - 40 - covers - start;
    const lead = page.genres[0].share;
    const sizes = page.genres.map((g, i) => Math.max(68, 190 * Math.sqrt(g.share / lead) * (i === 0 ? 1 : 0.86)));
    const wanted = sizes.reduce((h, size) => h + size * 1.16, 0);
    const scale = Math.min(1.15, room / wanted);
    let y = start;
    page.genres.forEach((g, i) => {
      const value = t.activity.retro.percent(Math.round(g.share * 100));
      const size = sizes[i] * scale;
      const side = Math.max(34, size * 0.3);
      const valueWidth = s.measure(value, side, 500);
      const fitted = s.fit(g.label, size, 600, s.width - valueWidth - 32, -0.04);
      const shown = turn(i, page.genres.length, p);
      s.ctx.save();
      s.ctx.globalAlpha = shown;
      const line = y + size * 0.93;
      s.write(g.label, PAD - size * 0.03 - (1 - shown) * 60, line, fitted, 600, i === 0 ? art.tint : alpha(s.ctx, s.text, 1 - i * 0.13), -0.04);
      s.write(value, frame.width - PAD - valueWidth, line, side, 500, s.soft);
      s.ctx.restore();
      y += size * 1.16;
    });
    const at = s.bottom - note.height - 40 - small * COVER_RATIO;
    page.covers.forEach((id, i) => s.tile(id, PAD + i * (small + 28), at, small, 16, turn(i + 2, 6, p)));
  },
});

const clock: Painter<"clock"> = (page, art, frame) => ({
  back: (ctx) => glow(ctx, frame, art.tint, 0.42),
  front: (s, p) => {
    const { ctx } = s;
    const facts = page.facts.length ? 150 : 0;
    const cx = frame.width / 2;
    const room = s.bottom - facts - 40 - frame.top;
    const outer = Math.min(s.width / 2 - 46, room / 2 - 60);
    const inner = outer * 0.5;
    const cy = frame.top + room / 2;
    ctx.save();
    ctx.lineCap = "round";
    page.hours.forEach((share, h) => {
      const angle = ((h + 0.5) / 24) * Math.PI * 2 - Math.PI / 2;
      const from = inner + 26;
      const to = from + (outer - from) * share * turn(h, 24, p);
      ctx.lineWidth = 34;
      const spoke = (length: number, color: string) => {
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * from, cy + Math.sin(angle) * from);
        ctx.lineTo(cx + Math.cos(angle) * length, cy + Math.sin(angle) * length);
        ctx.stroke();
      };
      spoke(outer, alpha(ctx, s.text, 0.07));
      if (share > 0) spoke(to, h === page.peak ? art.tint : alpha(ctx, s.text, 0.62));
    });
    ctx.restore();
    ctx.textAlign = "center";
    page.labels.forEach((label, i) => {
      const angle = (i / 4) * Math.PI * 2 - Math.PI / 2;
      const r = outer + 54;
      const side = i % 2 === 1;
      if (side) ctx.textAlign = i === 1 ? "right" : "left";
      const x = side ? (i === 1 ? frame.width - PAD + 30 : PAD - 30) : cx;
      s.write(label, x, cy + Math.sin(angle) * r + 11 + (side ? 0 : i === 0 ? 4 : 0), 32, 500, s.soft);
      ctx.textAlign = "center";
    });
    const size = s.fit(page.value, 150, 600, inner * 1.75, -0.04);
    s.write(page.value, cx, cy + size * 0.24, size, 600, art.tint, -0.04);
    const under = s.fit(page.eyebrow, 38, 500, inner * 1.55);
    s.write(page.eyebrow, cx, cy + size * 0.24 + 62, under, 500, s.soft);
    ctx.textAlign = "left";
    const column = s.width / Math.max(1, page.facts.length);
    page.facts.forEach((f, i) => {
      const x = PAD + i * column;
      const y = s.bottom - facts;
      s.line(f.label, x, y + 40, 36, 500, s.soft, column - 24);
      s.write(f.value, x, y + 118, s.fit(f.value, 70, 600, column - 24, -0.02), 600, s.text, -0.02);
    });
  },
});

const longest: Painter<"longest"> = (page, art, frame) => ({
  back: (ctx) => {
    const picture = art.pictures.get(page.gameId);
    const hero = picture?.hero;
    if (!hero) return poster(page.gameId, art, frame, 0.72)(ctx);
    const base = token("--lx-art-base", "black");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, frame.width, frame.height);
    const height = frame.height * 0.56;
    coverFit(ctx, hero, 0, 0, frame.width, height);
    fade(ctx, frame.width, frame.height, height * 0.5, height, [[0, alpha(ctx, base, 0)], [0.6, alpha(ctx, base, 0.7)], [1, base]]);
  },
  front: (s, p) => {
    const span = Math.max(24, Math.ceil(page.from + page.hours));
    const bar: Block = {
      height: 96,
      draw: (y) => {
        s.round(PAD, y, s.width, 40, 20, alpha(s.ctx, s.text, 0.12));
        const x = PAD + (page.from / span) * s.width;
        const wide = Math.max(40, (page.hours / span) * s.width * ease((p - 0.3) / 0.7));
        s.round(Math.min(x, PAD + s.width - 40), y, Math.min(wide, PAD + s.width - x), 40, 20, art.tint);
        for (let h = 0; h <= span; h += 6) {
          const label = hourName(h % 24);
          const w = s.measure(label, 28, 500);
          const at = PAD + (h / span) * s.width;
          s.write(label, Math.min(Math.max(PAD, at - w / 2), PAD + s.width - w), y + 84, 28, 500, s.soft);
        }
      },
    };
    const blocks = [
      s.eyebrow(page.eyebrow),
      s.amount(amountText(page.amount), amountText(page.amount, ease(p)), 280),
      s.title(page.title, [84, 74, 64, 56], 2),
      s.detail(page.detail),
      bar,
    ];
    s.rise(blocks, s.bottom - heightOf(blocks, 32), 32, p);
  },
});

const achievements: Painter<"achievements"> = (page, art, frame) => ({
  back: (ctx) => glow(ctx, frame, art.tint, 0.18),
  front: (s, p) => {
    const head = [s.eyebrow(page.eyebrow), s.amount(amountText(page.amount), amountText(page.amount, ease(p)), 300), ...(page.detail ? [s.detail(page.detail)] : [])];
    s.rise(head, frame.top, 20, Math.min(1, p * 2));
    let bottom = s.bottom;
    if (page.covers.length) {
      const width = 126;
      const gap = 22;
      bottom -= width * COVER_RATIO;
      const at = bottom;
      page.covers.forEach((id, i) => s.tile(id, PAD + i * (width + gap), at, width, 12, turn(i + 3, 9, p)));
      bottom -= 28;
    }
    if (page.perfect) {
      const label = s.paragraph(page.perfect, [42, 38, 34], 600, s.text, s.width, 1, 1.2);
      bottom -= label.height;
      label.draw(bottom);
      bottom -= 48;
    }
    if (page.rarest) {
      const height = 200;
      bottom -= height;
      s.round(PAD, bottom, s.width, height, 24, alpha(s.ctx, s.text, 0.08));
      const size = 128;
      const x = PAD + 36;
      const y = bottom + (height - size) / 2;
      s.ctx.save();
      s.ctx.beginPath();
      s.ctx.roundRect(x, y, size, size, 16);
      s.ctx.clip();
      if (art.icon) s.ctx.drawImage(art.icon, x, y, size, size);
      else {
        s.ctx.fillStyle = alpha(s.ctx, art.tint, 0.35);
        s.ctx.fillRect(x, y, size, size);
      }
      s.ctx.restore();
      const left = x + size + 32;
      const room = frame.width - PAD - 32 - left;
      s.line(t.activity.retro.rarest, left, bottom + 62, 30, 500, art.tint, room);
      s.line(page.rarest.name, left, bottom + 112, 44, 600, s.text, room);
      s.line(rarityText(page.rarest.percent, page.rarest.store), left, bottom + 158, 30, 500, s.soft, room);
      bottom -= 64;
    }
    const start = frame.top + heightOf(head, 20) + 56;
    const gap = 18;
    const column = (s.width - 11 * gap) / 12;
    const track = Math.min(520, bottom - start - 52);
    const base = bottom - 52;
    page.bars.forEach((share, i) => {
      const x = PAD + i * (column + gap);
      s.round(x, base - track, column, track, 12, alpha(s.ctx, s.text, 0.07));
      if (share > 0) s.round(x, base - Math.max(14, track * share * turn(i, 12, p)), column, Math.max(14, track * share * turn(i, 12, p)), 12, share === 1 ? art.tint : alpha(s.ctx, s.text, 0.62));
      const w = s.measure(page.months[i], 30, 500);
      s.write(page.months[i], x + (column - w) / 2, base + 44, 30, share === 1 ? 600 : 500, share === 1 ? s.text : s.soft);
    });
  },
});

const summary: Painter<"summary"> = (page, art, frame) => ({
  back: (ctx) => wash(ctx, frame.width, frame.height, art.pictures.get(page.items[0]?.gameId ?? "")?.cover ?? null, art.tint),
  front: (s, p) => {
    const tall = frame.height > 1500;
    const rows = Math.ceil(page.facts.length / FACT_COLUMNS);
    const row = tall ? 128 : 112;
    const facts: Block = {
      height: rows * row - 24,
      draw: (y) => {
        const column = (s.width - (FACT_COLUMNS - 1) * 28) / FACT_COLUMNS;
        page.facts.forEach((f, i) => {
          const x = PAD + (i % FACT_COLUMNS) * (column + 28);
          const line = y + Math.floor(i / FACT_COLUMNS) * row;
          s.line(f.label, x, line + 28, 28, 500, s.soft, column);
          s.write(f.value, x, line + 82, s.fit(f.value, 48, 600, column, -0.02), 600, s.text, -0.02);
        });
      },
    };
    const small = (s.width - 4 * 22) / 5;
    const covers: Block = { height: small * COVER_RATIO + 48, draw: (y) => page.items.forEach((item, i) => {
      s.tile(item.gameId, PAD + i * (small + 22), y, small, 14, turn(i, 5, p));
      s.line(amountText(item.amount), PAD + i * (small + 22), y + small * COVER_RATIO + 42, 28, 500, s.soft, small);
    }) };
    const blocks: Block[] = [s.title(page.title, tall ? [76, 66] : [60, 52], 1)];
    const value = s.amount(amountText(page.amount), amountText(page.amount, ease(p)), tall ? 300 : 190, art.tint);
    const label = s.detail(page.amountLabel);
    blocks.push({ height: value.height + 8 + label.height, draw: (y) => {
      value.draw(y);
      label.draw(y + value.height + 8);
    } });
    if (page.items.length) blocks.push(covers);
    const name = s.paragraph(page.profile, tall ? [64, 56, 48] : [52, 46], 600, s.text, s.width, 1, 1.15, -0.02);
    const line = s.paragraph(page.profileLine, [34, 32, 30], 500, s.soft, s.width, 2, 1.3);
    blocks.push({ height: name.height + 6 + line.height, draw: (y) => {
      name.draw(y);
      line.draw(y + name.height + 6);
    } });
    if (page.facts.length) blocks.push(facts);
    const room = s.bottom - frame.top;
    const gap = Math.min(tall ? 72 : 48, Math.max(20, (room - heightOf(blocks, 0)) / Math.max(1, blocks.length - 1)));
    s.rise(blocks, frame.top + Math.max(0, (room - heightOf(blocks, gap)) / 2), gap, p);
  },
});

const PAINTERS: { [K in RetroPage["kind"]]: Painter<K> } = { cover, time, game, top, months, genres, clock, longest, achievements, summary };

export function prepareRetroPage(page: RetroSheet, art: RetroArt, format: CardFormat): RetroDrawing {
  const frame = CARD_SIZE[format];
  const paint = PAINTERS[page.kind] as Painter<typeof page.kind>;
  const { back, front } = (paint as (page: RetroPage, art: RetroArt, frame: Page["frame"]) => ReturnType<Painter<"cover">>)(page, art, frame);
  const still = layer(frame.width, frame.height, back);
  return (ctx, progress) => {
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.drawImage(still, 0, 0);
    const sheet = new Page(ctx, frame, art, page.note);
    front(sheet, clamp(progress));
    sheet.footer();
  };
}
