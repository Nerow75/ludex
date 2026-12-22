import { PLATFORM_LABEL, STATUS_LABEL, type CardOptions, type Friend, type FriendGame, type Game, type Platform, type Status } from "./api";
import { cleanTitle, formatAchievements } from "./format";
import { t } from "./i18n";
import { titleOrder } from "./library";
import { baseKey, cardKey, platformsOf, versionsOf } from "./versions";

export interface TheirGame {
  title: string;
  platforms: Platform[];
  minutes: number | null;
  achievements: [number, number] | null;
  favorite: boolean;
  status: Status | null;
}
export interface SharedGame {
  key: string;
  mine: Game;
  theirs: TheirGame;
}
export interface Comparison {
  common: SharedGame[];
  onlyThem: { key: string; theirs: TheirGame }[];
  onlyMe: Game[];
}

const UNLISTED: readonly Platform[] = ["other", "emulation"];
const visible = (g: Game) => !g.hidden && !g.isTool;
const keyOf = (title: string) => baseKey(title) || title.trim().toLowerCase();

function merge(games: readonly FriendGame[]): TheirGame {
  const known = games.filter((g) => g.minutes !== null);
  return {
    title: cleanTitle(games[0].title),
    platforms: [...new Set(games.flatMap((g) => (g.platform ? [g.platform] : [])))],
    minutes: known.length ? known.reduce((sum, g) => sum + g.minutes!, 0) : null,
    achievements: games.find((g) => g.achievements)?.achievements ?? null,
    favorite: games.some((g) => g.favorite),
    status: games.find((g) => g.status)?.status ?? null,
  };
}

export function compareGames(cards: readonly Game[], friend: Friend): Comparison {
  const byId = new Map<string, Game>();
  const byTitle = new Map<string, Game>();
  for (const card of [...cards.filter(visible), ...cards.filter((c) => !visible(c))]) {
    for (const v of versionsOf(card)) {
      byId.set(v.id, card);
      const key = keyOf(v.title);
      if (!byTitle.has(key)) byTitle.set(key, card);
    }
  }
  const groups = new Map<string, { mine: Game | null; games: FriendGame[] }>();
  for (const g of friend.games) {
    const mine = g.mine.map((id) => byId.get(id)).find((c) => c !== undefined) ?? byTitle.get(keyOf(g.title)) ?? null;
    const key = mine ? cardKey(mine) : keyOf(g.title);
    const group = groups.get(key);
    if (group) group.games.push(g);
    else groups.set(key, { mine, games: [g] });
  }
  const { compare } = titleOrder();
  const common: SharedGame[] = [];
  const onlyThem: Comparison["onlyThem"] = [];
  const shared = new Set<Game>();
  for (const [key, { mine, games }] of groups) {
    if (!mine) onlyThem.push({ key, theirs: merge(games) });
    else if (visible(mine)) {
      common.push({ key, mine, theirs: merge(games) });
      shared.add(mine);
    }
  }
  const total = (s: SharedGame) => (s.mine.playtimeMinutes ?? 0) + (s.theirs.minutes ?? 0);
  common.sort((a, b) => total(b) - total(a) || compare(a.mine.title, b.mine.title));
  onlyThem.sort((a, b) => (b.theirs.minutes ?? 0) - (a.theirs.minutes ?? 0) || compare(a.theirs.title, b.theirs.title));
  const onlyMe = cards
    .filter((c) => visible(c) && !shared.has(c))
    .sort((a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0) || compare(a.title, b.title));
  return { common, onlyThem, onlyMe };
}

export const friendGameCount = (friend: Friend): number => new Set(friend.games.map((g) => keyOf(g.title))).size;
export const sharesPlaytime = (friend: Friend): boolean => friend.games.some((g) => g.minutes !== null);

export const cardGameCount = (cards: readonly Game[], options: CardOptions): number =>
  cards.filter((c) => visible(c) && (options.unlisted || versionsOf(c).some((v) => !UNLISTED.includes(v.platform)))).length;

export const longestPlay = (common: readonly SharedGame[]): number =>
  Math.max(1, ...common.flatMap((s) => [s.mine.playtimeMinutes ?? 0, s.theirs.minutes ?? 0]));

const names = (platforms: readonly Platform[]) => platforms.map((p) => PLATFORM_LABEL[p]).join(", ");
export const theirPlatforms = (theirs: TheirGame): string => names(theirs.platforms);

export function samePlatforms(shared: SharedGame): boolean {
  const mine = platformsOf(shared.mine);
  return !shared.theirs.platforms.length || shared.theirs.platforms.some((p) => mine.includes(p));
}

export function commonPlatforms(shared: SharedGame): string {
  const both = platformsOf(shared.mine).filter((p) => shared.theirs.platforms.includes(p));
  return names(both.length ? both : platformsOf(shared.mine));
}

export function theirDetail(theirs: TheirGame): string {
  const tx = t.activity.friends;
  return [
    theirs.status && STATUS_LABEL[theirs.status],
    theirs.favorite && tx.favorite,
    theirs.achievements && tx.achievements(formatAchievements(...theirs.achievements)),
  ].filter(Boolean).join(" · ");
}
