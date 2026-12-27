import { PLATFORM_LABEL, PLATFORMS, type Collection, type Game, type Platform, type Review, type Status } from "./api";
import { memo } from "./memo";
import { sameReview } from "./review";
import { titleRank, titleWords } from "./search";

const ARTICLES = new Set(["the", "a", "an", "le", "la", "les", "l"]);
const NUMERALS: Record<string, string> = { ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9" };
const EDITIONS: readonly string[] = [
  "game of the year edition",
  "game of the year",
  "goty edition",
  "goty",
  "digital deluxe edition",
  "deluxe edition",
  "standard edition",
  "complete edition",
  "ultimate edition",
  "premium edition",
  "gold edition",
  "windows edition",
  "pc edition",
];

interface Keys {
  title: string;
  base: string;
}

const keysOf = memo((title: string): Keys => {
  const words = titleWords(title);
  const bare = words.length > 1 && ARTICLES.has(words[0]) ? words.slice(1) : words;
  const full = bare.map((w, i) => (i > 0 ? NUMERALS[w] ?? w : w)).join(" ");
  const edition = EDITIONS.find((e) => full.endsWith(` ${e}`));
  return { title: full, base: edition ? full.slice(0, -edition.length - 1) : full };
});

export const titleKey = (title: string): string => keysOf(title).title;
export const baseKey = (title: string): string => keysOf(title).base;

export const versionsOf = (game: Game): readonly Game[] => game.versions ?? [game];
export const hasVersion = (game: Game, id: string | null | undefined): boolean => versionsOf(game).some((v) => v.id === id);
export const onPlatform = (game: Game, platform: Platform): boolean => versionsOf(game).some((v) => v.platform === platform);
export const versionPlatforms = (game: Game): readonly Platform[] =>
  game.versions ? [...new Set(game.versions.map((v) => v.platform))] : [game.platform];
export const cardKey = (game: Game): string => versionsOf(game).reduce((min, v) => (v.id < min ? v.id : min), game.id);

const slot = (g: Game) => `${g.platform}/${g.emulation?.system ?? ""}`;
const rank = (g: Game) => PLATFORMS.indexOf(g.platform);
const byPlatform = (a: Game, b: Game) =>
  rank(a) - rank(b) || (a.emulation?.systemName ?? "").localeCompare(b.emulation?.systemName ?? "") || (a.id < b.id ? -1 : 1);

function defaultVersion(versions: readonly Game[]): Game {
  return (
    versions.find((v) => v.preferred) ??
    versions.reduce((best, v) => ((v.lastPlayed ?? 0) > (best.lastPlayed ?? 0) ? v : best))
  );
}

const sum = (values: readonly (number | null)[]): number | null => {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? known.reduce((n, v) => n + v, 0) : null;
};

function makeCard(versions: readonly Game[], main: Game): Game {
  const others = versions.filter((v) => v !== main).sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || byPlatform(a, b));
  const ordered = [main, ...others];
  const first = <T>(read: (g: Game) => T | null): T | null => {
    for (const g of ordered) {
      const value = read(g);
      if (value !== null) return value;
    }
    return null;
  };
  const played = Math.max(...versions.map((v) => v.lastPlayed ?? 0));
  const names = others.map((v) => v.title).filter((title) => titleKey(title) !== titleKey(main.title));
  return {
    ...main,
    versions,
    favorite: versions.some((v) => v.favorite),
    hunted: versions.some((v) => v.hunted),
    status: first((g) => g.status),
    review: first((g) => g.review),
    lastPlayed: played || null,
    playtimeMinutes: sum(versions.map((v) => v.playtimeMinutes)),
    sizeOnDisk: sum(versions.map((v) => v.sizeOnDisk)),
    achievements: first((g) => (g.achievements?.store === "manual" ? null : g.achievements)) ?? first((g) => g.achievements),
    details: first((g) => g.details),
    hltb: first((g) => g.hltb),
    coverUrl: first((g) => g.coverUrl),
    heroUrl: first((g) => g.heroUrl),
    logoUrl: first((g) => g.logoUrl),
    aliases: [...new Set([...ordered.flatMap((g) => g.aliases), ...names])],
  };
}

