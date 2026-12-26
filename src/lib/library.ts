import { MOODS, STATUSES, type Game, type Mood, type Platform, type Status } from "./api";
import { cleanTitle, formatAchievements, formatPlaytime, formatSize, relativeTime, releaseYear } from "./format";
import { live, locale, t } from "./i18n";
import { firstOf, memo } from "./memo";
import { formatScore, matchesScore, SCORE_FILTERS, scoreOf, type ScoreFilter } from "./review";
import { prepareQuery, searchRank } from "./search";
import { onPlatform, versionPlatforms } from "./versions";

export type Filter = "all" | "favorites" | "hidden" | Platform;
export type Sort = "recent" | "playtime" | "title" | "size" | "year" | "achievements" | "lifespan" | "rating";

/**
 * Filtres en plus du launcher. Dans un critère, une des valeurs choisies suffit ; liste vide ou `null` : pas de filtre.
 * `not…` : valeurs exclues, une seule suffit à écarter le jeu. Un jeu dont la fiche est inconnue n'est jamais écarté.
 */
export interface Facets {
  tags: readonly string[];
  moods: readonly Mood[];
  genres: readonly string[];
  score: ScoreFilter | null;
  notTags: readonly string[];
  notMoods: readonly Mood[];
  notGenres: readonly string[];
}
export const NO_FACETS: Facets = { tags: [], moods: [], genres: [], score: null, notTags: [], notMoods: [], notGenres: [] };

/** Libellés des tris, dans la langue actuelle (relus à chaque accès). */
export const SORT_LABEL: Record<Sort, string> = live(() => t.common.sort);
export const SORTS: readonly Sort[] = ["recent", "playtime", "title", "size", "year", "achievements", "lifespan", "rating"];

/** Bibliothèque en grille de jaquettes ou en liste dense. */
export type Layout = "grid" | "list";
export const LAYOUTS: readonly Layout[] = ["grid", "list"];
export type CoverSize = "small" | "medium" | "large";
export const COVER_SIZES: readonly CoverSize[] = ["small", "medium", "large"];

// Un seul collateur par langue : `localeCompare` avec des options en recrée un à chaque comparaison
// (des centaines de millisecondes pour trier quelques milliers de jeux). Même ordre.
const collators = new Map<string, Intl.Collator>();
/** Collateur de la langue actuelle, sans accents ni casse (tri des titres, des tags…). */
export function titleOrder(): Intl.Collator {
  const key = locale();
  let c = collators.get(key);
  if (!c) {
    c = new Intl.Collator(key, { sensitivity: "base" });
    collators.set(key, c);
  }
  return c;
}
const sortTitle = memo(cleanTitle);
/** Ordre des titres (sans ®/™, accents ni casse), partagé par la bibliothèque, « Pour toi », la recherche rapide, Progression. */
export const byTitle = (a: Game, b: Game) => titleOrder().compare(sortTitle(a.title), sortTitle(b.title));

/** Compare deux valeurs : celle qui manque (`null`) va toujours en fin de liste, dans les deux sens. */
function known(a: number | null, b: number | null, desc: boolean): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return desc ? b - a : a - b;
}

/** Part des succès débloqués (0 à 1), `null` si le jeu n'a pas de succès connus. */
const achievementRatio = (g: Game) => (g.achievements && g.achievements.total > 0 ? g.achievements.unlocked / g.achievements.total : null);

/** Succès débloqués en % entier, arrondi vers le bas (99,6 % reste 99 %) ; `null` sans succès. */
export function achievementPercent(game: Game): number | null {
  const a = game.achievements;
  return a && a.total > 0 ? Math.floor((Math.min(a.unlocked, a.total) * 100) / a.total) : null;
}

/** Durée de l'histoire principale (HowLongToBeat, minutes), `null` si inconnue. */
export const storyMinutes = (g: Game) => g.hltb?.main ?? null;

/** Tris du plus petit au plus grand ; les autres vont du plus grand au plus petit. */
const ASCENDING: ReadonlySet<Sort> = new Set<Sort>(["title", "lifespan"]);
export const isAscending = (sort: Sort, reversed: boolean) => ASCENDING.has(sort) !== reversed;

const SORT_VALUE: Record<Exclude<Sort, "title">, (g: Game) => number | null> = {
  recent: (g) => g.lastPlayed || null,
  playtime: (g) => g.playtimeMinutes ?? null,
  size: (g) => g.sizeOnDisk || null,
  year: (g) => g.details?.releaseDate ?? null,
  achievements: achievementRatio,
  lifespan: storyMinutes,
  rating: scoreOf,
};

function comparing(sort: Sort, reversed: boolean): (a: Game, b: Game) => number {
  if (sort === "title") return reversed ? (a, b) => byTitle(b, a) : byTitle;
  const value = SORT_VALUE[sort];
  const desc = !isAscending(sort, reversed);
  const unlocked = (g: Game) => g.achievements?.unlocked ?? 0;
  return (a, b) => known(value(a), value(b), desc) || (sort === "achievements" ? known(unlocked(a), unlocked(b), desc) : 0) || byTitle(a, b);
}

