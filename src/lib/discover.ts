import type { DiscoverFind, Game, WishPrice } from "./api";
import { formatNumber, t } from "./i18n";
import type { OwnedGame } from "./notInstalled";
import { affinity, likeness, traitsOf, type Taste } from "./taste";
import { baseKey } from "./versions";
import { isFree, onSale, priceView } from "./wishlist";

const DAY = 86_400;
const MIN_LIKENESS = 0.12;
const MIN_ROW = 4;
const MAX_ROW = 20;
const HERO_POOL = 6;
const CHEAP_CENTS = 1000;
const RECENT_DAYS = 365;
const SAME_AGAIN = 0.35;
const SHARED_TAGS = 3;

export const DISCOVER_FILTERS = ["all", "sale", "cheap", "free", "recent"] as const;
export type DiscoverFilter = (typeof DISCOVER_FILTERS)[number];

export interface Pick {
  find: DiscoverFind;
  because: Game | null;
  near: number;
  worth: number;
}

export interface Row {
  because: Game | null;
  picks: Pick[];
}

export const likesOf = (taste: Taste): string[] => taste.loved.filter((g) => g.details !== null).map((g) => g.id);

export function withoutOwned(finds: readonly DiscoverFind[], owned: readonly OwnedGame[]): DiscoverFind[] {
  const titles = new Set(owned.map((g) => baseKey(g.title)));
  const appids = new Set(owned.flatMap((g) => g.copies.filter((c) => c.store === "steam").map((c) => c.id)));
  return finds.filter((f) => !appids.has(String(f.appid)) && !titles.has(baseKey(f.title)));
}

const renown = (find: DiscoverFind) => (find.reviews.positive - 75) / 25 + Math.min(1, Math.log10(1 + find.reviews.count) / 6);

function closest(find: DiscoverFind, taste: Taste): { because: Game | null; near: number } {
  let because: Game | null = null;
  let near = MIN_LIKENESS;
  for (const game of taste.loved) {
    const value = likeness(game, find, taste.rarity);
    if (value > near) {
      near = value;
      because = game;
    }
  }
  return { because, near: because ? near : 0 };
}

export function rankFinds(finds: readonly DiscoverFind[], taste: Taste): Pick[] {
  const liking = finds.map((f) => affinity(f, taste));
  const top = Math.max(1e-9, ...liking);
  return finds
    .map((find, i) => {
      const { because, near } = closest(find, taste);
      return { find, because, near, worth: liking[i] / top + near + 0.3 * renown(find) };
    })
    .filter((_, i) => liking[i] > 0)
    .sort((a, b) => b.worth - a.worth || a.find.appid - b.find.appid);
}

export function heroOf(picks: readonly Pick[], day: number): Pick | null {
  const pool = picks.filter((p) => !p.find.wished).slice(0, HERO_POOL);
  return pool.length ? pool[day % pool.length] : null;
}

function spread(picks: readonly Pick[], limit: number, rarity: Taste["rarity"]): Pick[] {
  const left = [...picks];
  const out: Pick[] = [];
  while (out.length < limit && left.length) {
    let at = 0;
    let best = -Infinity;
    left.forEach((p, i) => {
      const last = out[out.length - 1];
      const value = p.worth - (last ? SAME_AGAIN * likeness(p.find, last.find, rarity) : 0);
      if (value > best) {
        best = value;
        at = i;
      }
    });
    out.push(...left.splice(at, 1));
  }
  return out;
}

export function rowsOf(picks: readonly Pick[], taste: Taste): Row[] {
  const groups = new Map<Game, Pick[]>();
  const rest: Pick[] = [];
  for (const p of picks) {
    if (p.because) groups.set(p.because, [...(groups.get(p.because) ?? []), p]);
    else rest.push(p);
  }
  const rows: Row[] = [];
  for (const game of taste.loved) {
    const mine = groups.get(game);
    if (!mine) continue;
    if (mine.length < MIN_ROW) rest.push(...mine);
    else rows.push({ because: game, picks: spread(mine, MAX_ROW, taste.rarity) });
  }
  if (rest.length) rows.push({ because: null, picks: spread(rest.sort((a, b) => b.worth - a.worth), MAX_ROW, taste.rarity) });
  return rows;
}

export function keeps(filter: DiscoverFilter, find: DiscoverFind, now: number): boolean {
  switch (filter) {
    case "all":
      return true;
    case "sale":
      return onSale(find.price);
    case "cheap":
      return find.price !== null && find.price.final > 0 && find.price.final <= CHEAP_CENTS;
    case "free":
      return find.price === null || isFree(find.price);
    case "recent":
      return find.details.releaseDate !== null && find.details.releaseDate > now - RECENT_DAYS * DAY;
  }
}

export const filtersFor = (picks: readonly Pick[], now: number): { filter: DiscoverFilter; count: number }[] =>
  DISCOVER_FILTERS.map((filter) => ({ filter, count: picks.filter((p) => keeps(filter, p.find, now)).length })).filter((f) => f.filter === "all" || f.count > 0);

export function sharedTags(pick: Pick, taste: Taste): string[] {
  const theirs = pick.because ? new Set(traitsOf(pick.because)) : null;
  const known = (tag: string) => (theirs ? theirs.has(`tag:${tag}`) : (taste.weights.get(`tag:${tag}`) ?? 0) > 0);
  return pick.find.details.tags
    .filter(known)
    .sort((a, b) => (taste.rarity.get(`tag:${b}`) ?? 0) - (taste.rarity.get(`tag:${a}`) ?? 0))
    .slice(0, SHARED_TAGS);
}

export const reasonText = (pick: Pick): string => {
  const d = t.library.discover;
  return pick.because ? d.because(pick.because.title) : d.taste;
};

export const reviewsText = (find: DiscoverFind): string => t.library.discover.reviews(find.reviews.positive, formatNumber(find.reviews.count));

export const priceOf = (price: WishPrice | null) =>
  price ? priceView({ offer: "price", price }) : { now: t.library.discover.free, discount: null, was: null, note: null };

export function findLabel(pick: Pick): string {
  const p = priceOf(pick.find.price);
  return [pick.find.title, reasonText(pick), reviewsText(pick.find), [p.now, p.discount].filter(Boolean).join(" ")].join(". ");
}
