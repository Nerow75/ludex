import { MOOD_LABEL, MOODS, PLATFORM_LABEL, STATUS_LABEL, STATUSES, type Game, type Mood, type Platform, type SmartRules, type Status } from "./api";
import { genreLabel } from "./format";
import { neverPlayed } from "./home";
import { t } from "./i18n";
import { achievementPercent, libraryTags, storyMinutes } from "./library";
import { formatScore, scoreOf } from "./review";
import { matchesRules, NO_RULES } from "./smart";
import { onPlatform, versionPlatforms } from "./versions";

export type PartKind = "played" | "status" | "favorite" | "mood" | "solo" | "controller" | "length" | "score" | "success" | "age" | "size" | "platform" | "genre" | "tag" | "playtime" | "like" | "taste";

export interface Meaning {
  id: string;
  kind: PartKind;
  label: string;
  test: (game: Game, now: number) => boolean;
  rules?: Partial<SmartRules>;
  weak?: boolean;
  known?: (game: Game) => boolean;
}

export const PHRASE_IDS = [
  "never", "dormant", "recent", "done", "unfinished", "playing", "todo", "dropped", "favorite", "chill", "intense", "story", "friends", "solo", "controller", "short", "long", "rated", "platinum", "almost", "retro", "fresh", "light",
] as const;
export type PhraseId = (typeof PHRASE_IDS)[number];

export const SHORT_HOURS = 10;
export const BRIEF_HOURS = 5;
export const MEDIUM_HOURS = 20;
export const LONG_HOURS = 40;
export const EPIC_HOURS = 80;
const RETRO_YEAR = 2005;
const FRESH_YEARS = 2;
const LIGHT_BYTES = 5 * 1024 ** 3;
const GOOD_SCORE = 80;
const ALMOST_PERCENT = 70;
const DAY = 86_400;

const hasSheet = (g: Game) => g.details !== null;
const byRules = (rules: Partial<SmartRules>) => (g: Game, now: number) => matchesRules(g, { ...NO_RULES, ...rules }, now);
const yearOf = (g: Game) => (g.details?.releaseDate ? new Date(g.details.releaseDate * 1000).getUTCFullYear() : null);

const FORMS: Record<PhraseId | "ever" | "brief" | "medium" | "epic" | "unrated", string[]> = {
  never: ["jamais lance", "jamais joue", "jamais commence", "jamais ouvert", "jamais touche", "jamais essaye", "pas encore lance", "pas encore joue", "pas encore commence", "pas joue", "pas lance", "pas commence", "non joue", "never played", "never launched", "never started", "unplayed", "not played", "not started", "not played yet", "havent played", "havent started"],
  dormant: ["pas joue depuis longtemps", "pas lance depuis longtemps", "pas touche depuis longtemps", "oublie", "delaisse", "a reprendre", "not played in a while", "not played for a while", "havent played in a while", "forgotten"],
  recent: ["joue recemment", "recemment joue", "joue ce mois ci", "recently played", "played recently", "played this month"],
  ever: ["deja joue", "deja lance", "already played", "played before"],
  done: ["termine", "fini", "finished", "completed", "beaten"],
  unfinished: ["pas fini", "pas termine", "pas encore fini", "pas encore termine", "jamais fini", "jamais termine", "non termine", "inacheve", "unfinished", "not finished", "not completed", "never finished", "havent finished"],
  playing: ["en cours", "commence", "in progress", "playing now", "currently playing"],
  todo: ["a faire", "a jouer", "to do", "to play", "backlog"],
  dropped: ["abandonne", "laisse tomber", "abandoned", "dropped"],
  favorite: ["favori", "prefere", "favorite", "favourite", "coup de coeur"],
  chill: ["chill", "detente", "detendu", "me detendre", "se detendre", "relax", "relaxant", "tranquille", "calme", "reposant", "zen", "cosy", "cozy", "sans stress", "relaxing", "calm", "peaceful"],
  intense: ["intense", "nerveux", "difficile", "dur", "exigeant", "challenge", "adrenaline", "hard", "difficult", "challenging"],
  story: ["histoire", "scenario", "narratif", "bonne histoire", "belle histoire", "story", "good story", "great story", "story rich", "narrative", "story driven"],
  friends: ["entre amis", "avec des amis", "avec mes amis", "avec un ami", "entre potes", "avec des potes", "avec mes potes", "avec un pote", "a plusieurs", "a deux", "a 2", "en couple", "coop", "co op", "cooperatif", "cooperation", "with friends", "with a friend", "together", "cooperative", "party game"],
  solo: ["solo", "seul", "tout seul", "un joueur", "single player", "singleplayer", "alone", "by myself"],
  controller: ["manette", "a la manette", "avec une manette", "avec manette", "controller", "gamepad", "with a controller", "with controller"],
  short: ["court", "rapide", "vite fini", "pas long", "short", "quick", "not long"],
  brief: ["tres court", "tres rapide", "very short", "really short"],
  medium: ["pas trop long", "pas tres long", "not too long", "not very long"],
  long: ["long", "longue", "long game", "lengthy"],
  epic: ["tres long", "tres longue", "very long", "really long"],
  rated: ["bien note", "mieux note", "mes meilleurs", "que j ai adore", "que j ai aime", "well rated", "top rated", "best rated", "i loved", "that i loved", "that i liked"],
  unrated: ["pas note", "sans note", "non note", "not rated", "unrated"],
  platinum: ["platine", "100 %", "a 100 %", "platinum", "100 % completed"],
  almost: ["presque platine", "bientot platine", "presque 100 %", "presque a 100 %", "almost platinum", "almost 100 %"],
  retro: ["retro", "vieux", "vieille", "ancien", "old", "old school", "oldschool", "classics"],
  fresh: ["nouveau", "nouveaute", "sorti recemment", "recent", "new", "newest", "recently released"],
  light: ["leger", "petite taille", "lightweight", "small size"],
};

