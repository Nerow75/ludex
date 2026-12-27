import type { Achievement, Game } from "./api";
import { achievementsOwner } from "./couch";
import { isSecret, remaining } from "./guide";
import { byTitle } from "./library";
import { versionsOf, withFace } from "./versions";

export const HUNT_ASK_KEY = "huntAsk";
export const GOALS = 3;
export const NEAR_GAMES = 5;
const FRESH_SECS = 7 * 86400;

export function huntedCard(cards: readonly Game[]): Game | null {
  for (const card of cards) {
    if (card.hidden) continue;
    const version = versionsOf(card).find((v) => v.hunted);
    if (version) return withFace(card, version.id);
  }
  return null;
}

export const huntedVersion = (card: Game): Game => versionsOf(card).find((v) => v.hunted) ?? card;

const leftOf = (g: Game) => (g.achievements ? g.achievements.total - g.achievements.unlocked : 0);
const halfDone = (g: Game) => g.achievements !== null && g.achievements.unlocked * 2 >= g.achievements.total;

export function nearGames(cards: readonly Game[], count = NEAR_GAMES): { game: Game; left: number }[] {
  return cards
    .filter((g) => !g.hidden && !g.isTool && g.status !== "dropped" && !versionsOf(g).some((v) => v.hunted) && (g.achievements?.unlocked ?? 0) > 0 && leftOf(g) > 0)
    .sort((a, b) => Number(halfDone(b)) - Number(halfDone(a)) || leftOf(a) - leftOf(b) || (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || byTitle(a, b))
    .slice(0, count)
    .map((card) => ({ game: withFace(card, achievementsOwner(card).id), left: leftOf(card) }));
}

export function nextGoals(list: readonly Achievement[], todo: ReadonlySet<string>, count = GOALS): Achievement[] {
  const rank = (a: Achievement) => (todo.has(a.apiName) ? 0 : isSecret(a) ? 2 : 1);
  return remaining(list)
    .map((a, i) => ({ a, i }))
    .sort((x, y) => rank(x.a) - rank(y.a) || x.i - y.i)
    .slice(0, count)
    .map(({ a }) => a);
}

export function justUnlocked(list: readonly Achievement[], since: number | null, now: number): Achievement[] {
  if (since === null) return [];
  const from = Math.max(since, now - FRESH_SECS);
  return list.filter((a) => a.unlocked && a.unlockedAt !== null && a.unlockedAt >= from).sort((a, b) => b.unlockedAt! - a.unlockedAt!);
}
