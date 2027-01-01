import type { Game } from "./api";
import { neverPlayed } from "./home";
import { byTitle } from "./library";
import { firstOf } from "./memo";
import { scoreOf } from "./review";

const DAY = 86_400;
const FRESH_DAYS = 14;
const HALF_LIFE_DAYS = 365;
const MIN_LIKING = 0.35;
const MIN_LIKENESS = 0.12;
const TAG_LIMIT = 10;
const LOVED = 12;
const CLOSE_SHARE = 0.4;
const MAX_CLOSE = 40;

export interface Taste {
  weights: ReadonlyMap<string, number>;
  rarity: ReadonlyMap<string, number>;
  loved: readonly Game[];
  known: boolean;
}

export type SuggestionReason = { kind: "like"; game: Game } | { kind: "trait"; name: string } | { kind: "loved" } | { kind: "new" };

export interface Suggestion {
  game: Game;
  reason: SuggestionReason;
}

type Described = Pick<Game, "details">;

const wanted = (g: Game) => !g.hidden && !g.isTool;

const NO_TRAITS: readonly string[] = [];
const traits = new WeakMap<object, readonly string[]>();

export function traitsOf(game: Described): readonly string[] {
  const d = game.details;
  if (!d) return NO_TRAITS;
  let known = traits.get(d);
  if (!known) {
    known = [...new Set([...d.genres.map((g) => `genre:${g}`), ...d.tags.slice(0, TAG_LIMIT).map((x) => `tag:${x}`), ...d.moods.map((m) => `mood:${m}`), ...d.developers.map((x) => `studio:${x}`)])];
    traits.set(d, known);
  }
  return known;
}

export function likingOf(game: Game, now: number): number {
  const score = scoreOf(game);
  const hours = (game.playtimeMinutes ?? 0) / 60;
  let liking = 0;
  if (score !== null) liking += (score - 55) / 30;
  if (game.favorite) liking += 1;
  if (game.status === "done") liking += 0.5;
  if (game.status === "playing") liking += 0.4;
  if (game.status === "dropped") liking -= 1;
  if (hours > 0 && game.status !== "dropped") {
    const age = game.lastPlayed ? Math.max(0, now - game.lastPlayed) / DAY : HALF_LIFE_DAYS;
    const recency = 0.5 + 0.5 * 2 ** (-age / HALF_LIFE_DAYS);
    liking += Math.min(1.2, Math.log10(1 + hours) / 1.6) * recency;
  }
  return Math.max(-1.5, Math.min(3, liking));
}

export function readTaste(games: readonly Game[], now = Math.floor(Date.now() / 1000)): Taste {
  const list = games.filter(wanted);
  const seen = new Map<string, number>();
  for (const g of list) for (const x of traitsOf(g)) seen.set(x, (seen.get(x) ?? 0) + 1);
  const rarity = new Map([...seen].map(([x, n]) => [x, Math.log(1 + list.length / n)]));

  const sums = new Map<string, number>();
  const likings = new Map<Game, number>();
  for (const g of list) {
    const liking = likingOf(g, now);
    if (liking === 0) continue;
    likings.set(g, liking);
    for (const x of traitsOf(g)) sums.set(x, (sums.get(x) ?? 0) + liking);
  }
  const weights = new Map([...sums].map(([x, sum]) => [x, (sum / Math.sqrt(seen.get(x)! + 2)) * rarity.get(x)!]));
  const loved = firstOf(
    list.filter((g) => (likings.get(g) ?? 0) >= MIN_LIKING),
    LOVED,
    (a, b) => likings.get(b)! - likings.get(a)! || byTitle(a, b),
  );
  return { weights, rarity, loved, known: loved.some((g) => g.details !== null) };
}

const tastes = new WeakMap<readonly Game[], Taste>();

export function tasteOf(games: readonly Game[]): Taste {
  let known = tastes.get(games);
  if (!known) tastes.set(games, (known = readTaste(games)));
  return known;
}

