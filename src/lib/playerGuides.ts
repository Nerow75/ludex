import type { Achievement, Game, PlayerGuide } from "./api";
import { isGoal, isSecret } from "./guide";

export const GUIDE_TITLE_MIN = 3;
export const GUIDE_TITLE_MAX = 80;
export const GUIDE_BODY_MIN = 20;
export const GUIDE_BODY_MAX = 4000;

const plain = (name: string | null) => (name ?? "").trim().toLowerCase();

export const isAbout = (guide: PlayerGuide, a: Achievement): boolean =>
  guide.achievement !== null && (guide.achievement === a.apiName || (plain(a.name) !== "" && plain(guide.achievementName) === plain(a.name)));

export const guidesFor = (guides: readonly PlayerGuide[], a: Achievement): PlayerGuide[] => (isGoal(a) ? [] : guides.filter((g) => isAbout(g, a)));

export function sortGuides(guides: readonly PlayerGuide[], lang: string): PlayerGuide[] {
  const near = (g: PlayerGuide) => Number(lang.startsWith(g.lang));
  return [...guides].sort((a, b) => near(b) - near(a) || b.useful - a.useful || b.updatedAt - a.updatedAt);
}

export function putGuide(guides: readonly PlayerGuide[], next: PlayerGuide): PlayerGuide[] {
  return guides.some((g) => g.id === next.id) ? guides.map((g) => (g.id === next.id ? next : g)) : [next, ...guides];
}

export const isSpoiler = (guide: PlayerGuide, list: readonly Achievement[]): boolean => list.some((a) => isSecret(a) && isAbout(guide, a));

export const guideTopics = (list: readonly Achievement[]): Achievement[] => list.filter((a) => !isGoal(a) && !isSecret(a));

export const sendsTitleOnOpen = (game: Pick<Game, "platform">): boolean => game.platform !== "other" && game.platform !== "emulation";

export function guideReady(title: string, body: string): boolean {
  const between = (text: string, min: number, max: number) => {
    const size = [...text.trim()].length;
    return size >= min && size <= max;
  };
  return between(title, GUIDE_TITLE_MIN, GUIDE_TITLE_MAX) && between(body, GUIDE_BODY_MIN, GUIDE_BODY_MAX);
}
