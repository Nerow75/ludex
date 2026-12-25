import type { Game, SmartRules } from "./api";
import { genreLabel } from "./format";
import { lang, t } from "./i18n";
import { NO_FACETS, selectGames, storyMinutes, type Facets, type Filter, type Sort } from "./library";
import { LIKE_FORMS, likeForms, makeLexicon, PHRASE_IDS, phraseKey, TASTE_FORMS, tokenize, type Lexicon, type LikeForms, type Meaning, type PhraseId, type Token } from "./lexicon";
import { scoreOf } from "./review";
import { maxTypos, prefixDistance, prepareQuery, RANK_META, searchRank } from "./search";
import { NO_RULES } from "./smart";
import { affinity, closestTo, readTaste, suggestGames, type Suggestion, type Taste } from "./taste";

const LONGEST = 6;
const FUZZY_FROM = 6;
const TITLE_SURE = 2;
const TITLE_CLEAR = 3;
const MAX_HOURS = 999;
const WORD_LETTERS = 3;
const FIRST_YEAR = 1970;

export interface Part extends Meaning {
  from: number;
  to: number;
  not: boolean;
  group: number;
}

export interface Intent {
  parts: Part[];
  text: string;
  ignored: string;
  like: Game | null;
  taste: boolean;
}

export interface Mind {
  games: readonly Game[];
  taste: Taste;
  lexicon: Lexicon;
  like: LikeForms;
  now: number;
}

const makeMind = (games: readonly Game[], now = Math.floor(Date.now() / 1000)): Mind => ({ games, taste: readTaste(games, now), lexicon: makeLexicon(games), like: likeForms(), now });

const minds = new WeakMap<readonly Game[], { mind: Mind; lang: string }>();
export function mindOf(games: readonly Game[]): Mind {
  const kept = minds.get(games);
  if (kept && kept.lang === lang()) return kept.mind;
  const mind = makeMind(games);
  minds.set(games, { mind, lang: lang() });
  return mind;
}

const keysOf = (forms: readonly string[]) => new Set(forms.map(phraseKey));
const LIKE = keysOf(LIKE_FORMS);
const TASTE = keysOf(TASTE_FORMS);
const NOT = keysOf(["pas", "pas de", "pas du", "sans", "sauf", "hors", "non", "not", "no", "without", "except"]);
const OR = keysOf(["ou", "or"]);
const MAX_BEFORE = keysOf(["moins de", "max", "maximum", "au plus", "jusqu a", "en moins de", "under", "less than", "at most", "up to", "<"]);
const MIN_BEFORE = keysOf(["plus de", "au moins", "minimum", "over", "more than", "at least", ">"]);
const MAX_AFTER = keysOf(["max", "maximum", "au plus", "ou moins", "or less"]);
const MIN_AFTER = keysOf(["minimum", "au moins", "ou plus", "et plus", "or more", "+"]);
const PLAYED = keysOf(["joue", "joue a", "played", "played for"]);
const RATED = keysOf(["note", "notes", "rated", "score"]);
const BEFORE = keysOf(["avant", "before"]);
const AFTER = keysOf(["apres", "depuis", "since", "after"]);
const DECADE = keysOf(["annee", "les annees"]);
const HOURS = keysOf(["h", "heure", "hour", "hr"]);
const MINUTES = keysOf(["min", "minute", "mn"]);
const GIGAS = keysOf(["go", "gb", "giga"]);
const FILLER = keysOf(
  "un une des le la les l de du d jeu game a the an for me moi je j ai qui que quoi pour avec et and mon ma mes my some something quelque chose ce cet cette soir tonight plutot vraiment bien bon bonne good nice sympa truc type genre en to jouer play jouable faire envie veux voudrais want i trouve trouver cherche chercher find search show montre donne please stp svp dans in sur on tout tous toute all est sont is are with mais but devant finir fini se finit peux can that which sorti released from annee year between qu m".split(" "),
);

const isNumber = (x: Token | undefined): x is Token => !!x && /^\p{N}+$/u.test(x.word);

