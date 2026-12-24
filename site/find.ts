import type { Game } from "../src/lib/api";
import { prepareQuery, searchRank } from "../src/lib/search";
import { GAMES, type SiteGame } from "./games";

const asGame = (game: SiteGame): Game =>
  ({ title: game.title, aliases: [], platform: game.platform, details: { developers: [game.studio], publishers: [], genres: [], tags: [] } }) as unknown as Game;

const LIBRARY = GAMES.map((site) => ({ site, game: asGame(site) }));

export function find(text: string, limit = 5): SiteGame[] {
  if (!text.trim()) return [];
  const query = prepareQuery(text);
  return LIBRARY.map(({ site, game }) => ({ site, rank: searchRank(game, query) }))
    .filter((hit) => hit.rank !== null)
    .sort((a, b) => a.rank! - b.rank!)
    .slice(0, limit)
    .map((hit) => hit.site);
}
