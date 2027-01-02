import type { Collection, Game, GameEdit, HubPerson, SessionPhase, ShowcaseUnlock, SmartRules, WishHit, WishItem, WishPrice } from "../../../src/lib/api";
import { ideasOf } from "./ideas";
import { achievementsOf, card, DAY, gameId, library, NOT_INSTALLED, NOW, type DemoLang } from "./library";
import { dayKey, habitsOf, journalOf, recapOf, retroOf, sessionsOf, statsOf } from "./past";
import { reviewsOf } from "./reviews";
import { WORDS } from "./words";

type Args = Record<string, any>;
type Answer = (args: Args) => unknown;

const asked = new URLSearchParams(location.search);
const lang: DemoLang = asked.get("lang") === "en" ? "en" : "fr";
const theme = asked.get("theme") ?? "dark";
const words = WORDS[lang];

const kept = new Map<string, string>([["ludex.lang", lang], ["ludex.theme", theme], ["ludex.hubKeySaved", "1"]]);
const memory: Storage = {
  get length() {
    return kept.size;
  },
  key: (index) => [...kept.keys()][index] ?? null,
  getItem: (key) => kept.get(key) ?? null,
  setItem: (key, value) => void kept.set(key, String(value)),
  removeItem: (key) => void kept.delete(key),
  clear: () => kept.clear(),
};
Object.defineProperty(window, "localStorage", { value: memory });

const calls = new Map<number, (event: unknown) => void>();
const listeners: { event: string; handler: number }[] = [];
let lastCall = 0;
const emit = (event: string, payload: unknown) => {
  for (const listener of listeners.filter((one) => one.event === event)) calls.get(listener.handler)?.({ event, id: listener.handler, payload });
};
const tell = (message: Record<string, unknown>) => parent.postMessage({ from: "ludex", ...message }, location.origin);

/** Essai local seulement (`npm run essai`) : le site publié ne reçoit ni les cartes ni leurs points. */
const maps = __LOCAL__ ? await import("./maps") : null;
const shelf = library(lang);
const games = [...shelf, ...(maps?.mapGames(shelf) ?? [])];
const find = (id: string): Game => games.find((game) => game.id === id)!;
let sessions = sessionsOf(games);
const lists = new Map(games.map((game) => [game.id, achievementsOf(game, lang)]));
for (const game of games) lists.get(game.id)!.forEach((one, i) => (one.apiName = maps?.REAL_ACHIEVEMENTS[game.platformId]?.[i] ?? one.apiName));

const unlocks: ShowcaseUnlock[] = games.flatMap((game) =>
  lists.get(game.id)!.filter((one) => one.unlocked).map((one) => ({
    store: one.store, gameId: game.id, gameTitle: game.title, apiName: one.apiName, name: one.name, description: null, icon: null, percent: one.globalPercent, unlockedAt: one.unlockedAt,
  })),
);
const counted = games.filter((game) => game.achievements);
const perfect = counted
  .filter((game) => game.achievements!.unlocked === game.achievements!.total)
  .map((game) => ({ store: game.achievements!.store, gameId: game.id, gameTitle: game.title, total: game.achievements!.total, completedAt: game.lastPlayed }));

const scan = () => ({
  games,
  sources: (["steam", "epic", "gog", "ubisoft", "ea", "xbox", "rockstar", "battlenet", "emulation"] as const).map((platform) => ({
    platform, installed: true, count: games.filter((game) => game.platform === platform).length, error: null, disabled: settings.disabledSources.includes(platform),
  })),
  partial: false,
  waiting: false,
  remembered: false,
});

const settings = {
  theme, accent: "turquoise", language: lang as string, languageResolved: lang as string, quickShortcut: "Alt+Space", quickShortcutLabel: words.shortcut,
  launchAtStartup: false, keepInTray: true, savesDir: words.saves as string, autoSaves: true, launchScreen: true, videoClips: true, disabledSources: [] as string[], hiddenGames: 0,
  version: __VERSION__, betaUpdates: false, notifications: { download: true, news: false, lowDisk: true, update: true, savesError: true, sale: true, freeGames: true } as Record<string, boolean>,
  notificationsBlocked: false, discordPresence: false, discordHideName: false, discordAvailable: true, customThemes: [] as { id: string }[], customTheme: null as string | null,
  couchBackdrop: "still", couchFullscreen: false, textSize: "100", motion: "system", editions: null, watchGiveaways: true, watchPrices: true, showKeyshops: false, discover: false, country: "system", countryResolved: "FR", countries: ["FR"], pricesCompared: true, askResume: true,
};
type Settings = typeof settings;
const change = <K extends keyof Settings>(key: K, value: Settings[K]) => {
  settings[key] = value;
  emit("settings-changed", structuredClone(settings));
  return settings;
};

