import type { Game, GameMap, MapSave, MapSaveGame } from "../../../src/lib/api";
import README from "../../../src/maps/README.md?raw";
import { EMPTY, gameId, type DemoLang } from "./library";

type Text = Record<DemoLang, string>;
interface MapFile {
  checked: string;
  credit: string;
  note?: Text;
  plans: { key: string; name: Text; width: number; height: number }[];
  categories: { key: string; achievement?: string; start?: boolean; name: Text; goal?: Text }[];
  links?: { achievement: string; category: string; zone?: string; point?: string }[];
  zones: Record<string, Text & { plan?: string; at?: [number, number] }>;
  points: { id: string; category: string; zone: string; x: number; y: number; name: Text; hint?: Text }[];
}

const FILES = Object.fromEntries(
  Object.entries(import.meta.glob<MapFile>("../../../src-tauri/src/game_maps/*.json", { eager: true, import: "default" })).map(([path, file]) => [path.replace(/^.*\/|\.json$/g, ""), file]),
);
const IMAGES = import.meta.glob<string>(["../../../src/maps/*.webp", "../../../src/maps/*/*.webp"], { eager: true, query: "?url&no-inline", import: "default" });
const imageOf = (appid: string, plan: string) => IMAGES[`../../../src/maps/${appid}/${plan}.webp`] ?? IMAGES[`../../../src/maps/${appid}.webp`];
/** Titres lus dans le tableau des droits : `| `367520.webp` | Hollow Knight | …`. */
const TITLES = Object.fromEntries([...README.matchAll(/^\| `(\d+)(?:\.webp|\/)` \| ([^|]+) \|/gm)].map(([, id, title]) => [id, title]));

/** Succès de l'essai dont l'identifiant Steam est connu, dans l'ordre de `games.json` : leur carte s'affiche dessous. */
export const REAL_ACHIEVEMENTS: Record<string, string[]> = {
  367520: ["CHARMED", "ENCHANTED", "BLESSED", "PROTECTED", "MASKED", "SOULFUL", "WORLDSOUL"],
};

const found = new Map<string, Set<string>>();

/** Points reliés à la sauvegarde, pour les jeux dont Ludex sait la lire. */
const LINKS = Object.fromEntries(
  Object.entries(import.meta.glob<Record<string, string[]>>("../../../src-tauri/src/map_saves/*.json", { eager: true, import: "default" })).map(([path, links]) => [path.replace(/^.*\/|\.json$/g, ""), links]),
) as Partial<Record<string, Record<string, string[]>>>;
const byHand = (id: string, category: string) => {
  const links = LINKS[id];
  return links !== undefined && !FILES[id].points.some((point) => point.category === category && links[point.id]);
};

/** Même lecture que `view` de `src-tauri/src/game_maps.rs`. */
export function mapOf(game: Game, lang: DemoLang): GameMap | null {
  const file = FILES[game.platformId];
  if (!file) return null;
  const planOf = (zone: string) => file.zones[zone]?.plan ?? file.plans[0].key;
  return {
    appid: Number(game.platformId),
    checked: file.checked,
    credit: file.credit,
    note: file.note?.[lang] ?? null,
    plans: file.plans.map((plan) => ({ ...plan, name: plan.name[lang], image: imageOf(game.platformId, plan.key) })),
    readsSave: LINKS[game.platformId] !== undefined,
    saveLimit: null,
    categories: file.categories.map(({ key, name, start, goal }) => ({ key, name: name[lang], start, goal: goal?.[lang] ?? null, byHand: byHand(game.platformId, key) })),
    links: [
      ...file.categories.flatMap(({ achievement, key }) => (achievement ? [{ achievement, category: key, zone: null }] : [])),
      ...(file.links ?? []).map((link) => ({ ...link, zone: link.zone ?? null })),
    ],
    zones: Object.entries(file.zones).map(([key, zone]) => ({ key, plan: planOf(key), name: zone[lang], at: zone.at ?? null })),
    points: file.points.map((point) => ({ ...point, plan: planOf(point.zone), name: point.name[lang], hint: point.hint?.[lang] ?? null })),
    found: [...(found.get(game.id) ?? [])],
  };
}

export function tickMap(id: string, points: string[], value: boolean) {
  const ticked = found.get(id) ?? new Set<string>();
  for (const point of points) value ? ticked.add(point) : ticked.delete(point);
  found.set(id, ticked);
}

/** Un jeu de plus par carte absente de la bibliothèque d'exemple. */
export const mapGames = (known: Game[]): Game[] =>
  Object.keys(FILES)
    .filter((id) => !known.some((game) => game.platformId === id))
    .map((id) => ({
      ...EMPTY,
      id: gameId(id),
      title: TITLES[id] ?? id,
      platform: "steam",
      platformId: id,
      installDir: `D:\\Steam\\steamapps\\common\\${id}`,
      coverUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_600x900.jpg`,
      heroUrl: null,
      logoUrl: null,
      lastPlayed: null,
      playtimeMinutes: null,
      playtimeSource: null,
      sizeOnDisk: null,
      details: null,
    }));

export const hasMap = (game: Game) => game.platformId in FILES;

/** Même recherche que `help_url` de `src-tauri/src/game_maps.rs`. */
export function openMapHelp(game: Game, point: string, target: "photos" | "video") {
  const file = FILES[game.platformId];
  const at = file?.points.find((one) => one.id === point);
  if (!at) return;
  const words = [game.title];
  for (const word of [at.name.en, file.categories.find((one) => one.key === at.category)?.name.en, file.zones[at.zone]?.en, "location"]) {
    if (word && !words.some((one) => one.toLowerCase().includes(word.toLowerCase()))) words.push(word);
  }
  const query = words.join(" ");
  const url = target === "photos" ? `https://duckduckgo.com/?${new URLSearchParams({ q: query, iax: "images", ia: "images" })}` : `https://www.youtube.com/results?${new URLSearchParams({ search_query: query })}`;
  window.open(url, "_blank", "noopener");
}

/** Même liste que `map_save_games` de `src-tauri/src/map_saves.rs`. */
export const saveGames = (known: Game[], lang: DemoLang): MapSaveGame[] =>
  Object.keys(LINKS)
    .map((id) => ({
      map: Number(id),
      title: FILES[id].credit.split(" © ")[0],
      owned: known.some((game) => game.platformId === id),
      byHand: FILES[id].categories.filter(({ key }) => byHand(id, key)).map(({ name }) => name[lang]),
      limit: null,
    }))
    .sort((a, b) => a.title.localeCompare(b.title));

/** Part des points ramassés dans chaque partie inventée, de la plus récente à la plus ancienne. */
const SLOTS = [0.35, 0.8];

/** Sauvegardes inventées, pour les jeux dont Ludex sait lire les vraies. */
export function saveOf(game: Game, slot: string | null): MapSave | null {
  const file = LINKS[game.platformId] ? FILES[game.platformId] : undefined;
  if (!file) return null;
  const at = Math.max(0, SLOTS.findIndex((_, i) => String(i) === slot));
  return {
    slots: SLOTS.map((part, i) => ({ key: String(i), number: i + 1, name: null, modified: Date.now() - (i * 9 + 1) * 3_600_000, minutes: Math.round(part * 2400), percent: Math.round(part * 100), readable: true })),
    slot: String(at),
    found: file.points.filter((p, i) => LINKS[game.platformId]?.[p.id] && (i * 37) % 100 < SLOTS[at] * 100).map((p) => p.id),
  };
}
