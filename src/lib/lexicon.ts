import { MOOD_LABEL, MOODS, PLATFORM_LABEL, STATUS_LABEL, STATUSES, type Game, type Mood, type Platform, type SmartRules, type Status } from "./api";
import { en } from "../locales/en";
import { fr } from "../locales/fr";
import { genreLabel } from "./format";
import { neverPlayed } from "./home";
import { lang, t, type Lang, type Messages } from "./i18n";
import { achievementPercent, libraryTags, storyMinutes } from "./library";
import { formatScore, scoreOf } from "./review";
import { matchesRules, NO_RULES } from "./smart";
import { onPlatform, versionPlatforms } from "./versions";

export type PartKind = "played" | "status" | "favorite" | "mood" | "solo" | "controller" | "length" | "score" | "success" | "age" | "size" | "platform" | "genre" | "tag" | "playtime" | "like" | "taste";

export interface Meaning {
  id: string;
  kind: PartKind;
  label: string;
  test: (game: Game, now: number) => boolean;
  rules?: Partial<SmartRules>;
  weak?: boolean;
  known?: (game: Game) => boolean;
}

export const PHRASE_IDS = [
  "never", "dormant", "recent", "done", "unfinished", "playing", "todo", "dropped", "favorite", "chill", "intense", "story", "friends", "solo", "controller", "short", "long", "rated", "platinum", "almost", "retro", "fresh", "light",
] as const;
export type PhraseId = (typeof PHRASE_IDS)[number];

export const SHORT_HOURS = 10;
export const BRIEF_HOURS = 5;
export const MEDIUM_HOURS = 20;
export const LONG_HOURS = 40;
export const EPIC_HOURS = 80;
const RETRO_YEAR = 2005;
const FRESH_YEARS = 2;
const LIGHT_BYTES = 5 * 1024 ** 3;
const GOOD_SCORE = 80;
const ALMOST_PERCENT = 70;
const DAY = 86_400;

const hasSheet = (g: Game) => g.details !== null;
const byRules = (rules: Partial<SmartRules>) => (g: Game, now: number) => matchesRules(g, { ...NO_RULES, ...rules }, now);
const yearOf = (g: Game) => (g.details?.releaseDate ? new Date(g.details.releaseDate * 1000).getUTCFullYear() : null);

type FormId = keyof Messages["search"]["phrase"];

const GENRES: Record<keyof Messages["search"]["genre"], string> = {
  action: "Action",
  adventure: "Aventure",
  strategy: "Stratégie",
  rpg: "RPG",
  simulation: "Simulation",
  sport: "Sport",
  racing: "Course",
  casual: "Occasionnel",
  mmo: "Massivement multijoueur",
};

const LAUNCHERS: Partial<Record<Platform, string[]>> = {
  epic: ["epic", "epic games"],
  ubisoft: ["uplay", "ubisoft connect"],
  ea: ["ea app", "origin"],
  xbox: ["xbox", "game pass", "gamepass"],
  battlenet: ["battlenet"],
  amazon: ["amazon", "prime gaming"],
  itch: ["itch"],
  gog: ["gog galaxy"],
};
const UNCLEAR: readonly Platform[] = ["other", "arc", "meta", "legacy", "minecraft"];