const collections: { mine: Collection[]; steam: Collection[] } = {
  mine: [
    { id: "c1", name: words.collections[0], games: ["1426210", "728880", "268910", "252950"].map(gameId) },
    { id: "c2", name: words.collections[1], games: ["1245620", "1086940", "1091500"].map(gameId) },
    ...(maps ? [{ id: "maps", name: words.mapped, games: games.filter(maps.hasMap).map((game) => game.id) }] : []),
  ],
  steam: [],
};
const collection = (id: string) => collections.mine.find((one) => one.id === id)!;
let created = 2;
const add = (name: string, ids: string[], rules?: SmartRules) => {
  const id = `c${++created}`;
  collections.mine.push({ id, name, games: ids, ...(rules && { rules }) });
  return { id, mine: collections.mine };
};

const price = (initial: number, discount = 0): WishPrice => ({
  currency: "EUR", initial, final: Math.round((initial * (100 - discount)) / 100), discount, ...(discount && { until: NOW + 4 * DAY }),
});
const ideas = ideasOf(lang);
const skipped = new Set<number>();
const reviews = reviewsOf(lang);

const HITS: WishHit[] = [
  ["753640", 2299, 0], ["264710", 2999, 0], ["814380", 5999, 50], ["1145360", 2450, 0], ["413150", 1399, 0], ["367520", 1479, 50], ["427520", 3200, 0], ["1332010", 2699, 40],
].map(([id, initial, discount]) => {
  const { title, imageUrl } = card(String(id));
  const owned = games.find((game) => game.id === gameId(String(id)))?.id ?? null;
  return { appid: Number(id), title, imageUrl, owned, price: price(Number(initial), Number(discount)), wished: false };
});
const wish = (hit: WishHit): WishItem => ({
  appid: hit.appid, title: hit.title, added: NOW - 30 * DAY, addedPrice: price(hit.price!.initial), price: hit.price, offer: "price", lowest: price(hit.price!.initial, 70), checked: NOW - 3600, imageUrl: hit.imageUrl, owned: null, deal: null,
});
const FINDS: WishHit[] = [...HITS, ...ideas.map(({ appid, title, imageUrl, price: cost }) => ({ appid, title, imageUrl, owned: null, price: cost, wished: false }))];
const wishes = { items: [HITS[2], HITS[7], HITS[1]].map(wish), checked: NOW - 3600, watching: true, compared: false };

const profile = { name: "Alex", avatar: "mint", photo: null };
const person = (index: number, name: string, bio: string | null, relation: HubPerson["relation"], hours: number, top: string[]): HubPerson => ({
  id: `demo-${index}`, name, bio, relation, moderator: false,
  stats: { minutes: hours * 60, games: 30 + index * 17, finished: 6 + index * 4, perfect: index, syncedAt: NOW - index * 4000, top: top.map((id, i) => ({ title: find(gameId(id)).title, minutes: Math.round((hours * 60) / (4 + i * 2)) })) },
});
const playedMinutes = games.reduce((total, game) => total + (game.playtimeMinutes ?? 0), 0);
const me = {
  ...person(1, "Alex", null, "self", 940, ["105600", "413150", "252950"]),
  stats: { minutes: playedMinutes, games: games.length, finished: games.filter((game) => game.status === "done").length, perfect: perfect.length, syncedAt: NOW - 600, top: [...games].sort((a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0)).slice(0, 5).map((game) => ({ title: game.title, minutes: game.playtimeMinutes })) },
  friendCode: "LUDEXCAT", role: "member", visibility: "friends", shareTime: true, shareTop: true, hidden: false, notice: null, suspension: null,
};
let people = [
  person(2, "Nora", words.bios[0], "friend", 610, ["1145360", "367520", "504230"]),
  person(3, "Sam", words.bios[1], "friend", 1280, ["227300", "427520", "526870"]),
  person(4, "Milo", words.bios[2], "asking", 220, ["1332010", "945360"]),
];
const hub = () => ({ available: true, signedIn: true, snapshot: { me, people: { people, blocked: [] }, at: NOW }, problem: null, offline: false });