export function affinity(game: Described, taste: Taste): number {
  const traits = traitsOf(game);
  if (!traits.length) return 0;
  return traits.reduce((sum, x) => sum + (taste.weights.get(x) ?? 0), 0) / Math.sqrt(traits.length);
}

const lengths = new WeakMap<ReadonlyMap<string, number>, WeakMap<readonly string[], number>>();

function lengthOf(all: readonly string[], rarity: ReadonlyMap<string, number>): number {
  let known = lengths.get(rarity);
  if (!known) lengths.set(rarity, (known = new WeakMap()));
  let length = known.get(all);
  if (length === undefined) {
    length = Math.sqrt(all.reduce((sum, x) => sum + (rarity.get(x) ?? 1) ** 2, 0));
    known.set(all, length);
  }
  return length;
}

export function likeness(a: Described, b: Described, rarity: ReadonlyMap<string, number>): number {
  const mine = traitsOf(a);
  const theirs = traitsOf(b);
  if (!mine.length || !theirs.length) return 0;
  let shared = 0;
  for (const x of mine) if (theirs.includes(x)) shared += (rarity.get(x) ?? 1) ** 2;
  return shared && shared / (lengthOf(mine, rarity) * lengthOf(theirs, rarity));
}

export function reasonFor(game: Game, taste: Taste): SuggestionReason {
  let best: Game | null = null;
  let closest = MIN_LIKENESS;
  for (const g of taste.loved) {
    if (g.id === game.id) continue;
    const near = likeness(game, g, taste.rarity);
    if (near > closest) {
      closest = near;
      best = g;
    }
  }
  if (best) return { kind: "like", game: best };
  const trait = traitsOf(game)
    .filter((x) => (x.startsWith("genre:") || x.startsWith("tag:")) && (taste.weights.get(x) ?? 0) > 0)
    .sort((a, b) => taste.weights.get(b)! - taste.weights.get(a)!)[0];
  if (trait) return { kind: "trait", name: trait.slice(trait.indexOf(":") + 1) };
  return neverPlayed(game) ? { kind: "new" } : { kind: "loved" };
}

const playable = (g: Game, now: number) => wanted(g) && g.status !== "done" && g.status !== "dropped" && (!g.lastPlayed || g.lastPlayed < now - FRESH_DAYS * DAY);

export function suggestGames(games: readonly Game[], taste: Taste, limit: number, now = Math.floor(Date.now() / 1000)): Suggestion[] {
  const pool = games.filter((g) => playable(g, now));
  const base = new Map(pool.map((g) => [g, taste.known ? affinity(g, taste) : 0]));
  const top = Math.max(1e-9, ...base.values());
  const value = (g: Game) => base.get(g)! / top + (g.status === "todo" ? 0.25 : 0) + (neverPlayed(g) ? 0.15 : 0);
  const left = firstOf(
    pool.filter((g) => !taste.known || base.get(g)! > 0),
    Math.max(40, limit * 8),
    (a, b) => value(b) - value(a) || byTitle(a, b),
  );
  const picked: Game[] = [];
  while (picked.length < limit && left.length) {
    let at = 0;
    let best = -Infinity;
    left.forEach((g, i) => {
      const near = picked.reduce((most, p) => Math.max(most, likeness(g, p, taste.rarity)), 0);
      const worth = value(g) - 0.6 * near;
      if (worth > best) {
        best = worth;
        at = i;
      }
    });
    picked.push(...left.splice(at, 1));
  }
  return picked.map((game) => ({ game, reason: reasonFor(game, taste) }));
}

export function closestTo(source: Game, games: readonly Game[], taste: Taste): Map<string, number> {
  const near = games.filter((g) => g.id !== source.id).map((g) => [g.id, likeness(source, g, taste.rarity)] as const);
  const best = near.reduce((most, [, value]) => Math.max(most, value), 0);
  const kept = near.filter(([, value]) => value >= Math.max(MIN_LIKENESS, best * CLOSE_SHARE));
  return new Map(firstOf(kept, MAX_CLOSE, (a, b) => b[1] - a[1]));
}
