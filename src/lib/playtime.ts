import type { Game } from "./api";

export const MAX_SESSION_SECS = 24 * 3600;
export const MAX_TOTAL_HOURS = 100_000;

export interface TimeFields {
  hours: string;
  minutes: string;
}

export const onlyDigits = (text: string): string => text.replace(/\D/g, "");

export function timeFields(minutes: number): TimeFields {
  const whole = Math.max(0, Math.round(minutes));
  return { hours: String(Math.floor(whole / 60)), minutes: String(whole % 60) };
}

export function typedMinutes({ hours, minutes }: TimeFields): number | null {
  if (!hours && !minutes) return null;
  if (!/^\d*$/.test(hours) || !/^\d*$/.test(minutes)) return null;
  return Number(hours || 0) * 60 + Number(minutes || 0);
}

const STEP: Record<keyof TimeFields, number> = { hours: 60, minutes: 5 };

export const stepTime = (fields: TimeFields, field: keyof TimeFields, way: 1 | -1): TimeFields =>
  timeFields(Math.max(0, (typedMinutes(fields) ?? 0) + way * STEP[field]));

export function sessionSecs(fields: TimeFields, measured: number): number | null {
  const minutes = typedMinutes(fields);
  if (minutes === null || minutes < 1) return null;
  const secs = minutes * 60;
  return secs <= Math.max(MAX_SESSION_SECS, measured) ? secs : null;
}

export function totalMinutes(fields: TimeFields): number | null {
  const minutes = typedMinutes(fields);
  return minutes !== null && minutes <= MAX_TOTAL_HOURS * 60 ? minutes : null;
}

export const ludexCounts = (game: Pick<Game, "isTool" | "launcherTracksPlaytime" | "playtimeSource">): boolean =>
  !game.isTool && !game.launcherTracksPlaytime && game.playtimeSource !== "launcher";
