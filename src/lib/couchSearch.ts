import { MOOD_LABEL, PLATFORM_LABEL, STATUSES, type Game, type Mood, type Platform } from "./api";
import { couchKeyAction, type CouchAction, type KeyLike } from "./couch";
import { genreLabel } from "./format";
import { t } from "./i18n";
import { libraryGenres, libraryMoods, matchesFilter, matchesStatus, NO_FACETS, STATUS_FILTER_LABEL, type StatusFilter } from "./library";
import { findGames, mindOf } from "./understand";

/** Calculs de la recherche du mode canapé : clavier à l'écran, filtres et leurs choix, résultats. */

/** Clavier à l'écran, dans l'ordre alphabétique : le même en français et en anglais, sans AZERTY ni QWERTY. */
export const COUCH_LETTERS = [..."abcdefghijklmnopqrstuvwxyz1234567890"];
/** Touches par ligne (la grille de `.couch__letters`). */
export const COUCH_LETTER_COLUMNS = 6;
/** Longueur gardée de la recherche. */
export const COUCH_QUERY_MAX = 40;

/** Recherche avec un caractère de plus : pas d'espace en tête ni en double, longueur bornée. */
export function typeText(query: string, text: string, max = COUCH_QUERY_MAX): string {
  if (text === " " && (query === "" || query.endsWith(" "))) return query;
  return [...query, ...text].slice(0, max).join("");
}

/** Recherche sans son dernier caractère. */
export const eraseText = (query: string): string => [...query].slice(0, -1).join("");

/** Launcher du filtre : tous, les favoris, ou un launcher. Les jeux masqués ne sont jamais proposés ici. */
export type CouchLauncher = "all" | "favorites" | Platform;

export interface CouchFilters {
  launcher: CouchLauncher;
  mood: Mood | null;
  genre: string | null;
  status: StatusFilter;
}
export const NO_COUCH_FILTERS: CouchFilters = { launcher: "all", mood: null, genre: null, status: "any" };

export type CouchFilterKind = keyof CouchFilters;
export const COUCH_FILTER_KINDS: readonly CouchFilterKind[] = ["launcher", "mood", "genre", "status"];

export const isFiltered = (f: CouchFilters, kind: CouchFilterKind) => f[kind] !== NO_COUCH_FILTERS[kind];
export const hasCouchFilters = (f: CouchFilters) => COUCH_FILTER_KINDS.some((k) => isFiltered(f, k));

/** Jeux trouvés : meilleur résultat d'abord pendant une recherche, sinon de A à Z. */
export function couchSearch(games: Game[], query: string, f: CouchFilters): Game[] {
  const kept = f.status === "any" ? games : games.filter((g) => matchesStatus(g, f.status));
  return findGames(kept, f.launcher, "title", query, { ...NO_FACETS, moods: f.mood ? [f.mood] : [], genres: f.genre ? [f.genre] : [] }, () => mindOf(games)).games;
}

/** Choix d'un filtre. `value` : texte sûr à poser dans une clé, vide pour « pas de filtre ». */
export interface CouchChoice {
  value: string;
  label: string;
  count: number;
}

/** Valeur choisie d'un filtre, au format de `CouchChoice.value`. */
export const choiceValue = (f: CouchFilters, kind: CouchFilterKind): string => (isFiltered(f, kind) ? String(f[kind]) : "");

/** Filtres avec cette valeur choisie (`""` : filtre retiré). */
export function withChoice(f: CouchFilters, kind: CouchFilterKind, value: string): CouchFilters {
  return { ...f, [kind]: value === "" ? NO_COUCH_FILTERS[kind] : value };
}

/** Nom affiché du choix en cours d'un filtre. */
export function choiceLabel(kind: CouchFilterKind, value: string): string {
  if (value === "") return t.extras.couch.search.any[kind];
  switch (kind) {
    case "launcher": return value === "favorites" ? t.extras.couch.rows.favorites : PLATFORM_LABEL[value as Platform];
    case "mood": return MOOD_LABEL[value as Mood];
    case "genre": return genreLabel(value);
    case "status": return STATUS_FILTER_LABEL[value as StatusFilter];
  }
}

/**
 * Choix d'un filtre avec le nombre de jeux que chacun donnerait, recherche et autres filtres
 * compris. « Pas de filtre » en tête, choix sans aucun jeu absents, sauf celui déjà choisi.
 */
export function couchChoices(games: Game[], query: string, f: CouchFilters, kind: CouchFilterKind): CouchChoice[] {
  const base = couchSearch(games, query, withChoice(f, kind, ""));
  const count = (test: (g: Game) => boolean) => base.reduce((n, g) => n + (test(g) ? 1 : 0), 0);
  const counts: [string, number][] = (() => {
    switch (kind) {
      case "launcher":
        return ["favorites" as const, ...(Object.keys(PLATFORM_LABEL) as Platform[])].map((v) => [v, count((g) => matchesFilter(g, v))]);
      case "mood":
        return libraryMoods(base).map((m) => [m.mood, m.count]);
      case "genre":
        return libraryGenres(base).map((g) => [g.name, g.count]);
      case "status":
        return [...STATUSES, "none" as const].map((v) => [v, count((g) => matchesStatus(g, v))]);
    }
  })();
  const chosen = choiceValue(f, kind);
  if (chosen && !counts.some(([v]) => v === chosen)) counts.push([chosen, 0]);
  return [["", base.length] as [string, number], ...counts]
    .filter(([v, n]) => v === "" || n > 0 || v === chosen)
    .map(([value, n]) => ({ value, label: choiceLabel(kind, value), count: n }));
}

/** Launcher voisin (LT, RT), en boucle parmi ceux qui donnent au moins un jeu. */
export function cycleLauncher(games: Game[], query: string, f: CouchFilters, delta: 1 | -1): CouchFilters {
  const values = couchChoices(games, query, f, "launcher").map((c) => c.value);
  const i = Math.max(0, values.indexOf(choiceValue(f, "launcher")));
  return withChoice(f, "launcher", values[(i + delta + values.length) % values.length]);
}

/** Résultats posés d'un coup dans la page : une grande bibliothèque ne ralentit pas chaque lettre. */
export const COUCH_BATCH = 60;

/** Résultats à poser quand le jeu numéro `index` est choisi : toujours un demi-lot d'avance. */
export function resultLimit(limit: number, index: number, total: number): number {
  let next = limit;
  while (next < total && index >= next - COUCH_BATCH / 2) next += COUCH_BATCH;
  return next;
}

/** Ce qu'une touche fait dans la recherche : une action, ou du texte tapé. */
export type CouchSearchInput = { action: CouchAction } | { text: string };

/** Lettre ou chiffre tapé seul : ouvre la recherche depuis les rangées. `null` : autre touche. */
export function couchTyped(e: KeyLike): string | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  return [...e.key].length === 1 && /[\p{L}\p{N}]/u.test(e.key) ? e.key : null;
}

/**
 * Touche d'un vrai clavier dans la recherche : les caractères s'écrivent, Retour arrière efface.
 * `onGame` : un jeu a été choisi aux flèches, Espace ouvre alors sa fiche et Ctrl+D le met en favori.
 */
export function couchSearchKey(e: KeyLike, onGame: boolean): CouchSearchInput | null {
  if (e.key === "Backspace" && !e.altKey) return { action: "erase" };
  if (!e.ctrlKey && !e.metaKey && !e.altKey && [...e.key].length === 1 && !(e.key === " " && onGame)) return { text: e.key };
  const action = couchKeyAction(e);
  return action && !(action === "favorite" && !onGame) ? { action } : null;
}