const GENRES: Record<string, string[]> = {
  Action: ["action"],
  Aventure: ["aventure", "adventure"],
  Stratégie: ["strategie", "strategy", "tactique", "tactical", "strategique"],
  RPG: ["rpg", "jdr", "jeu de role", "role playing", "role playing game"],
  Simulation: ["simulation", "simulateur", "simu", "simulator", "sim"],
  Sport: ["sport", "sportif", "football", "foot", "soccer"],
  Course: ["course", "jeu de course", "racing", "voiture", "car", "race"],
  Occasionnel: ["occasionnel", "casual"],
  "Massivement multijoueur": ["massivement multijoueur", "mmo", "mmorpg", "massively multiplayer"],
};

const CONCEPTS: { forms: string[]; tags: string[] }[] = [
  { forms: ["fps", "tir", "jeu de tir", "shooter", "first person shooter"], tags: ["fps", "tir", "shooter"] },
  { forms: ["horreur", "epouvante", "peur", "qui fait peur", "faire peur", "flippant", "effrayant", "horror", "scary", "spooky"], tags: ["horreur", "horror"] },
  { forms: ["survie", "survival"], tags: ["survie", "survival"] },
  { forms: ["plateforme", "plateformer", "platformer", "platform"], tags: ["plateforme", "platformer"] },
  { forms: ["enigme", "puzzle", "casse tete", "reflexion", "puzzle game"], tags: ["enigme", "casse tete", "puzzle"] },
  { forms: ["monde ouvert", "open world"], tags: ["monde ouvert", "open world"] },
  { forms: ["roguelike", "roguelite", "rogue like", "rogue lite"], tags: ["roguelike", "roguelite", "rogue like", "rogue lite"] },
  { forms: ["souls like", "soulslike", "type souls", "de type souls"], tags: ["type souls", "souls like", "soulslike"] },
  { forms: ["gestion", "tycoon", "management"], tags: ["gestion", "management", "tycoon"] },
  { forms: ["construction", "city builder", "construire", "building"], tags: ["construction", "city builder", "building", "base building"] },
  { forms: ["carte", "jeu de cartes", "deckbuilder", "deck builder", "deckbuilding", "card game"], tags: ["carte", "jeu de cartes", "deckbuilding", "card game", "card battler"] },
  { forms: ["combat", "baston", "jeu de combat", "fighting", "fighting game"], tags: ["combat", "jeu de combat", "fighting"] },
  { forms: ["infiltration", "furtif", "discretion", "stealth"], tags: ["infiltration", "stealth"] },
  { forms: ["inde", "independant", "jeu inde", "indie"], tags: ["inde", "independant", "indie"] },
  { forms: ["multijoueur", "multi", "en ligne", "online", "multiplayer"], tags: ["multijoueur", "multiplayer", "en ligne", "online", "coop en ligne", "online co op"] },
  { forms: ["pvp", "jcj", "competitif", "competitive"], tags: ["jcj", "pvp", "competitif", "competitive"] },
  { forms: ["science fiction", "sf", "sci fi", "espace", "space"], tags: ["science fiction", "sci fi", "espace", "space"] },
  { forms: ["fantasy", "fantastique", "heroic fantasy"], tags: ["fantasy", "fantastique", "heroic fantasy", "dark fantasy"] },
  { forms: ["anime", "manga"], tags: ["anime"] },
  { forms: ["vr", "realite virtuelle", "virtual reality"], tags: ["vr", "realite virtuelle"] },
  { forms: ["zombie"], tags: ["zombie"] },
  { forms: ["medieval", "moyen age"], tags: ["medieval"] },
  { forms: ["pixel art", "pixel", "pixelise"], tags: ["pixel", "graphismes pixelises", "pixel graphics"] },
  { forms: ["bac a sable", "sandbox"], tags: ["bac a sable", "sandbox"] },
  { forms: ["guerre", "militaire", "war", "military"], tags: ["guerre", "militaire", "war", "military"] },
];