export const sortLabel = (sort: Sort, reversed: boolean): string => (sort === "title" && reversed ? t.common.sortReversed.title : SORT_LABEL[sort]);
export const sortWay = (sort: Sort, reversed: boolean): string => t.common.sortWay[sort][reversed ? 1 : 0];

/** Information sous le titre d'une jaquette, selon le tri choisi. */
export function sortMeta(game: Game, sort: Sort): string {
  switch (sort) {
    case "size":
      return formatSize(game.sizeOnDisk);
    case "playtime":
      return formatPlaytime(game.playtimeMinutes);
    case "year":
      return String(releaseYear(game.details?.releaseDate ?? null) ?? t.common.sortMeta.unknownYear);
    case "achievements": {
      const a = game.achievements;
      return a && a.total > 0 ? t.common.sortMeta.achievements(formatAchievements(a.unlocked, a.total)) : t.common.sortMeta.noAchievements;
    }
    case "lifespan": {
      const story = storyMinutes(game);
      return story === null ? t.common.sortMeta.unknownLifespan : t.common.sortMeta.story(formatPlaytime(story));
    }
    case "rating": {
      const score = scoreOf(game);
      return score === null ? t.common.sortMeta.unrated : t.common.sortMeta.rating(formatScore(score));
    }
    default:
      return relativeTime(game.lastPlayed);
  }
}

/** Filtre par statut de progression, en plus du filtre par launcher. */
export type StatusChoice = "none" | Status;
export type StatusFilter = "any" | StatusChoice;
export const STATUS_CHOICES: readonly StatusChoice[] = [...STATUSES, "none"];
export const STATUS_FILTERS: readonly StatusFilter[] = ["any", ...STATUS_CHOICES];
export const STATUS_FILTER_LABEL: Record<StatusFilter, string> = live(() => ({ ...t.common.statusFilter, ...t.common.status }));

export const matchesStatus = (game: Game, filter: StatusFilter) =>
  filter === "any" || (filter === "none" ? !game.status : game.status === filter);

export const matchesStatuses = (game: Game, wanted: readonly StatusChoice[], unwanted: readonly StatusChoice[] = []) =>
  (!wanted.length || wanted.some((s) => matchesStatus(game, s))) && !unwanted.some((s) => matchesStatus(game, s));

export function matchesFilter(game: Game, filter: Filter): boolean {
  if (filter === "hidden") return game.hidden;
  if (game.hidden) return false;
  if (filter === "favorites") return game.favorite;
  return filter === "all" || onPlatform(game, filter);
}

/** Une des valeurs voulues, et aucune des valeurs exclues. Liste vide : critère pas utilisé. */
export const fits = <T>(has: readonly T[] | undefined, wanted: readonly T[], unwanted: readonly T[] = []): boolean =>
  (!wanted.length || !!has?.some((v) => wanted.includes(v))) && !has?.some((v) => unwanted.includes(v));

export function matchesFacets(game: Game, f: Facets): boolean {
  const sheet = game.details;
  return fits(sheet?.tags, f.tags, f.notTags) && fits(sheet?.moods, f.moods, f.notMoods) && fits(sheet?.genres, f.genres, f.notGenres) && (!f.score || matchesScore(game, f.score));
}

/** Nombre de filtres actifs ; `statuses` réunit les statuts choisis et exclus. */
export const filterCount = (statuses: readonly StatusChoice[], f: Facets) =>
  statuses.length + f.tags.length + f.moods.length + f.genres.length + f.notTags.length + f.notMoods.length + f.notGenres.length + (f.score ? 1 : 0);

export const hasFacets = (f: Facets) => filterCount([], f) > 0;

/**
 * Jeux du filtre et des tags ou ambiances choisis. Pendant une recherche, classés par `searchRank`
 * (préfixe du titre, initiales, début d'un mot, sous-chaîne, fautes de frappe, puis studio,
 * éditeur ou tag), à égalité le plus récemment joué, puis le tri choisi.
 */
export function selectGames(games: Game[], filter: Filter, sort: Sort, query: string, facets: Facets = NO_FACETS, reversed = false): Game[] {
  const compare = comparing(sort, reversed);
  const q = query.trim() ? prepareQuery(query) : null;
  const rank = new Map<string, number>();
  for (const g of games) {
    if (!matchesFilter(g, filter) || !matchesFacets(g, facets)) continue;
    const r = q ? searchRank(g, q) : 0;
    if (r !== null) rank.set(g.id, r);
  }
  return games
    .filter((g) => rank.has(g.id))
    .sort((a, b) => rank.get(a.id)! - rank.get(b.id)! || (q ? (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) : 0) || compare(a, b));
}

/** Nombre de jeux d'un filtre (pastilles de la barre) : mêmes jeux que `selectGames` sans recherche, sans les trier. */
export function countGames(games: Game[], filter: Filter, facets: Facets = NO_FACETS): number {
  let n = 0;
  for (const g of games) if (matchesFilter(g, filter) && matchesFacets(g, facets)) n++;
  return n;
}

