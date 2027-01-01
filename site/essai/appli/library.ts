import type { Achievement, Game, Mood, Platform, Status } from "../../../src/lib/api";
import { ABOUT } from "./about";
import STORE from "./games.json";
import { tagsOf } from "./ideas";

export type DemoLang = "fr" | "en";

const art = (kind: Record<string, string>) =>
  Object.fromEntries(Object.entries(kind).map(([path, url]) => [path.replace(/^.*\/|\.webp$/g, ""), url]));
const COVERS = art(import.meta.glob<string>(["../../img/covers/*.webp", "../img/covers/*.webp"], { eager: true, query: "?url", import: "default" }));
const HEROES = art(import.meta.glob<string>(["../../img/heroes/*.webp", "../img/heroes/*.webp"], { eager: true, query: "?url", import: "default" }));
const LOGOS = art(import.meta.glob<string>(["../../img/logos/*.webp", "../img/logos/*.webp"], { eager: true, query: "?url", import: "default" }));

export const DAY = 86400;
export const NOW = Math.floor(Date.now() / 1000);

const STORES: Partial<Record<Platform, string[]>> = {
  gog: ["292030", "1091500", "632470", "22380", "379430"],
  epic: ["252950", "870780", "255710", "1332010"],
  ubisoft: ["812140", "359550"],
  ea: ["1426210", "1237970"],
  xbox: ["1551360", "1172620"],
  rockstar: ["1174180", "271590"],
  battlenet: ["2357570", "2344520"],
};

const MOODS: Record<Mood, string[]> = {
  chill: ["413150", "227300", "255710", "1332010", "753640", "728880", "945360", "264710", "427520", "526870", "294100", "504230"],
  intense: ["1145360", "367520", "268910", "1245620", "374320", "814380", "235460", "1237970", "2344520", "582010", "359550", "870780"],
  story: ["292030", "1091500", "1174180", "1086940", "632470", "391540", "620", "22380", "379430", "489830", "812140", "271590"],
  friends: ["252950", "945360", "728880", "548430", "1426210", "1172620", "2357570", "359550", "105600", "570", "1551360"],
};

export const PLAYED: Record<string, [hours: number, daysAgo: number]> = {
  105600: [214, 1], 1145360: [96, 2], 252950: [164, 3], 292030: [143, 5], 1551360: [58, 6], 413150: [187, 8], 1426210: [14, 11],
  1245620: [128, 13], 504230: [31, 16], 2357570: [42, 19], 1174180: [61, 24], 526870: [162, 27], 367520: [47, 31], 1091500: [69, 38],
  812140: [41, 52], 427520: [101, 60], 620: [22, 75], 1086940: [119, 80], 227300: [93, 90], 289070: [76, 110], 489830: [84, 140],
  753640: [24, 160], 548430: [36, 190], 374320: [52, 210], 870780: [17, 230], 271590: [38, 260], 255710: [33, 300], 268910: [19, 320],
  728880: [12, 340], 391540: [9, 360], 632470: [27, 380], 945360: [21, 400], 582010: [45, 420], 646570: [38, 450],
};

const UNLOCKED: Record<string, number> = {
  105600: 6, 1145360: 9, 413150: 7, 504230: 10, 367520: 8, 620: 10, 1245620: 7, 374320: 6, 526870: 5, 427520: 4, 227300: 5, 289070: 2,
  489830: 6, 548430: 4, 1086940: 7, 268910: 6, 728880: 3, 646570: 10, 292030: 9, 1091500: 6, 582010: 4, 753640: 10, 632470: 5, 22380: 0, 379430: 0,
};

const STATUS: Record<string, Status> = {
  105600: "playing", 1145360: "playing", 1551360: "playing", 504230: "done", 620: "done", 292030: "done", 1426210: "done",
  1332010: "todo", 379430: "todo", 870780: "todo",
};

const FAVORITES = ["1145360", "413150", "292030", "367520", "1245620", "105600"];