const saveCopies = new Map<string, { id: string; created: number; reason: string; size: number; files: number; kept: boolean; name: string | null }[]>();
const copiesOf = (id: string) => {
  if (!saveCopies.has(id)) {
    const last = find(id).lastPlayed;
    saveCopies.set(id, last ? [0, 3, 9].map((ago, i) => ({ id: `${id}-${i}`, created: last + 5400 - ago * DAY, reason: "auto", size: 4_200_000 - i * 210_000, files: 12 - i, kept: false, name: null })) : []);
  }
  return saveCopies.get(id)!;
};
const corrected = (id: string) => ({ history: sessions.filter((one) => one.gameId === id), playtimeMinutes: find(id).playtimeMinutes, playtimeSource: find(id).playtimeSource });
const playedGames = () => games.filter((game) => game.lastPlayed);

const disks = () => {
  const half = Math.ceil(games.length / 3);
  return [
    { letter: "C:", name: "Windows", total: 1e12, free: 0.21e12, mine: games.slice(0, half) },
    { letter: "D:", name: words.disk, total: 4e12, free: 1.38e12, mine: games.slice(half) },
  ].map(({ mine, ...disk }) => ({
    ...disk, gamesBytes: mine.reduce((total, game) => total + game.sizeOnDisk!, 0), games: mine.length, unknown: 0, low: false, ids: mine.map((game) => game.id),
    platforms: [...new Set(mine.map((game) => game.platform))].map((platform) => {
      const some = mine.filter((game) => game.platform === platform);
      return { platform, games: some.length, bytes: some.reduce((total, game) => total + game.sizeOnDisk!, 0) };
    }),
  }));
};

const session = (id: string, phase: SessionPhase) => emit("game-session", { id, phase, playtimeMinutes: find(id).playtimeMinutes, playtimeSource: find(id).playtimeSource });
const off = { state: "off", username: null, loginOpen: false, error: null };
const requirement = (kind: string, text: string) => ({ kind, text, verdict: "ok" });

