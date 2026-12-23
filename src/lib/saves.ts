import type { SavesSummary } from "./api";
import { cleanTitle } from "./format";
import { live, t } from "./i18n";
import { remember, remembered, titleOrder } from "./library";

export const SAVES_SORTS = ["title", "copied", "uncopied", "size"] as const;
export type SavesSort = (typeof SAVES_SORTS)[number];

const KEY = "savesSort";

export const knownSavesSort = (): SavesSort => remembered(KEY, SAVES_SORTS, "title");
export const rememberSavesSort = (sort: SavesSort) => remember(KEY, sort);

export const SAVES_SORT_LABEL: Record<SavesSort, string> = live(() => ({
  title: t.common.sort.title,
  copied: t.fiche.saves.sort.copied,
  uncopied: t.fiche.saves.sort.uncopied,
  size: t.common.sort.size,
}));

const byTitle = (a: SavesSummary, b: SavesSummary) => titleOrder().compare(cleanTitle(a.title), cleanTitle(b.title));

const COMPARE: Record<SavesSort, (a: SavesSummary, b: SavesSummary) => number> = {
  title: () => 0,
  copied: (a, b) => (b.lastCopy ?? 0) - (a.lastCopy ?? 0),
  uncopied: (a, b) => Number(a.copies > 0) - Number(b.copies > 0) || (a.lastCopy ?? 0) - (b.lastCopy ?? 0),
  size: (a, b) => b.size - a.size,
};

export const sortSaves = (games: readonly SavesSummary[], sort: SavesSort): SavesSummary[] =>
  [...games].sort((a, b) => COMPARE[sort](a, b) || byTitle(a, b));