export function withFace(card: Game, id: string | null | undefined): Game {
  if (card.id === id) return card;
  const main = card.versions?.find((v) => v.id === id);
  return main ? makeCard(card.versions!, main) : card;
}

export function faceFor(card: Game, platform: Platform): Game {
  if (card.platform === platform || !card.versions) return card;
  const matching = card.versions.filter((v) => v.platform === platform);
  return matching.length ? withFace(card, defaultVersion(matching).id) : card;
}

export function ficheOf(card: Game): Game {
  const own = card.versions?.find((v) => v.id === card.id);
  if (!own) return card;
  return {
    ...own,
    versions: card.versions,
    favorite: card.favorite,
    status: card.status,
    review: card.review,
    details: card.details,
    hltb: card.hltb,
    coverUrl: card.coverUrl,
    heroUrl: card.heroUrl,
    logoUrl: card.logoUrl,
  };
}

function groupVisible(games: readonly Game[]): Game[][] {
  const groupOf = new Map<Game, Game[]>(games.map((g) => [g, [g]]));
  const merge = (a: Game, b: Game) => {
    const into = groupOf.get(a)!;
    const from = groupOf.get(b)!;
    if (into === from) return;
    for (const g of from) {
      into.push(g);
      groupOf.set(g, into);
    }
  };
  const links = new Map<string, Game>();
  for (const g of games) {
    if (!g.link) continue;
    const head = links.get(g.link);
    if (head) merge(head, g);
    else links.set(g.link, g);
  }
  const automatic = games.filter((g) => !g.separate && !g.isTool).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const key of [titleKey, baseKey]) {
    const heads = new Map<string, Game[]>();
    for (const g of automatic) {
      const k = key(g.title);
      if (!k) continue;
      const list = heads.get(k);
      if (!list) {
        heads.set(k, [g]);
        continue;
      }
      const mine = groupOf.get(g)!;
      if (list.some((h) => groupOf.get(h) === mine)) continue;
      const slots = new Set(mine.map(slot));
      const head = list.find((h) => !groupOf.get(h)!.some((v) => slots.has(slot(v))));
      if (head) merge(head, g);
      else list.push(g);
    }
  }
  return [...new Set(groupOf.values())];
}

export function groupVersions(games: readonly Game[]): Game[] {
  const cards = new Map<Game, Game>();
  for (const hidden of [false, true]) {
    for (const group of groupVisible(games.filter((g) => g.hidden === hidden))) {
      if (group.length === 1) continue;
      const versions = group.sort(byPlatform);
      const card = makeCard(versions, defaultVersion(versions));
      for (const g of versions) cards.set(g, card);
    }
  }
  if (!cards.size) return games as Game[];
  const seen = new Set<Game>();
  const out: Game[] = [];
  for (const g of games) {
    const card = cards.get(g) ?? g;
    if (seen.has(card)) continue;
    seen.add(card);
    out.push(card);
  }
  return out;
}

export function playingCards(cards: readonly Game[], playing: ReadonlySet<string>): ReadonlySet<string> {
  if (!playing.size) return playing;
  const out = new Set(playing);
  for (const c of cards) if (c.versions?.some((v) => playing.has(v.id))) for (const v of c.versions) out.add(v.id);
  return out;
}

export function versionLabel(version: Game, among: readonly Game[] = []): string {
  const name = (g: Game) => g.emulation?.systemName ?? PLATFORM_LABEL[g.platform];
  const twins = among.filter((g) => name(g) === name(version));
  if (twins.length < 2) return name(version);
  const emulator = version.emulation?.emulator;
  if (emulator && twins.filter((g) => g.emulation?.emulator === emulator).length < 2) return `${name(version)}, ${emulator}`;
  return `${name(version)}, ${version.title}`;
}

export const platformsOf = (game: Game): Platform[] => [...new Set([game.platform, ...versionsOf(game).map((v) => v.platform)])];
export const platformsLabel = (game: Game): string => platformsOf(game).map((p) => PLATFORM_LABEL[p]).join(", ");