const elided = /^(?:d|l|j|s|n|m|t|qu)['’](?=.)/;
const LETTERS: Record<string, string> = { ı: "i", ł: "l", đ: "d", ß: "ss" };
export const wordOf = (raw: string): string =>
  raw
    .normalize("NFD")
    .replace(/(?![\u0e00-\u0e7f\u3099\u309a])\p{M}/gu, "")
    .toLowerCase()
    .replace(/[ıłđß]/g, (letter) => LETTERS[letter])
    .replace(elided, "")
    .replace(/['’`´]/g, "");

export interface Token {
  word: string;
  stem: string;
  from: number;
  to: number;
}

export function stemOf(word: string): string {
  const singular = (word.length > 3 ? word.replace(/[sx]$/, "") : word).replace(/ee$/, "e");
  return singular.length > 4 ? singular.replace(/e$/, "") : singular;
}

const UNSPACED = String.raw`(?=\p{L})[\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\p{sc=Hang}\p{sc=Thai}]`;
const SPACED = String.raw`(?:(?!${UNSPACED})[\p{L}\p{M}])+`;
const TOKEN = new RegExp(String.raw`\p{N}+|${UNSPACED}\p{M}*|${SPACED}(?:['’\u0060´]${SPACED})*|[<>+%/]`, "gu");
const WORD = /\p{N}+|[\p{L}\p{M}]+(?:['’`´][\p{L}\p{M}]+)*|[<>+%/]/gu;

const cut = (text: string, by: RegExp): Token[] =>
  [...text.matchAll(by)].map((m) => {
    const word = /^\p{N}/u.test(m[0]) ? m[0].normalize("NFKC") : wordOf(m[0]);
    return { word, stem: stemOf(word), from: m.index, to: m.index + m[0].length };
  });

export const tokenize = (text: string): Token[] => cut(text, TOKEN);
export const wordsIn = (text: string): Token[] => cut(text, WORD);

const keyOf = (tokens: readonly Token[]) => tokens.map((x) => x.stem).join(" ");
const listOf = (forms: string) => forms.split(",").map((form) => form.trim());

interface Open<T> {
  words: { word: string; open: boolean }[];
  value: T;
}

export class WordBook<T> {
  readonly exact = new Map<string, T>();
  readonly values = new Set<T>();
  private readonly open = new Map<string, Open<T>[]>();
  private longest = 0;

  add(forms: readonly string[], value: T, except?: ReadonlySet<string>): this {
    for (const form of forms) {
      const words = form.split(/\s+/).flatMap((piece) => {
        const tokens = tokenize(piece);
        return tokens.map(({ word, stem }, i) => (piece.endsWith("*") && i === tokens.length - 1 ? { word, open: true } : { word: stem, open: false }));
      });
      if (!words.length) continue;
      const key = words.map((x) => x.word).join(" ");
      if (except?.has(key)) continue;
      this.values.add(value);
      if (!words.some((x) => x.open)) {
        if (!this.exact.has(key)) this.exact.set(key, value);
        this.longest = Math.max(this.longest, words.length);
        continue;
      }
      const first = words[0].word[0];
      this.open.set(first, [...(this.open.get(first) ?? []), { words, value }]);
    }
    return this;
  }

  find(tokens: readonly Token[], at: number): { value: T; size: number } | null {
    let best: { value: T; size: number } | null = null;
    let key = "";
    for (let n = 1; n <= this.longest && at + n <= tokens.length; n++) {
      key += (n > 1 ? " " : "") + tokens[at + n - 1].stem;
      const value = this.exact.get(key);
      if (value !== undefined) best = { value, size: n };
    }
    for (const { words, value } of this.open.get(tokens[at]?.word[0] ?? "") ?? []) {
      if (words.length <= (best?.size ?? 0)) continue;
      if (words.every((x, i) => (x.open ? tokens[at + i]?.word.startsWith(x.word) : tokens[at + i]?.stem === x.word))) best = { value, size: words.length };
    }
    return best;
  }

  size(tokens: readonly Token[], at: number): number {
    return this.find(tokens, at)?.size ?? 0;
  }

  whole(text: string): T | null {
    const tokens = tokenize(text);
    const found = this.find(tokens, 0);
    return found && found.size === tokens.length ? found.value : null;
  }
}

const LINKS = [
  "not", "notAfter", "or", "and", "but", "nor", "filler", "max", "maxAfter", "min", "minAfter", "hours", "minutes", "gigabytes", "played", "rated", "points", "year", "before", "after", "decade", "like", "likeAfter", "taste",
] as const;
type Link = (typeof LINKS)[number];

export interface Links extends Record<Link, WordBook<true>> {
  own: ReadonlySet<string>;
}

const linksByLang = new Map<Lang, Links>();

export function linkWords(): Links {
  const known = linksByLang.get(lang());
  if (known) return known;
  const own = new Set(LINKS.flatMap((link) => listOf(t.search[link]).map((form) => keyOf(tokenize(form)))));
  const books = Object.fromEntries(
    LINKS.map((link) => {
      const book = new WordBook<true>().add(listOf(t.search[link]), true);
      for (const { search } of [fr, en]) if (search !== t.search) book.add(listOf(search[link]), true, own);
      return [link, book];
    }),
  ) as Record<Link, WordBook<true>>;
  for (const text of [t.common.understood.tryLike("0"), t.common.understood.like("0")]) {
    const [head, tail] = text.split("0");
    if (tokenize(head).length) books.like.add([head], true);
    else books.likeAfter.add([tail], true);
  }
  const links = { ...books, own };
  linksByLang.set(lang(), links);
  return links;
}

export type Lexicon = WordBook<Meaning>;

function phrases(): Record<FormId, Meaning> {
  const played = t.common.smart.played;
  const smart = t.common.smart;
  const text = t.common.understood;
  const rule = (id: string, kind: PartKind, label: string, rules: Partial<SmartRules>, more: Partial<Meaning> = {}): Meaning => ({ id, kind, label, rules, test: byRules(rules), ...more });
  const status = (s: Status) => rule(`status:${s}`, "status", STATUS_LABEL[s], { statuses: [s] });
  const mood = (m: Mood) => rule(`mood:${m}`, "mood", MOOD_LABEL[m], { moods: [m] }, { weak: true, known: hasSheet });
  const length = (rules: Partial<SmartRules>, label: string) => rule("length", "length", label, rules, { weak: true, known: (g) => storyMinutes(g) !== null });
  return {
    never: rule("played:never", "played", played.never, { played: "never" }),
    dormant: rule("played:dormant", "played", played.dormant, { played: "dormant" }),
    recent: rule("played:recent", "played", played.recent, { played: "recent" }),
    ever: rule("played:ever", "played", played.ever, { played: "ever" }),
    done: status("done"),
    playing: status("playing"),
    todo: status("todo"),
    dropped: status("dropped"),
    unfinished: { id: "unfinished", kind: "status", label: text.unfinished, test: (g) => g.status !== "done" && !neverPlayed(g) },
    favorite: { id: "favorite", kind: "favorite", label: text.favorite, test: (g) => g.favorite },
    chill: mood("chill"),
    intense: mood("intense"),
    story: mood("story"),
    friends: mood("friends"),
    solo: { id: "solo", kind: "solo", label: text.solo, weak: true, known: hasSheet, test: (g) => hasSheet(g) && !g.details!.moods.includes("friends") },
    controller: { id: "controller", kind: "controller", label: text.controller, known: hasSheet, test: (g) => !!g.details?.controller },
    short: length({ storyMax: SHORT_HOURS }, smart.storyMax(SHORT_HOURS)),
    brief: length({ storyMax: BRIEF_HOURS }, smart.storyMax(BRIEF_HOURS)),
    medium: length({ storyMax: MEDIUM_HOURS }, smart.storyMax(MEDIUM_HOURS)),
    long: length({ storyMin: LONG_HOURS }, smart.storyMin(LONG_HOURS)),
    epic: length({ storyMin: EPIC_HOURS }, smart.storyMin(EPIC_HOURS)),
    rated: rule("score", "score", smart.scoreMin(formatScore(GOOD_SCORE)), { scoreMin: GOOD_SCORE }),
    unrated: { id: "unrated", kind: "score", label: text.unrated, test: (g) => scoreOf(g) === null },
    platinum: { id: "platinum", kind: "success", label: text.platinum, test: (g) => achievementPercent(g) === 100 },
    almost: {
      id: "almost",
      kind: "success",
      label: text.almost,
      test: (g) => {
        const percent = achievementPercent(g);
        return percent !== null && percent >= ALMOST_PERCENT && percent < 100;
      },
    },
    retro: { id: "retro", kind: "age", label: text.retro, weak: true, test: (g) => g.emulation !== null || (yearOf(g) ?? RETRO_YEAR) < RETRO_YEAR },
    fresh: { id: "fresh", kind: "age", label: text.fresh, weak: true, test: (g, now) => (g.details?.releaseDate ?? 0) > now - FRESH_YEARS * 365 * DAY },
    light: { id: "light", kind: "size", label: text.light, weak: true, test: (g) => !!g.sizeOnDisk && g.sizeOnDisk <= LIGHT_BYTES },
  };
}

export function makeLexicon(games: readonly Game[], links: Links): Lexicon {
  const known: Lexicon = new WordBook();
  const others = [fr, en].filter((dict) => dict.search !== t.search);
  const later: (() => void)[] = [];
  const add = (forms: (words: Messages["search"]) => string, meaning: Meaning) => {
    known.add(listOf(forms(t.search)), meaning);
    later.push(() => others.forEach(({ search }) => known.add(listOf(forms(search)), meaning, links.own)));
  };

  const own = phrases();
  for (const [id, meaning] of Object.entries(own) as [FormId, Meaning][]) add((words) => words.phrase[id], meaning);
  for (const id of PHRASE_IDS) known.add([t.common.searchPhrase[id]], own[id]);
  for (const s of STATUSES) known.add([STATUS_LABEL[s]], own[s]);
  for (const m of MOODS) known.add([MOOD_LABEL[m]], own[m]);

  for (const [id, genre] of Object.entries(GENRES) as [keyof typeof GENRES, string][]) {
    const rules = { genres: [genre] };
    const meaning: Meaning = { id: `genre:${genre}`, kind: "genre", label: genreLabel(genre), rules, test: byRules(rules), known: hasSheet };
    add((words) => words.genre[id], meaning);
    known.add([meaning.label], meaning);
  }

  const visible = games.filter((g) => !g.hidden && !g.isTool);
  const tags = libraryTags(visible).map(({ name }) => ({ name, tokens: tokenize(name) }));
  const tagged = (names: string[], label: string): Meaning => {
    const rules = { tags: names };
    return { id: `tag:${label}`, kind: "tag", label, rules, test: byRules(rules), known: hasSheet };
  };
  for (const id of Object.keys(t.search.theme) as (keyof Messages["search"]["theme"])[]) {
    const wanted = new WordBook<true>();
    for (const { search } of [t, fr, en]) wanted.add(listOf(search.theme[id]), true);
    const names = tags.filter((x) => x.tokens.some((_, at) => wanted.size(x.tokens, at) > 0)).map((x) => x.name);
    if (names.length) add((words) => words.theme[id], tagged(names, names[0]));
  }
  for (const step of later) step();
  for (const { name } of tags) known.add([name], tagged([name], name));

  const launchers = new Set(visible.flatMap((g) => [...versionPlatforms(g)]));
  for (const p of launchers) {
    if (UNCLEAR.includes(p)) continue;
    const meaning: Meaning = { id: `platform:${p}`, kind: "platform", label: PLATFORM_LABEL[p], rules: { platforms: [p] }, test: (g) => onPlatform(g, p) };
    known.add([PLATFORM_LABEL[p], ...(LAUNCHERS[p] ?? [])], meaning);
    if (p === "emulation") for (const { search } of [t, fr, en]) known.add(listOf(search.emulator), meaning);
  }
  return known;
}