function longest(tokens: readonly Token[], at: number, keys: { has: (key: string) => boolean }): number {
  for (let n = Math.min(LONGEST, tokens.length - at); n > 0; n--) {
    if (keys.has(tokens.slice(at, at + n).map((x) => x.stem).join(" "))) return n;
  }
  return 0;
}

interface Read {
  meaning: Meaning;
  size: number;
}

function hoursMeaning(kind: "length" | "playtime", minutes: number, bound: "min" | "max"): Meaning {
  const hours = minutes / 60;
  const text = t.common.smart;
  if (kind === "playtime") {
    const label = bound === "max" ? t.common.understood.playedMax(hours) : t.common.understood.playedMin(hours);
    return {
      id: `playtime:${bound}`,
      kind,
      label,
      known: (g) => g.playtimeMinutes !== null,
      test: (g) => g.playtimeMinutes !== null && (bound === "max" ? g.playtimeMinutes <= minutes : g.playtimeMinutes >= minutes),
    };
  }
  return {
    id: `length:${bound}`,
    kind,
    label: bound === "max" ? text.storyMax(hours) : text.storyMin(hours),
    rules: Number.isInteger(hours) && hours >= 1 && hours <= MAX_HOURS ? (bound === "max" ? { storyMax: hours } : { storyMin: hours }) : undefined,
    known: (g) => storyMinutes(g) !== null,
    test: (g) => {
      const story = storyMinutes(g);
      return story !== null && (bound === "max" ? story <= minutes : story >= minutes);
    },
  };
}

function readAmount(tokens: readonly Token[], start: number): Read | null {
  let at = start;
  const played = longest(tokens, at, PLAYED);
  at += played;
  const most = longest(tokens, at, MAX_BEFORE);
  const least = most ? 0 : longest(tokens, at, MIN_BEFORE);
  at += most + least;
  const number = tokens[at];
  if (!isNumber(number)) return null;
  const value = Number(number.word);
  const unit = tokens[at + 1]?.stem ?? "";
  if (!value || !(HOURS.has(unit) || MINUTES.has(unit) || GIGAS.has(unit))) return null;
  at += 2;
  let after = 0;
  let bound: "min" | "max" = least || (played && !most) ? "min" : "max";
  if (!most && !least) {
    const more = longest(tokens, at, MIN_AFTER);
    after = more || longest(tokens, at, MAX_AFTER);
    if (more) bound = "min";
  }
  const size = at + after - start;
  if (GIGAS.has(unit)) {
    const bytes = value * 1024 ** 3;
    const text = t.common.understood;
    return {
      size,
      meaning: {
        id: `size:${bound}`,
        kind: "size",
        label: bound === "max" ? text.sizeMax(value) : text.sizeMin(value),
        known: (g) => g.sizeOnDisk !== null,
        test: (g) => g.sizeOnDisk !== null && (bound === "max" ? g.sizeOnDisk <= bytes : g.sizeOnDisk >= bytes),
      },
    };
  }
  return { size, meaning: hoursMeaning(played ? "playtime" : "length", HOURS.has(unit) ? value * 60 : value, bound) };
}

function readScore(tokens: readonly Token[], start: number): Read | null {
  let at = start + longest(tokens, start, RATED);
  const named = at > start;
  if (named) at += longest(tokens, at, MIN_BEFORE);
  const number = tokens[at];
  if (!isNumber(number)) return null;
  const outOf = tokens[at + 1]?.word === "/" && tokens[at + 2]?.word === "10" ? 2 : 0;
  const value = Number(number.word);
  if ((!named && !outOf) || value < 1 || value > 10) return null;
  at += 1 + outOf;
  at += longest(tokens, at, MIN_AFTER);
  const rules: Partial<SmartRules> = { scoreMin: value * 10 };
  const label = t.common.smart.scoreMin(String(value));
  return { size: at - start, meaning: { id: "score", kind: "score", label, rules, test: (g) => (scoreOf(g) ?? -1) >= value * 10 } };
}