export interface VersionPrefs {
  link: string | null;
  separate: boolean;
  preferred: boolean;
}
export interface Change<T> {
  id: string;
  value: T;
  before: T;
}

export const inverse = <T>(changes: readonly Change<T>[]): Change<T>[] => changes.map((c) => ({ id: c.id, value: c.before, before: c.value }));

const prefsOf = ({ link, separate, preferred }: Game): VersionPrefs => ({ link, separate, preferred });
const samePrefs = (a: VersionPrefs, b: VersionPrefs) => a.link === b.link && a.separate === b.separate && a.preferred === b.preferred;
const prefChanges = (versions: readonly Game[], next: (g: Game) => VersionPrefs): Change<VersionPrefs>[] =>
  versions.map((g) => ({ id: g.id, value: next(g), before: prefsOf(g) })).filter((c) => !samePrefs(c.value, c.before));

export const preferChanges = (game: Game, id: string): Change<VersionPrefs>[] =>
  prefChanges(versionsOf(game), (g) => ({ ...prefsOf(g), preferred: g.id === id }));

export const separateChanges = (game: Game, id: string): Change<VersionPrefs>[] =>
  prefChanges(versionsOf(game).filter((v) => v.id === id), () => ({ link: null, separate: true, preferred: false }));

export function linkChanges(game: Game, other: Game, newLink: string): Change<VersionPrefs>[] {
  const mine = versionsOf(game);
  const versions = [...mine, ...versionsOf(other).filter((v) => !mine.some((m) => m.id === v.id))];
  const link = versions.find((v) => v.link)?.link ?? newLink;
  const preferred = versions.find((v) => v.preferred)?.id;
  return prefChanges(versions, (g) => ({ link, separate: false, preferred: g.id === preferred }));
}

export function favoriteChanges(game: Game, value: boolean): Change<boolean>[] {
  const own = versionsOf(game).find((v) => v.id === game.id) ?? game;
  const targets = value ? [own] : versionsOf(game).filter((v) => v.favorite);
  return targets.map((v) => ({ id: v.id, value, before: v.favorite }));
}

export function statusChanges(game: Game, status: Status | null): Change<Status | null>[] {
  return versionsOf(game)
    .filter((v) => (v.id === game.id || v.status !== null) && v.status !== status)
    .map((v) => ({ id: v.id, value: status, before: v.status }));
}

export function reviewChanges(game: Game, review: Review | null): Change<Review | null>[] {
  return versionsOf(game)
    .filter((v) => (v.id === game.id || v.review !== null) && !sameReview(v.review, review))
    .map((v) => ({ id: v.id, value: review, before: v.review }));
}

export const hiddenChanges = (game: Game, value: boolean): Change<boolean>[] =>
  versionsOf(game).filter((v) => v.hidden !== value).map((v) => ({ id: v.id, value, before: v.hidden }));

export const listed = (collection: Collection, game: Game): boolean => versionsOf(game).some((v) => collection.games.includes(v.id));

export function collectionTargets(collection: Collection, game: Game, value: boolean): string[] {
  if (value) return listed(collection, game) ? [] : [game.id];
  return versionsOf(game).map((v) => v.id).filter((id) => collection.games.includes(id));
}

export const MAX_CANDIDATES = 5;

export function linkCandidates(cards: readonly Game[], game: Game, query: string, limit = MAX_CANDIDATES): Game[] {
  const others = cards.filter((c) => c.hidden === game.hidden && !c.isTool && !hasVersion(c, game.id));
  const base = baseKey(game.title);
  const text = query.trim() || base.split(" ").slice(0, 2).join(" ");
  if (!text) return [];
  return others
    .map((c) => ({ c, same: versionsOf(c).some((v) => baseKey(v.title) === base), rank: titleRank(c.title, text) }))
    .filter((x) => x.rank !== null || (!query.trim() && x.same))
    .sort((a, b) => Number(b.same) - Number(a.same) || (a.rank ?? 9) - (b.rank ?? 9) || a.c.title.localeCompare(b.c.title))
    .slice(0, limit)
    .map((x) => x.c);
}
