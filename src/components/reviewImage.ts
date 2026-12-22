import type { Game } from "../lib/api";
import { ambientFromImage, titleColor } from "../lib/color";
import type { CardFinish } from "../lib/editions";
import { cleanTitle } from "../lib/format";
import { t } from "../lib/i18n";
import { cleanReviewText, CRITERION_LABEL, formatScore, overallScore, ratedCriteria, verdictOf, type ReviewDraft } from "../lib/review";
import { alpha, coverFit, drawMark, ellipsis, loadImage, token, wrap, type Ctx } from "./canvas";

export type CardFormat = "story" | "post";
export type CardStyle = "cover" | "full" | "plain";
export const CARD_FORMATS: readonly CardFormat[] = ["story", "post"];
export const CARD_STYLES: readonly CardStyle[] = ["cover", "full", "plain"];
export const CARD_FINISHES: readonly (CardFinish | "none")[] = ["none", "platinum", "holo"];

interface Frame {
  width: number;
  height: number;
  top: number;
  bottom: number;
}
export const CARD_SIZE: Record<CardFormat, Frame> = {
  story: { width: 1080, height: 1920, top: 250, bottom: 1670 },
  post: { width: 1080, height: 1350, top: 72, bottom: 1278 },
};
const PAD = 72;
const GAP = 44;
const FOOTER = 56;
const COLUMN_GAP = 56;
const BLUR_SCALE = 10;
const HERO_ROOM = 640;
const COMMA = 0.19;
const FRAME_WIDTH = 22;
const FRAME_RADIUS = 34;
const SHEEN = 0.16;
const FINISH_TOKENS: Record<CardFinish, readonly string[]> = {
  platinum: [2, 1, 2, 3, 1, 2, 1, 3, 2].map((n) => `--lx-platinum-${n}`),
  holo: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1].map((n) => `--lx-holo-${n}`),
};

export interface CardArt {
  cover: HTMLImageElement | null;
  hero: HTMLImageElement | null;
  tint: string;
}

export async function loadCardArt(game: Game): Promise<CardArt> {
  const image = game.coverUrl ?? game.heroUrl;
  const [cover, hero, tint] = await Promise.all([
    loadImage(game.coverUrl),
    loadImage(game.heroUrl),
    image ? ambientFromImage(image) : Promise.resolve(null),
    ...["500", "600"].map((w) => document.fonts.load(`${w} 40px ${token("--lx-font-body", "sans-serif")}`).catch(() => [])),
  ]);
  return { cover, hero, tint: tint ?? titleColor(game.title) };
}

interface Ink {
  text: string;
  soft: string;
  track: string;
  fill: string;
}

interface Block {
  height: number;
  draw: (y: number) => void;
}

class Card {
  readonly width: number;
  readonly score: number;
  readonly font = token("--lx-font-body", "sans-serif");

  constructor(
    readonly ctx: Ctx,
    readonly frame: Frame,
    readonly game: Game,
    readonly draft: ReviewDraft,
    readonly art: CardArt,
    readonly ink: Ink,
    readonly finish: CardFinish | null,
  ) {
    this.width = frame.width - 2 * PAD;
    this.score = overallScore(draft) ?? 0;
  }

  write(text: string, x: number, y: number, size: number, weight: number, color: string, spacing = 0) {
    this.set(size, weight, spacing);
    this.ctx.fillStyle = color;
    this.ctx.fillText(text, x, y);
    this.ctx.letterSpacing = "0px";
  }

  set(size: number, weight: number, spacing = 0) {
    this.ctx.font = `${weight} ${size}px ${this.font}`;
    this.ctx.letterSpacing = `${spacing * size}px`;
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
    return { height: rows.length * step, draw: (y) => rows.forEach((row, i) => this.write(row, PAD, y + step * i + (step + size * 0.72) / 2, size, weight, color, spacing)) };
  }

  title(sizes: readonly number[], width = this.width, lines = 2): Block {
    return this.paragraph(cleanTitle(this.game.title), sizes, 600, this.ink.text, width, lines, 1.12, -0.02);
  }

  review(): Block | null {
    const text = cleanReviewText(this.draft.text);
    return text ? this.paragraph(text, [38, 36, 34, 32, 30], 500, this.ink.text, this.width, 5, 1.4) : null;
  }

  criteria(): Block | null {
    const rated = ratedCriteria(this.draft.scores);
    if (!rated.length) return null;
    const columns = rated.length > 3 ? 2 : 1;
    const column = (this.width - (columns - 1) * COLUMN_GAP) / columns;
    const rows = Math.ceil(rated.length / columns);
    const row = 58;
    const gap = 26;
    return {
      height: rows * row + (rows - 1) * gap,
      draw: (top) =>
        rated.forEach(({ criterion, score }, i) => {
          const x = PAD + (i % columns) * (column + COLUMN_GAP);
          const y = top + Math.floor(i / columns) * (row + gap);
          const value = formatScore(score);
          const valueWidth = this.measure(value, 34, 600);
          this.set(34, 500);
          this.write(ellipsis(this.ctx, CRITERION_LABEL[criterion], column - valueWidth - 24), x, y + 28, 34, 500, this.ink.soft);
          this.write(value, x + column - valueWidth, y + 28, 34, 600, this.ink.text);
          this.bar(x, y + 46, column, 12, score / 100);
        }),
    };
  }

