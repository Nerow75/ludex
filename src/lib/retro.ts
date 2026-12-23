import type { Game, RareUnlock, RecapGame, Retro } from "./api";
import { formatDuration, formatPlaytime, genreLabel } from "./format";
import { formatNumber, lang, locale, t } from "./i18n";
import { parseDay, playerProfile } from "./story";
import { cardKey, versionsOf } from "./versions";

export const RETRO_PAGE_MS = 7000;
export const MOSAIC_COVERS = 30;
const TOP = 5;
const GENRES = 5;
const MIN_MONTHS = 3;
const MIN_CLOCK_SESSIONS = 5;
const SHORT_COVERAGE_DAYS = 60;
const KNOWN_GENRES = 0.5;
const DAY_LEVELS = [3600, 2 * 3600, 4 * 3600];

export type Amount = { unit: "time" | "duration" | "count"; n: number };
export type DayLevel = 0 | 1 | 2 | 3 | 4 | "before" | "future";
export type MonthState = "counted" | "before" | "empty" | "future";

export interface RetroItem {
  gameId: string;
  label: string;
  amount: Amount;
}
export interface MonthCell {
  label: string;
  state: MonthState;
  gameId: string | null;
  game: string;
  value: string;
  best: boolean;
}
export interface GenreShare {
  label: string;
  share: number;
}
export interface Fact {
  label: string;
  value: string;
}

export type RetroPage =
  | { kind: "cover"; year: string; title: string; covers: string[] }
  | { kind: "time"; eyebrow: string; amount: Amount; detail: string; months: string[]; days: DayLevel[][]; legend: string }
  | { kind: "game"; eyebrow: string; gameId: string; title: string; amount: Amount; detail: string }
  | { kind: "top"; title: string; items: RetroItem[] }
  | { kind: "months"; title: string; detail: string | null; cells: MonthCell[] }
  | { kind: "genres"; title: string; genres: GenreShare[]; detail: string; covers: string[] }
  | { kind: "clock"; eyebrow: string; value: string; hours: number[]; peak: number; labels: string[]; facts: Fact[] }
  | { kind: "longest"; eyebrow: string; gameId: string; title: string; amount: Amount; detail: string; from: number; hours: number }
  | { kind: "achievements"; eyebrow: string; amount: Amount; detail: string | null; months: string[]; bars: number[]; rarest: RareUnlock | null; perfect: string | null; covers: string[] }
  | { kind: "summary"; title: string; amount: Amount; amountLabel: string; profile: string; profileLine: string; items: RetroItem[]; facts: Fact[] };

export type RetroSheet = RetroPage & { note: string | null };

export interface RetroContext {
  title: (gameId: string) => string;
  known: (gameId: string) => boolean;
  genres: (gameId: string) => readonly string[];
}

