import type { Achievement, Game, JournalDay, ResumeEntry, SessionEvent } from "./api";

export const ASK_AFTER_SECS = 600;
export const LAST_UNLOCKS = 3;

const FINISHED: ReadonlySet<Game["status"]> = new Set(["done", "dropped"]);

const followed = (game: Game) => !game.isTool && !game.hidden && !FINISHED.has(game.status);

export const latestEntry = (game: Game): ResumeEntry | null => game.resume?.entries[0] ?? null;

export const showsResume = (game: Game): boolean => latestEntry(game) !== null || (followed(game) && game.lastPlayed !== null);

export function asksResume(game: Game | undefined, event: SessionEvent): boolean {
  return !!game && event.phase === "ended" && (event.finishedSecs ?? 0) >= ASK_AFTER_SECS && followed(game) && !game.resume?.quiet;
}

export function lastUnlocks(days: readonly JournalDay[], id: string, count = LAST_UNLOCKS): Achievement[] {
  return days
    .flatMap((day) => day.games.filter((g) => g.gameId === id).flatMap((g) => g.achievements))
    .filter((a) => a.unlocked && a.name !== "")
    .sort((a, b) => (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0))
    .slice(0, count);
}
