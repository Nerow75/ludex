import { STATUSES, STATUS_LABEL, type Collection, type Game, type Status } from "./api";
import type { MenuEntry } from "./contextMenu";
import { t } from "./i18n";
import { collectionTargets, favoriteChanges, hiddenChanges, listed, statusChanges, versionsOf, type Change } from "./versions";

export type Picks = ReadonlySet<string>;

export const NO_PICKS: Picks = new Set();

export const isPicked = (picks: Picks, game: Game): boolean => picks.size > 0 && versionsOf(game).some((v) => picks.has(v.id));

export const pickedGames = (games: readonly Game[], picks: Picks): Game[] => (picks.size ? games.filter((g) => isPicked(picks, g)) : []);

export function togglePick(picks: Picks, game: Game): Picks {
  const next = new Set(picks);
  if (isPicked(picks, game)) for (const v of versionsOf(game)) next.delete(v.id);
  else next.add(game.id);
  return next;
}

export function pickRange(games: readonly Game[], picks: Picks, from: string | null, to: Game): Picks {
  const end = games.findIndex((g) => versionsOf(g).some((v) => v.id === to.id));
  if (end < 0) return picks;
  const start = games.findIndex((g) => versionsOf(g).some((v) => v.id === from));
  const [first, last] = start < 0 ? [end, end] : [Math.min(start, end), Math.max(start, end)];
  return pickAll(games.slice(first, last + 1), picks);
}

export function pickAll(games: readonly Game[], picks: Picks = NO_PICKS): Picks {
  const next = new Set(picks);
  for (const g of games) if (!isPicked(picks, g)) next.add(g.id);
  return next;
}

export type PicksAction =
  | { kind: "favorite"; value: boolean }
  | { kind: "status"; status: Status | null }
  | { kind: "collection"; id: string; value: boolean }
  | { kind: "newCollection" }
  | { kind: "hide"; value: boolean }
  | { kind: "clear" };

export const picksToFavorite = (games: readonly Game[]): boolean => games.some((g) => !g.favorite);
export const picksToHide = (games: readonly Game[]): boolean => games.some((g) => !g.hidden);

export function picksStatuses(games: readonly Game[]): MenuEntry<PicksAction>[] {
  return [...STATUSES, null].map((status) => ({
    kind: "item",
    key: `status-${status ?? "none"}`,
    label: status ? STATUS_LABEL[status] : t.extras.menu.noStatus,
    action: { kind: "status", status },
    role: "radio",
    checked: games.length > 0 && games.every((g) => g.status === status),
  }));
}

export function picksCollections(games: readonly Game[], collections: readonly Collection[]): MenuEntry<PicksAction>[] {
  const entries: MenuEntry<PicksAction>[] = collections.filter((c) => !c.rules).map((c) => {
    const inside = games.length > 0 && games.every((g) => listed(c, g));
    return { kind: "item", key: `col-${c.id}`, label: c.name, action: { kind: "collection", id: c.id, value: !inside }, role: "checkbox", checked: inside };
  });
  if (entries.length) entries.push({ kind: "separator", key: "col-sep" });
  entries.push({ kind: "item", key: "col-new", label: t.extras.menu.newCollection, action: { kind: "newCollection" } });
  return entries;
}

export function picksMenu(games: readonly Game[], collections: readonly Collection[]): MenuEntry<PicksAction>[] {
  const text = t.extras.menu;
  const favorite = picksToFavorite(games);
  const hide = picksToHide(games);
  return [
    { kind: "item", key: "favorite", label: favorite ? text.addFavorite : text.removeFavorite, action: { kind: "favorite", value: favorite } },
    { kind: "submenu", key: "status", label: text.status, children: picksStatuses(games) },
    { kind: "submenu", key: "collections", label: text.addToCollection, children: picksCollections(games, collections) },
    { kind: "separator", key: "sep-1" },
    { kind: "item", key: "hide", label: hide ? text.hide : text.unhide, action: { kind: "hide", value: hide } },
    { kind: "item", key: "clear", label: t.app.picks.clear, action: { kind: "clear" } },
  ];
}

export const picksFavorite = (games: readonly Game[], value: boolean): Change<boolean>[] =>
  games.filter((g) => g.favorite !== value).flatMap((g) => favoriteChanges(g, value));

export const picksHidden = (games: readonly Game[], value: boolean): Change<boolean>[] => games.flatMap((g) => hiddenChanges(g, value));

export const picksStatus = (games: readonly Game[], status: Status | null): Change<Status | null>[] => games.flatMap((g) => statusChanges(g, status));

export const picksTargets = (collection: Collection, games: readonly Game[], value: boolean): string[] => games.flatMap((g) => collectionTargets(collection, g, value));