const LAUNCHERS: Partial<Record<Platform, string[]>> = {
  epic: ["epic", "epic games"],
  ubisoft: ["uplay", "ubisoft connect"],
  ea: ["ea app", "origin"],
  xbox: ["xbox", "game pass", "gamepass"],
  battlenet: ["battlenet"],
  amazon: ["amazon", "prime gaming"],
  itch: ["itch"],
  gog: ["gog galaxy"],
  emulation: ["emulateur", "emule", "emulated", "emulator", "emulation"],
};
const UNCLEAR: readonly Platform[] = ["other", "arc", "meta", "legacy", "minecraft"];

export const TASTE_FORMS = [
  "surprends moi", "surprend moi", "surprise", "conseille moi", "conseil", "conseille", "recommande", "recommande moi", "recommandation", "propose", "propose moi", "suggestion", "quoi jouer", "a quoi jouer", "que jouer", "quoi lancer", "pour moi", "mes gouts", "selon mes gouts", "idee", "surprise me", "recommend", "recommended", "recommendation", "suggest", "suggest me", "what to play", "what should i play", "for me", "my taste", "for my taste", "idea",
];
export const LIKE_FORMS = [
  "comme", "similaire a", "similaire", "semblable a", "dans le style de", "dans le genre de", "du style de", "style", "qui ressemble a", "ressemblant a", "proche de", "like", "similar to", "similar", "same as", "in the style of", "close to",
];

