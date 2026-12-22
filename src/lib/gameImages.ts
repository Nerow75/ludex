import type { ArtKind, CropArea, PlacedImage, WaitingImage } from "./api";

export const ART_KINDS: readonly ArtKind[] = ["cover", "hero", "logo"];
export const MAX_ZOOM = 4;
const FULL = 10_000;

const FRAMES: Partial<Record<ArtKind, number>> = { cover: 2 / 3, hero: 96 / 31 };

export const frameOf = (kind: ArtKind): number | null => FRAMES[kind] ?? null;

export interface Framing {
  zoom: number;
  x: number;
  y: number;
}

export const CENTERED: Framing = { zoom: 1, x: 0.5, y: 0.5 };

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

function widest(image: number, frame: number) {
  return image > frame ? { w: frame / image, h: 1 } : { w: 1, h: image / frame };
}

export function areaOf(framing: Framing, image: number, frame: number): CropArea {
  const base = widest(image, frame);
  const zoom = clamp(framing.zoom, 1, MAX_ZOOM);
  const w = Math.round((base.w / zoom) * FULL);
  const h = Math.round((base.h / zoom) * FULL);
  return { x: Math.round(clamp(framing.x, 0, 1) * (FULL - w)), y: Math.round(clamp(framing.y, 0, 1) * (FULL - h)), w, h };
}

export function framingOf(area: CropArea | null, image: number, frame: number): Framing {
  if (!area) return CENTERED;
  const base = widest(image, frame);
  const place = (start: number, length: number) => (length >= FULL ? 0.5 : clamp(start / (FULL - length), 0, 1));
  return { zoom: clamp((base.w * FULL) / area.w, 1, MAX_ZOOM), x: place(area.x, area.w), y: place(area.y, area.h) };
}

export function dragged(framing: Framing, image: number, frame: number, dx: number, dy: number): Framing {
  const area = areaOf(framing, image, frame);
  const moved = (at: number, length: number, delta: number) => {
    const free = FULL - length;
    return free <= 0 ? 0.5 : clamp(at - (delta * length) / free, 0, 1);
  };
  return { zoom: framing.zoom, x: moved(framing.x, area.w, dx), y: moved(framing.y, area.h, dy) };
}

export function cropStyle(area: CropArea) {
  const percent = (n: number) => `${+(n * 100).toFixed(3)}%`;
  return { width: percent(FULL / area.w), height: percent(FULL / area.h), left: percent(-area.x / area.w), top: percent(-area.y / area.h) };
}

export interface BatchRow {
  index: number;
  gameId: string | null;
  kind: ArtKind;
}

export const batchRows = (images: readonly WaitingImage[]): BatchRow[] => images.map(({ index, gameId, kind }) => ({ index, gameId, kind }));

export function doubled(rows: readonly BatchRow[]): ReadonlySet<number> {
  const seen = new Set<string>();
  const out = new Set<number>();
  for (const row of rows) {
    if (!row.gameId) continue;
    const key = `${row.kind} ${row.gameId}`;
    if (seen.has(key)) out.add(row.index);
    seen.add(key);
  }
  return out;
}

export function toPlace(rows: readonly BatchRow[]): PlacedImage[] {
  const skip = doubled(rows);
  return rows.flatMap((r) => (r.gameId && !skip.has(r.index) ? [{ index: r.index, id: r.gameId, kind: r.kind }] : []));
}
