import type { Game, Habit } from "./api";
import { cleanTitle, formatDayMonth, formatDuration, formatMonthYear, formatPlaytime, norm } from "./format";
import { neverPlayed } from "./home";
import { t } from "./i18n";
import { byTitle, storyMinutes } from "./library";
import { firstOf } from "./memo";
import { affinity, likeness, reasonFor, type SuggestionReason, type Taste } from "./taste";
import { versionsOf } from "./versions";

export const FREE_TIMES = ["15", "30", "45", "60", "120", "240"] as const;
export type FreeTime = (typeof FREE_TIMES)[number];
export const DEFAULT_FREE_TIME: FreeTime = "45";

export const timeLabel = (value: FreeTime): string => (value === "240" ? t.library.freeTime.evening : formatDuration(Number(value) * 60));

export type Habits = Readonly<Record<string, Habit>>;

export type FitKind = "finish" | "whole" | "usual" | "quick" | "go" | "start";
export interface Fit {
  kind: FitKind;
  minutes: number | null;
}

export interface TimedIdea {
  game: Game;
  fit: Fit;
  reason: SuggestionReason;
}

const DAY = 86_400;
const PACE_DAYS = 28;
const MIN_WINDOW_DAYS = 7;
const MIN_PACE_SECS = 1800;
const MAX_FINISH_DAYS = 365;
const EXACT_DATE_DAYS = 60;
const MIN_SESSIONS = 3;
const OVERRUN = 1.15;
const QUICK_MAX = 60;
const GO_FROM = 30;
const START_FROM = 120;
const POOL = 24;

const KIND_WORTH: Record<FitKind, number> = { finish: 0.7, whole: 0.5, usual: 0.6, quick: 0.5, go: 0.4, start: 0.45 };
const FILL_WORTH: Partial<Record<FitKind, number>> = { finish: 0.5, whole: 0.4, usual: 0.4 };
const QUICK_GENRES = new Set(["Occasionnel", "Sport", "Course"]);
const QUICK_TAGS = new Set(["arcade", "roguelike", "roguelite", "rogue-like", "rogue-lite", "puzzle", "casse-tete", "bullet hell", "shoot 'em up", "jeu de cartes", "card game", "action roguelike", "roguelike deckbuilder"]);

const NO_HABIT: Habit = { sessions: 0, typicalSecs: 0, recentSecs: 0, firstStart: 0 };

export function habitOf(game: Game, habits: Habits): Habit {
  const known = versionsOf(game).flatMap((v) => (habits[v.id] ? [habits[v.id]] : []));
  if (known.length < 2) return known[0] ?? NO_HABIT;
  const usual = known.reduce((best, h) => (h.sessions > best.sessions ? h : best));
  return {
    sessions: usual.sessions,
    typicalSecs: usual.typicalSecs,
    recentSecs: known.reduce((sum, h) => sum + h.recentSecs, 0),
    firstStart: Math.min(...known.map((h) => h.firstStart)),
  };
}

const storyLeftMinutes = (game: Game): number | null => {
  const story = storyMinutes(game);
  const played = game.playtimeMinutes;
  if (!story || played === null || played < 1 || played >= story) return null;
  return story - played;
};

const isQuick = (game: Game) =>
  game.details !== null && (game.details.genres.some((g) => QUICK_GENRES.has(g)) || game.details.tags.some((x) => QUICK_TAGS.has(norm(x))));

export function fitOf(game: Game, habit: Habit, minutes: number): Fit | null {
  const left = storyLeftMinutes(game);
  if (left !== null && left <= minutes) return { kind: "finish", minutes: left };
  const fresh = neverPlayed(game);
  const story = storyMinutes(game);
  if (fresh && story && story <= minutes) return { kind: "whole", minutes: story };
  if (habit.sessions >= MIN_SESSIONS) {
    const usual = habit.typicalSecs / 60;
    return usual <= minutes * OVERRUN ? { kind: "usual", minutes: usual } : null;
  }
  if (minutes <= QUICK_MAX && isQuick(game)) return { kind: "quick", minutes: null };
  if (minutes >= GO_FROM && left !== null && game.status === "playing") return { kind: "go", minutes: left };
  if (minutes >= START_FROM && fresh && story) return { kind: "start", minutes: story };
  return null;
}

const candidate = (g: Game, playing: ReadonlySet<string>) =>
  !g.hidden && !g.isTool && g.status !== "done" && g.status !== "dropped" && g.installState.kind === "ready" && !versionsOf(g).some((v) => playing.has(v.id));

