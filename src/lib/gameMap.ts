import type { GameMap, MapPoint, MapSave } from "./api";

export interface Size {
  w: number;
  h: number;
}
/** Coin de l'image à l'écran (`x`, `y`) et pixels d'écran par pixel d'image (`s`). */
export interface View {
  x: number;
  y: number;
  s: number;
}
type Spot = Pick<MapPoint, "x" | "y">;

export const ZOOM_MAX = 2.4;
export const ZOOM_STEP = 1.5;
const FIT_MAX = 1.1;
/** Part de la carte laissée autour des points cadrés. */
const AROUND = { x: 0.022, y: 0.035 };
/** Un point gardé par les flèches reste à cette distance du bord, en part de la boîte. */
const EDGE = 0.15;
/** Ce qui reste toujours visible de la carte quand on la pousse vers un bord. */
const KEPT = 0.25;

const between = (v: number, min: number, max: number) => Math.min(Math.max(v, Math.min(min, max)), Math.max(min, max));

export const zoomMin = (box: Size, map: Size) => Math.min(box.w / map.w, box.h / map.h) * 0.9;

export function keepInside(view: View, box: Size, map: Size): View {
  const [kx, ky] = [box.w * KEPT, box.h * KEPT];
  return { s: view.s, x: between(view.x, kx - map.w * view.s, box.w - kx), y: between(view.y, ky - map.h * view.s, box.h - ky) };
}

/** Cadre les points donnés, ou la carte entière sans point. */
export function fit(box: Size, map: Size, points: readonly Spot[] = []): View {
  let [x0, x1, y0, y1] = [0, 1, 0, 1];
  if (points.length > 0) {
    const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
    [x0, x1] = [Math.min(...xs) - AROUND.x, Math.max(...xs) + AROUND.x];
    [y0, y1] = [Math.min(...ys) - AROUND.y, Math.max(...ys) + AROUND.y];
  }
  const s = between(Math.min(box.w / ((x1 - x0) * map.w), box.h / ((y1 - y0) * map.h)), zoomMin(box, map), FIT_MAX);
  return keepInside({ s, x: box.w / 2 - ((x0 + x1) / 2) * map.w * s, y: box.h / 2 - ((y0 + y1) / 2) * map.h * s }, box, map);
}

/** Zoome en gardant sous `at` le même endroit de la carte. */
export function zoomAt(view: View, factor: number, at: { x: number; y: number }, box: Size, map: Size): View {
  const s = between(view.s * factor, zoomMin(box, map), ZOOM_MAX);
  return keepInside({ s, x: at.x - ((at.x - view.x) * s) / view.s, y: at.y - ((at.y - view.y) * s) / view.s }, box, map);
}

export const placeOf = (point: Spot, view: View, map: Size) => ({ x: view.x + point.x * map.w * view.s, y: view.y + point.y * map.h * view.s });

export function isShown(point: Spot, view: View, box: Size, map: Size): boolean {
  const at = placeOf(point, view, map);
  return at.x >= 0 && at.x <= box.w && at.y >= 0 && at.y <= box.h;
}

/** Part de la carte visible recouverte par ses points à partir de laquelle ils deviennent de petites pastilles. */
const CROWD = 0.3;

/** Trop de points pour la place visible : vus de loin, ils cacheraient la carte. */
export function crowded(shown: number, disc: number, view: View, box: Size, map: Size): boolean {
  const seen = (from: number, size: number, limit: number) => Math.max(1, Math.min(limit, from + size) - Math.max(0, from));
  return shown * disc * disc > CROWD * seen(view.x, map.w * view.s, box.w) * seen(view.y, map.h * view.s, box.h);
}

/** Ramène un point trop près du bord, pour que les flèches puissent continuer au-delà. */
export function bringIn(view: View, point: Spot, box: Size, map: Size): View {
  const at = placeOf(point, view, map);
  const [ex, ey] = [box.w * EDGE, box.h * EDGE];
  const near = at.x < ex || at.x > box.w - ex || at.y < ey || at.y > box.h - ey;
  return near ? keepInside({ s: view.s, x: view.x + box.w / 2 - at.x, y: view.y + box.h / 2 - at.y }, box, map) : view;
}

/** Taille de la carte dans la vue rapprochée d'un point, en pixels d'écran par pixel d'image. */
const NEAR_SCALE = 1.5;

/** Morceau de carte autour d'un point : taille et place de l'image dans le cadre, et place du point. */
export function closeUp(point: Spot, box: Size, map: Size): Size & { x: number; y: number; at: { x: number; y: number } } {
  const s = Math.max(NEAR_SCALE, box.w / map.w, box.h / map.h);
  const [w, h] = [map.w * s, map.h * s];
  const x = between(box.w / 2 - point.x * w, box.w - w, 0);
  const y = between(box.h / 2 - point.y * h, box.h - h, 0);
  return { w, h, x, y, at: { x: x + point.x * w, y: y + point.y * h } };
}