function yearsMeaning(from: number, to: number, label: string, weak: boolean): Meaning {
  const start = Date.UTC(from, 0, 1) / 1000;
  const end = Date.UTC(to + 1, 0, 1) / 1000;
  const date = (g: Game) => g.details?.releaseDate ?? null;
  return { id: "years", kind: "age", label, weak, known: (g) => date(g) !== null, test: (g) => date(g) !== null && date(g)! >= start && date(g)! < end };
}

function readYears(tokens: readonly Token[], start: number, now: number): Read | null {
  const text = t.common.understood;
  const thisYear = new Date(now * 1000).getUTCFullYear();
  const isYear = (n: number) => n >= FIRST_YEAR && n <= thisYear + 1;
  const decade = longest(tokens, start, DECADE);
  const before = decade ? 0 : longest(tokens, start, BEFORE);
  const after = decade || before ? 0 : longest(tokens, start, AFTER);
  const at = start + decade + before + after;
  const number = tokens[at];
  if (!isNumber(number)) return null;
  const n = Number(number.word);
  const plural = tokens[at + 1]?.word === "s" && tokens[at + 1].from === number.to;
  if (decade || plural) {
    const first = n < 100 ? (n < 40 ? 2000 : 1900) + n : n;
    if (first % 10 || !isYear(first)) return null;
    return { size: at + 1 + (plural ? 1 : 0) - start, meaning: yearsMeaning(first, first + 9, text.years(first, first + 9), false) };
  }
  if (!isYear(n)) return null;
  const size = at + 1 - start;
  if (before) return { size, meaning: yearsMeaning(FIRST_YEAR, n - 1, text.before(n), false) };
  if (after) return { size, meaning: yearsMeaning(n, thisYear + 5, text.since(n), false) };
  return { size, meaning: yearsMeaning(n, n, text.year(n), true) };
}

function readFuzzy(token: Token, lexicon: Lexicon): Read | null {
  if (token.stem.length < FUZZY_FROM) return null;
  for (const [key, meaning] of lexicon) {
    if (key.includes(" ") || key[0] !== token.stem[0] || key.length < FUZZY_FROM || Math.abs(key.length - token.stem.length) > 1) continue;
    if (prefixDistance(token.stem, key, key.length) <= Math.min(1, maxTypos(token.stem.length))) return { size: 1, meaning: { ...meaning, weak: true } };
  }
  return null;
}

function readMeaning(tokens: readonly Token[], at: number, mind: Mind): Read | null {
  const special = readAmount(tokens, at) ?? readScore(tokens, at) ?? readYears(tokens, at, mind.now);
  const size = longest(tokens, at, mind.lexicon);
  if (special && special.size >= size) return special;
  if (size) return { size, meaning: mind.lexicon.get(tokens.slice(at, at + size).map((x) => x.stem).join(" "))! };
  return null;
}

function readLike(query: string, tokens: readonly Token[], at: number, mind: Mind): { game: Game; size: number } | null {
  const lead = Math.max(longest(tokens, at, LIKE), longest(tokens, at, mind.like.before));
  if (!lead && !mind.like.after.size) return null;
  const start = at + lead;
  for (let n = Math.min(8, tokens.length - start); n > 0; n--) {
    const trail = lead ? 0 : longest(tokens, start + n, mind.like.after);
    if (!lead && !trail) continue;
    const wanted = prepareQuery(query.slice(tokens[start].from, tokens[start + n - 1].to));
    let best: Game | null = null;
    let least = TITLE_CLEAR;
    for (const g of mind.games) {
      if (g.isTool || !g.details) continue;
      const rank = searchRank(g, wanted);
      if (rank === null || rank > TITLE_CLEAR || rank > least) continue;
      if (rank < least || !best || (g.lastPlayed ?? 0) > (best.lastPlayed ?? 0)) best = g;
      least = rank;
    }
    if (best) return { game: best, size: lead + n + trail };
  }
  return null;
}

