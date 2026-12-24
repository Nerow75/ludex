import { GAMES, type SiteGame } from "./games";
import type { Platform } from "../src/lib/api";

const OPEN: readonly { platform: Platform; games: readonly string[]; wide: readonly [number, number, number]; tall: readonly [number, number, number] }[] = [
  { platform: "steam", games: ["1145360", "1245620", "413150"], wide: [16, 12, -4], tall: [30, 17, -4] },
  { platform: "epic", games: ["252950", "1332010"], wide: [41, 9, 3], tall: [79, 21, 5] },
  { platform: "gog", games: ["1091500", "292030"], wide: [63, 13, -3], tall: [23, 53, 4] },
  { platform: "xbox", games: ["1551360"], wide: [84, 10, 5], tall: [60, 57, -5] },
  { platform: "ea", games: ["1426210"], wide: [12, 34, 5], tall: [86, 62, 6] },
  { platform: "ubisoft", games: ["812140"], wide: [35, 33, -5], tall: [17, 91, -5] },
  { platform: "rockstar", games: ["1174180"], wide: [57, 36, 4], tall: [47, 95, 4] },
  { platform: "battlenet", games: ["2357570"], wide: [80, 34, -4], tall: [79, 98, -4] },
];

const SIZES = {
  wide: { small: 6.4, big: 11.5, gap: 1.8, columns: 6, top: 8.2, bar: 3.6, pad: 1 },
  tall: { small: 13, big: 20, gap: 3, columns: 4, top: 14, bar: 8, pad: 2 },
} as const;

type View = keyof typeof SIZES;
const ORDER = ["1145360", "1091500", "1551360", "413150", "1174180", "252950", "1245620", "292030", "1332010", "2357570", "1426210", "812140"];
const round = (value: number) => Math.round(value * 100) / 100;

export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
  turn: number;
}

export interface Place extends Frame {
  moveX: number;
  moveY: number;
  scale: number;
}

const frame = (view: View, index: number): Frame => {
  const { small, bar, pad } = SIZES[view];
  const open = OPEN[index];
  const count = open.games.length;
  const width = Math.max(count * small + (count + 1) * pad, view === "wide" ? 13 : 26);
  const height = bar + small * 1.5 + pad;
  const [x, y, turn] = open[view];
  return { x: round(x - width / 2), y: round(y - height / 2), width: round(width), height: round(height), turn };
};

const place = (view: View, id: string): Place => {
  const { small, big, gap, columns, top, bar, pad } = SIZES[view];
  const slot = ORDER.indexOf(id);
  const left = (100 - columns * big - (columns - 1) * gap) / 2;
  const x = left + (slot % columns) * (big + gap);
  const y = top + Math.floor(slot / columns) * (big * 1.5 + gap);
  const index = OPEN.findIndex((open) => open.games.includes(id));
  const { games } = OPEN[index];
  const [centerX, centerY, turn] = OPEN[index][view];
  const { height } = frame(view, index);
  const alongX = (games.indexOf(id) - (games.length - 1) / 2) * (small + pad);
  const alongY = bar + small * 0.75 - height / 2;
  const angle = (turn * Math.PI) / 180;
  const toX = centerX + alongX * Math.cos(angle) - alongY * Math.sin(angle);
  const toY = centerY + alongX * Math.sin(angle) + alongY * Math.cos(angle);
  return {
    x: round(x),
    y: round(y),
    width: big,
    height: round(big * 1.5),
    turn,
    moveX: round(toX - x - big / 2),
    moveY: round(toY - y - big * 0.75),
    scale: round(small / big),
  };
};

export const WINDOWS = OPEN.map(({ platform }, i) => ({ platform, wide: frame("wide", i), tall: frame("tall", i) }));
export const PIECES = ORDER.map((id) => ({ game: GAMES.find((game) => game.id === id) as SiteGame, wide: place("wide", id), tall: place("tall", id) }));
