import type { Achievement, Game, Habit, JournalDay, JournalPage, PastSession, Recap, RecapGame, RecapPeriod, Retro, ShowcaseUnlock, StatsInfo } from "../../../src/lib/api";
import { DAY, gameId, NOW } from "./library";

const HOUR = 3600;
const SHORT = ["1145360", "252950", "504230", "367520", "2357570", "1426210"].map(gameId);

function random(seed: number) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

export const dayKey = (seconds: number) => {
  const date = new Date(seconds * 1000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const midnight = (seconds: number) => new Date(seconds * 1000).setHours(0, 0, 0, 0) / 1000;

export function sessionsOf(games: Game[]): PastSession[] {
  const played = games.filter((game) => game.lastPlayed && game.playtimeMinutes);
  const next = random(20260412);
  const sessions = played.map((game) => ({ gameId: game.id, start: game.lastPlayed!, secs: SHORT.includes(game.id) ? 2520 : 5400, launcher: false }));
  for (let ago = 1; ago < 365; ago++) {
    const day = midnight(NOW - ago * DAY);
    const weekend = [0, 6].includes(new Date(day * 1000).getDay());
    if (ago > 4 && next() > (weekend ? 0.86 : 0.55)) continue;
    const around = played.filter((game) => game.lastPlayed! >= day - 40 * DAY && midnight(game.lastPlayed!) > day);
    const pool = around.length ? around : played.slice(0, 6);
    const evening = 18.5 + next() * 3;
    const secs = Math.round((0.6 + next() * (weekend ? 3 : 1.7)) * HOUR);
    const { id } = pool[Math.floor(next() * pool.length)];
    sessions.push({ gameId: id, start: Math.round(day + (weekend && next() > 0.5 ? 14 : evening) * HOUR), secs: SHORT.includes(id) ? Math.min(secs, 1500 + (secs % 1300)) : secs, launcher: false });
  }
  return sessions.sort((a, b) => b.start - a.start);
}

function tally(sessions: PastSession[]): RecapGame[] {
  const totals = new Map<string, RecapGame>();
  for (const { gameId, secs } of sessions) {
    const line = totals.get(gameId) ?? { gameId, secs: 0, sessions: 0 };
    totals.set(gameId, { gameId, secs: line.secs + secs, sessions: line.sessions + 1 });
  }
  return [...totals.values()].sort((a, b) => b.secs - a.secs);
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const favorite = (values: number[]) => (sum(values) ? values.indexOf(Math.max(...values)) : null);

function streaks(sessions: PastSession[], from: number, to: number) {
  const days = new Set(sessions.map((session) => dayKey(session.start)));
  let best = 0;
  let bestEnd: string | null = null;
  let run = 0;
  for (let day = midnight(from) + 12 * HOUR; day <= to; day += DAY) {
    const key = dayKey(day);
    run = days.has(key) ? run + 1 : key === dayKey(NOW) ? run : 0;
    if (run > best) [best, bestEnd] = [run, key];
  }
  return { best, bestEnd, current: run };
}

function bounds(period: RecapPeriod, back: number): [Date, Date] {
  const now = new Date(NOW * 1000);
  const [year, month, day] = [now.getFullYear(), now.getMonth(), now.getDate()];
  if (period === "week") {
    const monday = day - ((now.getDay() + 6) % 7) - 7 * back;
    return [new Date(year, month, monday), new Date(year, month, monday + 7)];
  }
  if (period === "month") return [new Date(year, month - back, 1), new Date(year, month - back + 1, 1)];
  return [new Date(year - back, 0, 1), new Date(year - back + 1, 0, 1)];
}

const between = (sessions: PastSession[], from: number, to: number) => sessions.filter((session) => session.start >= from && session.start < to);

export function recapOf(sessions: PastSession[], unlocks: ShowcaseUnlock[], period: RecapPeriod, back: number): Recap {
  const [start, end] = bounds(period, back).map((date) => date.getTime() / 1000);
  const [before] = bounds(period, back + 1).map((date) => date.getTime() / 1000);
  const mine = between(sessions, start, end);
  const elapsed = Math.min(NOW, end) - start;
  const count = Math.round((end - start) / DAY);
  const days = Array.from({ length: count }, () => 0);
  const weekdaySecs = Array.from({ length: 7 }, () => 0);
  const momentSecs = Array.from({ length: 4 }, () => 0);
  for (const session of mine) {
    const date = new Date(session.start * 1000);
    days[Math.min(count - 1, Math.floor((session.start - start) / DAY))] += session.secs;
    weekdaySecs[(date.getDay() + 6) % 7] += session.secs;
    momentSecs[Math.floor(date.getHours() / 6)] += session.secs;
  }
  const top = tally(mine);
  const longest = [...mine].sort((a, b) => b.secs - a.secs)[0];
  const won = unlocks.filter((unlock) => unlock.unlockedAt! >= start && unlock.unlockedAt! < end);
  const wonBy = new Map<string, number>();
  for (const unlock of won) wonBy.set(unlock.gameId, (wonBy.get(unlock.gameId) ?? 0) + 1);
  const streak = streaks(mine, start, Math.min(NOW, end - 1));
  return {
    period,
    back,
    start: dayKey(start),
    end: dayKey(end - DAY / 2),
    elapsedDays: Math.min(count, Math.floor(elapsed / DAY) + 1),
    totalSecs: sum(mine.map((session) => session.secs)),
    previousSecs: sum(between(sessions, before, start).map((session) => session.secs)),
    previousToDateSecs: sum(between(sessions, before, before + elapsed).map((session) => session.secs)),
    sessions: mine.length,
    games: top.length,
    top,
    longest: longest ? { gameId: longest.gameId, start: longest.start, secs: longest.secs } : null,
    bestStreak: streak.best,
    currentStreak: streaks(sessions, NOW - 40 * DAY, NOW).current,
    weekdaySecs,
    favoriteWeekday: favorite(weekdaySecs),
    momentSecs,
    favoriteMoment: favorite(momentSecs),
    days,
    newGames: [],
    achievements: won.length,
    achievementGames: [...wonBy].map(([gameId, amount]) => ({ gameId, count: amount })).sort((a, b) => b.count - a.count),
    historySessions: sessions.length,
    historySince: sessions[sessions.length - 1]?.start ?? null,
  };
}

export function habitsOf(sessions: PastSession[]): Record<string, Habit> {
  const games = new Map<string, PastSession[]>();
  for (const session of sessions) games.set(session.gameId, [...(games.get(session.gameId) ?? []), session]);
  return Object.fromEntries([...games].map(([id, mine]) => {
    const lengths = mine.filter((session) => session.secs >= 300).slice(0, 12).map((session) => session.secs).sort((a, b) => a - b);
    return [id, {
      sessions: lengths.length,
      typicalSecs: lengths[Math.floor(lengths.length / 2)] ?? 0,
      recentSecs: sum(mine.filter((session) => session.start >= NOW - 28 * DAY).map((session) => session.secs)),
      firstStart: mine[mine.length - 1].start,
    }];
  }));
}

export function statsOf(sessions: PastSession[], unlocks: ShowcaseUnlock[]): StatsInfo {
  const now = new Date(NOW * 1000);
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = dayKey(new Date(now.getFullYear(), now.getMonth() - 11 + i, 15).getTime() / 1000).slice(0, 7);
    const mine = sessions.filter((session) => dayKey(session.start).startsWith(month));
    return {
      month,
      secs: sum(mine.map((session) => session.secs)),
      sessions: mine.length,
      days: new Set(mine.map((session) => dayKey(session.start))).size,
      achievements: unlocks.filter((unlock) => dayKey(unlock.unlockedAt!).startsWith(month)).length,
    };
  });
  const streak = streaks(sessions, NOW - 365 * DAY, NOW);
  return {
    months,
    bestStreak: streak.best,
    bestStreakEnd: streak.bestEnd,
    currentStreak: streak.current,
    playedDays: new Set(sessions.map((session) => dayKey(session.start))).size,
    historySessions: sessions.length,
    historySince: sessions[sessions.length - 1]?.start ?? null,
  };
}

export function retroOf(sessions: PastSession[], unlocks: ShowcaseUnlock[], perfect: Retro["perfect"], back: number): Retro {
  const recap = recapOf(sessions, unlocks, "year", back);
  const year = recap.start.slice(0, 4);
  const mine = sessions.filter((session) => dayKey(session.start).startsWith(year));
  const hourSecs = Array.from({ length: 24 }, () => 0);
  for (const session of mine) hourSecs[new Date(session.start * 1000).getHours()] += session.secs;
  const won = unlocks.filter((unlock) => dayKey(unlock.unlockedAt!).startsWith(year));
  const rarest = [...won].sort((a, b) => a.percent! - b.percent!)[0];
  return {
    recap,
    countedFrom: recap.start,
    months: Array.from({ length: 12 }, (_, i) => {
      const month = `${year}-${String(i + 1).padStart(2, "0")}`;
      const inside = mine.filter((session) => dayKey(session.start).startsWith(month));
      return {
        secs: sum(inside.map((session) => session.secs)),
        days: new Set(inside.map((session) => dayKey(session.start))).size,
        achievements: won.filter((unlock) => dayKey(unlock.unlockedAt!).startsWith(month)).length,
        top: tally(inside)[0] ?? null,
      };
    }),
    hourSecs,
    playedDays: recap.days.filter(Boolean).length,
    perfect,
    rarest: rarest ? { store: rarest.store, gameId: rarest.gameId, name: rarest.name, description: null, icon: rarest.icon, percent: rarest.percent!, unlockedAt: rarest.unlockedAt! } : null,
    gone: [],
    leftOut: false,
  };
}

const PAGE = 14;

export function journalOf(sessions: PastSession[], games: Game[], won: (game: Game, day: string) => Achievement[], before: string | null, only: string | null): JournalPage {
  const mine = sessions.filter((session) => (!only || session.gameId === only) && (!before || dayKey(session.start) < before));
  const keys = [...new Set(mine.map((session) => dayKey(session.start)))];
  const days: JournalDay[] = keys.slice(0, PAGE).map((date) => {
    const inside = mine.filter((session) => dayKey(session.start) === date);
    return {
      date,
      secs: sum(inside.map((session) => session.secs)),
      games: tally(inside).map(({ gameId, secs }) => {
        const game = games.find((other) => other.id === gameId)!;
        const achievements = won(game, date);
        return {
          gameId,
          title: game.title,
          secs,
          sessions: inside.filter((session) => session.gameId === gameId).map((session) => ({ start: session.start, secs: session.secs, continued: false })),
          unlocked: achievements.length,
          achievements,
          shots: [],
        };
      }),
    };
  });
  return { days, next: keys.length > PAGE ? keys[PAGE - 1] : null };
}