export function understand(query: string, mind: Mind): Intent | null {
  const tokens = tokenize(query);
  const parts: Part[] = [];
  const rest: Token[] = [];
  let like: Game | null = null;
  let taste = false;
  let group = 0;
  let joined = false;
  const push = (meaning: Meaning, from: number, to: number, not: boolean) => {
    if (!joined) group++;
    joined = false;
    parts.push({ ...meaning, label: not ? t.common.understood.not(meaning.label) : meaning.label, from: tokens[from].from, to: tokens[to - 1].to, not, group });
  };

  let at = 0;
  while (at < tokens.length) {
    const near: { game: Game; size: number } | null = like ? null : readLike(query, tokens, at, mind);
    if (near) {
      const source: Game = near.game;
      like = source;
      const close = closestTo(source, mind.games, mind.taste);
      push({ id: "like", kind: "like", label: t.common.understood.like(source.title), test: (g) => close.has(g.id) }, at, at + near.size, false);
      at += near.size;
      continue;
    }
    const advice = longest(tokens, at, TASTE);
    const read = readMeaning(tokens, at, mind);
    if (advice && advice >= (read?.size ?? 0)) {
      if (!taste) push({ id: "taste", kind: "taste", label: t.common.understood.taste, test: () => true }, at, at + advice, false);
      taste = true;
      at += advice;
      continue;
    }
    if (read) {
      push(read.meaning, at, at + read.size, false);
      at += read.size;
      continue;
    }
    const not = longest(tokens, at, NOT);
    if (not) {
      const skip = FILLER.has(tokens[at + not]?.stem ?? "") && !readMeaning(tokens, at + not, mind) ? 1 : 0;
      const denied = readMeaning(tokens, at + not + skip, mind);
      if (denied) {
        const size = not + skip + denied.size;
        push(denied.meaning, at, at + size, true);
        at += size;
        continue;
      }
    }
    if (OR.has(tokens[at].stem) && parts.length && !rest.length) {
      joined = at + 1 < tokens.length;
      at++;
      continue;
    }
    const fuzzy = FILLER.has(tokens[at].stem) ? null : readFuzzy(tokens[at], mind.lexicon);
    if (fuzzy) {
      push(fuzzy.meaning, at, at + 1, false);
      at++;
      continue;
    }
    rest.push(tokens[at]);
    at++;
  }
  if (!parts.length) return null;
  const words = rest.filter((x) => !FILLER.has(x.stem) && /[\p{L}\p{N}]/u.test(x.word));
  const text = words.map((x) => query.slice(x.from, x.to)).join(" ");
  if (text && !like && !taste && parts.every((p) => p.weak)) {
    const wanted = prepareQuery(text);
    if (!mind.games.some((g) => searchRank(g, wanted) === RANK_META)) return null;
  }
  return { parts, text, ignored: "", like, taste };
}

function passes(game: Game, intent: Intent, mind: Mind, skip: Part | null = null): boolean {
  if (game.isTool || (intent.like && game.id === intent.like.id)) return false;
  const groups = new Map<number, boolean>();
  for (const p of intent.parts) {
    if (p === skip) continue;
    const ok = p.not ? (p.known?.(game) ?? true) && !p.test(game, mind.now) : p.test(game, mind.now);
    groups.set(p.group, groups.get(p.group) || ok);
  }
  return [...groups.values()].every(Boolean);
}

export interface Relaxed {
  part: Part;
  count: number;
}

export interface Found {
  games: Game[];
  intent: Intent | null;
  relaxed: Relaxed[];
}

