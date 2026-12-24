export type MarkColor = "line" | "dark" | "deep" | "base" | "light" | "shine" | "blush" | "eyes" | "glint";

export const MARK_TOKENS: Record<MarkColor, string> = {
  line: "--lx-brand-line",
  dark: "--lx-brand-dark",
  deep: "--lx-brand-deep",
  base: "--lx-brand",
  light: "--lx-brand-light",
  shine: "--lx-brand-shine",
  blush: "--lx-brand-blush",
  eyes: "--lx-on-brand",
  glint: "--lx-brand-glint",
};

export interface MarkRect {
  x: number;
  y: number;
  width: number;
  color: MarkColor;
}

export interface MarkArt {
  grid: number;
  body: MarkRect[];
  eyes: MarkRect[];
  asleep: MarkRect[];
}

interface Sprite {
  rows: readonly string[];
  eyes: { left: number; right: number; top: number; width: number; height: number };
}

const COLORS: Record<string, MarkColor> = { o: "line", d: "dark", s: "deep", b: "base", l: "light", h: "shine", p: "blush", k: "eyes", w: "glint" };

const SPRITES: Record<number, Sprite> = {
  16: {
    eyes: { left: 3, right: 11, top: 8, width: 2, height: 4 },
    rows: [
      "................",
      ".ll..........ll.",
      ".lbl........lbl.",
      "lbpbl......lbpbl",
      "lbppbbbbbbbbppbl",
      "bbbbbbdbbdbbbbbb",
      "bbbbbbdbbdbbbbbb",
      "bbbbbbbbbbbbbbbb",
      "bbbkkbbbbbbkkbbb",
      "bbbkwbbbbbbkwbbb",
      "bbbkkbbbbbbkkbbb",
      "bbbkkbhkkhbkkbbb",
      "bbbbbbhhhhbbbbbb",
      ".bbbbbbbbbbbbbb.",
      "..ssssssssssss..",
      "................",
    ],
  },
  24: {
    eyes: { left: 4, right: 17, top: 11, width: 3, height: 6 },
    rows: [
      "........................",
      "..ll................ll..",
      "..lbl..............lbl..",
      ".lbbbl............lbbbl.",
      ".lbpbbl..........lbbpbl.",
      ".bbppbbllllllllllbbppbb.",
      ".bbppbbbbdbbbbdbbbbppbb.",
      ".bbbbbbbbdbddbdbbbbbbbb.",
      "bbbbbbbbbdbddbdbbbbbbbbb",
      "bbbbbbbbbbbddbbbbbbbbbbb",
      "bbbbbbbbbbbbbbbbbbbbbbbb",
      "bbbbkkkbbbbbbbbbbkkkbbbb",
      "bbbbwwkbbbbbbbbbbwwkbbbb",
      "bbbbwwkbbbbbbbbbbwwkbbbb",
      "bbbbkkkbbbbbbbbbbkkkbbbb",
      "bbbbkkkbbhhkkhhbbkkkbbbb",
      "bpppkkkbhhhkkhhhbkkkpppb",
      "bpppbbbbhhkhhkhhbbbbpppb",
      "bbbbbbbbbhhhhhhbbbbbbbbb",
      ".bbbbbbbbbbbbbbbbbbbbbb.",
      ".sbbbbbbbbbbbbbbbbbbbbs.",
      "..ssssssssssssssssssss..",
      "....ssssssssssssssss....",
      "........................",
    ],
  },
  28: {
    eyes: { left: 6, right: 18, top: 12, width: 4, height: 7 },
    rows: [
      "...oo..................oo...",
      "..ollo................ollo..",
      "..olllo..............olllo..",
      "..obbbbo.............obbbbo.",
      ".obbbdbo............obdbbbo.",
      ".obbddbboooooooooooobbddbbo.",
      ".obbpppllllllddllblblpppbbo.",
      ".obbpllllddllddlbddbbbbpbbbo",
      "obbllllllddblddbbddbbbbbbbbo",
      "oblllhhhbddbbddbbddbbbbbbbbo",
      "ollhhlbbbbbbddbbbbbbbbbbbbbo",
      "olbbbbbbbbbbbbbbbbbbbbbbbbbo",
      "obbbbbkkkkbbbbbbbbkkkkbbbbbo",
      "obbbbbwwkkbbbbbbbbwwkkbbbbbo",
      "obbbbbwwkkbbbbbbbbwwkkbbbbbo",
      "obbbbbkkkkbbbbbbbbkkkkbbbbbo",
      "obbbbbkkkkbbbbbbbbkkkkbbbbbo",
      "obbbbbkklkbbbbbbbbkklkbbbbso",
      "obbbbbkkkkbbbbbbbbkkkkbsbsso",
      "obbpppbbbbhhhkkhhhbbsbpppsso",
      "obbpppbbbhhhhhhhhhhssspppsso",
      ".obbbbbbbhhkhkkhkhhssssssso.",
      ".obbbbbbbhhhkhhkhhhssssssso.",
      "..obbbsbsshhhhhhhhssssssso..",
      "...oossssssssssssssssssoo...",
      ".....oossssssssssssssoo.....",
      ".......oooooooooooooo.......",
      "............................",
    ],
  },
};

function runs(grid: number, at: (x: number, y: number) => MarkColor | undefined): MarkRect[] {
  const rects: MarkRect[] = [];
  for (let y = 0; y < grid; y += 1) {
    for (let x = 0; x < grid; ) {
      const color = at(x, y);
      let width = 1;
      while (color && x + width < grid && at(x + width, y) === color) width += 1;
      if (color) rects.push({ x, y, width, color });
      x += width;
    }
  }
  return rects;
}

function build(grid: number): MarkArt {
  const { rows, eyes } = SPRITES[grid];
  const within = (x: number, y: number) => y >= eyes.top && y < eyes.top + eyes.height && [eyes.left, eyes.right].some((from) => x >= from && x < from + eyes.width);
  const closed = eyes.top + Math.ceil(eyes.height / 2);
  return {
    grid,
    body: runs(grid, (x, y) => (within(x, y) ? "base" : COLORS[rows[y][x]])),
    eyes: runs(grid, (x, y) => (within(x, y) ? COLORS[rows[y][x]] : undefined)),
    asleep: runs(grid, (x, y) => (within(x, y) && y === closed ? "eyes" : undefined)),
  };
}

const GRIDS = [28, 24, 16] as const;
const ART = new Map(GRIDS.map((grid) => [grid as number, build(grid)]));

export function markArt(size: number): MarkArt {
  const grid = GRIDS.find((g) => size >= g && size % g === 0) ?? GRIDS.find((g) => size >= g) ?? 16;
  return ART.get(grid)!;
}

export const markSize = (room: number) => Math.max(16, ...GRIDS.map((grid) => Math.floor(room / grid) * grid));

export function markPaths(rects: readonly MarkRect[]): [MarkColor, string][] {
  const paths = new Map<MarkColor, string>();
  for (const { x, y, width, color } of rects) paths.set(color, `${paths.get(color) ?? ""}M${x} ${y}h${width}v1h-${width}z`);
  return [...paths];
}