const LENGTH: Record<string, [name: string, main: number, plus: number, full: number]> = {
  1145360: ["Hades", 22.5, 43.5, 95],
  105600: ["Terraria", 51, 99, 193],
  413150: ["Stardew Valley", 53, 95, 160],
  367520: ["Hollow Knight", 27, 41, 65],
  292030: ["The Witcher 3: Wild Hunt", 51.5, 103, 174],
  1332010: ["Stray", 5, 6.5, 9],
  504230: ["Celeste", 8, 14.5, 38],
  1245620: ["Elden Ring", 60, 101, 135],
  620: ["Portal 2", 8.5, 13.5, 21],
};

const RESUME: Record<string, { ago: number; fr: string; en: string }[]> = {
  105600: [
    { ago: 1, fr: "Finir le pont vers l'océan, puis préparer l'arène pour le prochain boss.", en: "Finish the bridge to the ocean, then build the arena for the next boss." },
    { ago: 4, fr: "Il manque douze lingots pour la nouvelle armure.", en: "Twelve more bars for the new armor." },
  ],
  1145360: [{ ago: 2, fr: "Garder les clés pour le miroir, et essayer l'arc.", en: "Save the keys for the mirror, and try the bow." }],
  292030: [{ ago: 5, fr: "Contrat de la forêt en cours, l'huile est déjà prête.", en: "Halfway through the forest contract, the oil is ready." }],
  1245620: [{ ago: 13, fr: "Remonter le château par la gauche, il reste une porte fermée.", en: "Take the left side of the castle, one door is still locked." }],
};

export const NOT_INSTALLED = ["264710", "294100", "582010", "814380"];

const RETRO = [
  { cover: "chrono", title: "Chrono Trigger", system: "snes", systemName: "Super Nintendo", emulator: "RetroArch", hours: 28, ago: 21, year: 1995, studio: "Square" },
  { cover: "prime", title: "Metroid Prime", system: "gamecube", systemName: "GameCube", emulator: "Dolphin", hours: 16, ago: 66, year: 2002, studio: "Retro Studios" },
  { cover: "fusion", title: "Metroid Fusion", system: "gba", systemName: "Game Boy Advance", emulator: "mGBA", hours: 7, ago: 120, year: 2002, studio: "Nintendo" },
  { cover: "crash", title: "Crash Bandicoot", system: "psx", systemName: "PlayStation", emulator: "DuckStation", hours: 9, ago: 150, year: 1996, studio: "Naughty Dog" },
];

const platformOf = (id: string) => (Object.keys(STORES) as Platform[]).find((p) => STORES[p]!.includes(id)) ?? "steam";
export const gameId = (id: string) => `${platformOf(id)}:${id}`;
const spread = (id: string, size: number) => (Number(id) * 7919) % size;

export const EMPTY = {
  iconUrl: null, isTool: false, manual: false, hidden: false, launchLabel: "", customGenres: false, aliases: [], customArt: [], note: null, review: null,
  hltb: null, launchArgs: null, launchArgsRefusal: null, emulation: null, version: null, builds: 0, link: null, separate: false, preferred: false,
  achievements: null, status: null, favorite: false, installState: { kind: "ready" as const },
};

const released = (year: number) => Date.UTC(year, 5, 1) / 1000;

