import { clamp, lerp, type Frame } from "../lib/mascot";
import { MARK_TOKENS, type MarkColor } from "../lib/mark";
import { token, type Ctx } from "./canvas";

export const ART_WIDTH = 84;
export const ART_HEIGHT = 76;

const TAU = Math.PI * 2;
const LEFT = 8;
const TOP = 23;
const GROUND = 48;
const round = Math.round;

export type MascotPalette = Record<MarkColor | "gold" | "goldDeep" | "sky", string>;

export const mascotPalette = (): MascotPalette => {
  const brand = Object.fromEntries(Object.entries(MARK_TOKENS).map(([color, name]) => [color, token(name, "teal")])) as Record<MarkColor, string>;
  return { ...brand, gold: token("--lx-cat-gold", "gold"), goldDeep: token("--lx-cat-gold-deep", "goldenrod"), sky: token("--lx-cat-sky", "skyblue") };
};

const TROPHY = ["..gggggggggg.", "DDgggggggggDD", "D.ggggggggD.D", "D.ggggggggD.D", ".DggggggggDD.", "...ggggggD...", "....ggggD....", "......D......", "....DDDDD....", "...DDDDDDD..."];
const QUESTION = [".####.", "##..##", "##..##", "...##.", "..##..", "..##..", "......", "..##..", "..##.."];
const PLAY = ["#.....", "###...", "#####.", "######", "#####.", "###...", "#....."];
const STITCHES = [
  [[2, 3, 4, 1], [2, 4, 4, 1]],
  [[2, 5, 2, 1], [4, 3, 2, 1]],
  [[3, 2, 1, 4], [4, 2, 1, 4]],
  [[2, 2, 2, 1], [4, 4, 2, 1]],
] as const;

const buffer = (): Ctx => {
  const canvas = document.createElement("canvas");
  canvas.width = ART_WIDTH;
  canvas.height = ART_HEIGHT;
  return canvas.getContext("2d")!;
};

type Point = readonly [x: number, y: number];

function tailLine(f: Frame, clock: number, x: number, y: number): Point[] {
  const points: Point[] = [[x, y]];
  const up = clamp(f.tail, -0.4, 1.3);
  const bend = lerp(-0.62 * f.curl, 0.26, clamp(f.tail));
  let angle = lerp(0.35, -1.35, up);
  for (let i = 0; i < 6; i += 1) {
    x += Math.cos(angle) * 4.25;
    y += Math.sin(angle) * 4.25;
    points.push([x, y]);
    angle += bend + 0.12 * Math.sin(clock * 2.4 - i * 0.9);
  }
  return points;
}

export class MascotPainter {
  private readonly art = buffer();
  private readonly layer = buffer();
  private readonly outline = buffer();
  private pen: Ctx = this.art;

  constructor(private colors: MascotPalette) {}

  recolor(colors: MascotPalette) {
    this.colors = colors;
  }

  get canvas(): HTMLCanvasElement {
    return this.art.canvas;
  }

  private px(x: number, y: number, width: number, height: number, color: string) {
    this.pen.fillStyle = color;
    this.pen.fillRect(round(x) + LEFT, round(y) + TOP, round(width), round(height));
  }

  private sprite(rows: readonly string[], x: number, y: number, colors: Record<string, string>) {
    rows.forEach((row, j) => [...row].forEach((key, i) => colors[key] && this.px(x + i, y + j, 1, 1, colors[key])));
  }

