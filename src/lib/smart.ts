import { MAX_COLLECTION_NAME, MOOD_LABEL, PLATFORM_LABEL, type Collection, type Game, type Played, type SmartRules } from "./api";
import { genreLabel } from "./format";
import { neverPlayed } from "./home";
import { t } from "./i18n";
import { fits, matchesStatuses, STATUS_FILTER_LABEL, storyMinutes, type Facets, type Filter, type StatusChoice } from "./library";
import { formatScore, scoreOf } from "./review";
import { listed, platformsOf } from "./versions";

/**
 * Collections automatiques : des critères gardés côté Rust (`collections.rs`), et les jeux qui les
 * remplissent calculés ici à chaque changement de la bibliothèque. Rien d'autre n'est enregistré.
 */

const DAY = 86_400;
/** « Joué récemment ». */
export const RECENT_DAYS = 30;
/** « Pas joué depuis 6 mois ». */
export const DORMANT_DAYS = 182;

export const PLAYED: readonly Played[] = ["never", "ever", "recent", "dormant"];

export const NO_RULES: SmartRules = {
  genres: [],
  tags: [],
  moods: [],
  platforms: [],
  statuses: [],
  played: null,
  storyMin: null,
  storyMax: null,
  scoreMin: null,
  notGenres: [],
  notTags: [],
  notMoods: [],
  notStatuses: [],
};

/** Au moins un critère utilisé. */
export const hasRules = (r: SmartRules): boolean =>
  r.genres.length + r.tags.length + r.moods.length + r.platforms.length + r.statuses.length > 0 ||
  r.notGenres.length + r.notTags.length + r.notMoods.length + r.notStatuses.length > 0 ||
  r.played !== null || r.storyMin !== null || r.storyMax !== null || !!r.scoreMin;

function matchesPlayed(game: Game, played: Played, now: number): boolean {
  switch (played) {
    case "never":
      return neverPlayed(game);
    case "ever":
      return !neverPlayed(game);
    case "recent":
      return !!game.lastPlayed && game.lastPlayed >= now - RECENT_DAYS * DAY;
    case "dormant":
      return !!game.lastPlayed && game.lastPlayed < now - DORMANT_DAYS * DAY;
  }
}

/**
 * Un jeu doit remplir chaque critère utilisé ; dans un critère, une seule des valeurs suffit. Une
 * donnée inconnue (pas de fiche, pas de durée) ne remplit pas le critère. Une seule valeur exclue
 * écarte le jeu ; une donnée inconnue ne l'écarte pas. Sans critère : aucun jeu.
 */
export function matchesRules(game: Game, r: SmartRules, now = Math.floor(Date.now() / 1000)): boolean {
  if (!hasRules(r)) return false;
  const sheet = game.details;
  if (!fits(sheet?.genres, r.genres, r.notGenres) || !fits(sheet?.tags, r.tags, r.notTags) || !fits(sheet?.moods, r.moods, r.notMoods)) return false;
  if (!fits(platformsOf(game), r.platforms) || !matchesStatuses(game, r.statuses, r.notStatuses)) return false;
  if (r.played && !matchesPlayed(game, r.played, now)) return false;
  if (r.storyMin !== null || r.storyMax !== null) {
    const story = storyMinutes(game);
    if (story === null || story < (r.storyMin ?? 0) * 60 || story > (r.storyMax ?? Infinity) * 60) return false;
  }
  if (r.scoreMin && (scoreOf(game) ?? -1) < r.scoreMin) return false;
  return true;
}

/** Le jeu est dans la collection : rangé à la main, ou choisi par les critères. */
export const inCollection = (c: Collection, game: Game): boolean => (c.rules ? matchesRules(game, c.rules) : listed(c, game));

/** Critères en quelques mots, un par entrée : « RPG », « 20 h au plus », « Jamais lancé »… */
export function rulesSummary(r: SmartRules): string[] {
  const text = t.common.smart;
  const any = (labels: string[]) => (labels.length ? [labels.join(text.or)] : []);
  const story =
    r.storyMin !== null && r.storyMax !== null
      ? [text.storyBetween(r.storyMin, r.storyMax)]
      : r.storyMax !== null
        ? [text.storyMax(r.storyMax)]
        : r.storyMin !== null
          ? [text.storyMin(r.storyMin)]
          : [];
  return [
    ...any(r.genres.map(genreLabel)),
    ...any(r.moods.map((m) => MOOD_LABEL[m])),
    ...any(r.tags),
    ...story,
    ...(r.scoreMin ? [text.scoreMin(formatScore(r.scoreMin))] : []),
    ...(r.played ? [text.played[r.played]] : []),
    ...any(r.statuses.map((s) => STATUS_FILTER_LABEL[s])),
    ...any(r.platforms.map((p) => PLATFORM_LABEL[p])),
    ...[...r.notGenres.map(genreLabel), ...r.notMoods.map((m) => MOOD_LABEL[m]), ...r.notTags, ...r.notStatuses.map((s) => STATUS_FILTER_LABEL[s])].map(t.common.understood.not),
  ];
}

/** Nom proposé : les critères qui tiennent en entier dans un nom de collection. */
export function suggestedName(r: SmartRules): string {
  let name = "";
  for (const part of rulesSummary(r)) {
    const next = name ? `${name}, ${part.charAt(0).toLocaleLowerCase()}${part.slice(1)}` : part;
    if ([...next].length <= MAX_COLLECTION_NAME) name = next;
  }
  return name;
}

/** Critères équivalents aux filtres de la bibliothèque (« Favoris » et « Masqués » n'en sont pas). */
export function rulesFromFilters(filter: Filter, statuses: readonly StatusChoice[], notStatuses: readonly StatusChoice[], f: Facets): SmartRules {
  return {
    ...NO_RULES,
    genres: [...f.genres],
    tags: [...f.tags],
    moods: [...f.moods],
    platforms: filter === "all" || filter === "favorites" || filter === "hidden" ? [] : [filter],
    statuses: [...statuses],
    scoreMin: f.score && f.score !== "none" ? Number(f.score) : null,
    notGenres: [...f.notGenres],
    notTags: [...f.notTags],
    notMoods: [...f.notMoods],
    notStatuses: [...notStatuses],
  };
}

/** Ajoute une valeur à un critère, ou la retire si elle y est. */
export const toggled = <T>(list: readonly T[], value: T): T[] => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

/**
 * Clic sur une valeur d'un critère qui sait garder et exclure : `[gardées, exclues]` après le clic.
 * Une valeur n'est jamais des deux côtés ; cliquer le nom d'une valeur exclue lève seulement l'exclusion.
 */
export function picked<T>(kept: readonly T[], excluded: readonly T[], value: T, on: "keep" | "exclude"): [T[], T[]] {
  const others = (list: readonly T[]) => list.filter((v) => v !== value);
  if (on === "exclude") return [others(kept), toggled(excluded, value)];
  return excluded.includes(value) ? [[...kept], others(excluded)] : [toggled(kept, value), [...excluded]];
}

/** Durée saisie en heures : entier de 1 à 999, `null` si le champ est vide ou invalide. */
export function parseHours(text: string): number | null {
  const n = /^\d{1,3}$/.test(text.trim()) ? Number(text) : 0;
  return n > 0 ? n : null;
}