function storeGame(entry: (typeof STORE)[number], index: number, lang: DemoLang): Game {
  const { id, title } = entry;
  const platform = platformOf(id);
  const played = PLAYED[id];
  const total = entry.achievements[lang].length;
  const counted = (platform === "steam" || platform === "gog") && total > 0;
  const lastPlayed = played ? NOW - played[1] * DAY + 3600 * (index % 5) - 7200 : null;
  const length = LENGTH[id];
  return {
    ...EMPTY,
    id: gameId(id),
    title,
    platform,
    platformId: id,
    installDir: `D:\\${platform === "steam" ? "Steam\\steamapps\\common" : "Jeux"}\\${title.replace(/[^\w ]/g, "")}`,
    coverUrl: COVERS[id],
    heroUrl: HEROES[id] ?? null,
    logoUrl: LOGOS[id] ?? null,
    lastPlayed,
    playtimeMinutes: played ? played[0] * 60 : null,
    playtimeSource: played ? (platform === "steam" || platform === "gog" ? "launcher" : "ludex") : null,
    sizeOnDisk: (2 + spread(id, 70)) * 2 ** 30,
    achievements: counted ? { store: platform as "steam" | "gog", unlocked: UNLOCKED[id] ?? 0, total, lastUnlocked: UNLOCKED[id] ? lastPlayed : null } : null,
    favorite: FAVORITES.includes(id),
    status: STATUS[id] ?? null,
    hltb: length ? { name: length[0], main: length[1] * 60, plus: length[2] * 60, full: length[3] * 60 } : null,
    installState: id === "1086940" ? { kind: "update_required" } : { kind: "ready" },
    note: id === "1145360" ? { fr: "Garder la lance pour la prochaine fuite.", en: "Keep the spear for the next escape." }[lang] : null,
    ...(RESUME[id] && { resume: { entries: RESUME[id].map((one) => ({ at: NOW - one.ago * DAY, text: one[lang] })) } }),
    review: id === "1332010" ? { scores: { story: 80, gameplay: 70, visuals: 95, sound: 85, atmosphere: 95 }, text: { fr: "J'ai miaulé à chaque coin de rue.", en: "I meowed at every street corner." }[lang], updated: NOW - 40 * DAY } : null,
    details: {
      genres: entry.genres[lang],
      tags: [...tagsOf(id, lang), ...entry.genres[lang]],
      moods: (Object.keys(MOODS) as Mood[]).filter((mood) => MOODS[mood].includes(id)),
      controller: spread(id, 3) ? "full" : "partial",
      developers: [entry.studio],
      publishers: [entry.studio],
      releaseDate: released(entry.year),
      description: ABOUT[id][lang],
      wiki: null,
    },
  };
}

function retroGame(entry: (typeof RETRO)[number], lang: DemoLang): Game {
  return {
    ...EMPTY,
    id: `emulation:${entry.cover}`,
    title: entry.title,
    platform: "emulation",
    platformId: entry.cover,
    installDir: `D:\\Roms\\${entry.systemName}`,
    coverUrl: COVERS[entry.cover],
    heroUrl: null,
    logoUrl: null,
    lastPlayed: NOW - entry.ago * DAY,
    playtimeMinutes: entry.hours * 60,
    playtimeSource: "ludex",
    sizeOnDisk: 4e8,
    emulation: { system: entry.system, systemName: entry.systemName, emulator: entry.emulator, emulatorKey: entry.emulator.toLowerCase() },
    details: { genres: [{ fr: "Aventure", en: "Adventure" }[lang]], tags: [], moods: ["story"], controller: "full", developers: [entry.studio], publishers: [entry.studio], releaseDate: released(entry.year), description: null, wiki: null },
  };
}

export const card = (id: string) => ({ id, title: STORE.find((entry) => entry.id === id)!.title, imageUrl: HEROES[id] });

export const library = (lang: DemoLang): Game[] => [
  ...STORE.map((entry, i) => storeGame(entry, i, lang)).filter((game) => !NOT_INSTALLED.includes(game.platformId)),
  ...RETRO.map((entry) => retroGame(entry, lang)),
];

export function achievementsOf(game: Game, lang: DemoLang): Achievement[] {
  const names = STORE.find((entry) => gameId(entry.id) === game.id)?.achievements[lang] ?? [];
  if (!game.achievements) return [];
  const { store, unlocked } = game.achievements;
  return names.map((name, i) => ({
    store,
    apiName: `${game.platformId}_${i}`,
    name,
    description: null,
    icon: null,
    iconGray: null,
    hidden: false,
    unlocked: i < unlocked,
    unlockedAt: i < unlocked ? game.lastPlayed! - (unlocked - 1 - i) * 4 * DAY : null,
    globalPercent: Math.max(1.4, Math.round((74 - i * 7 - spread(game.platformId, 9) * 0.6) * 10) / 10),
  }));
}