const ANSWERS: Record<string, Answer> = {
  scan_library: scan,
  allow_scan: () => null,
  quick_games: () => games,
  game_sessions: () => [],
  collections: () => collections,
  settings: () => settings,
  welcome: () => null,
  welcome_done: () => null,
  whats_new: () => ({ version: __VERSION__, notes: "", due: false }),
  whats_new_done: () => null,
  available_update: () => null,
  check_update: () => null,
  launch_game: ({ id }) => {
    const game = find(id);
    tell({ did: "play", game: game.title });
    window.setTimeout(() => session(id, "running"), 1900);
    window.setTimeout(() => {
      game.lastPlayed = Math.floor(Date.now() / 1000);
      sessions = [{ gameId: id, start: game.lastPlayed - 60, secs: 60, launcher: false }, ...sessions];
      session(id, "ended");
    }, 9000);
    return Math.floor(Date.now() / 1000);
  },
  set_favorite: ({ id, value }) => {
    find(id).favorite = value;
    if (value) tell({ did: "star" });
  },
  set_hidden: ({ id, value }) => void (find(id).hidden = value),
  show_all_hidden: () => games.filter((game) => game.hidden).map((game) => ((game.hidden = false), game.id)),
  set_status: ({ id, status }) => void (find(id).status = status),
  set_hunt: ({ id }) => {
    for (const game of games) game.hunted = game.id === id;
  },
  set_note: ({ id, note }) => (find(id).note = note.trim() || null),
  set_review: ({ id, review }) => (find(id).review = review && { ...review, updated: Math.floor(Date.now() / 1000) }),
  set_aliases: ({ id, text }) => (find(id).aliases = text.split(/[,\n]/).map((one: string) => one.trim()).filter(Boolean)),
  set_launch_args: ({ id, text }) => (find(id).launchArgs = text.trim() || null),
  set_genres: ({ id, genres }) => {
    const game = find(id);
    if (game.details && genres?.length) game.details = { ...game.details, genres };
    return { details: game.details, customGenres: Boolean(genres?.length) };
  },
  rename_game: ({ id, title }) => {
    find(id).title = title;
    return { id, title, scan: scan() };
  },
  set_versions: () => null,
  genre_choices: () => [...new Set(games.flatMap((game) => game.details?.genres ?? []))].sort(),
  set_games: ({ changes }) => {
    for (const { id, edit } of changes as { id: string; edit: GameEdit }[]) {
      if (edit.kind === "status") find(id).status = edit.value;
      else if (edit.kind !== "collection") find(id)[edit.kind] = edit.value;
      else {
        const target = collection(edit.collection);
        target.games = [...target.games.filter((one) => one !== id), ...(edit.value ? [id] : [])];
      }
    }
    return collections.mine;
  },
  write_resume: ({ id, at, text }) => {
    const game = find(id);
    const now = Math.floor(Date.now() / 1000);
    const others = (game.resume?.entries ?? []).filter((one) => one.at !== at);
    game.resume = { ...game.resume, entries: [...others, ...(text.trim() ? [{ at: at ?? now, text: text.trim() }] : [])].sort((a, b) => b.at - a.at) };
    return game.resume;
  },
  quiet_resume: ({ id, value }) => (find(id).resume = { entries: find(id).resume?.entries ?? [], quiet: value }),
  play_habits: () => habitsOf(sessions),
  game_screen: () => ({ prefs: {}, refusal: words.screen, hdr: null, rate: 0, rates: [], output: null, outputs: [], changed: false }),
  create_collection: ({ name, game }) => add(name, game ? [game] : []),
  create_smart_collection: ({ name, rules }) => add(name, [], rules),
  update_smart_collection: ({ id, name, rules }) => (Object.assign(collection(id), { name, rules }), collections.mine),
  rename_collection: ({ id, name }) => ((collection(id).name = name), collections.mine),
  delete_collection: ({ id }) => (collections.mine = collections.mine.filter((one) => one.id !== id)),
  set_in_collection: ({ collection: into, id, value }) => {
    const target = collection(into);
    target.games = [...target.games.filter((one) => one !== id), ...(value ? [id] : [])];
    return collections.mine;
  },
  last_sessions: () => playedGames().map((game) => sessions.find((one) => one.gameId === game.id)),
  install_dates: () => Object.fromEntries(games.map((game, i) => [game.id, NOW - ((i * 9) % 300) * DAY])),
  edit_session: ({ id, start, secs }) => {
    const before = sessions.find((one) => one.gameId === id && one.start === start)!;
    const game = find(id);
    game.playtimeMinutes = Math.max(0, Math.round((game.playtimeMinutes ?? 0) + ((secs ?? 0) - before.secs) / 60));
    sessions = sessions.flatMap((one) => (one !== before ? [one] : secs === null ? [] : [{ ...one, secs }]));
    return corrected(id);
  },
  set_playtime: ({ id, minutes }) => {
    Object.assign(find(id), { playtimeMinutes: minutes, playtimeSource: "ludex" });
    return corrected(id);
  },
  game_history: ({ id }) => sessions.filter((one) => one.gameId === id),
  game_performance: () => [],
  recap: ({ period, back }) => recapOf(sessions, unlocks, period, back),
  recap_rarest: () => null,
  stats: () => statsOf(sessions, unlocks),
  retro: ({ back }) => retroOf(sessions, unlocks, perfect.map((one) => ({ gameId: one.gameId, completedAt: one.completedAt! })), back),
  journal: ({ before, game }) => journalOf(sessions, games, (one, day) => lists.get(one.id)!.filter((won) => won.unlockedAt && dayKey(won.unlockedAt) === day), before, game),
  showcase: () => ({
    stores: ["steam", "gog"],
    unlocked: unlocks.length,
    total: counted.reduce((total, game) => total + game.achievements!.total, 0),
    games: counted.length,
    perfect,
    rarest: [...unlocks].sort((a, b) => a.percent! - b.percent!).slice(0, 10),
    recent: [...unlocks].sort((a, b) => b.unlockedAt! - a.unlockedAt!).slice(0, 10),
    almost: counted.filter((game) => [7, 8, 9].includes(game.achievements!.unlocked)).map((game) => ({ ...game.achievements!, gameId: game.id, gameTitle: game.title })).slice(0, 6),
  }),
  game_achievements: ({ id }) => lists.get(id) ?? [],
  achievement_guides: () => ({ steam: false, key: false, guides: [], checked: NOW, error: null }),
  achievement_marks: () => ({}),
  achievement_todo: () => [],
  achievement_tips: () => null,
  game_map: ({ id }) => maps?.mapOf(find(id), lang) ?? null,
  map_save: ({ id, slot }) => maps?.saveOf(find(id), slot) ?? null,
  map_save_games: () => maps?.saveGames(shelf, lang) ?? [],
  set_map_found: ({ id, points, value }) => maps?.tickMap(id, points, value),
  open_map_help: ({ id, point, target }) => maps?.openMapHelp(find(id), point, target),
  game_clip: () => null,
  game_requirements: ({ id }) => ({
    minimum: [requirement("system", "Windows 10"), requirement("cpu", "Core i5-6600"), requirement("memory", words.memory[0]), requirement("gpu", "GeForce GTX 1060"), requirement("storage", words.memory[2])],
    recommended: [requirement("system", "Windows 11"), requirement("cpu", "Core i7-9700"), requirement("memory", words.memory[1]), requirement("gpu", "GeForce RTX 2070"), requirement("storage", words.memory[2])],
    pc: { windows: "Windows 11", cpu: "AMD Ryzen 7 7800X3D", cores: 8, threads: 16, memory: 32 * 2 ** 30, gpus: [{ name: "GeForce RTX 4070", vram: 12 * 2 ** 30 }], directx: 12, disk: { letter: "D", free: 1.38e12, game: find(id).sizeOnDisk } },
  }),
  game_mods: () => null,
  game_news: () => [],
  game_builds: () => ({ automatic: null, list: [] }),
  game_screenshots: () => [],
  all_screenshots: () => [],
  game_images: ({ id }) => (["cover", "hero", "logo"] as const).map((kind) => ({ kind, sourceUrl: find(id)[`${kind}Url`], area: null })),
  game_saves: ({ id }) => ({
    status: "ready", name: find(id).title, registry: false, shared: false, emulator: null, dir: settings.savesDir, auto: settings.autoSaves, copies: copiesOf(id),
    locations: [{ path: `C:\\Users\\Alex\\Saved Games\\${find(id).title.replace(/[^\w ]/g, "")}`, size: 4_200_000, files: 12 }],
  }),
  backup_saves: ({ id }) => {
    const copy = { id: `${id}-${Date.now()}`, created: Math.floor(Date.now() / 1000), reason: "manual", size: 4_200_000, files: 12, kept: false, name: null };
    copiesOf(id).unshift(copy);
    return { copy, unchanged: false };
  },
  keep_save_copy: ({ id, backupId, kept, name }) => {
    Object.assign(copiesOf(id).find((copy) => copy.id === backupId)!, { kept, name: (kept && name.trim()) || null });
    return copiesOf(id);
  },
  delete_save_copy: ({ id, backupId }) => {
    saveCopies.set(id, copiesOf(id).filter((copy) => copy.id !== backupId));
    return copiesOf(id);
  },
  restore_saves: () => ({ restored: 12, safety: null }),
  saves_overview: () => ({
    status: "ready", dir: settings.savesDir, auto: settings.autoSaves,
    games: playedGames().slice(0, 18).map((game) => ({ id: game.id, title: game.title, locations: 1, size: 4_200_000, copies: copiesOf(game.id).length, lastCopy: copiesOf(game.id)[0].created, registry: false })),
  }),
  storage: () => ({
    disks: disks(), measuring: false,
    candidates: playedGames().filter((game) => game.lastPlayed! < NOW - 200 * DAY).map((game) => ({ id: game.id, title: game.title, platform: game.platform, bytes: game.sizeOnDisk, lastPlayed: game.lastPlayed, launcherDates: true, drive: "D:", uninstall: true })),
  }),
  move_game_status: () => null,
  wishlist: () => wishes,
  wishlist_search: ({ text }) => FINDS.filter((hit) => hit.title.toLowerCase().includes(text.trim().toLowerCase())).map((hit) => ({ ...hit, wished: wishes.items.some((one) => one.appid === hit.appid) })),
  wishlist_add: ({ appid }) => {
    const hit = FINDS.find((one) => one.appid === appid);
    if (hit && !wishes.items.some((one) => one.appid === appid)) wishes.items.unshift({ ...wish(hit), added: NOW });
    return wishes;
  },
  wishlist_remove: ({ appid }) => ((wishes.items = wishes.items.filter((one) => one.appid !== appid)), wishes),
  wishlist_compare: () => [],
  discover_plan: ({ likes }) => ({ on: settings.discover, searches: (likes as string[]).slice(0, 5).map((id) => ({ id, tags: find(id).details!.tags.slice(0, 2) })) }),
  discover: () => ({
    finds: ideas.filter((idea) => !skipped.has(idea.appid)).map((idea) => ({ ...idea, wished: wishes.items.some((one) => one.appid === idea.appid) })),
    checked: NOW - 3600, partial: false, skipped: skipped.size,
  }),
  discover_skip: ({ appid, value }) => (value ? skipped.add(appid) : skipped.delete(appid), skipped.size),
  discover_skip_none: () => skipped.clear(),
  epic_free_games: () => ({ items: [], checked: NOW, loading: false, off: false }),
  giveaways: () => ({ items: [], checked: NOW, loading: false, off: false }),
  ggdeals_key: () => ({ saved: false }),
  griddb_key: () => ({ saved: false }),
  gog_account: () => off,
  epic_account: () => off,
  steam_key: () => ({ state: "off", error: null }),
  gog_library: () => ({ account: off, games: [], owned: 0, checked: null, error: null, job: null }),
  epic_library: () => ({ account: off, games: [], owned: 0, checked: null, error: null, launcher: true }),
  steam_owned: () => ({
    key: { state: "off", error: null }, source: "local", owned: 41, checked: NOW, error: null, steam: true,
    games: NOT_INSTALLED.map((id) => ({ ...card(id), id: Number(id) })),
  }),
  local_owned: ({ store }) => ({ store, state: "absent", games: [], owned: 0, elsewhere: 0, updated: null, launcher: false }),
  emulation_info: () => {
    const retro = games.filter((game) => game.emulation).map((game) => game.emulation!);
    return {
      scanned: true, romDirs: [], folders: [{ path: "D:\\Roms", origin: "user", emulator: null, found: true }],
      emulators: retro.map((one) => ({ key: one.emulatorKey, name: one.emulator, path: `C:\\Emu\\${one.emulator}`, systems: [one.system] })),
      systems: retro.map((one) => ({ id: one.system, name: one.systemName, games: 1, emulators: [{ key: one.emulatorKey, name: one.emulator }], chosen: null })),
    };
  },
  game_folders: () => [{ key: "f1", path: "D:\\Jeux", chosen: true, found: true }],
  find_games: () => [],
  data_copies: () => [1, 2, 3].map((ago) => dayKey(NOW - ago * DAY)),
  data_location: () => ({
    root: "", missing: false, cacheDir: "C:\\Users\\Alex\\AppData\\Local\\com.ludex.app", cacheBytes: 4.1e8, copiesDir: settings.savesDir, copiesBytes: 2.1e8, copiesSeparate: false,
    keptDir: "C:\\Users\\Alex\\AppData\\Roaming\\com.ludex.app", keptBytes: 2.4e6, defaultCache: "", defaultCopies: "", picked: null, preview: false,
    disks: disks().map((disk) => ({ mount: `${disk.letter}\\`, letter: disk.letter, name: disk.name, total: disk.total, free: disk.free, removable: false, system: disk.letter === "C:", current: disk.letter === "C:", target: `${disk.letter}\\Ludex` })),
  }),
  friends: () => ({ name: profile.name, options: { playtime: true, progress: true, achievements: true, unlisted: false }, friends: [] }),
  profile: () => profile,
  save_profile: (next) => Object.assign(profile, next),
  hub,
  hub_refresh: hub,
  hub_invite_needed: () => true,
  hub_my_guides: () => [],
  hub_game_guides: () => [],
  hub_find: () => null,
  hub_game_reviews: ({ id }) => reviews.ofGame(id),
  hub_friend_reviews: reviews.ofFriends,
  hub_member_reviews: ({ member }) => reviews.ofMember(people.find((one) => one.id === member)?.name ?? null),
  hub_my_review: () => null,
  hub_vote_review: ({ review, useful }) => reviews.vote(review, useful),
  hub_update_profile: ({ profile: next }) => (Object.assign(me, next), hub()),
  hub_friend: ({ id, action }) => {
    people = action === "accept" ? people.map((one) => (one.id === id ? { ...one, relation: "friend" as const } : one)) : people.filter((one) => one.id !== id);
    return hub();
  },
  set_theme: ({ theme: next }) => {
    settings.customTheme = null;
    tell({ did: "theme", theme: next });
    return change("theme", next);
  },
  set_accent: ({ accent }) => change("accent", accent),
  set_text_size: ({ size }) => change("textSize", size),
  set_motion: ({ motion }) => change("motion", motion),
  set_couch_backdrop: ({ backdrop }) => change("couchBackdrop", backdrop),
  window_set_couch_fullscreen: ({ value }) => change("couchFullscreen", value),
  set_notification: ({ kind, value }) => change("notifications", { ...settings.notifications, [kind]: value }),
  set_store_watch: ({ kind, value }) => change(({ giveaways: "watchGiveaways", prices: "watchPrices", keyshops: "showKeyshops", discover: "discover" } as const)[kind as "prices"], value),
  set_ask_resume: ({ value }) => change("askResume", value),
  set_country: ({ country }) => change("country", country),
  set_launch_at_startup: ({ value }) => change("launchAtStartup", value),
  set_keep_in_tray: ({ value }) => change("keepInTray", value),
  set_discord_hide_name: ({ value }) => change("discordHideName", value),
  set_discord_presence: ({ value }) => change("discordPresence", value),
  set_video_clips: ({ value }) => change("videoClips", value),
  set_launch_screen: ({ value }) => change("launchScreen", value),
  set_beta_updates: ({ value }) => change("betaUpdates", value),
  set_auto_saves: ({ value }) => void change("autoSaves", value),
  set_language: ({ language }) => {
    settings.languageResolved = language === "system" ? lang : language;
    change("language", language);
    return scan();
  },
  save_custom_theme: ({ theme: made }) => {
    const saved = { ...made, id: made.id ?? `theme-${Date.now()}` };
    settings.customTheme = saved.id;
    return change("customThemes", [...settings.customThemes.filter((one) => one.id !== saved.id), saved]);
  },
  delete_custom_theme: ({ id }) => {
    if (settings.customTheme === id) settings.customTheme = null;
    return change("customThemes", settings.customThemes.filter((one) => one.id !== id));
  },
  set_custom_theme: ({ id }) => change("customTheme", id),
  pause_quick_shortcut: () => null,
  window_minimize: () => tell({ leave: true }),
  window_close: () => tell({ leave: true }),
  window_toggle_maximize: () => tell({ full: true }),
  window_enter_couch: () => tell({ did: "couch" }),
  window_leave_couch: () => null,
  window_couch_fullscreen: () => null,
  "plugin:event|listen": ({ event, handler }) => (listeners.push({ event, handler }), handler),
  "plugin:event|unlisten": () => null,
  "plugin:window|is_maximized": () => false,
  "plugin:window|is_fullscreen": () => false,
  "plugin:window|is_focused": () => true,
  "plugin:window|is_visible": () => true,
  "plugin:window|is_minimized": () => false,
};

const missing = new Set<string>();

Object.assign(window, {
  __LUDEX_MISSING__: missing,
  __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
  __TAURI_INTERNALS__: {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
    transformCallback: (callback: (event: unknown) => void) => (calls.set(++lastCall, callback), lastCall),
    unregisterCallback: (id: number) => void calls.delete(id),
    convertFileSrc: (path: string) => path,
    invoke: async (command: string, args: Args = {}) => {
      const answer = ANSWERS[command];
      if (answer) return structuredClone(answer(args) ?? null);
      if (command.startsWith("plugin:")) return null;
      missing.add(command);
      throw words.refused;
    },
  },
});

export const opened = () => {
  tell({ ready: true });
  if (asked.has("couch")) document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "F11", bubbles: true }));
};