const elided = /^(?:d|l|j|s|n|m|t|qu)['’](?=.)/;
export const wordOf = (raw: string): string => raw.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ı/g, "i").replace(elided, "").replace(/['’`´]/g, "");

export interface Token {
  word: string;
  stem: string;
  from: number;
  to: number;
}

export function stemOf(word: string): string {
  const singular = (word.length > 3 ? word.replace(/[sx]$/, "") : word).replace(/ee$/, "e");
  return singular.length > 4 ? singular.replace(/e$/, "") : singular;
}

export function tokenize(text: string): Token[] {
  return [...text.matchAll(/\p{N}+|[\p{L}\p{M}]+(?:['’`´][\p{L}\p{M}]+)*|[<>+%/]/gu)].map((m) => {
    const word = wordOf(m[0]);
    return { word, stem: stemOf(word), from: m.index, to: m.index + m[0].length };
  });
}

export const phraseKey = (text: string): string => tokenize(text).map((x) => x.stem).join(" ");

export interface LikeForms {
  before: ReadonlySet<string>;
  after: ReadonlySet<string>;
}

export function likeForms(): LikeForms {
  const before = new Set<string>();
  const after = new Set<string>();
  for (const text of [t.common.understood.tryLike("0"), t.common.understood.like("0")]) {
    const [head, tail] = text.split("0").map(phraseKey);
    if (head) before.add(head);
    else if (tail) after.add(tail);
  }
  return { before, after };
}

export type Lexicon = ReadonlyMap<string, Meaning>;

function phrases(): Record<PhraseId | "ever" | "brief" | "medium" | "epic" | "unrated", Meaning> {
  const played = t.common.smart.played;
  const smart = t.common.smart;
  const text = t.common.understood;
  const rule = (id: string, kind: PartKind, label: string, rules: Partial<SmartRules>, more: Partial<Meaning> = {}): Meaning => ({ id, kind, label, rules, test: byRules(rules), ...more });
  const status = (s: Status) => rule(`status:${s}`, "status", STATUS_LABEL[s], { statuses: [s] });
  const mood = (m: Mood) => rule(`mood:${m}`, "mood", MOOD_LABEL[m], { moods: [m] }, { weak: true, known: hasSheet });
  const length = (rules: Partial<SmartRules>, label: string) => rule("length", "length", label, rules, { weak: true, known: (g) => storyMinutes(g) !== null });
  return {
    never: rule("played:never", "played", played.never, { played: "never" }),
    dormant: rule("played:dormant", "played", played.dormant, { played: "dormant" }),
    recent: rule("played:recent", "played", played.recent, { played: "recent" }),
    ever: rule("played:ever", "played", played.ever, { played: "ever" }),
    done: status("done"),
    playing: status("playing"),
    todo: status("todo"),
    dropped: status("dropped"),
    unfinished: { id: "unfinished", kind: "status", label: text.unfinished, test: (g) => g.status !== "done" && !neverPlayed(g) },
    favorite: { id: "favorite", kind: "favorite", label: text.favorite, test: (g) => g.favorite },
    chill: mood("chill"),
    intense: mood("intense"),
    story: mood("story"),
    friends: mood("friends"),
    solo: { id: "solo", kind: "solo", label: text.solo, weak: true, known: hasSheet, test: (g) => hasSheet(g) && !g.details!.moods.includes("friends") },
    controller: { id: "controller", kind: "controller", label: text.controller, known: hasSheet, test: (g) => !!g.details?.controller },
    short: length({ storyMax: SHORT_HOURS }, smart.storyMax(SHORT_HOURS)),
    brief: length({ storyMax: BRIEF_HOURS }, smart.storyMax(BRIEF_HOURS)),
    medium: length({ storyMax: MEDIUM_HOURS }, smart.storyMax(MEDIUM_HOURS)),
    long: length({ storyMin: LONG_HOURS }, smart.storyMin(LONG_HOURS)),
    epic: length({ storyMin: EPIC_HOURS }, smart.storyMin(EPIC_HOURS)),
    rated: rule("score", "score", smart.scoreMin(formatScore(GOOD_SCORE)), { scoreMin: GOOD_SCORE }),
    unrated: { id: "unrated", kind: "score", label: text.unrated, test: (g) => scoreOf(g) === null },
    platinum: { id: "platinum", kind: "success", label: text.platinum, test: (g) => achievementPercent(g) === 100 },
    almost: {
      id: "almost",
      kind: "success",
      label: text.almost,
      test: (g) => {
        const percent = achievementPercent(g);
        return percent !== null && percent >= ALMOST_PERCENT && percent < 100;
      },
    },
    retro: { id: "retro", kind: "age", label: text.retro, weak: true, test: (g) => g.emulation !== null || (yearOf(g) ?? RETRO_YEAR) < RETRO_YEAR },
    fresh: { id: "fresh", kind: "age", label: text.fresh, weak: true, test: (g, now) => (g.details?.releaseDate ?? 0) > now - FRESH_YEARS * 365 * DAY },
    light: { id: "light", kind: "size", label: text.light, weak: true, test: (g) => !!g.sizeOnDisk && g.sizeOnDisk <= LIGHT_BYTES },
  };
}

const hasPhrase = (key: string, phrase: string) => ` ${key} `.includes(` ${phrase} `);

export function makeLexicon(games: readonly Game[]): Lexicon {
  const known = new Map<string, Meaning>();
  const add = (forms: readonly string[], meaning: Meaning) => {
    for (const form of forms) {
      const key = phraseKey(form);
      if (key && !known.has(key)) known.set(key, meaning);
    }
  };
  const own = phrases();
  for (const [id, meaning] of Object.entries(own) as [keyof typeof own, Meaning][]) add(FORMS[id], meaning);
  for (const id of PHRASE_IDS) add([t.common.searchPhrase[id]], own[id]);
  for (const s of STATUSES) add([STATUS_LABEL[s]], own[s]);
  for (const m of MOODS) add([MOOD_LABEL[m]], own[m]);

  for (const [genre, forms] of Object.entries(GENRES)) {
    const rules = { genres: [genre] };
    add([...forms, genreLabel(genre)], { id: `genre:${genre}`, kind: "genre", label: genreLabel(genre), rules, test: byRules(rules), known: hasSheet });
  }

  const visible = games.filter((g) => !g.hidden && !g.isTool);
  const tags = libraryTags(visible).map(({ name }) => ({ name, key: phraseKey(name) }));
  const tagged = (names: string[], label: string): Meaning => {
    const rules = { tags: names };
    return { id: `tag:${label}`, kind: "tag", label, rules, test: byRules(rules), known: hasSheet };
  };
  for (const { forms, tags: wanted } of CONCEPTS) {
    const keys = wanted.map(phraseKey);
    const names = tags.filter((x) => keys.some((k) => hasPhrase(x.key, k))).map((x) => x.name);
    if (names.length) add(forms, tagged(names, names[0]));
  }
  for (const { name } of tags) add([name], tagged([name], name));

  const launchers = new Set(visible.flatMap((g) => [...versionPlatforms(g)]));
  for (const p of launchers) {
    if (UNCLEAR.includes(p)) continue;
    add([PLATFORM_LABEL[p], ...(LAUNCHERS[p] ?? [])], { id: `platform:${p}`, kind: "platform", label: PLATFORM_LABEL[p], rules: { platforms: [p] }, test: (g) => onPlatform(g, p) });
  }
  return known;
}
