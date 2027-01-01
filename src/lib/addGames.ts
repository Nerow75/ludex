import type { AddReport, BuildChoices, Game, GameFolder } from "./api";
import { t } from "./i18n";

export interface AddToast {
  title: string;
  detail?: string;
  error?: boolean;
}

function refusals(report: AddReport): string | undefined {
  const tx = t.app.toast;
  const [first, ...others] = report.refused;
  if (!first) return undefined;
  const text = tx.refused(first.name, first.reason);
  return others.length ? `${text} (${tx.refusedMore(others.length)})` : text;
}

export function addToast(report: AddReport): AddToast {
  const tx = t.app.toast;
  const refused = refusals(report);
  const { added, folders } = report;
  if (added.length === 0 && folders.length === 0) return { title: tx.nothingAdded, detail: refused, error: true };
  if (added.length === 0) {
    return { title: folders.length === 1 ? tx.folderAdded(folders[0]) : tx.foldersAdded(folders.length), detail: refused ?? tx.folderAddedDetail };
  }
  if (added.length === 1) return { title: tx.gameAdded(added[0].title), detail: refused ?? tx.gameAddedDetail };
  return { title: tx.gamesAdded(added.length), detail: refused ?? tx.gamesAddedDetail };
}

export function folderOrigin(folder: GameFolder): string {
  const tx = t.settings.gameFolders;
  const origin = folder.chosen ? tx.chosen : tx.automatic;
  return folder.found ? origin : `${origin}, ${tx.missing}`;
}

export function toggled(keys: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(keys);
  if (!next.delete(key)) next.add(key);
  return next;
}

export function hasBuilds(game: Pick<Game, "platform" | "builds" | "launchArgsRefusal">): boolean {
  return game.platform === "other" && (game.builds > 1 || !game.launchArgsRefusal);
}

export function buildSummary(game: Pick<Game, "version" | "builds" | "launchLabel">): string {
  const name = game.version ?? game.launchLabel;
  return game.builds > 1 ? `${name} · ${t.fiche.builds.versions(game.builds)}` : name;
}

export function canChoose(choices: BuildChoices): boolean {
  return choices.list.length > 1;
}