  bar(x: number, y: number, width: number, height: number, share: number) {
    this.round(x, y, width, height, height / 2, this.ink.track);
    if (share > 0) this.round(x, y, Math.max(height, width * share), height, height / 2, this.ink.fill);
  }

  round(x: number, y: number, width: number, height: number, radius: number, color: string) {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, width, height, radius);
    this.ctx.fill();
  }

  bigScore(x: number, baseline: number, size: number) {
    const value = formatScore(this.score);
    this.write(value, x, baseline, size, 600, this.ink.text, -0.05);
    const width = this.measure(value, size, 600, -0.05);
    this.write(t.review.outOf, x + width + size * 0.08, baseline, size * 0.24, 500, this.ink.soft);
  }

  picture(img: HTMLImageElement | null, x: number, y: number, width: number, height: number, radius: number) {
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
      ctx.fillStyle = alpha(ctx, this.art.tint, 0.5);
      ctx.fillRect(x, y, width, height);
      this.set(height * 0.09, 600);
      const lines = wrap(ctx, cleanTitle(this.game.title), width * 0.8, 4);
      lines.forEach((line, i) => this.write(line, x + width * 0.1, y + height * (0.88 - 0.1 * (lines.length - 1 - i)), height * 0.09, 600, token("--lx-on-art", "white")));
    }
    ctx.restore();
  }

  verdictBelow(x: number, baseline: number, size: number, text: number) {
    this.write(verdictOf(this.score), x, baseline + size * COMMA + text, text, 600, this.ink.fill);
  }

  private paint(gradient: CanvasGradient, opacity: number): CanvasGradient {
    const stops = this.finish ? FINISH_TOKENS[this.finish] : [];
    stops.forEach((name, i) => gradient.addColorStop(i / (stops.length - 1), alpha(this.ctx, token(name, "white"), opacity)));
    return gradient;
  }

  sheen() {
    if (this.finish !== "holo") return;
    const { width, height } = this.frame;
    this.ctx.fillStyle = this.paint(this.ctx.createLinearGradient(0, 0, width, height), SHEEN);
    this.ctx.fillRect(0, 0, width, height);
  }

  border() {
    if (!this.finish) return;
    const { ctx } = this;
    const { width, height } = this.frame;
    const metal = this.paint(ctx.createConicGradient(Math.PI * 0.66, width / 2, height / 2), 1);
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.roundRect(FRAME_WIDTH, FRAME_WIDTH, width - 2 * FRAME_WIDTH, height - 2 * FRAME_WIDTH, FRAME_RADIUS);
    ctx.fillStyle = metal;
    ctx.fill("evenodd");
  }

  footer() {
    const y = this.frame.bottom - FOOTER;
    drawMark(this.ctx, { tail: token("--lx-brand-deep", "teal"), fur: token("--lx-brand", "teal"), eyes: token("--lx-on-brand", "black") }, PAD, y, FOOTER);
    this.write(t.review.share.footer, PAD + FOOTER + 18, y + FOOTER / 2 + 11, 32, 500, this.ink.soft);
  }

  stack(blocks: readonly Block[], top: number, gap = GAP) {
    let y = top;
    for (const b of blocks) {
      b.draw(y);
      y += b.height + gap;
    }
  }
}

const present = (blocks: readonly (Block | null)[]): Block[] => blocks.filter((b): b is Block => b !== null);
const heightOf = (blocks: readonly Block[], gap = GAP) => blocks.reduce((h, b) => h + b.height, 0) + gap * Math.max(0, blocks.length - 1);

const artInk = (ctx: Ctx, tint: string): Ink => {
  const text = token("--lx-on-art", "white");
  return { text, soft: token("--lx-on-art-2", text), track: alpha(ctx, text, 0.18), fill: tint };
};

function fade(ctx: Ctx, frame: Frame, from: number, to: number, stops: readonly (readonly [number, string])[]) {
  const g = ctx.createLinearGradient(0, from, 0, to);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, from, frame.width, frame.height - from);
}

function washed(ctx: Ctx, frame: Frame, { cover, hero, tint }: CardArt) {
  const base = token("--lx-art-base", "black");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, frame.width, frame.height);
  const image = cover ?? hero;
  if (image) {
    const small = document.createElement("canvas");
    small.width = frame.width / BLUR_SCALE;
    small.height = frame.height / BLUR_SCALE;
    const blurred = small.getContext("2d");
    if (blurred) {
      blurred.filter = "blur(9px) saturate(1.3) brightness(0.55)";
      coverFit(blurred, image, -18, -18, small.width + 36, small.height + 36);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(small, 0, 0, frame.width, frame.height);
    }
  } else {
    fade(ctx, frame, 0, frame.height, [[0, alpha(ctx, tint, 0.45)], [1, alpha(ctx, tint, 0.08)]]);
  }
  fade(ctx, frame, 0, frame.height, [[0, alpha(ctx, base, 0.1)], [1, alpha(ctx, base, 0.62)]]);
}