export interface CategoryCount {
  key: string;
  name: string;
  goal?: string | null;
  byHand?: boolean;
  found: number;
  total: number;
}

export function countCategories(map: GameMap, found: ReadonlySet<string>): CategoryCount[] {
  const counts = new Map(map.categories.map((c) => [c.key, { ...c, found: 0, total: 0 }]));
  for (const p of map.points) {
    const c = counts.get(p.category);
    if (!c) continue;
    c.total++;
    if (found.has(p.id)) c.found++;
  }
  return [...counts.values()];
}

/** Sorte d'un point, absente quand son nom la dit déjà (« Fragment de masque »). */
export function kindOf(map: GameMap, point: MapPoint): string | null {
  const same = map.points.filter((p) => p.category === point.category);
  if (same.length > 1 && same.filter((p) => p.name === point.name).length * 2 > same.length) return null;
  return map.categories.find((c) => c.key === point.category)?.name ?? null;
}

/** Sortes d'objets montrées à l'ouverture : celles que la carte met en avant, sinon celles d'un succès, sinon toutes ; un choix gardé l'emporte. */
export function startCategories(map: GameMap, kept: string | null): Set<string> {
  const keys = map.categories.map((c) => c.key);
  try {
    const list: unknown = kept === null ? null : JSON.parse(kept);
    if (Array.isArray(list)) return new Set(keys.filter((k) => list.includes(k)));
  } catch {
    // Choix illisible : celui de départ.
  }
  const first = map.categories.filter((c) => c.start).map((c) => c.key);
  if (first.length > 0) return new Set(first);
  const linked = map.links.map((l) => l.category);
  return new Set(linked.length > 0 ? linked : keys);
}

/** Objets demandés par un succès, qui peut viser plusieurs sortes, une seule zone ou un seul objet. */
export function askedBy(map: GameMap, achievement: string): MapPoint[] {
  const links = map.links.filter((l) => l.achievement === achievement);
  return map.points.filter((p) => links.some((l) => p.category === l.category && (l.zone === null || p.zone === l.zone) && (!l.point || p.id === l.point)));
}

export function withFound(found: ReadonlySet<string>, points: readonly string[], value: boolean): Set<string> {
  const next = new Set(found);
  for (const p of points) value ? next.add(p) : next.delete(p);
  return next;
}

/** Choix gardé pour ne pas utiliser la sauvegarde. */
export const NO_SAVE = "off";

/** Ce qu'on retient d'une partie choisie : rien pour la plus récente, la carte suivra alors la prochaine commencée. */
export const keptSlot = (save: MapSave, slot: string) => (slot === save.slots.find((s) => s.readable)?.key ? "" : slot);

/** Lecture identique à la précédente : on garde l'ancienne, pour ne rien redessiner. */
export const freshSave = (before: MapSave | null, now: MapSave | null) => (JSON.stringify(before) === JSON.stringify(now) ? before : now);

export type SaveSupport = "hand" | "looking" | "missing" | "found";

/** Ce que la carte peut attendre de la sauvegarde ; `undefined` tant que Ludex cherche. */
export function saveSupport(map: GameMap, save: MapSave | null | undefined): SaveSupport {
  if (!map.readsSave) return "hand";
  if (save === undefined) return "looking";
  return save ? "found" : "missing";
}

/** Nom d'une sorte au milieu d'une phrase : « Croix de Miquella » devient « croix de Miquella », un sigle reste. */
export const midSentence = (name: string) => (/^\p{Lu}\p{Lu}/u.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1));

/** Les jeux du joueur d'un côté, les autres de l'autre, dans l'ordre reçu. */
export const splitOwned = <T extends { owned: boolean }>(games: readonly T[]) => ({ mine: games.filter((g) => g.owned), others: games.filter((g) => !g.owned) });

export interface PlanCount {
  key: string;
  name: string;
  left: number;
  total: number;
}

/** Ce qu'il reste à trouver sur chaque carte du jeu, parmi les points donnés. */
export function countPlans(map: GameMap, points: readonly MapPoint[], found: ReadonlySet<string>): PlanCount[] {
  const counts = new Map(map.plans.map((p) => [p.key, { key: p.key, name: p.name, left: 0, total: 0 }]));
  for (const p of points) {
    const c = counts.get(p.plan);
    if (!c) continue;
    c.total++;
    if (!found.has(p.id)) c.left++;
  }
  return [...counts.values()];
}

/** Carte montrée à l'ouverture : la dernière choisie, sinon la première où il reste quelque chose, sinon la première qui a un point. */
export function startPlan(plans: readonly PlanCount[], kept: string | null = null): string {
  const pick = plans.find((p) => p.key === kept) ?? plans.find((p) => p.left > 0) ?? plans.find((p) => p.total > 0) ?? plans[0];
  return pick?.key ?? "";
}