export function findGames(games: Game[], filter: Filter, sort: Sort, query: string, facets: Facets = NO_FACETS, think: () => Mind = () => mindOf(games), reversed = false): Found {
  const byText = selectGames(games, filter, sort, query, facets, reversed);
  const plain: Found = { games: byText, intent: null, relaxed: [] };
  if (!query.trim()) return plain;
  const mind = think();
  let intent = understand(query, mind);
  if (!intent) return plain;

  const pool = selectGames(games, filter, sort, "", facets, reversed);
  let named = pool;
  if (intent.text) {
    const wanted = prepareQuery(intent.text);
    const weak = !intent.like && !intent.taste && intent.parts.every((p) => p.weak);
    const kept = pool.filter((g) => {
      const rank = searchRank(g, wanted);
      return rank !== null && (!weak || rank === RANK_META);
    });
    if (kept.length) named = kept;
    else if (byText.length) return plain;
    else intent = { ...intent, ignored: intent.text.length >= WORD_LETTERS ? intent.text : "", text: "" };
  }
  const now = intent;
  const matched = named.filter((g) => passes(g, now, mind));
  const whole = prepareQuery(query);
  const sure = byText.filter((g) => (searchRank(g, whole) ?? RANK_META) <= TITLE_SURE);
  const sureIds = new Set(sure.map((g) => g.id));
  const extra = matched.filter((g) => !sureIds.has(g.id));
  if (!extra.length && byText.length) return plain;
  if (!extra.length) {
    const relaxed = now.parts.length > 1 ? now.parts.map((part) => ({ part, count: named.filter((g) => passes(g, now, mind, part)).length })).filter((r) => r.count > 0) : [];
    return { games: [], intent: now, relaxed: relaxed.sort((a, b) => b.count - a.count) };
  }
  const ordered = orderByTaste(extra, now, mind);
  const taken = new Set([...sureIds, ...ordered.map((g) => g.id)]);
  return { games: [...sure, ...ordered, ...byText.filter((g) => !taken.has(g.id))], intent: now, relaxed: [] };
}

function orderByTaste(games: Game[], intent: Intent, mind: Mind): Game[] {
  const near = intent.like ? closestTo(intent.like, games, mind.taste) : null;
  if (intent.taste) {
    const first = suggestGames(games, mind.taste, 24, mind.now).map((s) => s.game);
    const seen = new Set(first.map((g) => g.id));
    return [...first, ...sorted(games.filter((g) => !seen.has(g.id)), (g) => affinity(g, mind.taste))];
  }
  return sorted(games, near ? (g) => near.get(g.id) ?? 0 : (g) => (mind.taste.known ? affinity(g, mind.taste) : 0));
}

function sorted(games: Game[], value: (g: Game) => number): Game[] {
  const values = new Map(games.map((g) => [g, value(g)]));
  return [...games].sort((a, b) => values.get(b)! - values.get(a)!);
}

export function withoutPart(query: string, part: Part): string {
  return `${query.slice(0, part.from)} ${query.slice(part.to)}`
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:et|ou|and|or|mais|but)\s+|\s+(?:et|ou|and|or|mais|but)$/gi, "");
}

const SINGLE: readonly (keyof SmartRules)[] = ["played", "storyMin", "storyMax", "scoreMin"];
const LISTS = ["genres", "tags", "moods", "platforms", "statuses"] as const;

export function rulesOf(intent: Intent): SmartRules | null {
  if (intent.text || intent.ignored || intent.like || intent.taste) return null;
  const rules: SmartRules = { ...NO_RULES };
  const owner = new Map<string, number>();
  for (const p of intent.parts) {
    if (p.not || !p.rules) return null;
    if (intent.parts.some((q) => q !== p && q.group === p.group && q.kind !== p.kind)) return null;
    for (const key of SINGLE) {
      const value = p.rules[key];
      if (value === undefined) continue;
      if (rules[key] !== null) return null;
      Object.assign(rules, { [key]: value });
    }
    for (const key of LISTS) {
      const value = p.rules[key];
      if (!value) continue;
      if (owner.has(key) && owner.get(key) !== p.group) return null;
      owner.set(key, p.group);
      Object.assign(rules, { [key]: [...rules[key], ...value] });
    }
  }
  return rules;
}

export interface Offer {
  text: string;
  query: string;
  count: number;
}

