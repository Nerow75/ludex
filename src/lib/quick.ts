import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Game } from "./api";
import { byTitle, recentGames } from "./library";
import { findGames, mindOf } from "./understand";
import { suggestGames, type SuggestionReason } from "./taste";

/** Jeux du dernier scan, sans les jeux masqués (aucun scan lancé). */
export const quickGames = () => invoke<Game[]>("quick_games");
/** Cache la fenêtre de la recherche rapide. */
export const hideQuick = () => invoke<void>("hide_quick");
/** La fenêtre vient d'apparaître (raccourci global). */
export const onQuickShow = (handler: () => void): Promise<UnlistenFn> => listen("quick-show", () => handler());
/** Bibliothèque relue (jeu installé, retour sur Ludex) : la liste est redemandée. */
export const onLibraryChanged = (handler: () => void): Promise<UnlistenFn> => listen("library-changed", () => handler());

/** Résultats montrés au plus. */
export const QUICK_LIMIT = 30;

export function quickResults(games: Game[], query: string, limit = QUICK_LIMIT): Game[] {
  return quickSearch(games, query, limit).games;
}

export interface QuickFound {
  games: Game[];
  reasons: ReadonlyMap<string, SuggestionReason>;
  understood: string[];
}

const RECENT_FIRST = 4;
const ADVICE = 3;

export function quickSearch(games: Game[], query: string, limit = QUICK_LIMIT): QuickFound {
  if (query.trim()) {
    const { games: found, intent } = findGames(games, "all", "recent", query);
    return { games: found.slice(0, limit), reasons: new Map(), understood: intent?.parts.map((p) => p.label) ?? [] };
  }
  const list = quickDefault(games, limit);
  const mind = mindOf(games);
  const first = list.slice(0, RECENT_FIRST);
  const advice = mind.taste.known && list.length > RECENT_FIRST ? suggestGames(games.filter((g) => !first.includes(g)), mind.taste, ADVICE, mind.now) : [];
  const advised = new Set(advice.map((s) => s.game.id));
  return {
    games: [...first, ...advice.map((s) => s.game), ...list.slice(RECENT_FIRST).filter((g) => !advised.has(g.id))].slice(0, limit),
    reasons: new Map(advice.map((s) => [s.game.id, s.reason])),
    understood: [],
  };
}

function quickDefault(games: Game[], limit: number): Game[] {
  const recent = recentGames(games, limit);
  if (recent.length >= limit) return recent;
  const seen = new Set(recent.map((g) => g.id));
  const rest = games.filter((g) => !g.hidden && !seen.has(g.id)).sort(byTitle);
  return [...recent, ...rest].slice(0, limit);
}
