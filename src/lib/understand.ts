import type { Game, SmartRules } from "./api";
import { genreLabel } from "./format";
import { lang, t } from "./i18n";
import { NO_FACETS, selectGames, storyMinutes, type Facets, type Filter, type Sort } from "./library";
import { linkWords, makeLexicon, PHRASE_IDS, tokenize, wordsIn, type Lexicon, type Links, type Meaning, type PhraseId, type Token } from "./lexicon";
import { scoreOf } from "./review";
import { maxTypos, prefixDistance, prepareQuery, RANK_META, searchRank } from "./search";
import { NO_RULES } from "./smart";
import { affinity, closestTo, readTaste, suggestGames, type Suggestion, type Taste } from "./taste";

const FUZZY_FROM = 6;
const TITLE_SURE = 2;
const TITLE_CLEAR = 3;
const MAX_HOURS = 999;
const WORD_LETTERS = 3;
const TITLE_TOKENS = 24;
const FILLERS = 3;
const FIRST_YEAR = 1970;

export interface Part extends Meaning {
  from: number;
  to: number;
  not: boolean;
  group: number;
  glue?: string;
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
  links: Links;
  now: number;
}

function makeMind(games: readonly Game[], now = Math.floor(Date.now() / 1000)): Mind {
  const links = linkWords();
  return { games, taste: readTaste(games, now), lexicon: makeLexicon(games, links), links, now };
}

const minds = new WeakMap<readonly Game[], { mind: Mind; lang: string }>();
export function mindOf(games: readonly Game[]): Mind {
  const kept = minds.get(games);
  if (kept && kept.lang === lang()) return kept.mind;
  const mind = makeMind(games);
  minds.set(games, { mind, lang: lang() });
  return mind;
}

const isNumber = (x: Token | undefined): x is Token => !!x && /^\p{N}+$/u.test(x.word);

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

function pastFiller(tokens: readonly Token[], from: number, links: Links): number {
  let at = from;
  for (let i = 0; i < FILLERS && !links.max.size(tokens, at) && !links.min.size(tokens, at); i++) at += links.filler.size(tokens, at);
  return at;
}

function readAmount(tokens: readonly Token[], start: number, { links, lexicon }: Mind): Read | null {
  let at = start;
  let played = links.played.size(tokens, at);
  if (played) at = pastFiller(tokens, at + played, links);
  const most = links.max.size(tokens, at);
  const least = links.min.size(tokens, at);
  at += Math.max(most, least);
  const number = tokens[at];
  if (!isNumber(number)) return null;
  const value = Number(number.word);
  at++;
  const hours = links.hours.size(tokens, at);
  const minutes = links.minutes.size(tokens, at);
  const gigas = links.gigabytes.size(tokens, at);
  const unit = Math.max(hours, minutes, gigas);
  if (!value || !unit) return null;
  at += unit;
  let bound: "min" | "max" | null = most || least ? (most >= least ? "max" : "min") : null;
  if (!bound) {
    const more = links.minAfter.size(tokens, at);
    const less = links.maxAfter.size(tokens, at);
    if (more || less) bound = more >= less ? "min" : "max";
    at += Math.max(more, less);
  }
  if (gigas === unit) {
    const bytes = value * 1024 ** 3;
    const text = t.common.understood;
    const least = bound === "min";
    return {
      size: at - start,
      meaning: {
        id: `size:${least ? "min" : "max"}`,
        kind: "size",
        label: least ? text.sizeMin(value) : text.sizeMax(value),
        known: (g) => g.sizeOnDisk !== null,
        test: (g) => g.sizeOnDisk !== null && (least ? g.sizeOnDisk >= bytes : g.sizeOnDisk <= bytes),
      },
    };
  }
  if (!played) {
    played = links.played.size(tokens, at);
    if (lexicon.size(tokens, at) >= played) played = 0;
    at += played;
  }
  return { size: at - start, meaning: hoursMeaning(played ? "playtime" : "length", hours === unit ? value * 60 : value, bound ?? (played ? "min" : "max")) };
}

