import { MOOD_LABEL, type Collection, type Game } from "./api";
import { timeLabel, type FreeTime } from "./freeTime";
import type { PadAction } from "./gamepad";
import { moodIdeas, pickTonight, pileGames } from "./home";
import { t } from "./i18n";
import { recentGames, selectGames } from "./library";
import { titleLetter } from "./libraryBar";
import { inCollection } from "./smart";
import { versionsOf } from "./versions";
import { plan, type Segment } from "./virtual";

/** Calculs du mode canapé, à partir des jeux déjà chargés et des calculs de « Pour toi ». */

/** Jeux par rangée (sauf « Tous les jeux », complète). */
export const COUCH_PER_ROW = 20;

export interface CouchRow {
  /** `resume`, `time`, `recent`, `favorites`, `col:<collection>`, `mood:<ambiance>`, `all`. */
  id: string;
  title: string;
  games: Game[];
  sorted?: boolean;
}

/**
 * Rangées du mode canapé, dans l'ordre : Reprendre (parties en cours et jeux « En cours »),
 * Favoris, Récents (sans ceux de Reprendre), les collections de l'utilisateur (complètes, A → Z), une
 * rangée par ambiance, Tous les jeux (A → Z).
 * Rangée vide = absente. Jeux masqués jamais proposés, outils seulement dans « Tous les jeux »
 * s'ils ont été ré-affichés (comme la bibliothèque).
 */
export function couchRows(games: Game[], playing: ReadonlySet<string>, collections: readonly Collection[] = [], perRow = COUCH_PER_ROW): CouchRow[] {
  const visible = games.filter((g) => !g.hidden && !g.isTool);
  const byRecent = (a: Game, b: Game) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0);
  const resume = visible
    .filter((g) => playing.has(g.id) || g.status === "playing")
    .sort((a, b) => Number(playing.has(b.id)) - Number(playing.has(a.id)) || byRecent(a, b))
    .slice(0, perRow);
  const inResume = new Set(resume.map((g) => g.id));
  const recent = recentGames(visible, perRow + resume.length).filter((g) => !inResume.has(g.id)).slice(0, perRow);
  const favorites = selectGames(visible, "favorites", "recent", "").slice(0, perRow);
  const moods = moodIdeas(games, perRow, new Set()).map((m) => ({ id: `mood:${m.mood}`, title: MOOD_LABEL[m.mood], games: m.games }));
  const byTitle = selectGames(games, "all", "title", "");
  const mine = collections.map((c) => ({ id: `col:${c.id}`, title: c.name, games: byTitle.filter((g) => !g.isTool && inCollection(c, g)), sorted: true }));
  const rows: CouchRow[] = [
    { id: "resume", title: t.extras.couch.rows.resume, games: resume },
    { id: "favorites", title: t.extras.couch.rows.favorites, games: favorites },
    { id: "recent", title: t.extras.couch.rows.recent, games: recent },
    ...mine,
    ...moods,
    { id: "all", title: t.extras.couch.rows.all, games: byTitle, sorted: true },
  ];
  return rows.filter((r) => r.games.length > 0);
}

export const TIME_ROW = "time";

export const timeTitle = (value: FreeTime): string => (value === "240" ? t.extras.couch.rows.evening : t.extras.couch.rows.time(timeLabel(value)));

export function withTimeRow(rows: CouchRow[], time: FreeTime | null, games: Game[], perRow = COUCH_PER_ROW): CouchRow[] {
  if (time === null || games.length === 0) return rows;
  return [...rows.slice(0, 1), { id: TIME_ROW, title: timeTitle(time), games: games.slice(0, perRow) }, ...rows.slice(1)];
}

export const SHELF_WHOLE = 60;
const SHELF_AROUND = 24;

export function shelfPlan(count: number, at: number, focus: number): Segment[] {
  const rows = { count, size: 1, gap: 0 };
  if (count <= SHELF_WHOLE) return plan(rows, [0, count - 1]);
  const near = focus < 0 ? [] : Array.from({ length: SHELF_AROUND * 2 + 1 }, (_, i) => focus - SHELF_AROUND + i);
  return plan(rows, [at - SHELF_AROUND, at + SHELF_AROUND], near);
}