const formats = new Map<string, Intl.DateTimeFormat>();
function write(date: Date, options: Intl.DateTimeFormatOptions): string {
  const key = `${locale()}|${JSON.stringify(options)}`;
  let f = formats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale(), options);
    formats.set(key, f);
  }
  return f.format(date);
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const ordinal = (s: string) => (lang() === "fr" ? s.replace(/(^|\s)1 /, "$11er ") : s);
const dayMonth = (d: Date) => ordinal(write(d, { day: "numeric", month: "long" }));
const longDay = (d: Date) => capitalize(ordinal(write(d, { weekday: "long", day: "numeric", month: "long" })));
const clock = (d: Date) => write(d, lang() === "en" ? { hour: "numeric", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" });
export const hourName = (h: number) => (lang() === "fr" ? `${h}\u00a0h` : write(new Date(2026, 0, 1, h), { hour: "numeric" }).replace(/^0(?=\d)/, ""));
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

export const yearOf = (r: Retro): string => r.recap.start.slice(0, 4);

export function amountText({ unit, n }: Amount, progress = 1): string {
  const value = progress >= 1 ? n : n * Math.max(0, progress);
  if (unit === "count") return formatNumber(Math.round(value));
  if (unit === "duration") return formatDuration(value);
  return formatPlaytime(n >= 36_000 ? Math.max(60, Math.round(value / 3600) * 60) : Math.max(1, value / 60));
}

export function retroSeason(now: Date): { back: number; year: string } | null {
  const month = now.getMonth();
  if (month === 11) return { back: 0, year: String(now.getFullYear()) };
  if (month === 0) return { back: 1, year: String(now.getFullYear() - 1) };
  return null;
}

export const hasRetro = (r: Retro): boolean => r.recap.totalSecs > 0 || r.recap.achievements > 0;

export interface Coverage {
  from: Date | null;
  partial: boolean;
  days: number;
}

export function coverageOf(r: Retro): Coverage {
  const start = parseDay(r.recap.start);
  if (!r.countedFrom) return { from: null, partial: true, days: 0 };
  const from = parseDay(r.countedFrom);
  const skipped = Math.round((from.getTime() - start.getTime()) / 86_400_000);
  const historyDay = r.recap.historySince === null ? null : new Date(r.recap.historySince * 1000);
  return { from, partial: skipped > 0 || (historyDay !== null && historyDay >= start), days: Math.max(0, r.recap.elapsedDays - skipped) };
}

export function dayLevel(secs: number): 0 | 1 | 2 | 3 | 4 {
  if (secs <= 0) return 0;
  return (1 + DAY_LEVELS.filter((limit) => secs >= limit).length) as 1 | 2 | 3 | 4;
}

export function yearDays(r: Retro): DayLevel[][] {
  const start = parseDay(r.recap.start);
  const from = coverageOf(r).from;
  const months: DayLevel[][] = Array.from({ length: 12 }, () => []);
  r.recap.days.forEach((secs, i) => {
    const day = new Date(start.getFullYear(), 0, 1 + i);
    const level = i >= r.recap.elapsedDays ? "future" : !from || day < from ? "before" : dayLevel(secs);
    months[day.getMonth()].push(level);
  });
  return months;
}

export function bestMonth(r: Retro): number | null {
  if (r.months.filter((m) => m.secs > 0).length < MIN_MONTHS) return null;
  return r.months.reduce((best, m, i) => (m.secs > r.months[best].secs ? i : best), 0);
}

export function mergeVersions(list: readonly RecapGame[], byId: ReadonlyMap<string, Game>): RecapGame[] {
  const merged = new Map<string, RecapGame>();
  for (const g of list) {
    const card = byId.get(g.gameId);
    const key = card ? cardKey(card) : g.gameId;
    const seen = merged.get(key);
    if (seen) merged.set(key, { ...seen, secs: seen.secs + g.secs, sessions: seen.sessions + g.sessions });
    else merged.set(key, { ...g });
  }
  return [...merged.values()].sort((a, b) => b.secs - a.secs || b.sessions - a.sessions);
}

export const gamesById = (games: readonly Game[]): Map<string, Game> =>
  new Map([...games.flatMap((card) => versionsOf(card).map((v) => [v.id, card] as const)), ...games.map((g) => [g.id, g] as const)]);

export function genreShares(list: readonly RecapGame[], genres: (gameId: string) => readonly string[]): GenreShare[] {
  const times = new Map<string, number>();
  let known = 0;
  for (const g of list) {
    const names = new Set(genres(g.gameId));
    if (names.size > 0) known += g.secs;
    for (const name of names) times.set(name, (times.get(name) ?? 0) + g.secs);
  }
  const total = sum(list.map((g) => g.secs));
  if (known === 0 || known < total * KNOWN_GENRES) return [];
  return [...times]
    .map(([name, secs]) => ({ label: genreLabel(name), share: secs / known }))
    .filter((g) => g.share >= 0.01)
    .sort((a, b) => b.share - a.share || a.label.localeCompare(b.label, locale()))
    .slice(0, GENRES);
}

export function retroPages(r: Retro, ctx: RetroContext): RetroSheet[] {
  if (!hasRetro(r)) return [];
  const x = t.activity.retro;
  const { recap } = r;
  const year = yearOf(r);
  const coverage = coverageOf(r);
  const running = recap.elapsedDays < recap.days.length;
  const sinceDay = coverage.partial && coverage.from ? dayMonth(coverage.from) : null;
  const since = sinceDay && x.since(sinceDay);
  const wholeYear = !coverage.partial;
  const total = recap.totalSecs;
  const top = recap.top.slice(0, TOP);
  const items = top.map((g): RetroItem => ({ gameId: g.gameId, label: ctx.title(g.gameId), amount: { unit: "time", n: g.secs } }));
  const genres = genreShares(recap.top, ctx.genres);
  const best = bestMonth(r);
  const monthName = (m: number, style: "long" | "short" = "long") => write(new Date(2026, m, 1), { month: style });
  const letters = Array.from({ length: 12 }, (_, m) => write(new Date(2026, m, 1), { month: "narrow" }));
  const streak = recap.bestStreak >= 2 ? t.activity.days(recap.bestStreak) : null;
  const pages: RetroSheet[] = [];
  const add = (page: RetroPage, note: string | null = since) => pages.push({ ...page, note });

  add(
    { kind: "cover", year, title: x.name(year), covers: recap.top.map((g) => g.gameId).filter(ctx.known).slice(0, MOSAIC_COVERS) },
    total === 0 ? x.noTime : since ?? (running ? x.until(dayMonth(new Date(Number(year), 0, recap.elapsedDays))) : null),
  );

  if (total > 0) {
    add(
      {
        kind: "time",
        eyebrow: sinceDay ? x.timeSince(sinceDay) : x.timeIn(year),
        amount: { unit: "time", n: total },
        detail: x.timeDetail(t.activity.playedDays(r.playedDays), t.activity.games(recap.games)),
        months: letters,
        days: yearDays(r),
        legend: sinceDay ? x.timeLegendPartial : x.timeLegend,
      },
      null,
    );
  }

  if (top.length > 0) {
    add({
      kind: "game",
      eyebrow: wholeYear ? x.gameOfYear : x.mostPlayed,
      gameId: top[0].gameId,
      title: items[0].label,
      amount: items[0].amount,
      detail: x.gameDetail(Math.round((top[0].secs / total) * 100), t.activity.sessions(top[0].sessions)),
    });
  }
  if (top.length >= 3) add({ kind: "top", title: x.top(top.length), items });

  if (r.months.filter((m) => m.secs > 0).length >= MIN_MONTHS) {
    const now = new Date(Number(year), 0, recap.elapsedDays);
    add({
      kind: "months",
      title: x.months,
      detail: best === null ? null : x.bestMonth(monthName(best), formatPlaytime(r.months[best].secs / 60)),
      cells: r.months.map((m, i): MonthCell => {
        const state: MonthState = m.top ? "counted" : running && i > now.getMonth() ? "future" : !coverage.from || i < coverage.from.getMonth() ? "before" : "empty";
        return {
          label: capitalize(monthName(i)),
          state,
          gameId: m.top?.gameId ?? null,
          game: m.top ? ctx.title(m.top.gameId) : "",
          value: state === "counted" ? formatPlaytime(m.secs / 60) : x.monthState[state],
          best: i === best,
        };
      }),
    });
  }

  if (genres.length >= 2) {
    const first = genres[0].label;
    add({
      kind: "genres",
      title: wholeYear ? x.genres : x.genresPartial,
      genres,
      detail: x.genresNote,
      covers: recap.top.filter((g) => ctx.known(g.gameId) && ctx.genres(g.gameId).some((name) => genreLabel(name) === first)).slice(0, 4).map((g) => g.gameId),
    });
  }

  if (recap.sessions >= MIN_CLOCK_SESSIONS && sum(r.hourSecs) > 0) {
    const peak = r.hourSecs.indexOf(Math.max(...r.hourSecs));
    const facts: Fact[] = [];
    if (recap.favoriteWeekday !== null) facts.push({ label: x.favoriteDay, value: capitalize(t.activity.weekdays[recap.favoriteWeekday]) });
    if (streak) facts.push({ label: x.streak, value: streak });
    add({ kind: "clock", eyebrow: x.peakHour, value: hourName(peak), hours: r.hourSecs.map((s) => s / r.hourSecs[peak]), peak, labels: [0, 6, 12, 18].map(hourName), facts });
  }

  if (recap.longest && recap.sessions >= 2) {
    const start = new Date(recap.longest.start * 1000);
    const end = new Date((recap.longest.start + recap.longest.secs) * 1000);
    add({
      kind: "longest",
      eyebrow: x.longest,
      gameId: recap.longest.gameId,
      title: ctx.title(recap.longest.gameId),
      amount: { unit: "duration", n: recap.longest.secs },
      detail: x.fromTo(longDay(start), clock(start), clock(end)),
      from: start.getHours() + start.getMinutes() / 60,
      hours: recap.longest.secs / 3600,
    });
  }

  if (recap.achievements > 0) {
    const most = Math.max(...r.months.map((m) => m.achievements));
    add(
      {
        kind: "achievements",
        eyebrow: x.achievements(year),
        amount: { unit: "count", n: recap.achievements },
        detail: coverage.partial ? x.achievementsNote : null,
        months: letters,
        bars: r.months.map((m) => (most > 0 ? m.achievements / most : 0)),
        rarest: r.rarest && ctx.known(r.rarest.gameId) ? r.rarest : null,
        perfect: r.perfect.length > 0 ? x.perfect(r.perfect.length) : null,
        covers: r.perfect.map((p) => p.gameId).filter(ctx.known).slice(0, 6),
      },
      null,
    );
  }

  if (total === 0) return pages;

  const known = coverage.partial ? { ...recap, newGames: [] } : recap;
  const profile = playerProfile(known, ctx.title, coverage.days < SHORT_COVERAGE_DAYS ? "month" : "year");
  const facts: (Fact | null)[] = [
    genres.length > 0 ? { label: x.facts.genre, value: genres[0].label } : null,
    best === null ? null : { label: x.facts.month, value: capitalize(monthName(best)) },
    recap.longest ? { label: x.facts.longest, value: formatDuration(recap.longest.secs) } : null,
    recap.achievements > 0 ? { label: x.facts.achievements, value: formatNumber(recap.achievements) } : null,
    r.playedDays > 0 ? { label: x.facts.days, value: formatNumber(r.playedDays) } : null,
    streak ? { label: x.facts.streak, value: streak } : null,
  ];
  add({
    kind: "summary",
    title: x.name(year),
    amount: { unit: "time", n: total },
    amountLabel: t.activity.games(recap.games),
    profile: profile.title,
    profileLine: profile.line,
    items,
    facts: facts.filter((f): f is Fact => f !== null),
  });
  return pages;
}

export function spokenPage(p: RetroSheet): string {
  const parts: (string | null)[] = [];
  const facts = (list: readonly Fact[]) => list.map((f) => `${f.label} ${f.value}`);
  const list = (items: readonly RetroItem[]) => items.map((i) => `${i.label} ${amountText(i.amount)}`);
  switch (p.kind) {
    case "cover": parts.push(p.title); break;
    case "time": parts.push(p.eyebrow, amountText(p.amount), p.detail); break;
    case "game":
    case "longest": parts.push(p.eyebrow, p.title, amountText(p.amount), p.detail); break;
    case "top": parts.push(p.title, ...list(p.items)); break;
    case "months": parts.push(p.title, p.detail, ...p.cells.filter((c) => c.state === "counted").map((c) => `${c.label} ${c.game} ${c.value}`)); break;
    case "genres": parts.push(p.title, ...p.genres.map((g) => `${g.label} ${t.activity.retro.percent(Math.round(g.share * 100))}`)); break;
    case "clock": parts.push(p.eyebrow, p.value, ...facts(p.facts)); break;
    case "achievements": parts.push(p.eyebrow, amountText(p.amount), p.rarest && `${t.activity.retro.rarest} ${p.rarest.name}`, p.perfect); break;
    case "summary": parts.push(p.title, amountText(p.amount), p.profile, ...list(p.items), ...facts(p.facts)); break;
  }
  return [...parts, p.note].filter(Boolean).join(", ");
}
