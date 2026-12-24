import type { Criterion, Game, Review } from "./api";
import { formatNumber, live, t } from "./i18n";

export const CRITERIA: readonly Criterion[] = ["story", "gameplay", "visuals", "sound", "atmosphere", "content"];
export const MAX_SCORE = 100;
export const SCORE_STEP = 5;
export const FIRST_SCORE = 70;
export const MAX_REVIEW_TEXT = 280;
export const MAX_SPOILER_TEXT = 1000;

export const CRITERION_LABEL: Record<Criterion, string> = live(() => t.review.criteria);

export type Scores = Partial<Record<Criterion, number>>;

export interface ReviewDraft {
  scores: Scores;
  overall: number | null;
  text: string;
  spoiler: string;
}

export const averageScore = (scores: Scores): number | null => {
  const given = CRITERIA.map((c) => scores[c]).filter((s): s is number => s !== undefined);
  return given.length ? Math.round(given.reduce((n, s) => n + s, 0) / given.length) : null;
};

export const overallScore = (review: Pick<Review, "scores" | "overall"> | null | undefined): number | null =>
  review ? (review.overall ?? averageScore(review.scores)) : null;

export const scoreOf = (game: Game): number | null => overallScore(game.review);

export const ratedCriteria = (scores: Scores): { criterion: Criterion; score: number }[] =>
  CRITERIA.flatMap((criterion) => (scores[criterion] === undefined ? [] : [{ criterion, score: scores[criterion] }]));

export const formatScore = (score: number): string => formatNumber(score / 10, { maximumFractionDigits: 1 });

type Verdict = keyof typeof t.review.verdict;
const VERDICTS: readonly (readonly [number, Verdict])[] = [
  [95, "masterpiece"],
  [85, "excellent"],
  [75, "great"],
  [60, "good"],
  [45, "fair"],
  [25, "weak"],
  [0, "poor"],
];
export const verdictOf = (score: number): string => t.review.verdict[VERDICTS.find(([min]) => score >= min)?.[1] ?? "poor"];

export const draftOf = (review: Review | null): ReviewDraft => ({
  scores: { ...review?.scores },
  overall: review?.overall ?? null,
  text: review?.text ?? "",
  spoiler: review?.spoiler ?? "",
});

export const withScore = (draft: ReviewDraft, criterion: Criterion, score: number | null): ReviewDraft => {
  const scores = { ...draft.scores };
  if (score === null) delete scores[criterion];
  else scores[criterion] = score;
  return { ...draft, scores };
};

export const cleanReviewText = (text: string, max = MAX_REVIEW_TEXT): string => [...text.replace(/\s+/g, " ").trim()].slice(0, max).join("").trim();

export function reviewOf(draft: ReviewDraft): Review | null {
  if (overallScore(draft) === null) return null;
  return { scores: draft.scores, overall: draft.overall, text: cleanReviewText(draft.text) || null, spoiler: cleanReviewText(draft.spoiler, MAX_SPOILER_TEXT) || null, updated: 0 };
}

export function sameReview(a: Review | null, b: Review | null): boolean {
  if (!a || !b) return a === b;
  return (a.overall ?? null) === (b.overall ?? null) && (a.text ?? null) === (b.text ?? null) && (a.spoiler ?? null) === (b.spoiler ?? null) && CRITERIA.every((c) => a.scores[c] === b.scores[c]);
}

export type ScoreFilter = "90" | "80" | "70" | "50" | "none";
export const SCORE_FILTERS: readonly ScoreFilter[] = ["90", "80", "70", "50", "none"];
export const SCORE_FLOORS: readonly number[] = SCORE_FILTERS.filter((f) => f !== "none").map(Number);

export function matchesScore(game: Game, filter: ScoreFilter): boolean {
  const score = scoreOf(game);
  return filter === "none" ? score === null : score !== null && score >= Number(filter);
}

export const scoreFilterLabel = (filter: ScoreFilter): string => (filter === "none" ? t.review.filter.none : scoreFloorLabel(Number(filter)));
export const scoreFloorLabel = (score: number): string => t.review.filter.atLeast(formatScore(score));

export function scoreChoices(games: readonly Game[], chosen: ScoreFilter | null): { filter: ScoreFilter; count: number }[] {
  const shown = games.filter((g) => !g.hidden);
  if (chosen === null && !shown.some((g) => scoreOf(g) !== null)) return [];
  return SCORE_FILTERS.map((filter) => ({ filter, count: shown.filter((g) => matchesScore(g, filter)).length })).filter((c) => c.count > 0 || c.filter === chosen);
}