function readScore(tokens: readonly Token[], start: number, { links }: Mind): Read | null {
  const rated = links.rated.size(tokens, start);
  let at = rated ? pastFiller(tokens, start + rated, links) : start;
  let named = rated > 0;
  at += links.min.size(tokens, at);
  const number = tokens[at];
  if (!isNumber(number)) return null;
  const value = Number(number.word);
  at++;
  if (tokens[at]?.word === "/" && tokens[at + 1]?.word === "10") {
    named = true;
    at += 2;
  }
  const points = links.points.size(tokens, at);
  at += points;
  at += links.minAfter.size(tokens, at);
  if (!named && !points) {
    const after = links.rated.size(tokens, at);
    if (!after) return null;
    at += after;
  }
  if (value < 1 || value > 10) return null;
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

function readDecade(tokens: readonly Token[], start: number, { links }: Mind, isYear: (n: number) => boolean): Read | null {
  const lead = links.decade.size(tokens, start);
  const at = start + lead;
  const number = tokens[at];
  if (!isNumber(number)) return null;
  const plural = tokens[at + 1]?.word === "s" && tokens[at + 1].from === number.to ? 1 : 0;
  const trail = plural || links.decade.size(tokens, at + 1);
  const n = Number(number.word);
  const first = n < 100 ? (n < 40 ? 2000 : 1900) + n : n;
  if ((!lead && !trail) || first % 10 || !isYear(first)) return null;
  return { size: lead + 1 + trail, meaning: yearsMeaning(first, first + 9, t.common.understood.years(first, first + 9), false) };
}

function readYears(tokens: readonly Token[], start: number, mind: Mind): Read | null {
  const { links, now } = mind;
  const text = t.common.understood;
  const thisYear = new Date(now * 1000).getUTCFullYear();
  const isYear = (n: number) => n >= FIRST_YEAR && n <= thisYear + 1;
  const decade = readDecade(tokens, start, mind, isYear);
  if (decade) return decade;
  let at = start;
  let before = links.before.size(tokens, at);
  let after = links.after.size(tokens, at);
  at += Math.max(before, after);
  at += links.year.size(tokens, at);
  const number = tokens[at];
  if (!isNumber(number) || !isYear(Number(number.word))) return null;
  const n = Number(number.word);
  at++;
  at += links.year.size(tokens, at);
  if (!before && !after) {
    before = links.before.size(tokens, at);
    after = links.after.size(tokens, at);
    at += Math.max(before, after);
  }
  const size = at - start;
  if (before > after) return { size, meaning: yearsMeaning(FIRST_YEAR, n - 1, text.before(n), false) };
  if (after) return { size, meaning: yearsMeaning(n, thisYear + 5, text.since(n), false) };
  return { size, meaning: yearsMeaning(n, n, text.year(n), true) };
}

function readFuzzy(token: Token, lexicon: Lexicon): Read | null {
  if (token.stem.length < FUZZY_FROM) return null;
  for (const [key, meaning] of lexicon.exact) {
    if (key.includes(" ") || key[0] !== token.stem[0] || key.length < FUZZY_FROM || Math.abs(key.length - token.stem.length) > 1) continue;
    if (prefixDistance(token.stem, key, key.length) <= Math.min(1, maxTypos(token.stem.length))) return { size: 1, meaning: { ...meaning, weak: true } };
  }
  return null;
}

function readMeaning(tokens: readonly Token[], at: number, mind: Mind): Read | null {
  const special = readAmount(tokens, at, mind) ?? readScore(tokens, at, mind) ?? readYears(tokens, at, mind);
  const known = mind.lexicon.find(tokens, at);
  if (special && special.size >= (known?.size ?? 0)) return special;
  return known && { size: known.size, meaning: known.value };
}

function skipFiller(tokens: readonly Token[], from: number, mind: Mind): number {
  let at = from;
  for (let i = 0; i < FILLERS && !readMeaning(tokens, at, mind); i++) at += mind.links.filler.size(tokens, at);
  return at;
}

function deniedAfter(tokens: readonly Token[], from: number, mind: Mind): number {
  let at = from;
  for (let i = 0; i <= FILLERS; i++) {
    const not = mind.links.notAfter.size(tokens, at);
    if (not > mind.lexicon.size(tokens, at)) {
      const next = mind.links.not.size(tokens, at) === not ? skipFiller(tokens, at + not, mind) : tokens.length;
      return readMeaning(tokens, next, mind) ? 0 : at + not - from;
    }
    if (readMeaning(tokens, at, mind)) return 0;
    at += mind.links.filler.size(tokens, at);
  }
  return 0;
}

function readLike(query: string, tokens: readonly Token[], at: number, mind: Mind): { game: Game; size: number } | null {
  const lead = mind.links.like.size(tokens, at);
  const start = at + lead;
  for (let n = Math.min(TITLE_TOKENS, tokens.length - start); n > 0; n--) {
    const trail = lead ? 0 : mind.links.likeAfter.size(tokens, start + n);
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

interface Rest extends Token {
  filler: boolean;
}

function restText(query: string, rest: readonly Rest[]): string {
  const runs: Rest[][] = [];
  for (const x of rest) {
    const run = runs[runs.length - 1];
    if (run?.[run.length - 1].to === x.from) run.push(x);
    else runs.push([x]);
  }
  return runs
    .map((run) => run.filter((x) => !x.filler && /[\p{L}\p{N}]/u.test(x.word)))
    .filter((run) => run.length)
    .map((run) => query.slice(run[0].from, run[run.length - 1].to))
    .join(" ");
}

interface Mark {
  start: number;
  end: number;
  denied: "before" | "after" | "both" | null;
}

type Joint = "nor" | "and" | "comma" | null;

function jointBetween(query: string, tokens: readonly Token[], from: number, to: number, { links }: Mind): Joint {
  let joint: Joint = null;
  let known = true;
  for (let at = from; at < to; ) {
    const nor = links.nor.size(tokens, at);
    const and = Math.max(links.and.size(tokens, at), links.or.size(tokens, at));
    const but = links.but.size(tokens, at);
    const size = Math.max(nor, and, but, links.filler.size(tokens, at));
    if (!size || at + size > to) {
      joint = null;
      known = false;
      at++;
      continue;
    }
    if (nor === size) joint = "nor";
    else if (and === size) joint ??= "and";
    else if (but === size) return null;
    at += size;
  }
  if (joint || !known) return joint;
  return /[,;，、；]/.test(query.slice(tokens[from - 1].to, tokens[to].from)) ? "comma" : null;
}

const FAMILY: Partial<Record<Part["kind"], string>> = { genre: "what", tag: "what", platform: "what", status: "state", played: "state" };
const familyOf = (part: Part) => FAMILY[part.kind] ?? part.kind;

/** « sauf les FPS et l'horreur » : l'exclusion vaut pour toute l'énumération, pas pour son premier mot seulement. */
function spreadDenial(query: string, tokens: readonly Token[], parts: Part[], marks: readonly Mark[], opened: readonly number[], closed: readonly number[], mind: Mind): void {
  const joints = marks.map((m, i) => (i ? jointBetween(query, tokens, marks[i - 1].end, m.start, mind) : null));
  let group = Math.max(...parts.map((p) => p.group));
  const alike = (i: number) => familyOf(parts[i]) === familyOf(parts[i - 1]);
  const listed = (i: number) => parts[i].kind !== "like" && parts[i].kind !== "taste" && (joints[i] === "nor" || (joints[i] !== null && alike(i)));
  const deny = (i: number) => {
    parts[i].not = true;
    parts[i].label = t.common.understood.not(parts[i].label);
    parts[i].group = ++group;
  };
  const span = (i: number, from: number, to: number) => {
    parts[i].from = from;
    parts[i].to = to;
  };
  const ownStart = (i: number) => tokens[marks[i].start].from;
  const ownEnd = (i: number) => tokens[marks[i].end - 1].to;
  const endsList = (i: number): boolean => {
    for (let k = i; k < parts.length && listed(k) && !parts[k].not; k++) if (joints[k] !== "comma") return true;
    return false;
  };

  const carried = new Set<number>();
  for (let i = 0; i < parts.length; i++) {
    const open = opened.find((at) => at <= marks[i].start && (!i || at > marks[i - 1].end - 1));
    if (open !== undefined && !parts[i].not) {
      const joint = jointBetween(query, tokens, open, marks[i].start, mind);
      if (joint === "nor" || (joint === "and" && familyOf(parts[i]) === "what")) {
        deny(i);
        carried.add(i);
      }
      continue;
    }
    if (!i || !parts[i - 1].not || (marks[i - 1].denied !== "before" && !carried.has(i - 1))) continue;
    if (parts[i].not) {
      if (marks[i].denied === "after" && listed(i)) parts[i].group = ++group;
      continue;
    }
    if (!endsList(i)) continue;
    deny(i);
    carried.add(i);
    if (!carried.has(i - 1)) span(i - 1, ownStart(i - 1), ownStart(i));
    span(i, ownEnd(i - 1), ownEnd(i));
    if (joints[i] !== "comma" && joints[i - 1] === "comma" && carried.has(i - 1)) {
      span(i, ownEnd(i - 2), ownEnd(i));
      parts[i].glue = query.slice(ownEnd(i - 1), ownStart(i)) + query.slice(ownStart(i - 1), ownEnd(i - 1));
    }
  }

  const back = (last: number, started: boolean) => {
    for (let k = last; k > 0 && !parts[k - 1].not && listed(k) && joints[k] !== "comma"; k--) {
      if (k === last && !started) {
        parts[k].group = ++group;
        span(k, ownEnd(k - 1), ownEnd(k));
      }
      deny(k - 1);
      span(k - 1, ownStart(k - 1), ownStart(k));
    }
  };
  for (let i = parts.length - 1; i >= 0; i--) {
    if (marks[i].denied === "after") back(i, false);
    if (parts[i].not || familyOf(parts[i]) !== "what") continue;
    if (closed.some((at) => at >= marks[i].end && (i + 1 === parts.length || at < marks[i + 1].start) && beginsList(tokens, marks[i].end, at, mind))) {
      deny(i);
      back(i, true);
    }
  }
}

function beginsList(tokens: readonly Token[], from: number, to: number, { links }: Mind): boolean {
  for (let at = from; at < to; ) {
    const joint = Math.max(links.nor.size(tokens, at), links.and.size(tokens, at), links.or.size(tokens, at));
    const filler = links.filler.size(tokens, at);
    if (joint && joint >= filler) return at + joint < to;
    if (!filler) return false;
    at += filler;
  }
  return false;
}

export function understand(query: string, mind: Mind): Intent | null {
  const tokens = tokenize(query);
  const parts: Part[] = [];
  const marks: Mark[] = [];
  const opened: number[] = [];
  const closed: number[] = [];
  const rest: Rest[] = [];
  const { links } = mind;
  let like: Game | null = null;
  let taste = false;
  let group = 0;
  let joined = false;
  const push = (meaning: Meaning, from: number, to: number, denied: Mark["denied"] = null, start = from, end = to) => {
    const not = denied !== null;
    marks.push({ start, end, denied });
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
      push({ id: "like", kind: "like", label: t.common.understood.like(source.title), test: (g) => close.has(g.id) }, at, at + near.size);
      at += near.size;
      continue;
    }
    const advice = links.taste.size(tokens, at);
    const filler = Math.max(...[links.filler, links.and, links.but, links.nor].map((words) => words.size(tokens, at)));
    const found = readMeaning(tokens, at, mind);
    const read = found && filler > found.size ? null : found;
    if (advice && advice >= (read?.size ?? 0)) {
      if (!taste) push({ id: "taste", kind: "taste", label: t.common.understood.taste, test: () => true }, at, at + advice);
      taste = true;
      at += advice;
      continue;
    }
    if (read) {
      const denied = deniedAfter(tokens, at + read.size, mind);
      push(read.meaning, at, at + read.size + denied, denied ? "after" : null, at, at + read.size);
      at += read.size + denied;
      continue;
    }
    const not = links.not.size(tokens, at);
    if (not) {
      const start = skipFiller(tokens, at + not, mind);
      const denied = readMeaning(tokens, start, mind);
      if (denied) {
        const end = start + denied.size;
        const after = deniedAfter(tokens, end, mind);
        push(denied.meaning, at, end + after, after ? "both" : "before", start, end);
        at = end + after;
        continue;
      }
      opened.push(at + not);
    }
    const or = links.or.size(tokens, at);
    if (or && parts.length && rest.every((x) => x.filler)) {
      joined = at + or < tokens.length;
      at += or;
      continue;
    }
    const fuzzy = filler ? null : readFuzzy(tokens[at], mind.lexicon);
    if (fuzzy) {
      push(fuzzy.meaning, at, at + 1);
      at++;
      continue;
    }
    if (links.notAfter.size(tokens, at)) closed.push(at);
    for (const token of tokens.slice(at, at + Math.max(filler, 1))) rest.push({ ...token, filler: filler > 0 });
    at += Math.max(filler, 1);
  }
  if (!parts.length) return null;
  spreadDenial(query, tokens, parts, marks, opened, closed, mind);
  const text = restText(query, rest);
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
  const left = `${query.slice(0, part.from)}${part.glue ?? ""} ${query.slice(part.to)}`.replace(/\s+/g, " ").trim();
  const tokens = tokenize(left);
  const { and, or, but, nor } = linkWords();
  const joins = (at: number) => Math.max(...[and, or, but, nor].map((words) => words.size(tokens, at)));
  const first = joins(0);
  const last = tokens.findIndex((_, at) => at >= first && joins(at) === tokens.length - at);
  return left.slice(tokens[first]?.from ?? 0, last < 0 ? undefined : tokens[last].from).trim();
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
  const genres = [...mind.lexicon.values].filter((m) => m.kind === "genre").map((m) => genreLabel(m.rules!.genres![0]));
  const tags = [...mind.lexicon.values].filter((m) => m.kind === "tag" || m.kind === "platform").map((m) => m.label);
  return [...new Set([...PHRASE_IDS.map((id) => text[id]), ...genres, ...tags])];
}

const adding = (query: string, phrase: string) => `${query.trim()} ${phrase.charAt(0).toLocaleLowerCase()}${phrase.slice(1)}`.trim();
const lowered = (phrase: string) => (/^\p{Lu}\p{Ll}/u.test(phrase) ? phrase.charAt(0).toLocaleLowerCase() + phrase.slice(1) : phrase);

export function completions(query: string, games: Game[], limit: number, mind: Mind = mindOf(games)): Offer[] {
  const last = wordsIn(query).slice(-1)[0];
  if (!last || last.to !== query.length || last.word.length < 3) return [];
  const before = query.slice(0, last.from).trim();
  if (mind.lexicon.whole(query.slice(last.from))) return [];
  const found: Offer[] = [];
  for (const phrase of offers(mind)) {
    if (found.length === limit) break;
    if (!wordsIn(phrase).some((x) => x.word.length > last.word.length && x.word.startsWith(last.word))) continue;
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
    const meaning = mind.lexicon.whole(phrase);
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
  const genre = [...mind.lexicon.values]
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