export const timesWithIdeas = (games: readonly Game[], habits: Habits, playing: ReadonlySet<string> = new Set()): FreeTime[] =>
  FREE_TIMES.filter((value) => games.some((g) => candidate(g, playing) && fitOf(g, habitOf(g, habits), Number(value)) !== null));

export function nearestTime(available: readonly FreeTime[], wanted: FreeTime): FreeTime | null {
  return available.find((value) => Number(value) >= Number(wanted)) ?? available[available.length - 1] ?? null;
}

function worthOf(game: Game, fit: Fit, minutes: number, liking: number): number {
  const filled = (FILL_WORTH[fit.kind] ?? 0) * Math.min(1, (fit.minutes ?? 0) / minutes);
  const status = game.status === "playing" ? 0.3 : game.status === "todo" ? 0.15 : 0;
  return KIND_WORTH[fit.kind] + filled + status + (game.favorite ? 0.1 : 0) + 0.5 * liking;
}

export function timedIdeas(games: readonly Game[], habits: Habits, taste: Taste, minutes: number, playing: ReadonlySet<string> = new Set()): TimedIdea[] {
  const pool = games.filter((g) => candidate(g, playing)).flatMap((game) => {
    const fit = fitOf(game, habitOf(game, habits), minutes);
    return fit ? [{ game, fit, liking: taste.known ? affinity(game, taste) : 0 }] : [];
  });
  const top = Math.max(1e-9, ...pool.map((x) => x.liking));
  const rated = pool.map((x) => ({ ...x, worth: worthOf(x.game, x.fit, minutes, Math.max(-1, x.liking / top)) }));
  const left = firstOf(rated, POOL, (a, b) => b.worth - a.worth || byTitle(a.game, b.game));
  const picked: typeof left = [];
  while (left.length) {
    const near = left.map((x) => x.worth - 0.4 * picked.slice(-3).reduce((most, p) => Math.max(most, likeness(x.game, p.game, taste.rarity)), 0));
    picked.push(...left.splice(near.indexOf(Math.max(...near)), 1));
  }
  return picked.map(({ game, fit }) => ({ game, fit, reason: reasonFor(game, taste) }));
}

export function pageOf<T>(list: readonly T[], page: number, size: number): T[] {
  if (list.length <= size) return [...list];
  const start = (page * size) % list.length;
  return Array.from({ length: size }, (_, i) => list[(start + i) % list.length]);
}

export function fitText({ kind, minutes }: Fit): string {
  const text = t.library.freeTime.fit;
  if (minutes === null) return text.quick;
  if (kind === "go" || kind === "start") return text[kind](formatPlaytime(minutes));
  return kind === "quick" ? text.quick : text[kind](formatDuration(minutes * 60));
}

export function whyText(idea: TimedIdea, when: string): string | null {
  if (!neverPlayed(idea.game)) return when;
  const text = t.common.suggestion;
  if (idea.reason.kind === "like") return text.like(cleanTitle(idea.reason.game.title));
  return idea.reason.kind === "trait" ? text.trait(idea.reason.name) : text.new;
}

export interface Finish {
  at: number;
  weeklySecs: number;
  parts: number | null;
}

export function finishOf(game: Game, habit: Habit, now = Math.floor(Date.now() / 1000)): Finish | null {
  const left = storyLeftMinutes(game);
  if (left === null || game.status === "done" || game.status === "dropped" || habit.recentSecs < MIN_PACE_SECS) return null;
  const days = Math.min(PACE_DAYS, Math.max(MIN_WINDOW_DAYS, (now - habit.firstStart) / DAY));
  const daily = habit.recentSecs / days;
  const wait = (left * 60) / daily;
  if (wait > MAX_FINISH_DAYS) return null;
  const parts = habit.sessions >= MIN_SESSIONS && habit.typicalSecs > 0 ? Math.ceil((left * 60) / habit.typicalSecs) : null;
  return { at: Math.round(now + wait * DAY), weeklySecs: daily * 7, parts };
}

export function finishText(finish: Finish, now = Math.floor(Date.now() / 1000)): string {
  const text = t.library.freeTime.finish;
  if (finish.parts === 1) return text.next;
  return finish.at - now < EXACT_DATE_DAYS * DAY ? text.day(formatDayMonth(finish.at)) : text.month(formatMonthYear(finish.at));
}
