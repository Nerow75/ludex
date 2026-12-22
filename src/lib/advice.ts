import type { Achievement, AchievementMarks, Hltb, TrophySite } from "./api";
import { norm } from "./format";

export type Trait = "missable" | "collect" | "online" | "hard";
export type Difficulty = "easy" | "medium" | "hard" | "extreme";
export type StepId = "start" | "story" | "online" | "finish";

const MISSABLE = [
  /\bsans (jamais )?(mourir|perdre|subir|prendre|recevoir|etre|se faire|vous faire|tuer|utiliser|acheter|ameliorer|recharger)\b/,
  /\ben une (seule |meme )?(partie|session|vie|traite)\b/,
  /\ben moins de \d+ ?(h|heures?|min|minutes?)\b/,
  /\bavant (la fin|de|le|la|que)\b/,
  /\b(epargner|epargnez|choisir|choisissez|laisser la vie|laisser partir)\b/,
  /\bfins? (secrete|alternative|cachee|differente|veritable|heureuse|tragique)s?\b|\b(bonne|mauvaise|vraie|autre|veritable) fin\b|\btoutes les fins\b/,
  /\bwithout (ever )?(dying|losing|being|taking|getting|killing|using|buying|upgrading|reloading)\b/,
  /\b(single|one) (run|playthrough|life|session|sitting)\b/,
  /\b(under|less than) \d+ ?(h|hours?|min|minutes?)\b/,
  /\bbefore (the|leaving|finishing|completing|you)\b/,
  /\b(spare|choose|side with)\b/,
  /\b(secret|alternate|alternative|good|bad|true|hidden|different) ending\b|\ball endings\b/,
];

const COLLECT = [
  /\b(trouv|collect|ramass|recolt|rassembl|recuper|debloqu|decouvr|obten|acquer|achet)\w*\b.*\b(tous|toutes|chaque|\d{2,})\b/,
  /\b(find|collect|gather|unlock|discover|obtain|acquire|recover|buy)\w*\b.*\b(all|every|each|\d{2,})\b/,
];

const ONLINE = [
  /\b(en ligne|multijoueurs?|cooperati\w+|coop|co-op|pvp|jcj)\b|\bmatchs? classes?\b|\bavec (un|des) (amis?|joueurs?)\b/,
  /\b(online|multiplayer|cooperative|ranked match\w*|with a friend|other players?)\b/,
];

const HARD = [
  /\bdifficulte\b|\bmode (difficile|cauchemar|extreme|legende)\b|\ben (difficile|cauchemar)\b/,
  /\bdifficulty\b|\b(hard|nightmare|insane|hardest) mode\b|\bon (hard|nightmare)\b/,
];

const EASY_FROM = 40;
const MEDIUM_FROM = 15;
const HARD_FROM = 5;
const STORY_FROM = 10;

const GAME_LEVELS: readonly (readonly [number, Difficulty])[] = [
  [20, "easy"],
  [5, "medium"],
  [1, "hard"],
];

const matches = (rules: readonly RegExp[], text: string) => rules.some((r) => r.test(text));

export function traitsOf(a: Achievement, marked = false): Trait[] {
  const text = norm(`${a.name}. ${a.description ?? ""}`);
  const found: Trait[] = [];
  if (marked || matches(MISSABLE, text)) found.push("missable");
  if (matches(COLLECT, text)) found.push("collect");
  if (matches(ONLINE, text)) found.push("online");
  if (matches(HARD, text)) found.push("hard");
  return found;
}

export function difficultyOf(percent: number | null): Difficulty | null {
  if (percent === null) return null;
  if (percent >= EASY_FROM) return "easy";
  if (percent >= MEDIUM_FROM) return "medium";
  return percent >= HARD_FROM ? "hard" : "extreme";
}

export function stepOf(a: Achievement, marked = false): StepId {
  const traits = traitsOf(a, marked);
  if (traits.includes("online")) return "online";
  if (traits.includes("missable") || traits.includes("collect")) return "start";
  if (traits.includes("hard") || (a.globalPercent !== null && a.globalPercent < STORY_FROM)) return "finish";
  return "story";
}

export interface Step {
  id: StepId;
  list: Achievement[];
}

const STEPS: readonly StepId[] = ["start", "story", "online", "finish"];

export function planOf(remaining: readonly Achievement[], marks: AchievementMarks): Step[] {
  const flagged = (a: Achievement) => marks[a.apiName]?.missable === true;
  return STEPS.map((id) => {
    const list = remaining.filter((a) => stepOf(a, flagged(a)) === id);
    return { id, list: [...list.filter(flagged), ...list.filter((a) => !flagged(a))] };
  }).filter((s) => s.list.length > 0);
}

export interface Outlook {
  level: Difficulty | null;
  rarest: number | null;
  missable: number;
  online: number;
}

export function outlookOf(list: readonly Achievement[], marks: AchievementMarks): Outlook {
  const percents = list.map((a) => a.globalPercent).filter((p): p is number => p !== null);
  const rarest = percents.length > 0 ? Math.min(...percents) : null;
  const left = list.filter((a) => !a.unlocked).map((a) => traitsOf(a, marks[a.apiName]?.missable === true));
  return {
    level: rarest === null ? null : (GAME_LEVELS.find(([from]) => rarest >= from)?.[1] ?? "extreme"),
    rarest,
    missable: left.filter((l) => l.includes("missable")).length,
    online: left.filter((l) => l.includes("online")).length,
  };
}

export function hoursLeft(hltb: Hltb | null | undefined, playedMinutes: number | null): number | null {
  const full = hltb?.full ?? 0;
  const left = full - (playedMinutes ?? 0);
  return full > 0 && left > 0 ? Math.max(1, Math.round(left / 60)) : null;
}

const CONSOLE_SITES: readonly TrophySite[] = ["psthc", "psnProfiles", "powerPyx", "trueAchievements"];
const RETRO_SITES: readonly TrophySite[] = ["retroAchievements"];

export const trophySites = (emulated: boolean): readonly TrophySite[] => (emulated ? RETRO_SITES : CONSOLE_SITES);
