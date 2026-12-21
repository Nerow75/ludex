// Textes de l'import depuis Playnite (section « Données » des Paramètres).
import type { PlayniteSummary } from "./api";
import { t } from "./i18n";

/** L'import ajouterait quelque chose : sinon, rien à confirmer. */
export function hasNew(s: PlayniteSummary): boolean {
  return s.playtimes + s.statuses + s.favorites > 0;
}

/** « 41 temps de jeu, 12 statuts et 1 favori », sans les éléments vides ; "" si rien. */
export function addedText(s: PlayniteSummary): string {
  const text = t.settings.transfer;
  const parts = [
    s.playtimes > 0 && t.settings.playnite.playtimes(s.playtimes),
    s.statuses > 0 && text.statuses(s.statuses),
    s.favorites > 0 && text.favorites(s.favorites),
  ].filter((p) => p !== false);
  return parts.length > 1 ? text.and(parts.slice(0, -1).join(", "), parts[parts.length - 1]) : parts[0] ?? "";
}

/** Une phrase par précision utile : jeux pas installés, introuvables, statuts sans équivalent. */
export function detailLines(s: PlayniteSummary): string[] {
  const text = t.settings.playnite;
  return [
    s.later > 0 && text.later(s.later),
    s.missing > 0 && text.missing(s.missing, s.missingTitles.join(", "), s.missing > s.missingTitles.length),
    s.unknownStatuses.length > 0 && text.unknownStatuses(s.unknownStatuses.join(", ")),
  ].filter((line) => line !== false);
}