/** Clé d'une jaquette : un même jeu peut être dans plusieurs rangées. */
export const couchKey = (rowId: string, gameId: string) => `${rowId}/${gameId}`;

export function cardAt(rows: readonly CouchRow[], test: (game: Game, row: string) => boolean): { row: string; game: Game } | null {
  for (const row of rows) {
    const game = row.games.find((g) => test(g, row.id));
    if (game) return { row: row.id, game };
  }
  return null;
}

/**
 * Jaquette qui a le focus à l'ouverture : le jeu de la bannière « Ce soir » de « Pour toi »
 * (partie en cours, jeu « En cours », dernier lancé, premier de la pile) dans la première rangée
 * qui le contient, sinon la première jaquette. `null` : aucune rangée.
 */
export function initialFocus(rows: CouchRow[], games: Game[], playing: ReadonlySet<string>): string | null {
  const tonight = pickTonight(games, playing, pileGames(games, new Map()));
  const row = tonight && rows.find((r) => r.games.some((g) => g.id === tonight.game.id));
  if (row && tonight) return couchKey(row.id, tonight.game.id);
  const first = rows[0];
  return first ? couchKey(first.id, first.games[0].id) : null;
}

/** Ce que le mode canapé sait faire, au clavier comme à la manette. */
export type CouchAction =
  | "up"
  | "down"
  | "left"
  | "right"
  | "confirm"
  | "fiche"
  | "favorite"
  | "prevRow"
  | "nextRow"
  | "first"
  | "last"
  | "search"
  | "erase"
  | "prevFilter"
  | "nextFilter"
  | "menu"
  | "back"
  | "fullscreen"
  | "exit";

export interface KeyLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

/**
 * Touche du clavier : flèches, Entrée (jouer, ou le bouton choisi dans la fiche), Espace (fiche),
 * Ctrl+D (favori, comme dans la bibliothèque), Ctrl+F (recherche), Ctrl+gauche / droite (lettre ou filtre voisin), Page précédente / suivante (rangée), Début / Fin
 * (bout de la rangée), Échap ou Retour arrière (retour, puis menu), F10 ou touche Menu (menu), F11 (vrai
 * plein écran si le réglage le permet, sinon sortie). `null` : rien.
 */
export function couchKeyAction(e: KeyLike): CouchAction | null {
  const ctrl = !!(e.ctrlKey || e.metaKey);
  if (e.altKey) return null;
  if (ctrl) return ({ d: "favorite", f: "search", arrowleft: "prevFilter", arrowright: "nextFilter" } as const)[e.key.toLowerCase()] ?? null;
  switch (e.key) {
    case "ArrowUp": return "up";
    case "ArrowDown": return "down";
    case "ArrowLeft": return "left";
    case "ArrowRight": return "right";
    case "Enter": return "confirm";
    case " ": return "fiche";
    case "PageUp": return "prevRow";
    case "PageDown": return "nextRow";
    case "Home": return "first";
    case "End": return "last";
    case "Escape":
    case "Backspace": return "back";
    case "F11": return "fullscreen";
    case "F10":
    case "ContextMenu": return "menu";
    default: return null;
  }
}

/**
 * Bouton de la manette : A jouer, X fiche, Y favori, B retour, LB / RB rangée, Vue recherche, LT / RT
 * lettre voisine (launcher dans la recherche, filtre dans les succès), Menu menu, Guide ou Vue + Menu sortie.
 */
export function couchPadAction(a: PadAction): CouchAction | null {
  switch (a) {
    case "up":
    case "down":
    case "left":
    case "right":
      return a;
    case "confirm": return "confirm";
    case "details": return "fiche";
    case "favorite": return "favorite";
    case "back": return "back";
    case "prevSection": return "prevRow";
    case "nextSection": return "nextRow";
    case "nextSort": return "search";
    case "prevFilter":
    case "nextFilter":
      return a;
    case "menu": return "menu";
    case "couch": return "exit";
    default: return null;
  }
}

