// Résumé du premier scan pour l'écran de premier lancement : fonctions pures.
import { PLATFORM_LABEL, type Game, type Platform, type ScanResult } from "./api";
import { locale, t } from "./i18n";

export interface SourceCount {
  platform: Platform;
  label: string;
  count: number;
}

export interface WelcomeSummary {
  /** Jeux visibles (outils masqués exclus). */
  total: number;
  /** « trouvés dans Steam, tes dossiers de jeux et 5 autres ». Vide sans jeu. */
  where: string;
  /** Sources qui ont des jeux visibles, la plus fournie d'abord. */
  found: SourceCount[];
  /** Launchers installés sans jeu. */
  empty: string[];
  /** Launchers présents mais illisibles. */
  failed: string[];
  /** Applis (Wallpaper Engine…) masquées d'office. */
  tools: number;
}

/** « Autres » dans une liste et dans une phrase : les jeux trouvés dans les dossiers de jeux (lus à l'appel, dans la langue actuelle). */
const sourceLabel = (p: Platform) => (p === "other" ? t.settings.welcome.otherSource : PLATFORM_LABEL[p]);
const inSentence = (p: Platform) => (p === "other" ? t.settings.welcome.otherInSentence : PLATFORM_LABEL[p]);

const byLabel = (a: string, b: string) => a.localeCompare(b, locale());

/** « A », « A et B », « A, B et C », au-delà « A, B et 4 autres ». */
export function sourceList(names: string[]): string {
  const w = t.settings.welcome;
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return w.listTwo(names[0], names[1]);
  if (names.length === 3) return w.listThree(names[0], names[1], names[2]);
  return w.listMore(names[0], names[1], names.length - 2);
}

export function summarize({ games, sources }: Pick<ScanResult, "games" | "sources">): WelcomeSummary {
  const visible = games.filter((g: Game) => !g.hidden);
  const counts = new Map<Platform, number>();
  visible.forEach((g) => counts.set(g.platform, (counts.get(g.platform) ?? 0) + 1));
  const found = [...counts]
    .map(([platform, count]) => ({ platform, label: sourceLabel(platform), count }))
    .sort((a, b) => b.count - a.count || byLabel(a.label, b.label));
  const launchers = sources.filter((s) => s.platform !== "other");
  const names = (list: typeof sources) => list.map((s) => PLATFORM_LABEL[s.platform]).sort(byLabel);
  return {
    total: visible.length,
    where: found.length ? t.settings.welcome.where(visible.length, sourceList(found.map((s) => inSentence(s.platform)))) : "",
    found,
    // Un launcher dont tous les jeux sont masqués (outils) n'est pas « sans jeu ».
    empty: names(launchers.filter((s) => s.installed && !s.error && s.count === 0)),
    failed: names(launchers.filter((s) => s.error)),
    tools: games.filter((g) => g.isTool && g.hidden).length,
  };
}

export const STEPS = ["profile", "theme", "games"] as const;
export type WelcomeStep = (typeof STEPS)[number];

export function stepAfter(step: WelcomeStep, delta: 1 | -1): WelcomeStep | null {
  return STEPS[STEPS.indexOf(step) + delta] ?? null;
}

export const WALL_COLUMNS = 5;
export const WALL_ROWS = 4;
const WALL_SLOTS = WALL_COLUMNS * WALL_ROWS;
const WALL_STRIDE = 7;

export function wallGames<T extends Pick<Game, "coverUrl" | "hidden" | "isTool" | "lastPlayed">>(games: readonly T[]): T[] {
  return games
    .filter((g) => !g.hidden && !g.isTool)
    .sort((a, b) => Number(!!b.coverUrl) - Number(!!a.coverUrl) || (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
    .slice(0, WALL_SLOTS);
}

export function keepPlaces<T extends { id: string }>(placed: readonly string[], games: readonly T[], ranked: readonly T[]): T[] {
  const byId = new Map(games.map((g) => [g.id, g]));
  const kept = placed.flatMap((id) => byId.get(id) ?? []);
  const taken = new Set(kept.map((g) => g.id));
  return [...kept, ...ranked.filter((g) => !taken.has(g.id))].slice(0, WALL_SLOTS);
}

export function fillWall<T>(games: readonly T[]): (T | null)[] {
  const slots: (T | null)[] = Array(WALL_SLOTS).fill(null);
  games.slice(0, WALL_SLOTS).forEach((g, i) => {
    slots[(i * WALL_STRIDE + 1) % WALL_SLOTS] = g;
  });
  return slots;
}

const MIN_TICKS = 9;
const COVERS_PER_TICK = 2;

export interface ScanProgress {
  ticks: number;
  complete: boolean;
  installed: number;
  covers: number;
}

export const shownCovers = ({ ticks, covers }: Pick<ScanProgress, "ticks" | "covers">): number => Math.min(covers, ticks * COVERS_PER_TICK);

export const scanSettled = (p: ScanProgress): boolean =>
  p.complete && p.ticks >= Math.max(MIN_TICKS, p.installed) && shownCovers(p) >= p.covers;

export function foundSoFar(games: readonly Pick<Game, "platform" | "hidden">[], installed: readonly Platform[]): SourceCount[] {
  const counts = new Map<Platform, number>();
  games.forEach((g) => !g.hidden && counts.set(g.platform, (counts.get(g.platform) ?? 0) + 1));
  return installed.map((platform) => ({ platform, label: sourceLabel(platform), count: counts.get(platform) ?? 0 })).filter((s) => s.count > 0);
}
