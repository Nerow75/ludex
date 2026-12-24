import type { Game, GameReviews, PlayerReview } from "./api";

export type SpoilerGuard = "marked" | "all";
export const SPOILER_GUARDS: readonly SpoilerGuard[] = ["marked", "all"];

export type Audience = "me" | "friends" | "everyone";
export const AUDIENCES: readonly Audience[] = ["me", "friends", "everyone"];

export type Veil = "spoiler" | "guard" | null;

export function isFinished(game: Pick<Game, "status" | "achievements"> | null | undefined): boolean {
  const done = game?.achievements;
  return game?.status === "done" || (!!done && done.total > 0 && done.unlocked >= done.total);
}

export function bodyVeil(review: PlayerReview, guard: SpoilerGuard, finished: boolean): Veil {
  if (review.mine) return null;
  if (review.bodySpoiler) return "spoiler";
  return guard === "all" && !finished ? "guard" : null;
}

export function sortPlayerReviews(reviews: readonly PlayerReview[], lang: string): PlayerReview[] {
  const near = (r: PlayerReview) => (r.mine ? 3 : r.friend ? 2 : Number(lang.startsWith(r.lang)));
  const written = (r: PlayerReview) => Number(!!r.body || !!r.spoiler);
  return [...reviews].sort((a, b) => near(b) - near(a) || written(b) - written(a) || b.useful - a.useful || b.updatedAt - a.updatedAt);
}

export const putReview = (reviews: readonly PlayerReview[], next: PlayerReview): PlayerReview[] =>
  reviews.map((r) => (r.id === next.id ? { ...next, gameId: next.gameId ?? r.gameId } : r));

export function friendsAverage(found: GameReviews): { score: number; count: number } | null {
  const friends = found.reviews.filter((r) => r.friend);
  return friends.length ? { score: Math.round(friends.reduce((n, r) => n + r.overall, 0) / friends.length), count: friends.length } : null;
}

export const scoreGap = (mine: number | null, average: number | null): number | null => (mine === null || average === null ? null : mine - average);

export const canReport = (review: PlayerReview): boolean => !review.mine && (!!review.body || !!review.spoiler);
