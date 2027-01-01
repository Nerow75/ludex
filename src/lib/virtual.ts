// Virtualisation de la grille et de la liste : au-delà de `VIRTUAL_MIN` jeux, seules les rangées
// proches de l'écran sont rendues, les autres sont remplacées par des cales de la même hauteur.
// Calculs purs (testés) ; la mesure du DOM est dans `useVirtualRows`.

/** Nombre de jeux à partir duquel la grille et la liste ne rendent que les rangées proches de l'écran. */
export const VIRTUAL_MIN = 60;

/** Rangées de la grille (ou lignes de la liste) : toutes de même hauteur `size`, séparées par `gap`. */
export interface Rows {
  count: number;
  size: number;
  gap: number;
}

/** Haut d'une rangée, depuis le haut de la première. */
export function rowTop(rows: Rows, i: number): number {
  return i * (rows.size + rows.gap);
}

/** Bas d'une rangée. */
export function rowEnd(rows: Rows, i: number): number {
  return rowTop(rows, i) + rows.size;
}

/** Hauteur totale des rangées. */
export function totalHeight(rows: Rows): number {
  return rows.count > 0 ? rowEnd(rows, rows.count - 1) : 0;
}

/** Rangée qui occupe la hauteur `y` (un écart compte pour la rangée qui le suit), bornée aux rangées existantes. */
export function rowAt(rows: Rows, y: number): number {
  const { count, size, gap } = rows;
  if (count <= 0) return 0;
  const step = size + gap;
  if (step <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.floor((y + gap) / step)));
}

/** Première et dernière rangées qui touchent l'intervalle `[top, bottom]` (coordonnées des rangées). */
export function rowsBetween(rows: Rows, top: number, bottom: number): [number, number] {
  if (rows.count <= 0) return [0, -1];
  const first = rowAt(rows, top);
  return [first, Math.max(first, rowAt(rows, bottom))];
}

export function onScreen(rows: Rows, top: number, view: number): [number, number] {
  return rowsBetween(rows, Math.max(0, top), Math.max(0, top + view));
}

export const covers = (range: [number, number], [first, last]: [number, number]): boolean => range[0] <= first && range[1] >= last;

export function nextRange(rows: Rows, current: [number, number], top: number, view: number): [number, number] {
  const wanted = rowsBetween(rows, top - view, top + 2 * view);
  const needed = rowsBetween(rows, top - view / 2, top + 1.5 * view);
  const spare = wanted[1] - wanted[0] - (needed[1] - needed[0]);
  return covers(current, needed) && current[0] >= wanted[0] - spare && current[1] <= wanted[1] + spare ? current : wanted;
}

/** Vrai quand la plupart des éléments à montrer ne l'étaient pas déjà : autant ne créer d'abord que ceux à l'écran. */
export function mostlyNew(before: readonly string[], now: readonly string[]): boolean {
  const known = new Set(before);
  return now.filter((id) => !known.has(id)).length > now.length / 2;
}

export interface Cell {
  width: number;
  height: number;
}

/** Éléments à rendre à l'ouverture d'une longue page : ceux qui remplissent la fenêtre, la suite vient après. */
export const firstPage = (width: number, height: number, cell: Cell, most: number): number =>
  Math.min(most, Math.max(1, Math.floor(width / cell.width)) * (Math.ceil(height / cell.height) + 1));

/** Morceau à rendre : des rangées (bornes comprises) ou une cale de cette hauteur. */
export type Segment = { kind: "rows"; first: number; last: number } | { kind: "space"; size: number };

/**
 * Plan de rendu : rangées `[first, last]` plus les rangées `keep` (jeu choisi : son focus),
 * les rangées absentes remplacées par des cales. Une cale occupe la place d'une rangée de la grille,
 * donc elle a un écart de chaque côté : sa hauteur les déduit pour que tout tombe au pixel.
 */
export function plan(rows: Rows, [first, last]: [number, number], keep: readonly number[] = []): Segment[] {
  const shown = new Set<number>();
  for (let i = Math.max(0, first); i <= Math.min(rows.count - 1, last); i++) shown.add(i);
  for (const k of keep) if (k >= 0 && k < rows.count) shown.add(k);
  const sorted = [...shown].sort((a, b) => a - b);
  const out: Segment[] = [];
  if (!sorted.length) {
    if (rows.count > 0) out.push({ kind: "space", size: totalHeight(rows) });
    return out;
  }
  const { gap } = rows;
  if (sorted[0] > 0) out.push({ kind: "space", size: rowTop(rows, sorted[0]) - gap });
  let start = sorted[0];
  for (let j = 1; j <= sorted.length; j++) {
    const prev = sorted[j - 1];
    const cur = sorted[j];
    if (cur === prev + 1) continue;
    out.push({ kind: "rows", first: start, last: prev });
    if (cur !== undefined) {
      out.push({ kind: "space", size: rowTop(rows, cur) - rowEnd(rows, prev) - 2 * gap });
      start = cur;
    }
  }
  const end = sorted[sorted.length - 1];
  if (end < rows.count - 1) out.push({ kind: "space", size: totalHeight(rows) - rowEnd(rows, end) - gap });
  return out;
}

/**
 * Défilement qui montre un bloc (jaquette ou ligne) : `top` et `bottom` dans le contenu
 * de l'ancêtre qui défile, `view` sa hauteur visible, `padTop` et `padBottom` ses marges de défilement.
 * Bloc déjà entier à l'écran = défilement inchangé ; sinon haut du bloc aligné en haut de l'écran, d'où
 * qu'il vienne. Jamais négatif.
 */
export function revealScroll(scroll: number, top: number, bottom: number, view: number, padTop = 0, padBottom = 0): number {
  if (top >= scroll + padTop && bottom <= scroll + view - padBottom) return scroll;
  return Math.max(0, top - padTop);
}
