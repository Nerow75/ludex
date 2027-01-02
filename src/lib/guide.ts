import type { Achievement, AchievementMarks, AchievementTips, Hltb } from "./api";

export const GUIDE_MODES = ["all", "remaining", "plan", "todo"] as const;
export type GuideMode = (typeof GUIDE_MODES)[number];
export const GUIDE_MODE_KEY = "achsMode";
export const FICHE_TAB_KEY = "ficheTab";

function easiestFirst(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b - a;
}

export function remaining(list: readonly Achievement[]): Achievement[] {
  return list
    .map((a, i) => [a, i] as const)
    .filter(([a]) => !a.unlocked)
    .sort(([a, i], [b, j]) => easiestFirst(a.globalPercent, b.globalPercent) || i - j)
    .map(([a]) => a);
}

export function shown(list: readonly Achievement[], mode: GuideMode, todo: ReadonlySet<string>): Achievement[] {
  if (mode === "all") return [...list];
  const left = remaining(list);
  return mode === "todo" ? left.filter((a) => todo.has(a.apiName)) : left;
}

export interface Progress {
  unlocked: number;
  total: number;
  left: number;
  percent: number;
}

export function progressOf(list: readonly Achievement[]): Progress {
  const total = list.length;
  const unlocked = list.filter((a) => a.unlocked).length;
  const percent = total === 0 ? 0 : Math.floor((unlocked * 100) / total);
  return { unlocked, total, left: total - unlocked, percent };
}

export function todoCount(list: readonly Achievement[], todo: ReadonlySet<string>): number {
  return list.filter((a) => !a.unlocked && todo.has(a.apiName)).length;
}

export function completionHours(hltb: Hltb | null | undefined): number | null {
  const minutes = hltb?.full ?? null;
  if (minutes === null || minutes <= 0) return null;
  return Math.max(1, Math.round(minutes / 60));
}

export const GOAL_PREFIX = "ludex:";
export const GOAL_MAX = 120;
export const NOTE_MAX = 500;

export const isGoal = (a: Achievement): boolean => a.apiName.startsWith(GOAL_PREFIX);

/** Trophée d'un jeu absent de Steam, dont la liste est écrite dans Ludex (`src-tauri/src/achievement_lists/`). */
export const isConsole = (a: Achievement): boolean => a.apiName.startsWith("GTAVI_");

export function isSecret(a: Achievement): boolean {
  return a.hidden && !a.unlocked && a.name === "";
}

/** Sites qui ont servi à vérifier les astuces d'un jeu, chacun une fois, le plus utilisé en premier. */
export function tipSources(tips: AchievementTips | null): string[] {
  const uses = new Map<string, number>();
  for (const name of Object.values(tips?.tips ?? {}).flatMap((tip) => tip.sources)) uses.set(name, (uses.get(name) ?? 0) + 1);
  return [...uses].sort(([a, n], [b, m]) => m - n || a.localeCompare(b)).map(([name]) => name);
}

/** Marques du joueur, plus les succès ratables connus des astuces de Ludex : ils passent en tête du plan. */
export function withTips(marks: AchievementMarks, tips: AchievementTips | null): AchievementMarks {
  const next = { ...marks };
  for (const [api, tip] of Object.entries(tips?.tips ?? {})) {
    if (tip.missable) next[api] = { ...next[api], missable: true };
  }
  return next;
}
