import type { Game } from "./api";
import { formatPlaytime } from "./format";
import { t } from "./i18n";
import { storyMinutes } from "./library";

export interface StoryProgress {
  target: number;
  ratio: number;
  left: number;
}

export function storyProgress(game: Game): StoryProgress | null {
  const target = storyMinutes(game);
  if (!target) return null;
  const played = game.playtimeMinutes ?? 0;
  return { target, ratio: Math.min(played / target, 1), left: Math.max(target - played, 0) };
}

export function cardFacts(game: Game): string[] {
  const text = t.library.card;
  const played = game.playtimeMinutes ?? 0;
  const story = storyProgress(game);
  if (played < 1) return story ? [text.story(formatPlaytime(story.target))] : [];
  const facts = [text.played(formatPlaytime(played))];
  if (story && story.left >= 1) facts.push(text.left(formatPlaytime(story.left)));
  return facts;
}
