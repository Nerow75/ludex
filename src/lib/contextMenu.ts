// Menu contextuel d'un jeu : entrées et position, en fonctions pures (sans React ni DOM),
// pour qu'elles restent simples à relire et à vérifier.
import { STATUSES, STATUS_LABEL, type Collection, type Game, type Status } from "./api";
import { t } from "./i18n";
import { listed, versionLabel } from "./versions";

/** Action d'une entrée, traduite en appel par `App` (aucune ne prend de chemin). */
export type MenuAction =
  | { kind: "play" }
  | { kind: "open" }
  | { kind: "playVersion"; id: string }
  | { kind: "separate"; id: string }
  | { kind: "link" }
  | { kind: "pick" }
  | { kind: "favorite" }
  | { kind: "status"; status: Status | null }
  | { kind: "review" }
  | { kind: "collection"; id: string; value: boolean }
  | { kind: "newCollection" }
  | { kind: "folder" }
  | { kind: "shortcut" }
  | { kind: "rename" }
  | { kind: "images" }
  | { kind: "hide" };

export type MenuEntry<A = MenuAction> =
  /** `checked` : case (collection) ou choix unique (statut) ; absent = entrée simple. */
  | { kind: "item"; key: string; label: string; action: A; role?: "checkbox" | "radio"; checked?: boolean; keys?: string[] }
  | { kind: "submenu"; key: string; label: string; children: MenuEntry<A>[] }
  | { kind: "separator"; key: string };

/**
 * Entrées du menu d'un jeu, dans l'ordre affiché. « Ouvrir le dossier » seulement si le jeu en a
 * un ; « Créer un raccourci sur le Bureau » pour tous ; « Masquer » devient « Afficher » pour un jeu masqué ; le sous-menu des collections liste les
 * collections perso (cochées si le jeu y est, sans les automatiques : on n'y range rien à la main) puis « Nouvelle collection… ».
 */
export function gameMenu(game: Game, collections: readonly Collection[], withKeys = false): MenuEntry[] {
  const text = t.extras.menu;
  const key = t.app.key;
  const keys = (...list: string[]) => (withKeys ? { keys: list } : {});
  const statuses: MenuEntry[] = [...STATUSES, null].map((s) => ({
    kind: "item",
    key: `status-${s ?? "none"}`,
    label: s ? STATUS_LABEL[s] : text.noStatus,
    action: { kind: "status", status: s },
    role: "radio",
    checked: game.status === s,
  }));
  const cols: MenuEntry[] = collections.filter((c) => !c.rules).map((c) => {
    const inside = listed(c, game);
    return { kind: "item", key: `col-${c.id}`, label: c.name, action: { kind: "collection", id: c.id, value: !inside }, role: "checkbox", checked: inside };
  });
  if (cols.length) cols.push({ kind: "separator", key: "col-sep" });
  cols.push({ kind: "item", key: "col-new", label: text.newCollection, action: { kind: "newCollection" } });

  const versions = game.versions ?? [];
  const entries: MenuEntry[] = [
    { kind: "item", key: "play", label: text.play, action: { kind: "play" }, ...keys(key.enter) },
    { kind: "item", key: "open", label: text.open, action: { kind: "open" }, ...keys(key.space) },
    { kind: "separator", key: "sep-1" },
    { kind: "item", key: "favorite", label: game.favorite ? text.removeFavorite : text.addFavorite, action: { kind: "favorite" }, ...keys("Ctrl", "D") },
    { kind: "submenu", key: "status", label: text.status, children: statuses },
    { kind: "item", key: "review", label: game.review ? text.editReview : text.review, action: { kind: "review" } },
    { kind: "submenu", key: "collections", label: text.addToCollection, children: cols },
    { kind: "separator", key: "sep-2" },
  ];
  if (versions.length) {
    entries.splice(1, 0, {
      kind: "submenu",
      key: "versions",
      label: text.playVersion,
      children: versions.map((v) => ({
        kind: "item",
        key: `version-${v.id}`,
        label: versionLabel(v, versions),
        action: { kind: "playVersion", id: v.id },
        role: "radio",
        checked: v.id === game.id,
      })),
    });
    entries.push({
      kind: "submenu",
      key: "separate",
      label: text.separate,
      children: versions.map((v) => ({ kind: "item", key: `separate-${v.id}`, label: versionLabel(v, versions), action: { kind: "separate", id: v.id } })),
    });
  }
  entries.push({ kind: "item", key: "link", label: text.link, action: { kind: "link" } });
  if (withKeys) entries.splice(entries.findIndex((e) => e.key === "sep-1"), 0, { kind: "item", key: "pick", label: text.pick, action: { kind: "pick" }, ...keys("Ctrl", key.space) });
  if (game.installDir) entries.push({ kind: "item", key: "folder", label: text.openFolder, action: { kind: "folder" } });
  entries.push(
    { kind: "item", key: "shortcut", label: text.shortcut, action: { kind: "shortcut" } },
    { kind: "item", key: "rename", label: text.rename, action: { kind: "rename" } },
    { kind: "item", key: "images", label: text.images, action: { kind: "images" } },
    { kind: "item", key: "hide", label: game.hidden ? text.unhide : text.hide, action: { kind: "hide" } },
  );
  return entries;
}

export function selectEntries(options: readonly { value: string; label: string; hidden?: boolean }[], current: string): MenuEntry<string>[] {
  return options
    .filter((o) => !o.hidden && o.label && o.value !== "")
    .map((o) => ({ kind: "item", key: `option-${o.value}`, label: o.label, action: o.value, role: "radio", checked: o.value === current }));
}

export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Marge gardée entre le menu et le bord de la fenêtre. */
export const EDGE = 8;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));

/**
 * Coin haut-gauche du menu ouvert au point `at` (clic droit) : à droite et en dessous du point,
 * sinon de l'autre côté s'il déborde, et toujours dans la fenêtre (collé à la marge s'il est plus
 * grand qu'elle ; la liste défile alors).
 */
export function placeMenu(at: Point, menu: Size, view: Size): Point {
  const x = at.x + menu.width > view.width - EDGE ? at.x - menu.width : at.x;
  const y = at.y + menu.height > view.height - EDGE ? at.y - menu.height : at.y;
  return {
    x: clamp(x, EDGE, view.width - EDGE - menu.width),
    y: clamp(y, EDGE, view.height - EDGE - menu.height),
  };
}

/**
 * Coin haut-gauche d'un sous-menu ouvert depuis l'entrée `item` : à sa droite, aligné sur son haut,
 * sinon à sa gauche s'il déborde, et toujours dans la fenêtre.
 */
export function placeSubmenu(item: Rect, menu: Size, view: Size): Point {
  const x = item.right + menu.width > view.width - EDGE ? item.left - menu.width : item.right;
  return {
    x: clamp(x, EDGE, view.width - EDGE - menu.width),
    y: clamp(item.top, EDGE, view.height - EDGE - menu.height),
  };
}

/**
 * Entrée suivante (ou précédente) qu'on peut atteindre au clavier, en boucle, séparateurs sautés.
 * `from` = -1 : aucune entrée active (la première ou la dernière selon le sens).
 */
export function stepEntry(entries: readonly MenuEntry<unknown>[], from: number, delta: 1 | -1): number {
  const n = entries.length;
  if (!entries.some((e) => e.kind !== "separator")) return -1;
  let i = from < 0 ? (delta > 0 ? -1 : n) : from;
  do i = (i + delta + n) % n;
  while (entries[i].kind === "separator");
  return i;
}