export function countFilters(games: readonly Game[], facets: Facets = NO_FACETS): Map<Filter, number> {
  const counts = new Map<Filter, number>();
  const add = (f: Filter) => counts.set(f, (counts.get(f) ?? 0) + 1);
  for (const g of games) {
    if (!matchesFacets(g, facets)) continue;
    if (g.hidden) {
      add("hidden");
      continue;
    }
    add("all");
    if (g.favorite) add("favorites");
    versionPlatforms(g).forEach(add);
  }
  return counts;
}

/** Les derniers jeux joués, hors jeux masqués. */
export const recentGames = (games: Game[], n: number) =>
  firstOf(games.filter((g) => !g.hidden && g.lastPlayed), n, comparing("recent", false));

export interface Tally {
  name: string;
  count: number;
}

/** Nombre de jeux (non masqués) par valeur, du plus fréquent au moins fréquent puis par nom. */
function tally(games: Game[], values: (g: Game) => readonly string[]): Tally[] {
  const counts = new Map<string, number>();
  for (const g of games) {
    if (g.hidden) continue;
    values(g).forEach((v, i, all) => {
      if (all.indexOf(v) === i) counts.set(v, (counts.get(v) ?? 0) + 1);
    });
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || titleOrder().compare(a.name, b.name));
}

/** Tous les tags de la bibliothèque et leur nombre de jeux. */
export const libraryTags = (games: Game[]) => tally(games, (g) => g.details?.tags ?? []);

/** Tous les genres de la bibliothèque et leur nombre de jeux. */
export const libraryGenres = (games: Game[]) => tally(games, (g) => g.details?.genres ?? []);

export function tagsBesidesGenres(tags: readonly Tally[], genres: readonly Tally[], label: (genre: string) => string): Tally[] {
  const taken = new Set(genres.flatMap((g) => [g.name.toLowerCase(), label(g.name).toLowerCase()]));
  return tags.filter((x) => !taken.has(x.name.toLowerCase()));
}

/** Nombre de jeux de chaque ambiance, dans l'ordre fixe des ambiances. */
export function libraryMoods(games: Game[]): { mood: Mood; count: number }[] {
  const counts = new Map(tally(games, (g) => g.details?.moods ?? []).map((t) => [t.name, t.count]));
  return MOODS.map((mood) => ({ mood, count: counts.get(mood) ?? 0 }));
}

/** Préférence d'affichage gardée entre deux lancements (stockage local, facultatif). */
export function remembered<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(`ludex.${key}`) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

/** Valeur gardée telle quelle (section d'une collection, vérifiée plus tard), `null` si absente. */
export function rememberedText(key: string): string | null {
  try {
    return localStorage.getItem(`ludex.${key}`);
  } catch {
    return null;
  }
}

export function remember(key: string, value: string) {
  try {
    localStorage.setItem(`ludex.${key}`, value);
  } catch {
    // Stockage indisponible : la préférence ne survivra pas au redémarrage, sans gravité.
  }
}

function rememberedList<T extends string>(key: string, old: string | null, allowed: readonly T[] | null): T[] {
  const kept = rememberedText(key);
  let list: unknown = old ? [rememberedText(old)] : [];
  if (kept !== null) {
    try {
      list = JSON.parse(kept);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  const known = list.filter((v): v is T => typeof v === "string" && v !== "" && (!allowed || allowed.includes(v as T)));
  return [...new Set(known)];
}

/** Tags, ambiances et genres choisis, gardés entre deux lancements. Un tag ou un genre disparu de la
 * bibliothèque reste affiché en pastille (aucun jeu) jusqu'à ce qu'on le retire. */
export function rememberedFacets(): Facets {
  const score = remembered<ScoreFilter | "">("score", SCORE_FILTERS, "");
  return {
    tags: rememberedList("tags", "tag", null),
    moods: rememberedList("moods", "mood", MOODS),
    genres: rememberedList("genres", "genre", null),
    score: score || null,
    notTags: rememberedList("notTags", null, null),
    notMoods: rememberedList("notMoods", null, MOODS),
    notGenres: rememberedList("notGenres", null, null),
  };
}

export function rememberFacets({ score, ...lists }: Facets) {
  for (const [key, list] of Object.entries(lists)) remember(key, JSON.stringify(list));
  remember("score", score ?? "");
}

export const rememberedStatuses = (): StatusChoice[] => rememberedList("statuses", "status", STATUS_CHOICES);
export const rememberStatuses = (statuses: readonly StatusChoice[]) => remember("statuses", JSON.stringify(statuses));
export const rememberedNotStatuses = (): StatusChoice[] => rememberedList("notStatuses", null, STATUS_CHOICES);
export const rememberNotStatuses = (statuses: readonly StatusChoice[]) => remember("notStatuses", JSON.stringify(statuses));