function offers(mind: Mind): string[] {
  const text = t.common.searchPhrase;
  const genres = [...mind.lexicon.values()].filter((m) => m.kind === "genre").map((m) => genreLabel(m.rules!.genres![0]));
  const tags = [...mind.lexicon.values()].filter((m) => m.kind === "tag" || m.kind === "platform").map((m) => m.label);
  return [...new Set([...PHRASE_IDS.map((id) => text[id]), ...genres, ...tags])];
}

const adding = (query: string, phrase: string) => `${query.trim()} ${phrase.charAt(0).toLocaleLowerCase()}${phrase.slice(1)}`.trim();
const lowered = (phrase: string) => (/^\p{Lu}\p{Ll}/u.test(phrase) ? phrase.charAt(0).toLocaleLowerCase() + phrase.slice(1) : phrase);

export function completions(query: string, games: Game[], limit: number, mind: Mind = mindOf(games)): Offer[] {
  const last = tokenize(query).slice(-1)[0];
  if (!last || last.to !== query.length || last.word.length < 3) return [];
  const before = query.slice(0, last.from).trim();
  const known = longest([last], 0, mind.lexicon) > 0;
  if (known) return [];
  const found: Offer[] = [];
  for (const phrase of offers(mind)) {
    if (found.length === limit) break;
    if (!tokenize(phrase).some((x) => x.word.length > last.word.length && x.word.startsWith(last.word))) continue;
    const next = before ? adding(before, phrase) : lowered(phrase);
    const count = countOf(next, games, mind);
    if (count > 0) found.push({ text: phrase, query: next, count });
  }
  return found;
}

function countOf(query: string, games: readonly Game[], mind: Mind): number {
  const intent = understand(query, mind);
  if (!intent) return 0;
  const wanted = intent.text ? prepareQuery(intent.text) : null;
  return games.filter((g) => !g.hidden && passes(g, intent, mind) && (!wanted || searchRank(g, wanted) !== null)).length;
}

const REFINE: readonly PhraseId[] = ["never", "short", "friends", "dormant", "story", "controller", "chill", "intense", "long", "unfinished", "fresh"];
const REFINE_FROM = 6;

export function refinements(query: string, found: Found, limit: number, mind: Mind): Offer[] {
  const { intent, games } = found;
  if (!intent || games.length < REFINE_FROM) return [];
  const used = new Set(intent.parts.map((p) => p.kind));
  const list: Offer[] = [];
  for (const id of REFINE) {
    if (list.length === limit) break;
    const phrase = t.common.searchPhrase[id];
    const meaning = mind.lexicon.get(phraseKey(phrase));
    if (!meaning || used.has(meaning.kind)) continue;
    const count = games.filter((g) => meaning.test(g, mind.now)).length;
    if (count === 0 || count > games.length * 0.8) continue;
    used.add(meaning.kind);
    list.push({ text: phrase, query: adding(query, phrase), count });
  }
  return list;
}

export interface Ideas {
  suggestions: Suggestion[];
  phrases: string[];
}

export function searchIdeas(games: Game[], limit: number, mind: Mind = mindOf(games)): Ideas {
  const text = t.common.searchPhrase;
  const loved = mind.taste.loved.find((g) => g.details && closestTo(g, mind.games, mind.taste).size > 0);
  const genre = [...mind.lexicon.values()]
    .filter((m) => m.kind === "genre")
    .sort((a, b) => (mind.taste.weights.get(b.id) ?? 0) - (mind.taste.weights.get(a.id) ?? 0))[0];
  const join = (...parts: string[]) => parts.map((p, i) => (i ? lowered(p) : p)).join(", ");
  const tries = [
    ...(loved ? [t.common.understood.tryLike(loved.title)] : []),
    ...(genre ? [join(genre.label, text.never)] : []),
    join(text.short, text.never),
    join(text.chill, text.short),
    text.friends,
    text.dormant,
    text.almost,
    text.unfinished,
  ];
  const phrases = [...new Set(tries)].filter((p) => countOf(p, games, mind) > 0).slice(0, 5);
  return { suggestions: suggestGames(games, mind.taste, limit, mind.now), phrases };
}