function drawCover(card: Card) {
  const { ctx, frame, art } = card;
  washed(ctx, frame, art);
  card.sheen();
  const rest = present([card.title([68, 60, 54]), card.criteria(), card.review()]);
  const room = frame.bottom - FOOTER - GAP - frame.top;
  const height = Math.min(690, Math.max(280, room - heightOf(rest) - GAP));
  const width = (height * 2) / 3;
  const top = frame.top + Math.max(0, (room - height - GAP - heightOf(rest)) / 2);
  card.picture(art.cover ?? art.hero, PAD, top, width, height, 24);
  const x = PAD + width + 52;
  const space = frame.width - PAD - x;
  const value = formatScore(card.score);
  const wanted = Math.min(300, height * 0.62);
  const size = Math.min(wanted, (wanted * space) / (card.measure(value, wanted, 600, -0.05) + wanted * 0.08 + card.measure(t.review.outOf, wanted * 0.24, 500)));
  const middle = top + height / 2;
  card.bigScore(x - size * 0.03, middle + size * 0.26, size);
  card.verdictBelow(x, middle + size * 0.26, size, 44);
  card.stack(rest, top + height + GAP);
  card.footer();
}

function drawFull(card: Card) {
  const { ctx, frame, art } = card;
  const base = token("--lx-art-base", "black");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, frame.width, frame.height);
  const size = 250;
  const score: Block = {
    height: size * (0.75 + COMMA),
    draw: (y) => {
      card.bigScore(PAD - size * 0.03, y + size * 0.75, size);
      const verdict = verdictOf(card.score);
      card.write(verdict, frame.width - PAD - card.measure(verdict, 48, 600), y + size * 0.75, 48, 600, card.ink.fill);
    },
  };
  const blocks = present([card.title([80, 70, 60]), score, card.criteria(), card.review()]);
  const top = frame.bottom - FOOTER - GAP - heightOf(blocks);
  const wide = top < HERO_ROOM ? art.hero : null;
  const image = wide ?? art.cover ?? art.hero;
  if (image) {
    coverFit(ctx, image, 0, 0, frame.width, image === art.cover ? frame.width * 1.5 : top + 220);
  } else {
    fade(ctx, frame, 0, frame.height, [[0, alpha(ctx, art.tint, 0.6)], [1, alpha(ctx, art.tint, 0)]]);
  }
  const from = top - Math.min(420, top * 0.6);
  fade(ctx, frame, from, top + 220, [[0, alpha(ctx, base, 0)], [0.45, alpha(ctx, base, 0.62)], [0.75, alpha(ctx, base, 0.9)], [1, base]]);
  card.sheen();
  card.stack(blocks, top);
  card.footer();
}

function drawPlain(card: Card) {
  const { ctx, frame, art } = card;
  ctx.fillStyle = token("--lx-bg", "black");
  ctx.fillRect(0, 0, frame.width, frame.height);
  card.sheen();
  const thumb = frame.height > 1500 ? 220 : 176;
  card.picture(art.cover ?? art.hero, frame.width - PAD - thumb, frame.top, thumb, thumb * 1.5, 18);
  const title = card.title([84, 74, 64, 56, 48], card.width - thumb - 56, 3);
  title.draw(frame.top - 8);
  const rest = present([card.criteria(), card.review()]);
  const bottom = frame.bottom - FOOTER - GAP - heightOf(rest);
  const head = frame.top + Math.max(thumb * 1.5, title.height);
  const room = (rest.length ? bottom - GAP : frame.bottom - FOOTER - GAP) - head;
  const size = Math.min(460, Math.max(120, (room - 90) / (0.72 + COMMA)));
  const baseline = head + (room - size * (0.72 + COMMA) - 52) / 2 + size * 0.72;
  card.bigScore(PAD - size * 0.04, baseline, size);
  card.verdictBelow(PAD, baseline, size, 52);
  card.stack(rest, bottom);
  card.footer();
}

export function drawReviewCard(canvas: HTMLCanvasElement, game: Game, draft: ReviewDraft, art: CardArt, format: CardFormat, style: CardStyle, finish: CardFinish | null = null) {
  const frame = CARD_SIZE[format];
  canvas.width = frame.width;
  canvas.height = frame.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(t.review.share.canvasUnavailable);
  const text = token("--lx-text", "white");
  const ink = style === "plain" ? { text, soft: token("--lx-text-2", text), track: token("--lx-surface-2", "gray"), fill: token("--lx-accent-text", text) } : artInk(ctx, art.tint);
  const card = new Card(ctx, frame, game, draft, art, ink, finish);
  if (style === "cover") drawCover(card);
  else if (style === "full") drawFull(card);
  else drawPlain(card);
  card.border();
}

export async function cardPng(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error(t.review.share.imageFailed);
  return blob;
}