  private part(draw: () => void) {
    const { art, layer, outline } = this;
    layer.clearRect(0, 0, ART_WIDTH, ART_HEIGHT);
    this.pen = layer;
    draw();
    this.pen = art;
    outline.globalCompositeOperation = "copy";
    outline.drawImage(layer.canvas, 0, 0);
    outline.globalCompositeOperation = "source-in";
    outline.fillStyle = this.colors.line;
    outline.fillRect(0, 0, ART_WIDTH, ART_HEIGHT);
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) art.drawImage(outline.canvas, x, y);
    art.drawImage(layer.canvas, 0, 0);
  }

  private blob(cx: number, cy: number, rx: number, ry: number, power: number, shear = 0, shade = 0) {
    const c = this.colors;
    for (let y = Math.floor(cy - ry); y <= cy + ry; y += 1) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x += 1) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (Math.abs(dx) ** power + Math.abs(dy) ** power > 1) continue;
        const light = -dy * 0.8 - dx * 0.3 - shade + ((x + y) & 1 ? 0.035 : -0.035);
        this.px(x, y + round(dx * rx * shear), 1, 1, light > 0.62 ? c.light : light > -0.42 ? c.base : c.deep);
      }
    }
  }

  draw(f: Frame, clock: number) {
    const c = this.colors;
    const art = this.art;
    art.clearRect(0, 0, ART_WIDTH, ART_HEIGHT);
    this.pen = art;
    const dx = round(f.x / 4);
    const dy = -round(f.y / 4);
    const { squash, crouch } = f;
    const asleep = f.sleep !== undefined;
    const wiggle = round(f.wiggle * 0.9);
    const belly = GROUND - 1 - clamp(f.stand, -0.1, 1.15) * 6 * (1 - crouch * 0.8);

    const shadow = round(36 - clamp(f.y / 110) * 16);
    art.globalAlpha = 0.35;
    this.px(31 - shadow / 2 + dx, GROUND + 1, shadow, 1, c.line);
    this.px(33 - shadow / 2 + dx, GROUND + 2, shadow - 4, 1, c.line);
    art.globalAlpha = 1;

    const leg = (x: number, phase: number, fur: string, paw: string, width = 5) => {
      const step = f.run === undefined ? 0 : 4.6 * Math.cos(f.run + phase);
      const raised = f.run === undefined ? 0 : Math.max(0, Math.sin(f.run + phase)) * 3.4;
      const foot = GROUND - round(raised) + dy;
      const top = belly - 3 + dy;
      for (let y = round(top); y < foot - 2; y += 1) this.px(x + dx + (step * (y - top)) / Math.max(1, foot - 2 - top), y, width, 1, fur);
      const at = x + dx + step;
      this.px(at - 1.6, foot - 3, width + 2, 1, paw);
      this.px(at - 2.4, foot - 2, width + 3, 2, paw);
      this.px(at - 0.4, foot - 1, 1, 1, fur);
      this.px(at + 1.8, foot - 1, 1, 1, fur);
    };

    const rump = crouch * 2.6;
    if (!asleep) this.tail(f, clock, dx + wiggle, dy, (belly - 5 - rump * 0.4));
    this.part(() => {
      leg(41 + wiggle, Math.PI * 0.9, c.dark, c.deep);
      leg(23, 0.2, c.dark, c.deep);
    });
    this.part(() => {
      const y = belly - 8 + crouch * 1.5 + squash * 8;
      const ry = 8.6 - crouch * 1.6 - squash * 8;
      this.blob(32 + dx + wiggle * 0.5, y + dy, 17.5 + squash * 5, ry, 2.7, 0, 0.12);
      this.blob(39 + dx + wiggle, y - 1 - rump + dy, 9.5 + squash * 3, ry + 0.2, 2.2, 0, 0.05);
      const padX = 38 + dx + wiggle;
      const padY = y - 1 - rump * 0.6 + dy;
      this.px(padX, padY, 6, 2, c.dark);
      this.px(padX + 2, padY - 2, 2, 6, c.dark);
      this.px(padX + 8, padY + 1, 2, 2, c.dark);
      this.px(padX + 8, padY - 2, 1, 1, c.dark);
      this.pen.globalCompositeOperation = "source-atop";
      for (let i = 0; i < 4; i += 1) this.px(12 + dx + i, y - 9 + dy + i * 2, 24 - i * 2, 3, c.deep);
      this.px(14 + dx, y + 3 + dy, 9, 9, c.base);
      this.px(15 + dx, y + 3 + dy, 5, 7, c.shine);
      this.pen.globalCompositeOperation = "source-over";
    });
    this.part(() => {
      if (!asleep && GROUND - 1 - belly > 1) this.px(37.5 + dx + wiggle, belly - 4.5 - rump * 0.3 + dy, 7, 4, c.base);
      leg(37 + wiggle, 0, c.base, c.shine, 6);
    });

    const headX = 22 + dx + round(f.headX / 3) + round(f.lookX * 1.2);
    const breath = asleep && Math.sin(f.sleep! * TAU) > 0 ? 0.9 : 0;
    const headY = belly - 18 + dy + f.headY / 4 + crouch * 5 + squash * 12 + breath + f.lookY * 0.5;
    const raised = clamp(f.wave);
    const arm = () => {
      if (f.run !== undefined) this.part(() => leg(17, Math.PI * 1.1, c.base, c.shine));
      else if (raised < 0.2) this.part(() => leg(16, 0, c.base, c.shine));
      else this.paw(raised, f.waveSwing, dx, dy, belly, headY);
    };
    if (raised < 0.2) arm();
    if (asleep) this.sleepingTail(dx, dy);
    this.part(() => this.head(f, headX, headY, 13.5 + squash * 4, 10.4 - squash * 7));
    if (raised >= 0.2) arm();
    this.extras(f, clock, round(headX) - 12, round(headY - 10.4 + squash * 7));
  }

  private tail(f: Frame, clock: number, dx: number, dy: number, y: number) {
    const c = this.colors;
    const points = tailLine(f, clock, 45.5, y);
    this.part(() => {
      for (let i = 0; i < points.length - 1; i += 1) {
        const tip = i >= 4;
        for (let k = 0; k < 5; k += 1) {
          const x = lerp(points[i][0], points[i + 1][0], k / 5) + dx;
          const at = lerp(points[i][1], points[i + 1][1], k / 5) + dy;
          this.px(x - 2, at - 1.5, 4, 3, tip ? c.shine : c.deep);
          this.px(x - 1.5, at - 2, 3, 4, tip ? c.shine : c.deep);
          if (!tip) this.px(x - 1.5, at - 2, 2, 1, c.base);
        }
      }
    });
  }

  private sleepingTail(dx: number, dy: number) {
    const c = this.colors;
    this.part(() => {
      for (let i = 0; i <= 20; i += 1) {
        const u = i / 20;
        const x = lerp(48, 29, u) + dx;
        const y = GROUND - 4.2 + dy + Math.sin(u * 3);
        this.px(x, y, 4, 4, u > 0.72 ? c.shine : c.deep);
        if (u <= 0.72) this.px(x, y, 4, 1, c.base);
      }
    });
  }

  private paw(raised: number, swing: number, dx: number, dy: number, belly: number, headY: number) {
    const c = this.colors;
    const x = lerp(15, 4.5, raised) + swing * 1.5 + dx;
    const y = lerp(GROUND - 4 + dy, headY + 1 - Math.abs(swing), raised);
    this.part(() => {
      for (let i = 0; i <= 9; i += 1) {
        const u = i / 9;
        const arc = (1 - u) * u;
        this.px(lerp(18 + dx, x - 0.5, u) - arc * 8, lerp(belly - 5 + dy, y + 3, u) + arc * 7, 5, 4, c.base);
      }
      this.px(x - 3, y - 1, 8, 6, c.shine);
      this.px(x - 2, y - 3, 2, 2, c.shine);
      this.px(x + 0.6, y - 4, 2, 3, c.shine);
      this.px(x + 3, y - 3, 2, 2, c.shine);
      this.px(x - 1, y + 1, 4, 2, c.blush);
      this.px(x, y, 2, 1, c.blush);
      this.px(x - 2, y - 1, 1, 1, c.blush);
      this.px(x + 1, y - 2, 1, 1, c.blush);
      this.px(x + 4, y - 1, 1, 1, c.blush);
    });
  }

  private head(f: Frame, cx: number, cy: number, rx: number, ry: number) {
    const c = this.colors;
    const shear = f.tilt * 0.62;
    const px = (x: number, y: number, width: number, height: number, color: string) => this.px(x, y + round((x + width / 2 - cx) * shear), width, height, color);
    for (const side of [-1, 1]) {
      const fold = clamp(side < 0 ? f.earLeft : f.earRight, -0.2, 1);
      const height = round(8 - fold * 4);
      const baseX = cx + side * (8.2 + fold * 2);
      const baseY = cy - ry + 3.4 + fold * 1.2 + (f.squash > 0.1 ? 1 : 0);
      for (let i = 0; i < height + 3; i += 1) {
        const y = baseY - height + i;
        const width = Math.min(9, 1.6 + i * (1.02 + fold * 0.5));
        const x = baseX + side * (1 - i / height) * (1.6 + fold * 5) - width / 2;
        px(x, y, width, 1, i < 2 ? c.light : c.base);
        if (i > 2 && width > 4.4) px(x + 1.6 + (side < 0 ? 0.5 : 0), y, width - 3.6, 1, i < 5 ? c.dark : c.blush);
      }
    }
    this.blob(cx, cy, rx, ry, 2.55, shear);
    px(cx - 5, cy - ry + 1, 2, 3, c.dark);
    px(cx - 1, cy - ry, 2, 5, c.dark);
    px(cx + 3, cy - ry + 1, 2, 3, c.dark);
    px(cx - 9, cy - ry + 3, 3, 1, c.shine);
    px(cx - 10, cy - ry + 4, 2, 1, c.shine);

    const x = round(cx) + round(f.lookX * 2.2);
    const y = round(cy) + round(f.lookY * 1.3);
    px(x - 4, y + 3, 8, 5, c.shine);
    px(x - 5, y + 4, 10, 3, c.shine);
    px(x - 11, y + 3, 3, 2, c.blush);
    px(x + 8, y + 3, 3, 2, c.blush);
    for (const eye of [x - 8, x + 4]) this.eye(f, eye, y - 4, px);
    px(x - 1, y + 3, 2, 1, c.eyes);
    if (f.mouth > 0.4) {
      px(x - 2, y + 5, 4, 3, c.eyes);
      px(x - 1, y + 7, 2, 1, c.blush);
    } else {
      px(x - 3, y + 5, 1, 1, c.eyes);
      px(x - 2, y + 6, 1, 1, c.eyes);
      px(x - 1, y + 5, 2, 1, c.eyes);
      px(x + 1, y + 6, 1, 1, c.eyes);
      px(x + 2, y + 5, 1, 1, c.eyes);
    }
  }

  private eye(f: Frame, x: number, y: number, px: (x: number, y: number, width: number, height: number, color: string) => void) {
    const c = this.colors;
    if (f.happy > 0.5) {
      px(x, y + 3, 1, 2, c.eyes);
      px(x + 1, y + 2, 2, 1, c.eyes);
      px(x + 3, y + 3, 1, 2, c.eyes);
    } else if (f.lid < 0.3) {
      px(x, y + 3, 1, 1, c.eyes);
      px(x + 1, y + 4, 2, 1, c.eyes);
      px(x + 3, y + 3, 1, 1, c.eyes);
    } else if (f.lid < 0.75) px(x, y + 2, 4, 3, c.eyes);
    else {
      px(x, y, 4, 7, c.eyes);
      px(x + (f.lookX > 0.3 ? 2 : 0), y + (f.lookY < -0.3 ? 0 : 1), 2, 2, c.glint);
      px(x + (f.lookX > 0.3 ? 1 : 2), y + 5, 1, 1, c.light);
    }
  }

  private extras(f: Frame, clock: number, x: number, y: number) {
    const c = this.colors;
    const { ball, trophy = 0, confetti = 0, sleep, question = 0, play = 0, press = 0, jet, run } = f;
    const paper = [c.gold, c.shine, c.blush, c.sky, c.glint];
    if (ball !== undefined) {
      const at = round((112 - ball * 92) / 4) - 4;
      const top = GROUND - 7;
      const turn = ((round(-ball * 11) % 4) + 4) % 4;
      this.part(() => {
        this.px(at + 2, top, 4, 8, c.gold);
        this.px(at + 1, top + 1, 6, 6, c.gold);
        this.px(at, top + 2, 8, 4, c.gold);
        this.px(at + 2, top + 1, 2, 1, c.glint);
        this.px(at + 1, top + 6, 6, 1, c.goldDeep);
        for (const [left, down, width, height] of STITCHES[turn]) this.px(at + left, top + down, width, height, c.goldDeep);
      });
    }
    if (trophy > 0.4) {
      const top = y - 20 - (trophy > 1.08 ? 1 : 0);
      this.part(() => {
        this.sprite(TROPHY, x + 6, top, { g: c.gold, D: c.goldDeep });
        this.px(x + 9, top + 1, 1, 4, c.glint);
        this.px(x + 10, top + 1, 1, 1, c.glint);
      });
    }
    if (confetti > 0 && confetti < 2.2) {
      for (let i = 0; i < 30; i += 1) {
        const angle = -Math.PI / 2 + (((i * 0.618) % 1) - 0.5) * 2.6;
        const reach = (34 + ((i * 37) % 20)) * confetti;
        const flat = (i + round(confetti * 9)) % 3;
        this.px(x + 12 + Math.cos(angle) * reach * Math.exp(-confetti * 0.55), y - 6 + Math.sin(angle) * reach + 38 * confetti * confetti, flat ? 1 : 2, i % 4 ? 1 : 2, paper[i % 5]);
      }
    }
    if (sleep !== undefined) {
      for (let i = 0; i < 3; i += 1) {
        const u = (sleep + i / 3) % 1;
        if (u < 0.08 || u > 0.92) continue;
        const left = x + 25 + round(u * 9);
        const top = y - 2 - round(u * 15);
        const size = u > 0.5 ? 5 : u > 0.25 ? 4 : 3;
        this.px(left, top, size, 1, c.base);
        this.px(left, top + size - 1, size, 1, c.base);
        for (let j = 1; j < size - 1; j += 1) this.px(left + size - 1 - j, top + j, 1, 1, c.base);
      }
    }
    if (question > 0.4) this.part(() => this.sprite(QUESTION, x + 27, y - 11 + round(Math.sin(clock * 4) * 0.7), { "#": c.gold }));
    if (play > 0.4) {
      const down = round(press * 3);
      this.part(() => {
        this.px(44, GROUND - 2, 19, 3, c.dark);
        this.px(45, GROUND - 6 + down, 17, 4 - down, c.glint);
        this.px(45, GROUND - 3 + Math.min(1, down), 17, 1, c.shine);
      });
      if (press < 0.1) this.part(() => this.sprite(PLAY, 55, GROUND - 20 + round(Math.sin(clock * 4) * 0.8), { "#": c.glint }));
    }
    if (jet !== undefined) {
      const u = clamp(jet / 0.6);
      for (let i = 0; i < 9 && u < 1; i += 1) {
        const angle = Math.PI * (1.08 + i * 0.105);
        const size = u < 0.5 ? 2 : 1;
        this.px(54 + Math.cos(angle) * (8 + 22 * u), GROUND - 3 + Math.sin(angle) * (4 + 17 * u), size === 2 ? 3 : 1, size, paper[i % 5]);
      }
    }
    if (run !== undefined) {
      this.art.globalAlpha = 0.4;
      for (let i = 0; i < 4; i += 1) {
        const u = ((run / TAU) * 0.5 + i / 4) % 1;
        this.px(6 + u * 56, GROUND + 3 + (i % 2), lerp(5, 2, u), 1, c.base);
      }
      this.art.globalAlpha = 1;
    }
  }
}