/** Date locale `AAAA-MM-JJ`. */
export function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Temps de jeu d'aujourd'hui, en secondes, lu dans le récap de la semaine en cours (`start` = lundi,
 * `days` = temps de chaque jour). 0 si aujourd'hui n'est pas dans la période.
 */
export function todaySecs(recap: { start: string; days: number[] }, today: Date): number {
  const [y, m, d] = recap.start.split("-").map(Number);
  const day = Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(y, m - 1, d)) / 86_400_000);
  return day >= 0 ? recap.days[day] ?? 0 : 0;
}

/** Rangée voisine pour LB / RB, sans boucler. `null` : déjà au bout. */
export function stepRow(count: number, current: number, delta: number): number | null {
  const next = current + delta;
  return next >= 0 && next < count ? next : null;
}

export function letterStep(games: readonly Pick<Game, "title">[], index: number, delta: 1 | -1): number {
  if (!games.length) return -1;
  const at = Math.min(games.length - 1, Math.max(0, index));
  const letter = (i: number) => titleLetter(games[i].title);
  const start = (i: number) => {
    let first = i;
    while (first > 0 && letter(first - 1) === letter(i)) first -= 1;
    return first;
  };
  if (delta > 0) {
    let next = at;
    while (next < games.length && letter(next) === letter(at)) next += 1;
    return next < games.length ? next : games.length - 1;
  }
  const first = start(at);
  return first < at || first === 0 ? first : start(first - 1);
}

export const achievementsOwner = (game: Game): Game => versionsOf(game).find((v) => v.achievements !== null && v.achievements === game.achievements) ?? game;

export const nameFrom = (typed: string): string => {
  const name = typed.trim();
  return name.charAt(0).toUpperCase() + name.slice(1);
};

export function withPhrase(typed: string, phrase: string): string {
  const text = typed.trim();
  if (!text) return `${phrase} `;
  if (text.includes(phrase)) return typed;
  return `${text}${/[.!?]$/.test(text) ? "" : "."} ${phrase} `;
}

export function neighbour<T>(list: readonly T[], current: T, delta: 1 | -1): T {
  return list[(Math.max(0, list.indexOf(current)) + delta + list.length) % list.length];
}

/** Préférence retenue : Ludex rouvert en mode canapé s'il a été quitté ainsi. */
export const COUCH_KEY = "couch";
export const COUCH_VALUES = ["on", "off"] as const;

/** Particule du fond « Particules » du mode canapé (`CouchFx`). */
export interface Dust {
  /** Position de départ, en % de la largeur. */
  left: number;
  /** Diamètre, en pixels. */
  size: number;
  /** Durée d'une montée, en secondes. */
  duration: number;
  /** Avance dans le cycle (secondes) : l'écran est déjà peuplé à l'ouverture. */
  delay: number;
  /** Décalage horizontal pendant la montée, en vw. */
  drift: number;
  opacity: number;
}

/**
 * Particules réparties sans tirage au hasard (suite de la proportion dorée) : même fond à chaque
 * ouverture, aucune boucle ni calcul pendant l'animation (tout en CSS).
 */
export function dustParticles(count: number): Dust[] {
  const golden = 0.618033988749895;
  return Array.from({ length: Math.max(0, Math.floor(count)) }, (_, i) => {
    const a = (i * golden) % 1;
    const b = (i * golden * golden + 0.37) % 1;
    const duration = Math.round(18 + b * 16);
    return {
      left: Math.round(a * 1000) / 10,
      size: 2 + Math.round(b * 3),
      duration,
      delay: Math.round(((i * 0.414) % 1) * duration * 10) / 10,
      drift: Math.round((a - 0.5) * 120) / 10,
      opacity: Math.round((0.3 + b * 0.3) * 100) / 100,
    };
  });
}
