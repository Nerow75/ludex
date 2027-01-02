import type { Motion, TextSize } from "./accessibility";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { live, t, type Lang, type LanguageSetting } from "./i18n";
import type { CustomTheme } from "./customTheme";
import type { Editions } from "./editions";
import type { VersionPrefs } from "./versions";

export type Platform = "steam" | "epic" | "gog" | "ubisoft" | "rockstar" | "xbox" | "riot" | "battlenet" | "ea" | "amazon" | "itch" | "heroic" | "minecraft" | "hoyoplay" | "wargaming" | "humble" | "indiegala" | "legacy" | "gamejolt" | "meta" | "bigfish" | "arc" | "plarium" | "stove" | "dmm" | "nexon" | "gameforge" | "viveport" | "googleplay" | "wegame" | "geforcenow" | "moonlight" | "emulation" | "other";
export type PlaytimeSource = "launcher" | "ludex";
/** `detecting` : lancé, le jeu n'est pas encore visible ; `running` : en jeu ; `ended` : terminé. */
export type SessionPhase = "detecting" | "running" | "ended";

export const PLATFORMS: readonly Platform[] = ["steam", "epic", "gog", "ubisoft", "ea", "battlenet", "rockstar", "xbox", "riot", "amazon", "itch", "heroic", "minecraft", "hoyoplay", "wargaming", "humble", "indiegala", "legacy", "gamejolt", "meta", "bigfish", "arc", "plarium", "stove", "dmm", "nexon", "gameforge", "viveport", "googleplay", "wegame", "geforcenow", "moonlight", "emulation", "other"];

/** Ambiance tirée des tags Steam et des catégories de la boutique (`moods.rs`). */
export type Mood = "chill" | "intense" | "story" | "friends";
export const MOODS: readonly Mood[] = ["chill", "intense", "story", "friends"];
/** Libellés dans la langue actuelle (relus à chaque accès). */
export const MOOD_LABEL: Record<Mood, string> = live(() => t.common.mood);

/** Prise en charge de la manette annoncée par la boutique Steam. */
export type ControllerSupport = "full" | "partial";

/** Fiche lue sur la boutique Steam pour les jeux dont on connaît l'appid. */
export interface GameDetails {
  /** Du plus voté au moins voté, trois au plus. */
  genres: string[];
  /** Tags Steam en français, du plus voté au moins voté, dix au plus (genres compris). */
  tags: string[];
  moods: Mood[];
  /** `null` : la boutique n'en dit rien. */
  controller: ControllerSupport | null;
  developers: string[];
  publishers: string[];
  /** Première sortie (secondes Unix). */
  releaseDate: number | null;
  description: string | null;
  wiki: { lang: "fr" | "en" } | null;
}

/** Durées moyennes HowLongToBeat, en minutes (`null` : pas assez de joueurs). */
export interface Hltb {
  /** Nom du jeu sur HowLongToBeat. */
  name: string;
  /** Histoire principale. */
  main: number | null;
  /** Histoire et extras. */
  plus: number | null;
  /** Tout à 100 %. */
  full: number | null;
}

/** Boutique d'où viennent les succès d'un jeu (cache local de Steam, ou compte GOG connecté). */
export type AchievementStore = "steam" | "gog" | "epic" | "manual";
/** Succès débloqués sur le total (Steam : cache local ; GOG : compte connecté). */
export interface Achievements {
  store: AchievementStore;
  unlocked: number;
  total: number;
  /** Date du dernier succès débloqué (secondes Unix). */
  lastUnlocked: number | null;
}

/**
 * État de l'installation chez le launcher (Steam, Epic). Le jeu reste lançable :
 * le launcher termine la mise à jour au lancement. `progress` en %, `null` si inconnue.
 */
export type InstallState =
  | { kind: "ready" }
  | { kind: "update_required" }
  | { kind: "queued" }
  | { kind: "updating"; progress: number | null }
  | { kind: "paused"; progress: number | null }
  | { kind: "incomplete" };

export interface Game {
  id: string;
  title: string;
  platform: Platform;
  platformId: string;
  installDir: string | null;
  coverUrl: string | null;
  /** Icône de l'exécutable, pour la jaquette générée. */
  iconUrl: string | null;
  heroUrl: string | null;
  logoUrl: string | null;
  /** Dernière session (secondes Unix), launcher ou Ludex. */
  lastPlayed: number | null;
  /** Taille sur le disque, en octets. */
  sizeOnDisk: number | null;
  /** Temps de jeu en minutes, `null` si personne ne l'a mesuré. */
  playtimeMinutes: number | null;
  /** Chiffre du launcher (Steam, GOG Galaxy) ou sessions mesurées par Ludex : jamais additionnés. */
  playtimeSource: PlaytimeSource | null;
  launcherTracksPlaytime?: boolean;
  /** `null` : pas de succès, ou progression inconnue (Steam seulement pour l'instant). */
  achievements: Achievements | null;
  /** Mise à jour ou téléchargement en attente, `ready` sinon. */
  installState: InstallState;
  /** Débit du téléchargement en cours, posé par le front depuis `game-install` (jamais par le scan). */
  download?: DownloadRate;
  /** Application plutôt qu'un jeu (masquée par défaut). */
  isTool: boolean;
  /** Ajouté à la main (« Autres ») : il peut être retiré. */
  manual: boolean;
  favorite: boolean;
  hidden: boolean;
  launchLabel: string;
  /** Genres, studio, éditeur, sortie et description ; `null` tant qu'inconnus. Genres corrigés par l'utilisateur compris. */
  details: GameDetails | null;
  /** Les genres de `details` sont ceux choisis par l'utilisateur, pas ceux de Steam. */
  customGenres: boolean;
  /** Alias de recherche choisis par l'utilisateur (nettoyés côté Rust), cherchés comme le titre. */
  aliases: string[];
  /** Images choisies par l'utilisateur, qui priment sur celles du launcher. */
  customArt: ArtKind[];
  /** Progression choisie par l'utilisateur, `null` : aucun statut. */
  status: Status | null;
  /** Note perso, `null` : aucune. */
  note: string | null;
  review: Review | null;
  resume?: Notebook;
  /** Durée de vie (HowLongToBeat) ; `null` tant qu'inconnue. */
  hltb: Hltb | null;
  /** Options de lancement choisies par l'utilisateur (validées côté Rust), `null` : aucune. */
  launchArgs: string | null;
  /** Pourquoi ce jeu ne peut pas recevoir d'options, `null` s'il le peut. */
  launchArgsRefusal: string | null;
  /** Jeu d'émulateur : console et émulateur qui le lance ; `null` pour les autres. */
  emulation: EmuInfo | null;
  version: string | null;
  builds: number;
  link: string | null;
  separate: boolean;
  preferred: boolean;
  /** Jeu que le joueur veut platiner : un seul à la fois. */
  hunted?: boolean;
  versions?: readonly Game[];
}

/** Console et émulateur d'un jeu d'émulateur (`library/emulation`). */
export interface EmuInfo {
  /** Identifiant de la console (`gba`, `switch`…). */
  system: string;
  systemName: string;
  emulator: string;
  emulatorKey: string;
}

/** Progression d'un jeu : valeur fermée, vérifiée côté Rust. */
export type Status = "todo" | "playing" | "done" | "dropped";
/** Ordre des colonnes de « Progression » et des boutons de la fiche. */
export const STATUSES: readonly Status[] = ["todo", "playing", "done", "dropped"];
export const STATUS_LABEL: Record<Status, string> = live(() => t.common.status);

/** Parties demandées par une collection automatique (`collections.rs`). */
export type Played = "never" | "ever" | "recent" | "dormant";
/** Critères d'une collection automatique, nettoyés côté Rust. Liste vide ou `null` : critère pas utilisé. */
export interface SmartRules {
  genres: string[];
  tags: string[];
  moods: Mood[];
  platforms: Platform[];
  /** `none` : jeux sans statut. */
  statuses: (Status | "none")[];
  played: Played | null;
  /** Durée de l'histoire (HowLongToBeat), en heures, bornes comprises. */
  storyMin: number | null;
  storyMax: number | null;
  scoreMin?: number | null;
  /** Valeurs exclues : une seule suffit à écarter le jeu. */
  notGenres: string[];
  notTags: string[];
  notMoods: Mood[];
  notStatuses: (Status | "none")[];
}

export type Criterion = "story" | "gameplay" | "visuals" | "sound" | "atmosphere" | "content";
export interface Review {
  scores: Partial<Record<Criterion, number>>;
  overall?: number | null;
  text?: string | null;
  spoiler?: string | null;
  updated: number;
}

export interface ResumeEntry {
  at: number;
  text: string;
}
export interface Notebook {
  entries: ResumeEntry[];
  quiet?: boolean;
}

/** Collection : nom et ids des jeux, dans l'ordre d'ajout. */
export interface Collection {
  id: string;
  name: string;
  games: string[];
  /** Collection automatique : ses critères remplacent `games`, vide (`lib/smart.ts` choisit les jeux). */
  rules?: SmartRules;
}
/** Collections de l'utilisateur, et celles du client Steam (lecture seule). */
export interface CollectionsInfo {
  mine: Collection[];
  steam: Collection[];
}

/** Image d'un jeu que l'utilisateur peut remplacer : jaquette ou image de fond. */
export type ArtKind = "cover" | "hero" | "logo";

export interface SourceReport {
  platform: Platform;
  installed: boolean;
  count: number;
  error: string | null;
  /** Désactivé dans les Paramètres : ses jeux (`count`) sont écartés de la bibliothèque. */
  disabled: boolean;
}

export interface ScanResult {
  games: Game[];
  sources: SourceReport[];
  /** Premier affichage du démarrage : EA, Battle.net et « Autres » encore en lecture (absents de
   * `games` et `sources`), complément annoncé par `library-changed`. */
  partial: boolean;
  remembered: boolean;
  waiting?: boolean;
}

/** Session d'un jeu suivi par Ludex, lancé d'ici ou non. Le temps de jeu n'accompagne que les mises à jour du cumul. */
export interface SessionEvent {
  id: string;
  phase: SessionPhase;
  playtimeMinutes: number | null;
  playtimeSource: PlaytimeSource | null;
  finishedSecs?: number;
}

export const PLATFORM_LABEL: Record<Platform, string> = live(() => t.common.platform);

export const scanLibrary = () => invoke<ScanResult>("scan_library");
export const allowScan = () => invoke<void>("allow_scan");
export interface ScanStep {
  platform: Platform;
  installed: boolean | null;
}
export const onScanStep = (handler: (step: ScanStep) => void): Promise<UnlistenFn> => listen<ScanStep>("scan-step", (e) => handler(e.payload));
/** Renvoie l'heure du lancement (secondes Unix). */
export const launchGame = (id: string) => invoke<number>("launch_game", { id });
export const setHunt = (id: string | null) => invoke<void>("set_hunt", { id });
export const setFavorite = (id: string, value: boolean) => invoke<void>("set_favorite", { id, value });
export const setHidden = (id: string, value: boolean) => invoke<void>("set_hidden", { id, value });
export const openInstallDir = (id: string) => invoke<void>("open_install_dir", { id });
/** Raccourci `.url` du jeu sur le Bureau (lien `ludex://launch/<id>`, écrit côté Rust) ; renvoie le nom du fichier. */
export const createShortcut = (id: string) => invoke<string>("create_shortcut", { id });
/** Jeu ajouté ou modifié, avec la bibliothèque relue après l'opération. */
export interface LibraryUpdate {
  id: string;
  title: string;
  scan: ScanResult;
}
/** Titre libre : 80 caractères au plus (nettoyé côté Rust). */
export const MAX_TITLE = 80;
export interface AddReport {
  added: { id: string; title: string }[];
  folders: string[];
  refused: { name: string; reason: string }[];
  scan: ScanResult | null;
}
export const addGame = () => invoke<AddReport | null>("add_game");
export const onGamesDropped = (handler: (report: AddReport) => void): Promise<UnlistenFn> => listen<AddReport>("games-dropped", (e) => handler(e.payload));
export const onDropHover = (handler: (over: boolean) => void): Promise<UnlistenFn> => listen<boolean>("drop-hover", (e) => handler(e.payload));

export interface GameFolder {
  key: string;
  path: string;
  chosen: boolean;
  found: boolean;
}
export interface FoldersUpdate {
  folders: GameFolder[];
  scan: ScanResult;
}
export const gameFolders = () => invoke<GameFolder[]>("game_folders");
export const addGameFolder = () => invoke<FoldersUpdate | null>("add_game_folder");
export const removeGameFolder = (key: string) => invoke<FoldersUpdate>("remove_game_folder", { key });

export interface FoundGame {
  key: string;
  title: string;
  folder: string;
  engine: string;
}
export const findGames = () => invoke<FoundGame[]>("find_games");
export const addFoundGames = (keys: string[]) => invoke<AddReport>("add_found_games", { keys });

export interface BuildChoice {
  key: string;
  label: string;
  detail: string;
  current: boolean;
  version: boolean;
}
export interface BuildChoices {
  automatic: boolean | null;
  list: BuildChoice[];
}
export const gameBuilds = (id: string) => invoke<BuildChoices>("game_builds", { id });
export const chooseBuild = (id: string, key: string | null) => invoke<LibraryUpdate>("choose_build", { id, key });
/** Rouvre le sélecteur dans le dossier du jeu (« Autres » seulement). `null` : annulé. */
export const changeExecutable = (id: string) => invoke<LibraryUpdate | null>("change_executable", { id });
/** Titre vide : retour au titre d'origine. */
export const renameGame = (id: string, title: string) => invoke<LibraryUpdate>("rename_game", { id, title });
/** Jeux ajoutés à la main seulement (les autres se masquent). */
export const removeGame = (id: string) => invoke<ScanResult>("remove_game", { id });
/** Note perso : 500 caractères au plus, nom de collection : 40 (nettoyés côté Rust). */
export const MAX_NOTE = 500;
/** Longueur maximale des options de lancement (`launch_args::MAX_LEN`). */
export const MAX_LAUNCH_ARGS = 256;
export const MAX_COLLECTION_NAME = 40;
export const setVersions = (changes: ({ id: string } & VersionPrefs)[]) => invoke<void>("set_versions", { changes });
export type GameEdit =
  | { kind: "favorite" | "hidden"; value: boolean }
  | { kind: "status"; value: Status | null }
  | { kind: "collection"; collection: string; value: boolean };
export const setGames = (changes: { id: string; edit: GameEdit }[]) => invoke<Collection[]>("set_games", { changes });
export const setStatus = (id: string, status: Status | null) => invoke<void>("set_status", { id, status });
/** Renvoie la note enregistrée (nettoyée), `null` : effacée. */
export const setNote = (id: string, note: string) => invoke<string | null>("set_note", { id, note });
export const MAX_RESUME = 300;
export const writeResume = (id: string, at: number | null, text: string) => invoke<Notebook>("write_resume", { id, at, text });
export const quietResume = (id: string, value: boolean) => invoke<Notebook>("quiet_resume", { id, value });
export const setReview = (id: string, review: Review | null) => invoke<Review | null>("set_review", { id, review });
/** Options de lancement d'un jeu, validées et normalisées côté Rust ; renvoie le texte enregistré (`null` : effacées). */
export const setLaunchArgs = (id: string, text: string) => invoke<string | null>("set_launch_args", { id, text });
export interface AudioOutput {
  id: string;
  name: string;
}
export interface ScreenPrefs {
  hdr?: boolean;
  rate?: number;
  output?: AudioOutput;
}
export interface ScreenChoices {
  prefs: ScreenPrefs;
  refusal: string | null;
  hdr: boolean | null;
  rate: number;
  rates: number[];
  output: string | null;
  outputs: AudioOutput[];
  changed: boolean;
}
export const gameScreen = (id: string) => invoke<ScreenChoices>("game_screen", { id });
export const setGameScreen = (id: string, prefs: ScreenPrefs) =>
  invoke<ScreenPrefs>("set_game_screen", { id, hdr: prefs.hdr ?? null, rate: prefs.rate ?? null, output: prefs.output?.id ?? null });
export const restoreScreen = () => invoke<void>("restore_screen");
export const onScreenProblem = (handler: (message: string) => void): Promise<UnlistenFn> => listen<string>("screen-problem", (e) => handler(e.payload));
/** Alias de recherche, séparés par des virgules (nettoyés côté Rust) ; renvoie la liste enregistrée (vide : effacés). */
export const setAliases = (id: string, text: string) => invoke<string[]>("set_aliases", { id, text });
/** Longueur d'un alias et nombre d'alias par jeu (`corrections.rs`). */
export const MAX_ALIAS = 40;
export const MAX_ALIASES = 8;
/** Genres corrigés (liste de Ludex, 3 au plus) ; vide : genres de Steam. Renvoie la fiche à jour. */
export const setGenres = (id: string, genres: string[]) =>
  invoke<{ details: GameDetails | null; customGenres: boolean }>("set_genres", { id, genres });
/** Genres que l'on peut choisir dans la fiche (`metadata::GENRES`). */
export const genreChoices = () => invoke<string[]>("genre_choices");
/** Genres corrigés par jeu, trois au plus. */
export const MAX_GENRES = 3;
export const getCollections = () => invoke<CollectionsInfo>("collections");
/** `game` : jeu à mettre tout de suite dans la nouvelle collection. */
export const createCollection = (name: string, game: string | null) =>
  invoke<{ id: string; mine: Collection[] }>("create_collection", { name, game });
/** Collection automatique : refusée côté Rust sans aucun critère. */
export const createSmartCollection = (name: string, rules: SmartRules) =>
  invoke<{ id: string; mine: Collection[] }>("create_smart_collection", { name, rules });
export const updateSmartCollection = (id: string, name: string, rules: SmartRules) =>
  invoke<Collection[]>("update_smart_collection", { id, name, rules });
export const renameCollection = (id: string, name: string) => invoke<Collection[]>("rename_collection", { id, name });
export const deleteCollection = (id: string) => invoke<Collection[]>("delete_collection", { id });
export const setInCollection = (collection: string, id: string, value: boolean) =>
  invoke<Collection[]>("set_in_collection", { collection, id, value });
/** Sessions en cours, pour retrouver l'état « En jeu » au chargement. */
export const gameSessions = () => invoke<SessionEvent[]>("game_sessions");
/** Session terminée, mesurée par Ludex (une minute au moins). */
export interface PastSession {
  gameId: string;
  /** Début (secondes Unix). */
  start: number;
  /** Durée de jeu, en secondes. */
  secs: number;
  /** Steam ou GOG Galaxy : le temps de jeu de référence reste celui du launcher. */
  launcher: boolean;
  /** Plusieurs sessions d'un même jour regroupées (historique très long) : heure de début inconnue. */
  merged?: boolean;
}
/** Historique d'un jeu, la session la plus récente d'abord. */
export const gameHistory = (id: string) => invoke<PastSession[]>("game_history", { id });
export interface CorrectedPlaytime {
  history: PastSession[];
  playtimeMinutes: number | null;
  playtimeSource: PlaytimeSource | null;
}
export const editSession = (id: string, start: number, secs: number | null) => invoke<CorrectedPlaytime>("edit_session", { id, start, secs });
export const setPlaytime = (id: string, minutes: number) => invoke<CorrectedPlaytime>("set_playtime", { id, minutes });
/** Mesure relevée pendant une partie : processeur et carte graphique en %, mémoires en Mo. */
export type PerfMetric = "cpu" | "memory" | "gpu" | "vram";
/** Moyenne et pic sur les relevés de 5 s. */
export interface PerfStat {
  avg: number;
  peak: number;
}
/** Une mesure d'une session : chiffres et courbes du jeu et de tout le PC. */
export interface PerfSeries {
  metric: PerfMetric;
  game: PerfStat;
  pc: PerfStat;
  /** Une valeur par point de `SessionPerf.times` (`null` : rien lu pendant ce point). */
  gamePoints: (number | null)[];
  pcPoints: (number | null)[];
}
/** Performances d'une partie suivie par Ludex. */
export interface SessionPerf {
  /** Début de la session (secondes Unix), le même que dans l'historique. */
  start: number;
  /** Dernier relevé (secondes Unix). */
  end: number;
  /** Secondes couvertes par un point (60, ou plus pour une longue session). */
  step: number;
  /** Mémoire installée, en Mo. */
  totalMemory: number;
  /** Début de chaque point, en secondes depuis `start`. */
  times: number[];
  /** Mesures lues (carte graphique absente si Windows ne la donne pas). */
  series: PerfSeries[];
  /** Images par seconde (absent : pas mesurées, raison dans `fpsMissing`). */
  fps?: FpsSeries;
  /** Pourquoi les images par seconde manquent (absent avec `fps`, et pour une partie mesurée
   *  avant l'ajout des images par seconde). */
  fpsMissing?: FpsMissing;
}
/** Images par seconde d'une partie : moyenne et « 1 % low » (99ᵉ centile du temps d'image). */
export interface FpsSeries {
  avg: number;
  /** `null` : trop peu d'images pour un centile. */
  low: number | null;
  /** Une valeur par point de `SessionPerf.times` (`null` : aucune image pendant ce point). */
  points: (number | null)[];
  lowPoints: (number | null)[];
}
/** Droits Windows manquants, lecture impossible, ou aucune image vue pour le jeu. */
export type FpsMissing = "denied" | "unavailable" | "noFrames";
/** Performances des dernières parties d'un jeu (6 au plus), la plus récente d'abord. */
export const gamePerformance = (id: string) => invoke<SessionPerf[]>("game_performance", { id });
/** Dernière session de chaque jeu de l'historique, la plus récente d'abord. */
export const lastSessions = () => invoke<PastSession[]>("last_sessions");
export interface Habit {
  sessions: number;
  typicalSecs: number;
  recentSecs: number;
  firstStart: number;
}
export const playHabits = () => invoke<Record<string, Habit>>("play_habits");
/** Date d'installation de chaque jeu (création de son dossier, secondes Unix) ; jeu absent : inconnue. */
export const installDates = () => invoke<Record<string, number>>("install_dates");
/** Période du récap : valeur fermée, seule chose (avec un recul entier) que le front envoie. */
export type RecapPeriod = "week" | "month" | "year";
export interface RecapGame {
  gameId: string;
  secs: number;
  sessions: number;
}
/** Récap d'une période, calculé côté Rust depuis l'historique (fuseau local, sessions comptées une fois). */
export interface Recap {
  period: RecapPeriod;
  /** Périodes en arrière (0 = en cours). */
  back: number;
  /** Premier et dernier jour, dates locales `AAAA-MM-JJ` comprises. */
  start: string;
  end: string;
  elapsedDays: number;
  totalSecs: number;
  previousSecs: number;
  /** Période précédente, sur autant de jours que ceux déjà écoulés ici. */
  previousToDateSecs: number;
  sessions: number;
  games: number;
  top: RecapGame[];
  longest: { gameId: string; start: number; secs: number } | null;
  bestStreak: number;
  currentStreak: number;
  /** Lundi d'abord. */
  weekdaySecs: number[];
  favoriteWeekday: number | null;
  /** Nuit, matin, après-midi, soir. */
  momentSecs: number[];
  favoriteMoment: number | null;
  /** Temps de chaque jour de la période. */
  days: number[];
  newGames: { gameId: string; firstPlayed: number }[];
  achievements: number;
  achievementGames: { gameId: string; count: number }[];
  historySessions: number;
  historySince: number | null;
}
export const recap = (period: RecapPeriod, back: number) => invoke<Recap>("recap", { period, back });
/** Un mois du calendrier local (statistiques). */
export interface MonthStat {
  /** `AAAA-MM`. */
  month: string;
  /** Temps des parties mesurées par Ludex. */
  secs: number;
  sessions: number;
  /** Jours joués du mois. */
  days: number;
  /** Succès Steam débloqués dans le mois. */
  achievements: number;
}
/** Section « Statistiques » : 12 derniers mois et séries, depuis l'historique de Ludex (fuseau local). */
export interface StatsInfo {
  /** Le plus ancien d'abord, le mois en cours en dernier. */
  months: MonthStat[];
  bestStreak: number;
  /** Dernier jour de la plus longue série, `AAAA-MM-JJ`. */
  bestStreakEnd: string | null;
  currentStreak: number;
  playedDays: number;
  historySessions: number;
  historySince: number | null;
}
export const loadStats = () => invoke<StatsInfo>("stats");
/** Succès le plus rare débloqué pendant une période (pourcentage mondial du cache, aucune requête). */
export interface RareUnlock {
  store: AchievementStore;
  gameId: string;
  name: string;
  description: string | null;
  icon: string | null;
  percent: number;
  unlockedAt: number;
}
export const recapRarest = (period: RecapPeriod, back: number) => invoke<RareUnlock | null>("recap_rarest", { period, back });
/**
 * Enregistre une page de la story : seuls les octets du PNG (1080 × 1920) partent, en corps brut ;
 * Rust les vérifie et ouvre lui-même le sélecteur d'enregistrement. Renvoie le nom du fichier, `null` si annulé.
 */
export const saveStoryImage = (png: Uint8Array) => invoke<string | null>("save_story_image", png);
export interface RetroMonth {
  secs: number;
  days: number;
  achievements: number;
  top: RecapGame | null;
}
export interface Retro {
  recap: Recap;
  countedFrom: string | null;
  months: RetroMonth[];
  hourSecs: number[];
  playedDays: number;
  perfect: { gameId: string; completedAt: number }[];
  rarest: RareUnlock | null;
  gone: { gameId: string; title: string; coverUrl: string }[];
  leftOut: boolean;
}
export const retro = (back: number) => invoke<Retro>("retro", { back });
export const saveRetroImage = (png: Uint8Array) => invoke<string | null>("save_retro_image", png);
export const saveReviewImage = (png: Uint8Array) => invoke<string | null>("save_review_image", png);
export const openInstagram = () => invoke<void>("open_instagram");
/** Un succès (Steam ou GOG) avec la progression du compte (liste lue à la demande, pas pendant le scan). */
export interface Achievement {
  store: AchievementStore;
  /** Nom interne, clé des pourcentages mondiaux. */
  apiName: string;
  /** Vide pour un succès caché pas encore débloqué (rien ne le dévoile). */
  name: string;
  description: string | null;
  /** Icône en couleur et grisée, sur le CDN de Steam ou de GOG. */
  icon: string | null;
  iconGray: string | null;
  hidden: boolean;
  unlocked: boolean;
  /** Date du déblocage (secondes Unix). */
  unlockedAt: number | null;
  /** Part des joueurs de la boutique qui l'ont débloqué, en %. */
  globalPercent: number | null;
}
/** Succès d'un jeu : non débloqués les plus faciles d'abord, puis débloqués, le plus récent d'abord. */
export const gameAchievements = (id: string) => invoke<Achievement[]>("game_achievements", { id });
export interface AchievementGuide {
  id: string;
  title: string;
  author: string | null;
  positive: number | null;
  votes: number;
  previewUrl: string | null;
}
export interface AchievementGuides {
  steam: boolean;
  key: boolean;
  guides: AchievementGuide[];
  checked: number | null;
  error: string | null;
}
export type TrophySite = "psthc" | "psnProfiles" | "powerPyx" | "trueAchievements" | "retroAchievements";
export type HelpTarget = "guides" | "video" | TrophySite;
export const achievementGuides = (id: string, force = false) => invoke<AchievementGuides>("achievement_guides", { id, force });
export const openAchievementGuide = (id: string, guide: string) => invoke<void>("open_achievement_guide", { id, guide });
export const openAchievementHelp = (id: string, target: HelpTarget, achievement: string | null = null, revealed = false) =>
  invoke<void>("open_achievement_help", { id, target, achievement, revealed });
export interface AchievementMark {
  doneAt?: number;
  note?: string;
  missable?: boolean;
}
export type AchievementMarks = Record<string, AchievementMark>;
export const achievementMarks = (id: string) => invoke<AchievementMarks>("achievement_marks", { id });
/** Astuce écrite par Ludex. `tip` nul : succès caché, on sait seulement qu'il peut se rater. `spoiler` : la partie qui révèle un lieu, un nom ou une fin, voilée par défaut. */
export interface AchievementTip {
  tip: string | null;
  spoiler: string | null;
  missable: boolean;
  sources: string[];
}
export interface AchievementTips {
  checked: string;
  tips: Record<string, AchievementTip>;
}
export const achievementTips = (id: string, revealed: string[]) => invoke<AchievementTips | null>("achievement_tips", { id, revealed });
export const openTipSource = (id: string, achievement: string, source: number) => invoke<void>("open_tip_source", { id, achievement, source });
/** `at` d'une zone : où écrire son nom. `x` et `y` vont de 0 à 1, depuis le coin en haut à gauche de l'image. */
export interface GameMap {
  appid: number;
  checked: string;
  credit: string;
  note: string | null;
  /** Une seule image, ou une par niveau. */
  plans: { key: string; name: string; width: number; height: number; image: string }[];
  /** `start` : montrée à l'ouverture, avant celles liées à un succès. `goal` : combien le jeu en demande. */
  categories: { key: string; name: string; start?: boolean; goal?: string | null; byHand?: boolean }[];
  /** Ludex sait cocher cette carte avec la sauvegarde ; `byHand` sur une sorte : sauf celle-ci. */
  readsSave: boolean;
  /** Ce qu'il faut savoir avant de compter sur la sauvegarde, déjà dans la langue du joueur. */
  saveLimit: string | null;
  /** Ce que demande un succès : une sorte d'objets, partout ou dans une seule zone. */
  links: MapLink[];
  zones: { key: string; plan: string; name: string; at: [number, number] | null }[];
  points: MapPoint[];
  found: string[];
}
export interface MapLink {
  achievement: string;
  category: string;
  zone: string | null;
  /** Le seul objet demandé, comme un boss ; absent : toute la sorte. */
  point?: string | null;
}
export interface MapPoint {
  id: string;
  category: string;
  zone: string;
  plan: string;
  x: number;
  y: number;
  name: string;
  /** Où chercher exactement. */
  hint?: string | null;
}
export const gameMap = (id: string) => invoke<GameMap | null>("game_map", { id });
export const setMapFound = (id: string, points: string[], value: boolean) => invoke<void>("set_map_found", { id, points, value });
/** Une partie du jeu trouvée sur ce PC. `modified` en millisecondes ; `readable` faux : Ludex n'a pas su l'ouvrir. */
export interface MapSlot {
  key: string;
  number: number | null;
  name: string | null;
  modified: number;
  minutes: number | null;
  percent: number | null;
  readable: boolean;
}
/** `found` : les points déjà ramassés dans la partie `slot`. */
export interface MapSave {
  slots: MapSlot[];
  slot: string;
  found: string[];
}
/** `null` : sauvegarde absente, ou d'un jeu que Ludex ne sait pas lire. Sans `slot`, la partie la plus récente. */
export const mapSave = (id: string, slot: string | null) => invoke<MapSave | null>("map_save", { id, slot });
/** Jeu dont la carte se coche avec la sauvegarde. `owned` : dans la bibliothèque. `byHand` : sortes de points à cocher soi-même. */
export interface MapSaveGame {
  map: number;
  title: string;
  owned: boolean;
  byHand: string[];
  limit: string | null;
}
export const mapSaveGames = () => invoke<MapSaveGame[]>("map_save_games");
export type MapHelp = "photos" | "video";
/** Recherche construite par Rust d'après le point : aucune adresse ne part d'ici. */
export const openMapHelp = (id: string, point: string, target: MapHelp) => invoke<void>("open_map_help", { id, point, target });
export const setAchievementDone = (id: string, achievement: string, value: boolean) =>
  invoke<AchievementMarks>("set_achievement_done", { id, achievement, value });
export const setAchievementNote = (id: string, achievement: string, note: string) =>
  invoke<AchievementMarks>("set_achievement_note", { id, achievement, note });
export const setAchievementMissable = (id: string, achievement: string, value: boolean) =>
  invoke<AchievementMarks>("set_achievement_missable", { id, achievement, value });
export const revealAchievement = (id: string, achievement: string) => invoke<Achievement>("reveal_achievement", { id, achievement });
export const addAchievementGoal = (id: string, name: string) => invoke<Achievement[]>("add_achievement_goal", { id, name });
export const removeAchievementGoal = (id: string, goal: string) => invoke<Achievement[]>("remove_achievement_goal", { id, goal });
export const achievementTodo = (id: string) => invoke<string[]>("achievement_todo", { id });
export const setAchievementTodo = (id: string, achievement: string, value: boolean) =>
  invoke<string[]>("set_achievement_todo", { id, achievement, value });

/** Ligne d'une configuration requise (texte de la boutique Steam, sans HTML). */
export type RequirementKind = "system" | "cpu" | "memory" | "gpu" | "directx" | "storage" | "notes";
/** Ce PC face à une ligne : suffit, en dessous, ou comparaison impossible. */
export type RequirementVerdict = "ok" | "below" | "unknown";
export interface RequirementLine {
  kind: RequirementKind;
  text: string;
  verdict: RequirementVerdict;
}
export interface PcGpu {
  name: string;
  /** Mémoire dédiée, en octets. */
  vram: number;
}
/** Matériel de ce PC, pour la colonne « Ce PC ». */
export interface PcSpecs {
  windows: string;
  cpu: string | null;
  cores: number | null;
  threads: number | null;
  /** Mémoire installée, en octets. */
  memory: number | null;
  /** Cartes dédiées d'abord, la plus grosse mémoire d'abord. */
  gpus: PcGpu[];
  /** Version de DirectX la plus haute prise en charge par une carte. */
  directx: number | null;
  /** Disque du jeu : place libre et place prise par le jeu (octets). */
  disk: { letter: string; free: number; game: number | null } | null;
}
export interface Requirements {
  minimum: RequirementLine[];
  recommended: RequirementLine[];
  pc: PcSpecs;
}
/** Configuration requise d'un jeu (appid Steam), comparée à ce PC ; `null` si rien de connu. */
/** Adresse de l'extrait vidéo d'un jeu, téléchargé si besoin. `null` : l'image fixe reste. */
export const gameClip = (id: string) => invoke<string | null>("game_clip", { id });
export const gameRequirements = (id: string) => invoke<Requirements | null>("game_requirements", { id });
/** Mod Steam Workshop installé. */
export interface WorkshopMod {
  /** Id Workshop (texte : il dépasse les entiers sûrs de JavaScript). */
  id: string;
  /** Titre donné par Steam, `null` tant qu'il est inconnu. */
  title: string | null;
  /** Vignette réduite (`images.steamusercontent.com`), reconstruite côté Rust. */
  previewUrl: string | null;
  /** Octets sur le disque. */
  size: number;
  /** Date de la version installée (secondes Unix). */
  updated: number | null;
  /** Steam connaît une version plus récente, pas encore téléchargée. */
  pending: boolean;
  /** Le dossier du mod existe. */
  present: boolean;
}
export interface WorkshopMods {
  mods: WorkshopMod[];
  total: number;
  /** Le dossier des mods du jeu existe. */
  folder: boolean;
  /** Des titres restent à demander à Steam. */
  stale: boolean;
}
/** Mods Workshop installés d'un jeu Steam (disque et cache seulement) ; `null` : aucun manifeste. */
export const gameMods = (id: string) => invoke<WorkshopMods | null>("game_mods", { id });
/** Même liste, après avoir demandé à Steam les titres et vignettes manquants. */
export const refreshMods = (id: string) => invoke<WorkshopMods | null>("refresh_mods", { id });
export const openModsDir = (id: string) => invoke<void>("open_mods_dir", { id });
/** Page d'un mod dans Steam ; l'id est revérifié côté Rust contre les mods installés du jeu. */
export const openModPage = (id: string, modId: string) => invoke<void>("open_mod_page", { id, modId });
/** Succès débloqué montré par la vitrine. */
export interface ShowcaseUnlock {
  store: AchievementStore;
  gameId: string;
  gameTitle: string;
  apiName: string;
  name: string;
  description: string | null;
  icon: string | null;
  percent: number | null;
  unlockedAt: number | null;
}
export interface PerfectGame {
  store: AchievementStore;
  gameId: string;
  gameTitle: string;
  total: number;
  /** Dernier déblocage, donc date du 100 %. */
  completedAt: number | null;
}
/** Section « Vitrine » (jeux non masqués avec des succès Steam ou GOG). */
export interface Showcase {
  /** Boutiques présentes, Steam d'abord. */
  stores: AchievementStore[];
  unlocked: number;
  total: number;
  /** Jeux avec des succès. */
  games: number;
  /** Le plus récemment terminé d'abord. */
  perfect: PerfectGame[];
  /** Les dix plus rares, le plus rare d'abord ; vide sans pourcentages mondiaux (hors ligne). */
  rarest: ShowcaseUnlock[];
  /** Les dix derniers déblocages. */
  recent: ShowcaseUnlock[];
  almost: AlmostDone[];
}
export interface AlmostDone {
  store: AchievementStore;
  gameId: string;
  gameTitle: string;
  unlocked: number;
  total: number;
}
export const showcase = () => invoke<Showcase>("showcase");
/** Place prise par les jeux d'un launcher sur un disque. */
export interface PlatformShare {
  platform: Platform;
  bytes: number;
  games: number;
}
/** Disque qui porte au moins un jeu de Ludex. Octets partout. */
export interface DiskUsage {
  /** « C: », ou le point de montage. */
  letter: string;
  /** Nom du volume, vide s'il n'en a pas. */
  name: string;
  total: number;
  free: number;
  /** Place des jeux de taille connue. */
  gamesBytes: number;
  games: number;
  /** Jeux dont la taille n'est pas encore connue. */
  unknown: number;
  /** La plus grosse part d'abord. */
  platforms: PlatformShare[];
  /** Moins de 10 % d'espace libre. */
  low: boolean;
  /** Jeux de ce disque, masqués compris (« Jeux de ce disque »). */
  ids: string[];
}
/** Jeu pas lancé depuis six mois, ou jamais lancé. */
export interface UninstallCandidate {
  id: string;
  title: string;
  platform: Platform;
  bytes: number;
  lastPlayed: number | null;
  /** Le launcher note les lancements (Steam, GOG Galaxy) ; sinon seuls ceux de Ludex sont connus. */
  launcherDates: boolean;
  drive: string | null;
  /** Le launcher a une désinstallation que Ludex sait ouvrir (Steam) ; sinon, le dossier. */
  uninstall: boolean;
}
export interface StorageReport {
  disks: DiskUsage[];
  /** Le plus gros d'abord. */
  candidates: UninstallCandidate[];
  /** Des dossiers sont en cours de mesure : le relevé va encore bouger. */
  measuring: boolean;
}
export const storageReport = () => invoke<StorageReport>("storage");
/** Ouvre la désinstallation chez le launcher (Steam, qui demande confirmation). Ludex ne supprime rien. */
export const uninstallGame = (id: string) => invoke<void>("uninstall_game", { id });
/** Dossier relevé par la vue avancée du Stockage. */
export interface FootprintFolder {
  /** Clé de l'élément, renvoyée pour l'ouvrir (jamais un chemin). */
  item: string;
  label: string;
  kind: "install" | "cache" | "mods" | "saves";
  path: string;
  exists: boolean;
  /** Fichier seul (une sauvegarde). */
  file: boolean;
  /** Octets, `null` : inconnu. */
  bytes: number | null;
  /** Clé du dossier de la liste qui le contient (`install` : part avec le jeu), `null` : à part. */
  inside: string | null;
}
/** Entrée de « Applications installées » de Windows. */
export interface FootprintUninstall {
  item: string;
  /** `HKLM\…\Uninstall\<nom>`. */
  key: string;
  exists: boolean;
  name: string | null;
  publisher: string | null;
  version: string | null;
  /** Taille déclarée à Windows, octets. */
  declaredSize: number | null;
  /** `AAAA-MM-JJ`. */
  installDate: string | null;
  location: string | null;
  command: string | null;
  /** `run` : désinstalleur lancé par Ludex ; `steam` : passe par Steam ; `none` : voir `refusal`. */
  action: "run" | "steam" | "none";
  refusal: string | null;
}
export interface FootprintKey {
  label: string;
  key: string;
  exists: boolean;
}
/** Ce qu'un jeu laisse sur le PC (lecture seule). */
export interface Footprint {
  id: string;
  title: string;
  platform: Platform;
  /** Encore dans la bibliothèque ; sinon tout ce qui existe encore est un reste. */
  installed: boolean;
  folders: FootprintFolder[];
  uninstall: FootprintUninstall[];
  keys: FootprintKey[];
  /** La base des sauvegardes signale aussi des données dans le registre. */
  savesRegistry: boolean;
  /** Pourquoi les sauvegardes sont inconnues (base pas prête, jeu absent de la base). */
  savesNote: string | null;
  /** « Désinstaller avec Steam » possible. */
  steam: boolean;
  /** Paquet du Microsoft Store : se désinstalle depuis les Paramètres de Windows. */
  storeApp: boolean;
  /** Éléments encore présents alors que le jeu a quitté la bibliothèque. */
  leftovers: number;
}
/** `rescan` : relit la bibliothèque d'abord (après un désinstalleur). */
export const gameFootprint = (id: string, rescan = false) => invoke<Footprint>("game_footprint", { id, rescan });
export const openFootprintItem = (id: string, item: string) => invoke<void>("open_footprint_item", { id, item });
/** Lance le désinstalleur officiel (commande relue dans le registre côté Rust). */
export const runUninstaller = (id: string, item: string) => invoke<void>("run_uninstaller", { id, item });
export const openAppsSettings = () => invoke<void>("open_apps_settings");

// Déplacer un jeu vers un autre disque (`game_move.rs`). Le front n'envoie qu'un id de jeu et la clé
// d'une destination relue côté Rust : jamais un chemin.
/** Qui déplace : Ludex, Steam, Windows (Microsoft Store), le launcher seulement, ou personne. */
export type MoveMode = "ludex" | "steam" | "windows" | "launcher" | "refused";
/** Destination proposée par Rust. */
export interface MoveTarget {
  /** Clé à renvoyer pour la choisir (dossier parent, relu côté Rust). */
  key: string;
  /** Dossier final du jeu. */
  path: string;
  letter: string;
  name: string;
  free: number;
  total: number;
  /** Dossier de jeux à créer (« D:\Jeux »). */
  create: boolean;
  /** Même disque : simple renommage. */
  sameDrive: boolean;
  enough: boolean;
  /** Un dossier du même nom existe déjà et n'est pas vide. */
  taken: boolean;
}
export type MovePhase = "preparing" | "copying" | "verifying" | "ready" | "finishing" | "done" | "failed" | "cancelled";
/** Progression d'un déplacement (`game-move`). Octets, octets par seconde, secondes. */
export interface MoveProgress {
  id: string;
  title: string;
  phase: MovePhase;
  copied: number;
  total: number;
  speed: number | null;
  remaining: number | null;
  from: string;
  to: string;
  error: string | null;
  warnings: string[];
}
export interface MoveOptions {
  id: string;
  title: string;
  platform: Platform;
  mode: MoveMode;
  reason: string | null;
  from: string | null;
  drive: string | null;
  bytes: number;
  targets: MoveTarget[];
  /** « Autre dossier… » permis (jeux ajoutés à la main). */
  canPick: boolean;
  picked: MoveTarget | null;
  /** Déplacement en cours ou fini (ce jeu ou un autre). */
  job: MoveProgress | null;
}
export type MoveChoice = { kind: "folder"; key: string } | { kind: "picked" };
export const moveOptions = (id: string) => invoke<MoveOptions>("move_options", { id });
/** Sélecteur de dossier natif côté Rust ; `null` si annulé. */
export const movePickFolder = (id: string) => invoke<MoveOptions | null>("move_pick_folder", { id });
export const moveGame = (id: string, target: MoveChoice) => invoke<MoveProgress>("move_game", { id, target });
/** Copie vérifiée : bascule et suppression de l'ancien dossier. */
export const moveGameFinish = () => invoke<MoveProgress>("move_game_finish");
export const moveGameCancel = () => invoke<MoveProgress | null>("move_game_cancel");
export const moveGameDismiss = () => invoke<void>("move_game_dismiss");
export const moveGameStatus = () => invoke<MoveProgress | null>("move_game_status");
/** Page Stockage des paramètres de Steam. */
export const openSteamStorage = () => invoke<void>("open_steam_storage");
export const onGameMove = (handler: (progress: MoveProgress) => void): Promise<UnlistenFn> =>
  listen<MoveProgress>("game-move", (e) => handler(e.payload));
/** Taille d'un jeu mesurée par Ludex (dossier d'installation), après le scan. */
export interface SizeEvent {
  id: string;
  sizeOnDisk: number;
}
export const onGameSize = (handler: (event: SizeEvent) => void): Promise<UnlistenFn> =>
  listen<SizeEvent>("game-size", (e) => handler(e.payload));
/** Débit estimé d'un téléchargement : octets par seconde, secondes restantes (`null` : inconnus). */
export interface DownloadRate {
  speed: number | null;
  remaining: number | null;
}
/** État d'installation changé pendant un téléchargement ou une mise à jour Steam (manifeste relu, sans rescan).
 * Envoyé seulement quand l'état, le % ou la taille change. */
export interface InstallEvent extends DownloadRate {
  id: string;
  installState: InstallState;
  sizeOnDisk: number | null;
}
export const onGameInstall = (handler: (event: InstallEvent) => void): Promise<UnlistenFn> =>
  listen<InstallEvent>("game-install", (e) => handler(e.payload));
/** Jaquette trouvée après le scan (recherche sur la boutique Steam en arrière-plan), image passée
 * en cache, ou jaquette perso choisie ou retirée. */
export interface ArtEvent {
  id: string;
  coverUrl: string | null;
  heroUrl: string | null;
  logoUrl: string | null;
  customArt: ArtKind[];
}
/**
 * Ouvre le sélecteur d'image natif (côté Rust), copie l'image choisie dans le dossier de Ludex et
 * la pose sur le jeu. `null` : sélection annulée. Aucun chemin ne passe par le front.
 */
export const chooseCover = (id: string, kind: ArtKind) => invoke<ArtEvent | null>("choose_cover", { id, kind });
/** Retire l'image perso : l'image d'origine revient. */
export const resetCover = (id: string, kind: ArtKind) => invoke<ArtEvent>("reset_cover", { id, kind });
export interface CropArea {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface ImageSlot {
  kind: ArtKind;
  sourceUrl: string | null;
  area: CropArea | null;
}
export const gameImages = (id: string) => invoke<ImageSlot[]>("game_images", { id });
export const cropImage = (id: string, kind: ArtKind, area: CropArea) => invoke<ArtEvent>("crop_image", { id, kind, area });
export const pasteImage = (id: string, kind: ArtKind) => invoke<ArtEvent>("paste_image", { id, kind });
export const screenshotAsImage = (id: string, kind: ArtKind, key: string) => invoke<ArtEvent>("screenshot_as_image", { id, kind, key });

export interface ImageProposals {
  images: { key: string; thumb: string; origin: "steam" | "steamgriddb"; label: string }[];
  errors: string[];
}
export const proposeImages = (id: string, kind: ArtKind, text: string) => invoke<ImageProposals>("propose_images", { id, kind, text });
export const useProposal = (id: string, kind: ArtKind, key: string) => invoke<ArtEvent>("use_proposal", { id, kind, key });

export const gridDbKey = () => invoke<{ saved: boolean }>("griddb_key");
export const gridDbKeySave = (key: string) => invoke<{ saved: boolean }>("griddb_key_save", { key });
export const gridDbKeyRemove = () => invoke<{ saved: boolean }>("griddb_key_remove");
export const gridDbKeyPage = () => invoke<void>("griddb_key_page");

export interface WaitingImage {
  index: number;
  name: string;
  url: string;
  kind: ArtKind;
  gameId: string | null;
}
export interface ImageBatch {
  at: [number, number] | null;
  images: WaitingImage[];
  refused: { name: string; reason: string }[];
}
export interface PlacedImage {
  index: number;
  id: string;
  kind: ArtKind;
}
export const pickImages = () => invoke<ImageBatch | null>("pick_images");
export const placeImages = (items: PlacedImage[]) => invoke<{ done: number; refused: { name: string; reason: string }[] }>("place_images", { items });
export const onImageDrag = (handler: (at: { x: number; y: number } | null) => void): Promise<UnlistenFn> =>
  listen<{ x: number; y: number } | null>("image-drag", (e) => handler(e.payload));
export const onImagesDropped = (handler: (batch: ImageBatch) => void): Promise<UnlistenFn> => listen<ImageBatch>("images-dropped", (e) => handler(e.payload));

export const onGameArt = (handler: (event: ArtEvent) => void): Promise<UnlistenFn> =>
  listen<ArtEvent>("game-art", (e) => handler(e.payload));
/** Fiche reçue après le scan (boutique Steam, en arrière-plan). */
export interface DetailsEvent {
  id: string;
  details: GameDetails;
}
export const onGameDetails = (handler: (event: DetailsEvent) => void): Promise<UnlistenFn> =>
  listen<DetailsEvent>("game-details", (e) => handler(e.payload));
/** Durée de vie reçue après le scan (HowLongToBeat, en arrière-plan). */
export interface HltbEvent {
  id: string;
  hltb: Hltb;
}
export const onGameHltb = (handler: (event: HltbEvent) => void): Promise<UnlistenFn> =>
  listen<HltbEvent>("game-hltb", (e) => handler(e.payload));
/** Succès GOG relus en arrière-plan (compte GOG connecté) ; `null` = plus de succès (déconnexion). */
export interface AchievementsEvent {
  id: string;
  achievements: Achievements | null;
}
export const onGameAchievements = (handler: (event: AchievementsEvent) => void): Promise<UnlistenFn> =>
  listen<AchievementsEvent>("game-achievements", (e) => handler(e.payload));
export const onGameSession = (handler: (event: SessionEvent) => void): Promise<UnlistenFn> =>
  listen<SessionEvent>("game-session", (e) => handler(e.payload));
/** Bibliothèque relue sans demande du front : jeu installé ou désinstallé, ou retour sur la fenêtre
 * après un long moment. `added` et `removed` : titres des jeux apparus et disparus (hors masqués). */
export interface LibraryEvent {
  added: string[];
  removed: string[];
  scan: ScanResult;
  /** Fin du premier scan (sources lentes) : pas de toast « Nouveau jeu ». */
  complement: boolean;
}
export const onLibraryChanged = (handler: (event: LibraryEvent) => void): Promise<UnlistenFn> =>
  listen<LibraryEvent>("library-changed", (e) => handler(e.payload));
/** Nouvelle version de Ludex publiée (vérifiée côté Rust, jamais en dev). */
export interface UpdateInfo {
  version: string;
  currentVersion: string;
  notes: string | null;
}
/** Mise à jour déjà trouvée, pour la retrouver après un rechargement de l'interface. */
export const availableUpdate = () => invoke<UpdateInfo | null>("available_update");
/** Télécharge et installe la mise à jour trouvée : Ludex se ferme puis se relance. */
export const installUpdate = () => invoke<void>("install_update");
export const onUpdateAvailable = (handler: (event: UpdateInfo) => void): Promise<UnlistenFn> =>
  listen<UpdateInfo>("update-available", (e) => handler(e.payload));
/** Jeu lancé depuis le menu de la zone de notification : date du lancement, ou erreur. */
export interface TrayLaunchEvent {
  id: string;
  title: string;
  lastPlayed: number | null;
  error: string | null;
  /** Fenêtre principale à l'écran (affichée, pas réduite) au moment du lancement. */
  shown: boolean;
}
export const onTrayLaunch = (handler: (event: TrayLaunchEvent) => void): Promise<UnlistenFn> =>
  listen<TrayLaunchEvent>("tray-launch", (e) => handler(e.payload));
/** Base des sauvegardes (Ludusavi) : `loading` au premier téléchargement, `unavailable` hors ligne sans copie locale. */
export type SavesStatus = "loading" | "ready" | "unavailable";
/** `auto` : fin d'une partie ; `manual` : « Sauvegarder maintenant » ; `before_restore` : état remplacé par une restauration. */
export type BackupReason = "auto" | "manual" | "before_restore";
/** Copie des sauvegardes d'un jeu. `id` : seul identifiant renvoyé à Rust. */
export interface SavesCopy {
  id: string;
  /** Date de la copie (secondes Unix). */
  created: number;
  reason: BackupReason;
  size: number;
  files: number;
  kept: boolean;
  name: string | null;
}
export const MAX_COPY_NAME = 60;
/** Emplacement de sauvegarde trouvé sur ce PC (affichage seulement). */
export interface SavesLocation {
  path: string;
  size: number;
  files: number;
}
export interface GameSaves {
  status: SavesStatus;
  /** Nom du jeu dans la base, `null` : jeu inconnu de la base. */
  name: string | null;
  /** Le jeu garde aussi des données dans le registre, non copiées. */
  registry: boolean;
  shared: boolean;
  emulator: string | null;
  locations: SavesLocation[];
  /** La plus récente d'abord. */
  copies: SavesCopy[];
  /** Dossier des copies (affichage seulement). */
  dir: string;
  auto: boolean;
}
export interface BackupOutcome {
  copy: SavesCopy;
  /** Rien n'a changé depuis la copie précédente : aucune nouvelle copie. */
  unchanged: boolean;
}
export interface RestoreOutcome {
  restored: number;
  /** Copie de l'état remplacé, `null` s'il n'y avait rien à copier. */
  safety: SavesCopy | null;
}
export interface SavesSummary {
  id: string;
  title: string;
  locations: number;
  size: number;
  copies: number;
  lastCopy: number | null;
  registry: boolean;
}
export interface SavesOverview {
  status: SavesStatus;
  dir: string;
  auto: boolean;
  games: SavesSummary[];
}
/** Emplacements trouvés, copies et réglages d'un jeu. */
export const gameSaves = (id: string) => invoke<GameSaves>("game_saves", { id });
export const backupSaves = (id: string) => invoke<BackupOutcome>("backup_saves", { id });
/** Refusée si le jeu tourne. L'état actuel est copié avant d'être remplacé. */
export const restoreSaves = (id: string, backupId: string) => invoke<RestoreOutcome>("restore_saves", { id, backupId });
export const keepSaveCopy = (id: string, backupId: string, kept: boolean, name: string) => invoke<SavesCopy[]>("keep_save_copy", { id, backupId, kept, name });
export const deleteSaveCopy = (id: string, backupId: string) => invoke<SavesCopy[]>("delete_save_copy", { id, backupId });
/** Ouvre un emplacement trouvé par Ludex (Rust revérifie qu'il fait partie des emplacements du jeu). */
export const openSaveLocation = (id: string, path: string) => invoke<void>("open_save_location", { id, path });
/** Montre une copie dans l'Explorateur. */
export const openSaveCopy = (id: string, backupId: string) => invoke<void>("open_save_copy", { id, backupId });
/** Sélecteur de dossier natif (côté Rust). Renvoie le dossier choisi à afficher, `null` : annulé. */
export const chooseSavesDir = () => invoke<string | null>("choose_saves_dir");
export const setAutoSaves = (value: boolean) => invoke<void>("set_auto_saves", { value });
/** Jeux avec des sauvegardes trouvées ou des copies, par titre. */
export const savesOverview = () => invoke<SavesOverview>("saves_overview");
/** Copie automatique faite (ou ratée) à la fin d'une partie. */
export interface SavesEvent {
  id: string;
  title: string;
  copy: SavesCopy | null;
  unchanged: boolean;
  error: string | null;
}
export const onSavesBackup = (handler: (event: SavesEvent) => void): Promise<UnlistenFn> =>
  listen<SavesEvent>("saves-backup", (e) => handler(e.payload));
/** Première fermeture de la fenêtre : Ludex se cache dans la zone de notification. */
export const onTrayHint = (handler: () => void): Promise<UnlistenFn> => listen("tray-hint", () => handler());
/** Capture d'écran d'un jeu (Steam ou Xbox Game Bar). Aucun chemin : une empreinte et des URL `ludex`. */
export interface Screenshot {
  /** Empreinte de la capture : seule référence à renvoyer à Rust. */
  key: string;
  /** `null` : rattachement impossible (« Autres captures »). */
  gameId: string | null;
  source: "steam" | "gamebar";
  /** Dossier Steam de la capture (jeu désinstallé compris). */
  steamAppid: number | null;
  /** Date de la capture (secondes Unix). */
  taken: number;
  /** Taille du fichier, en octets. */
  size: number;
  width: number | null;
  height: number | null;
  /** Vidéo de la Game Bar (`.mp4`) : pas de miniature. */
  video: boolean;
  /** Miniature pour les listes. */
  thumbUrl: string;
  /** Image (ou vidéo) pleine taille, pour la visionneuse. */
  url: string;
}
/** Captures d'un jeu, ou « Autres captures » (`gameId` à `null`). */
export interface ScreenshotGroup {
  gameId: string | null;
  title: string;
  shots: Screenshot[];
}
/** Captures d'un jeu, la plus récente d'abord. */
export const gameScreenshots = (id: string) => invoke<Screenshot[]>("game_screenshots", { id });
/** Toutes les captures, groupées par jeu : le jeu à la capture la plus récente d'abord, « Autres captures » en dernier. */
export const allScreenshots = () => invoke<ScreenshotGroup[]>("all_screenshots");
/** Montre la capture dans l'Explorateur (le chemin est retrouvé côté Rust). */
export const showScreenshot = (shot: Screenshot) => invoke<void>("show_screenshot", { id: shot.gameId, key: shot.key });
/** Morceau d'une session dans un jour du journal. */
export interface JournalSession {
  /** Début de la session (secondes Unix), `null` : sessions regroupées d'un ancien jour (heure inconnue). */
  start: number | null;
  /** Temps joué ce jour-là, en secondes. */
  secs: number;
  /** Partie commencée la veille (passée minuit). */
  continued: boolean;
}
/** Ce qu'un jeu a laissé dans un jour. `gameId` à `null` : captures sans jeu (« Autres captures »). */
export interface JournalGame {
  gameId: string | null;
  title: string;
  secs: number;
  sessions: JournalSession[];
  /** Succès débloqués ce jour-là (compte sûr, même sans détail). */
  unlocked: number;
  /** Détail de ces succès, dans l'ordre de la journée. */
  achievements: Achievement[];
  shots: Screenshot[];
}
export interface JournalDay {
  /** Date locale `AAAA-MM-JJ`. */
  date: string;
  secs: number;
  games: JournalGame[];
}
export interface JournalPage {
  /** Du plus récent au plus ancien. */
  days: JournalDay[];
  /** À renvoyer en `before` pour la page suivante, `null` : rien de plus ancien. */
  next: string | null;
}
/** Une page du journal (environ 30 jours actifs) avant `before` ; `game` : un seul jeu. */
export const journal = (before: string | null, game: string | null) => invoke<JournalPage>("journal", { before, game });

/** Écran de premier lancement : ce que le scan ne dit pas. */
export interface WelcomeInfo {
  /** Dossiers « Jeux », « Games » lus à la racine des disques. */
  folders: string[];
  /** Aperçu forcé (`LUDEX_WELCOME=1`) : réglages et déplacement des données simulés. */
  preview: boolean;
}
/** `null` : écran déjà vu (ou Ludex utilisé avant cet écran). */
export const welcome = () => invoke<WelcomeInfo | null>("welcome");
/** « C'est parti » : l'écran ne reviendra plus. */
export const welcomeDone = () => invoke<void>("welcome_done");

/* Barre de titre maison : commandes sans argument, la fenêtre visée est celle qui appelle
   (fenêtre principale seulement, refus côté Rust pour les autres). */
export const minimizeWindow = () => invoke<void>("window_minimize");
export const toggleMaximizeWindow = () => invoke<void>("window_toggle_maximize");
/** Même chemin que Alt+F4 : cachée dans la zone de notification si le réglage le demande. */
export const closeWindow = () => invoke<void>("window_close");

/** « Revoir l'écran de premier lancement » (Paramètres) : l'écran redevient dû. */
export const welcomeAgain = () => invoke<WelcomeInfo>("welcome_again");

/** « Quoi de neuf » : notes de la version installée. */
export interface WhatsNewInfo {
  version: string;
  /** Markdown dans les deux langues (`releaseNotes.ts`). */
  notes: string;
  /** Première ouverture après une mise à jour : à montrer sans être demandé. */
  due: boolean;
}
export const whatsNew = () => invoke<WhatsNewInfo>("whats_new");
/** Panneau fermé : ces notes ne reviendront plus d'elles-mêmes. */
export const whatsNewDone = () => invoke<void>("whats_new_done");
/** Page GitHub de la version installée. */
export const openReleasePage = () => invoke<void>("open_release_page");

export type Theme = "dark" | "light" | "system" | "oled" | "contrast" | "dusk" | "phosphor" | "mist" | "abyss" | "ember" | "grove" | "arcade" | "velvet" | "sorbet" | "lagoon" | "citrus" | "cartridge";
export const THEMES: readonly Theme[] = ["dark", "light", "system", "oled", "contrast", "dusk", "phosphor", "abyss", "ember", "grove", "arcade", "velvet", "mist", "sorbet", "lagoon", "citrus", "cartridge"];
export const OWN_ACCENT_THEMES: readonly Theme[] = THEMES.filter((th) => !["dark", "light", "system", "oled", "contrast"].includes(th));
export const THEME_LABEL: Record<Theme, string> = live(() => t.common.theme);

/** Couleur d'accent de l'interface ; turquoise (celle du logo) par défaut. */
export type Accent = "turquoise" | "blue" | "violet" | "pink" | "green";
export const ACCENTS: readonly Accent[] = ["turquoise", "blue", "violet", "pink", "green"];
export const ACCENT_LABEL: Record<Accent, string> = live(() => t.common.accent);

/** Réglages de l'écran Paramètres (`settings.rs`). */
export interface SettingsInfo {
  theme: Theme;
  accent: Accent;
  /** Langue choisie (`system` : celle de Windows). */
  language: LanguageSetting;
  /** Langue effective, résolue par Rust (Windows en français = `fr`, sinon `en`). */
  languageResolved: Lang;
  /** Format du plugin (« Alt+Space »), vide si désactivé. */
  quickShortcut: string;
  /** Le même, lisible (« Alt+Espace », « Désactivé »). */
  quickShortcutLabel: string;
  launchAtStartup: boolean;
  keepInTray: boolean;
  /** Dossier des copies de sauvegardes (affichage seulement). */
  savesDir: string;
  autoSaves: boolean;
  /** Écran de lancement « cinéma » au clic sur Jouer (vrai par défaut). */
  launchScreen: boolean;
  /** Extrait vidéo derrière le jeu sur lequel on s'arrête. */
  videoClips: boolean;
  askResume: boolean;
  disabledSources: Platform[];
  /** Jeux masqués par l'utilisateur (outils masqués d'office non compris). */
  hiddenGames: number;
  version: string;
  /** Versions bêta proposées en mise à jour (sans choix : vrai si la version installée est une bêta). */
  betaUpdates: boolean;
  /** Notifications Windows activées, par type. */
  notifications: NotificationPrefs;
  /** Windows a coupé les notifications de Ludex (ou toutes) : Ludex ne change pas ce réglage. */
  notificationsBlocked: boolean;
  /** Statut Discord des parties lancées depuis Ludex (faux par défaut). */
  discordPresence: boolean;
  /** Statut Discord sans le nom du jeu (« En jeu »). */
  discordHideName: boolean;
  /** Faux tant que cette version de Ludex n'a pas d'identifiant d'application Discord. */
  discordAvailable: boolean;
  /** Thèmes perso (`custom_theme.rs`, calculs dans `customTheme.ts`). */
  customThemes: CustomTheme[];
  /** Thème perso appliqué (id de la liste), `null` : le thème de base. */
  customTheme: string | null;
  /** Fond animé du mode canapé. */
  couchBackdrop: CouchBackdrop;
  couchFullscreen: boolean;
  textSize: TextSize;
  motion: Motion;
  editions: Editions | null;
  watchGiveaways: boolean;
  watchPrices: boolean;
  showKeyshops: boolean;
  discover: boolean;
  /** Pays des prix : `system` (région de Windows) ou un code de `countries`. */
  country: string;
  countryResolved: string;
  countries: string[];
  /** GG.deals donne des prix pour ce pays. */
  pricesCompared: boolean;
}
export const setCountry = (country: string) => invoke<SettingsInfo>("set_country", { country });
export type StoreWatch = "giveaways" | "prices" | "keyshops" | "discover";
export const setStoreWatch = (kind: StoreWatch, value: boolean) => invoke<SettingsInfo>("set_store_watch", { kind, value });
/** Fond du mode canapé : image fixe (par défaut), dérive lente, particules, dégradé qui respire. */
export type CouchBackdrop = "still" | "drift" | "particles" | "breathe";
export const COUCH_BACKDROPS: readonly CouchBackdrop[] = ["still", "drift", "particles", "breathe"];
/** Thème saisi dans l'éditeur ; sans id, un nouveau thème. */
export type ThemeInput = Omit<CustomTheme, "id"> & { id: string | null };
/** Enregistre (crée ou modifie) un thème perso, revérifié par Rust, et l'applique. */
export const saveCustomTheme = (theme: ThemeInput) => invoke<SettingsInfo>("save_custom_theme", { theme });
export const deleteCustomTheme = (id: string) => invoke<SettingsInfo>("delete_custom_theme", { id });
/** Applique un thème perso ; `null` : retour au thème de base. */
export const setCustomTheme = (id: string | null) => invoke<SettingsInfo>("set_custom_theme", { id });
export const addEditions = () => invoke<SettingsInfo | null>("add_editions");
export const removeEditions = () => invoke<SettingsInfo>("remove_editions");
export const setTextSize = (size: TextSize) => invoke<SettingsInfo>("set_text_size", { size });
export const setMotion = (motion: Motion) => invoke<SettingsInfo>("set_motion", { motion });
export const setCouchBackdrop = (backdrop: CouchBackdrop) => invoke<SettingsInfo>("set_couch_backdrop", { backdrop });
/** Types de notifications Windows (`notify.rs`). */
export type NotificationKind = "download" | "news" | "lowDisk" | "update" | "savesError" | "sale" | "freeGames";
export type NotificationPrefs = Record<NotificationKind, boolean>;
export const settings = () => invoke<SettingsInfo>("settings");
export const setNotification = (kind: NotificationKind, value: boolean) => invoke<SettingsInfo>("set_notification", { kind, value });
/** Clic sur une notification Windows : la fenêtre est déjà affichée, le front ouvre la cible. */
export type NotificationTarget = { target: "game"; id: string; tab: string | null } | { target: "storage" } | { target: "wishlist" } | { target: "offers" } | { target: "window" };
export const onNotificationOpen = (handler: (target: NotificationTarget) => void): Promise<UnlistenFn> =>
  listen<NotificationTarget>("notification-open", (e) => handler(e.payload));
export const setTheme = (theme: Theme) => invoke<SettingsInfo>("set_theme", { theme });
export const setAccent = (accent: Accent) => invoke<SettingsInfo>("set_accent", { accent });
/** Langue de l'interface, appliquée tout de suite (réglages publiés par `settings-changed`), puis rescan : bibliothèque relue. */
export const setLanguage = (language: LanguageSetting) => invoke<ScanResult>("set_language", { language });
/** Texte au format du plugin (`Ctrl+Shift+KeyL`), validé et enregistré côté Rust ; vide : désactivé. */
export const setQuickShortcut = (text: string) => invoke<SettingsInfo>("set_quick_shortcut", { text });
/** Coupe le raccourci actuel pendant sa saisie (`true`), puis le remet (`false`). */
export const pauseQuickShortcut = (paused: boolean) => invoke<void>("pause_quick_shortcut", { paused });
export const setLaunchAtStartup = (value: boolean) => invoke<SettingsInfo>("set_launch_at_startup", { value });
export const setKeepInTray = (value: boolean) => invoke<SettingsInfo>("set_keep_in_tray", { value });
export const setDiscordPresence = (value: boolean) => invoke<SettingsInfo>("set_discord_presence", { value });
export const setDiscordHideName = (value: boolean) => invoke<SettingsInfo>("set_discord_hide_name", { value });
export const setVideoClips = (value: boolean) => invoke<SettingsInfo>("set_video_clips", { value });
export const setAskResume = (value: boolean) => invoke<SettingsInfo>("set_ask_resume", { value });
export const setLaunchScreen = (value: boolean) => invoke<SettingsInfo>("set_launch_screen", { value });
/** Active ou désactive un launcher, puis rescanne : bibliothèque relue. */
export const setSourceEnabled = (platform: Platform, value: boolean) => invoke<ScanResult>("set_source_enabled", { platform, value });
/** Ré-affiche les jeux masqués par l'utilisateur ; renvoie leurs ids. */
export const showAllHidden = () => invoke<string[]>("show_all_hidden");
/** Recherche une mise à jour tout de suite ; `null` : Ludex est à jour. */
export const checkUpdate = () => invoke<UpdateInfo | null>("check_update");
/** Active ou quitte le canal bêta ; Ludex cherche aussitôt une version (`update-available`). */
export const setBetaUpdates = (value: boolean) => invoke<SettingsInfo>("set_beta_updates", { value });
export const onSettingsChanged = (handler: (event: SettingsInfo) => void): Promise<UnlistenFn> =>
  listen<SettingsInfo>("settings-changed", (e) => handler(e.payload));

/** Plein écran réel de la fenêtre principale (mode canapé), commandes sans argument. */
/** Mode canapé : fenêtre agrandie à l'entrée, rendue à sa taille (et plein écran quitté) à la sortie. */
export const enterCouchWindow = () => invoke<void>("window_enter_couch");
export const leaveCouchWindow = () => invoke<void>("window_leave_couch");
/** F11 dans le mode canapé : nouvel état du plein écran, `null` si le réglage l'interdit. */
export const toggleCouchFullscreen = () => invoke<boolean | null>("window_couch_fullscreen");
export const setCouchFullscreen = (value: boolean) => invoke<SettingsInfo>("window_set_couch_fullscreen", { value });

/** Page de diagnostic des launchers (`diagnostic.rs`), d'après le dernier scan. */
export type DiagSourceState = "unknown" | "absent" | "empty" | "games" | "disabled" | "error";
export interface DiagLocation {
  label: string;
  /** Chemin, ou clé du registre (`HKLM\…`, `HKCU\…`). */
  path: string;
  found: boolean;
}
export interface DiagSkipped {
  title: string;
  reason: string;
}
export interface DiagSource {
  /** Plateforme, ou `manual` pour les jeux ajoutés à la main. */
  id: Platform | "manual";
  label: string;
  state: DiagSourceState;
  /** Jeux trouvés ; écartés si le launcher est désactivé. */
  count: number;
  error: string | null;
  /** Durée de lecture au dernier scan. */
  millis: number | null;
  locations: DiagLocation[];
  skipped: DiagSkipped[];
  /** Applis masquées d'office. */
  tools: string[];
}
export type DiagServiceId = "images" | "art" | "details" | "hltb" | "saves" | "requirements" | "news" | "workshop" | "wishlist" | "gog" | "epicfree" | "epic" | "steam" | "retroart" | "giveaways" | "ggdeals" | "discover";
export interface DiagService {
  id: DiagServiceId;
  label: string;
  host: string;
  busy: boolean;
  /** Secondes Unix, depuis le démarrage de Ludex. */
  lastOk: number | null;
  lastError: string | null;
  errorAt: number | null;
}
/** État du statut Discord (`discord.rs`). */
export type DiscordState = "unconfigured" | "off" | "waiting" | "connected" | "absent" | "refused";
export interface DiscordStatus {
  state: DiscordState;
  error: string | null;
}
export interface Diagnostic {
  version: string;
  windows: string;
  webview: string | null;
  dataDir: string;
  scannedAt: number | null;
  created: number;
  sources: DiagSource[];
  services: DiagService[];
  /** Statut Discord (client Discord de ce PC, aucun réseau). */
  discord: DiscordStatus;
  /** Compte GOG connecté ou non (jamais d'identifiant). */
  gog: GogAccountState;
  /** Compte Epic connecté ou non (jamais d'identifiant). */
  epic: GogAccountState;
  /** Clé Web API Steam enregistrée ou non (jamais la clé). */
  steamKey: GogAccountState;
  /** Rapport texte anonymisé (nom d'utilisateur, compte Steam), prêt à copier, terminé par les
   * 50 dernières lignes du journal d'erreurs. */
  report: string;
}
export const diagnostic = () => invoke<Diagnostic>("diagnostic");
/** Journal d'erreurs (`logfile.rs`) montré dans l'Explorateur : chemin reconstruit côté Rust. */
export const openLog = () => invoke<void>("open_log");
/** Textes de « Signaler un problème » (`problem_report.rs`). */
export interface ProblemReport {
  /** Corps de l'issue GitHub, publique : ni chemin, ni titre de jeu, ni texte d'erreur. */
  public: string;
  /** Message à envoyer en privé : rapport complet du Diagnostic, anonymisé. */
  message: string;
}
export const problemReport = () => invoke<ProblemReport>("problem_report");
/** Issue GitHub remplie avec le dernier texte public lu : adresse et texte repris côté Rust. */
export const openProblemReport = () => invoke<void>("open_problem_report");
/** Page du dépôt de Ludex (« À propos ») : adresse fixée côté Rust. */
export const openTranslationGuide = () => invoke<void>("open_translation_guide");
export const openRepository = () => invoke<void>("open_repository");
export const openSupport = () => invoke<void>("open_support");

/** Contenu d'un export de données (`transfer.rs`), en nombres d'éléments. */
export interface TransferSummary {
  favorites: number;
  hidden: number;
  statuses: number;
  notes: number;
  reviews: number;
  collections: number;
  manualGames: number;
  titles: number;
  aliases: number;
  genres: number;
  launchArgs: number;
  wishes: number;
  playtimeGames: number;
  sessions: number;
  friends: number;
  covers: number;
}
/** Export écrit : nom du fichier (sans dossier) et contenu. */
export interface ExportInfo {
  file: string;
  summary: TransferSummary;
}
/** Archive choisie et vérifiée, en attente de confirmation. */
export interface ImportPreview {
  file: string;
  ludexVersion: string;
  /** Date de l'export en secondes Unix, 0 si inconnue. */
  created: number;
  summary: TransferSummary;
}
/** Import fait : bibliothèque relue, contenu importé, copie de sécurité faite avant. */
export interface ImportDone {
  scan: ScanResult;
  summary: TransferSummary;
  backup: string;
}
/** Fusion : les choix de ce PC gardés, ceux de l'archive ajoutés. Remplacement : ceux de l'archive. */
export type ImportMode = "merge" | "replace";
/** Sélecteur natif ouvert côté Rust ; `null` : annulé. */
export const exportData = () => invoke<ExportInfo | null>("export_data");
/** Sélecteur natif, archive lue et vérifiée côté Rust, rien d'écrit ; `null` : annulé. */
export const importData = () => invoke<ImportPreview | null>("import_data");
/** Jours des copies automatiques (`AAAA-MM-JJ`, `daily_copy.rs`), la plus récente d'abord. */
export const dataCopies = () => invoke<string[]>("data_copies");
/** Copie d'un jour lue et vérifiée côté Rust, puis confirmée ou oubliée comme un import. */
export const openDataCopy = (day: string) => invoke<ImportPreview>("open_data_copy", { day });
export const cancelImport = () => invoke<void>("cancel_import");
export const applyImport = (mode: ImportMode) => invoke<ImportDone>("apply_import", { mode });

/** Ce que l'import depuis Playnite ajouterait, ou a ajouté (`playnite.rs`). */
export interface PlayniteSummary {
  /** Jeux de la bibliothèque de Playnite. */
  total: number;
  favorites: number;
  statuses: number;
  playtimes: number;
  /** Jeux pas installés qui retrouveront leurs données une fois installés. */
  later: number;
  /** Jeux introuvables dans Ludex, avec quelques titres. */
  missing: number;
  missingTitles: string[];
  /** Statuts créés dans Playnite, sans équivalent dans Ludex. */
  unknownStatuses: string[];
}
/** Import fait : bibliothèque relue, contenu ajouté, copie de sécurité faite avant. */
export interface PlayniteDone {
  scan: ScanResult;
  summary: PlayniteSummary;
  backup: string;
}
/** Bibliothèque de Playnite lue côté Rust, rien d'écrit. Sélecteur natif si elle n'est pas trouvée
 * ou si `pick` ; `null` : annulé. */
export const importPlaynite = (pick: boolean) => invoke<PlayniteSummary | null>("import_playnite", { pick });
export const cancelPlaynite = () => invoke<void>("cancel_playnite");
export const applyPlaynite = () => invoke<PlayniteDone>("apply_playnite");

/** Morceau de texte d'une annonce ; `link` : numéro d'un lien Steam, ouvert par `openNews`. */
export interface NewsSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  link?: number;
}
/** Bloc d'une annonce, tiré du BBCode Steam côté Rust (jamais de HTML). */
export type NewsBlock =
  | { kind: "heading"; level: 1 | 2 | 3; spans: NewsSpan[] }
  | { kind: "paragraph"; spans: NewsSpan[] }
  | { kind: "list"; ordered: boolean; items: NewsSpan[][] }
  /** Image du CDN des annonces Steam, adresse vérifiée côté Rust. */
  | { kind: "image"; url: string }
  | { kind: "rule" };
/** Annonce officielle d'un jeu (Steam), dans la langue du studio. */
export interface News {
  gid: string;
  title: string;
  /** Publication, secondes Unix. */
  date: number;
  author: string | null;
  /** Notes de mise à jour. */
  update: boolean;
  image: string | null;
  excerpt: string;
  blocks: NewsBlock[];
}
/** Annonce récente d'un jeu « En cours », signalée une seule fois. */
export interface NewsAlert {
  id: string;
  game: string;
  title: string;
  gid: string;
  update: boolean;
}
/** Annonces du jeu (relues au plus toutes les 6 h) ; `seen` : l'onglet est affiché, plus de notification. */
export const gameNews = (id: string, seen: boolean) => invoke<News[]>("game_news", { id, seen });
/** Ouvre l'annonce sur Steam, ou son lien numéro `link` : l'adresse est reprise côté Rust. */
export const openNews = (id: string, gid: string, link: number | null) => invoke<void>("open_news", { id, gid, link });
export const onGameNews = (handler: (alerts: NewsAlert[]) => void): Promise<UnlistenFn> =>
  listen<NewsAlert[]>("game-news", (e) => handler(e.payload));

/** Disque proposé pour les données lourdes de Ludex (`relocate.rs`). */
export interface DiskChoice {
  /** Point de montage (« D:\ »), renvoyé tel quel pour choisir ce disque. */
  mount: string;
  /** « D: ». */
  letter: string;
  /** Nom du volume, vide s'il n'en a pas. */
  name: string;
  total: number;
  free: number;
  removable: boolean;
  /** Disque de Windows. */
  system: boolean;
  /** Disque des données lourdes aujourd'hui. */
  current: boolean;
  /** Dossier qui serait utilisé : « D:\Ludex ». */
  target: string;
}
/** Où sont les données de Ludex et combien elles pèsent (chemins en texte, affichage seulement). */
export interface DataLocation {
  /** Dossier choisi, vide = emplacement d'origine. */
  root: string;
  /** Dossier choisi introuvable (disque débranché ?). */
  missing: boolean;
  /** Cache des images et index de la base des sauvegardes. */
  cacheDir: string;
  cacheBytes: number;
  copiesDir: string;
  copiesBytes: number;
  /** Dossier des copies choisi à part : il ne bouge pas avec le reste. */
  copiesSeparate: boolean;
  /** Ce qui reste dans %APPDATA% (préférences, historique, petits caches). */
  keptDir: string;
  keptBytes: number;
  defaultCache: string;
  defaultCopies: string;
  disks: DiskChoice[];
  /** Dossier choisi avec le sélecteur, en attente de confirmation. */
  picked: string | null;
  /** Aperçu de l'écran d'accueil : rien n'est déplacé. */
  preview: boolean;
}
/** Destination d'un déplacement : jamais un chemin libre. */
export type DataTarget = { kind: "default" } | { kind: "drive"; mount: string } | { kind: "picked" };
export interface MoveDone {
  scan: ScanResult;
  location: DataLocation;
  /** Octets déplacés. */
  moved: number;
  /** Anciens dossiers pas entièrement supprimés. */
  warnings: string[];
}
export const dataLocation = () => invoke<DataLocation>("data_location");
/** Sélecteur de dossier natif côté Rust ; renvoie le dossier qui serait utilisé (`<choisi>\Ludex`), `null` si annulé. */
export const chooseDataDir = () => invoke<string | null>("choose_data_dir");
/** Copie, vérifie, puis supprime l'ancien ; refusé pendant une partie. Bibliothèque relue. */
export const moveData = (target: DataTarget) => invoke<MoveDone>("move_data", { target });

/** Prix de la boutique Steam, en centimes (`wishlist.rs`). */
export interface WishPrice {
  currency: string;
  initial: number;
  final: number;
  /** Remise en %, 0 sans promo, 100 pour un jeu offert. */
  discount: number;
  until?: number;
}
export interface WishQuote {
  price: number;
  lowest?: number;
}
export interface WishDeal {
  official?: WishQuote;
  keyshops?: WishQuote;
  currency: string;
}
/** Jeu de la liste de souhaits. */
export interface WishItem {
  appid: number;
  title: string;
  /** Date d'ajout, secondes Unix. */
  added: number;
  /** Prix vu à l'ajout. */
  addedPrice: WishPrice | null;
  /** Dernier prix connu. */
  price: WishPrice | null;
  /** `price` : en vente ; `noPrice` : gratuit ou pas encore en vente ; `unavailable` : retiré ou pas vendu dans le pays choisi ; `unknown` : jamais relu. */
  offer: "price" | "noPrice" | "unavailable" | "unknown";
  /** Plus bas prix vu, seulement s'il est sous le prix actuel. */
  lowest: WishPrice | null;
  checked: number | null;
  imageUrl: string;
  /** Id du jeu dans la bibliothèque : « Déjà à toi ». */
  owned: string | null;
  deal: WishDeal | null;
}
export interface Wishlist {
  items: WishItem[];
  /** Dernière relecture complète des prix. */
  checked: number | null;
  watching: boolean;
  compared: boolean;
}
/** Résultat de la recherche de la boutique Steam. */
export interface WishHit {
  appid: number;
  title: string;
  price: WishPrice | null;
  imageUrl: string;
  owned: string | null;
  /** Déjà dans la liste. */
  wished: boolean;
}
/** Promo nouvelle d'un jeu de la liste. */
export interface WishSale {
  appid: number;
  title: string;
  price: WishPrice;
}
export const wishlist = () => invoke<Wishlist>("wishlist");
/** Recherche dans la boutique Steam : seul le texte part, les résultats restent connus de Rust. */
export const wishlistSearch = (text: string) => invoke<WishHit[]>("wishlist_search", { text });
/** Ajoute un résultat de la dernière recherche, ou remet un jeu retiré (« Annuler »). */
export const wishlistAdd = (appid: number) => invoke<Wishlist>("wishlist_add", { appid });
export const wishlistRemove = (appid: number) => invoke<Wishlist>("wishlist_remove", { appid });
/** Page du jeu dans Steam (`steam://store/<appid>` reconstruit côté Rust). */
export const openStorePage = (appid: number) => invoke<void>("open_store_page", { appid });
export const openWikiPage = (id: string) => invoke<void>("open_wiki_page", { id });
export interface DiscoverFind {
  appid: number;
  title: string;
  details: GameDetails;
  reviews: { count: number; positive: number };
  price: WishPrice | null;
  imageUrl: string;
  heroUrl: string | null;
  wished: boolean;
}
export interface Discover {
  finds: DiscoverFind[];
  checked: number | null;
  partial: boolean;
  skipped: number;
}
export interface DiscoverPlan {
  on: boolean;
  searches: { id: string; tags: string[] }[];
}
export const discoverPlan = (likes: string[]) => invoke<DiscoverPlan>("discover_plan", { likes });
export const discover = (likes: string[]) => invoke<Discover>("discover", { likes });
export const discoverSkip = (appid: number, value: boolean) => invoke<number>("discover_skip", { appid, value });
export const discoverSkipNone = () => invoke<void>("discover_skip_none");
export const onWishlistChanged = (handler: (list: Wishlist) => void): Promise<UnlistenFn> =>
  listen<Wishlist>("wishlist-changed", (e) => handler(e.payload));
export const onWishlistSale = (handler: (sales: WishSale[]) => void): Promise<UnlistenFn> =>
  listen<WishSale[]>("wishlist-sale", (e) => handler(e.payload));

/** Jeu gratuit de l'Epic Games Store (`epic_free.rs`), maintenant ou bientôt. */
export interface FreeOffer {
  /** Id de l'offre dans la boutique Epic. */
  id: string;
  title: string;
  /** Début et fin de la gratuité, secondes Unix. */
  start: number;
  end: number;
  /** Gratuit maintenant (sinon : bientôt). */
  current: boolean;
  /** Image large vérifiée côté Rust (CDN d'Epic). */
  imageUrl: string | null;
  /** Id du jeu dans la bibliothèque : « Déjà à toi ». */
  owned: string | null;
}
export interface FreeGames {
  /** Gratuits maintenant (fin la plus proche d'abord), puis à venir. */
  items: FreeOffer[];
  /** Dernière lecture réussie. */
  checked: number | null;
  /** Une lecture tourne (`epic-free-changed` à la fin). */
  loading: boolean;
  off: boolean;
}
/** Jeux gratuits d'Epic depuis le cache ; relecture en fond si elle est due. */
export const epicFreeGames = () => invoke<FreeGames>("epic_free_games");
/** Page du jeu dans le launcher Epic (ou la boutique web), adresse reconstruite côté Rust. */
export const openEpicFree = (id: string) => invoke<void>("open_epic_free", { id });
export const onEpicFreeChanged = (handler: (free: FreeGames) => void): Promise<UnlistenFn> =>
  listen<FreeGames>("epic-free-changed", (e) => handler(e.payload));
/** Nouvelle fournée (titres), quand aucune notification Windows n'est partie. */
export const onEpicFreeNew = (handler: (titles: string[]) => void): Promise<UnlistenFn> =>
  listen<string[]>("epic-free-new", (e) => handler(e.payload));

export type GiftShop = "steam" | "gog" | "ubisoft" | "ea" | "battlenet" | "itch" | "drmfree";
export interface Gift {
  id: string;
  title: string;
  shop: GiftShop;
  end: number | null;
  imageUrl: string | null;
  owned: string | null;
}
export interface Giveaways {
  items: Gift[];
  checked: number | null;
  loading: boolean;
  off: boolean;
}
export const giveaways = () => invoke<Giveaways>("giveaways");
export const openGiveaway = (id: string | null) => invoke<void>("open_giveaway", { id });
export const onGiveawaysChanged = (handler: (list: Giveaways) => void): Promise<UnlistenFn> => listen<Giveaways>("giveaways-changed", (e) => handler(e.payload));
export const onGiveawaysNew = (handler: (gifts: Pick<Gift, "title" | "shop">[]) => void): Promise<UnlistenFn> =>
  listen<Pick<Gift, "title" | "shop">[]>("giveaways-new", (e) => handler(e.payload));

export const ggDealsKey = () => invoke<{ saved: boolean }>("ggdeals_key");
export const ggDealsKeySave = (key: string) => invoke<{ saved: boolean }>("ggdeals_key_save", { key });
export const ggDealsKeyRemove = () => invoke<{ saved: boolean }>("ggdeals_key_remove");
export const ggDealsKeyPage = () => invoke<void>("ggdeals_key_page");
export const wishlistCompare = () => invoke<{ appid: number; deal: WishDeal }[]>("wishlist_compare");
export const openGgDeals = (appid: number | null) => invoke<void>("open_ggdeals", { appid });

// Compte GOG facultatif (`gog_online`) : connexion par la page de GOG, jeux possédés pas installés,
// installation par l'installeur hors ligne officiel. Aucun jeton ne vient jusqu'ici ; le front
// n'envoie qu'un id de produit GOG numérique.
export type GogAccountState = "off" | "connected" | "expired";
export interface GogAccount {
  state: GogAccountState;
  /** Pseudo GOG (Paramètres seulement). */
  username: string | null;
  /** Fenêtre de connexion de GOG ouverte. */
  loginOpen: boolean;
  /** Dernière connexion ratée. */
  error: string | null;
}
export type GogPhase = "preparing" | "downloading" | "paused" | "verifying" | "installing" | "done" | "failed" | "cancelled";
export interface GogProgress {
  id: number;
  title: string;
  phase: GogPhase;
  /** Octets reçus et total de l'installeur. */
  received: number;
  total: number;
  /** Octets par seconde, `null` si inconnu. */
  speed: number | null;
  error: string | null;
  /** `gog:<id>` une fois le jeu vu par la source GOG. */
  gameId: string | null;
}
export interface GogGame {
  id: number;
  title: string;
  /** Vignette 16:9 de GOG (`images.gog-statics.com`), `null` si absente. */
  imageUrl: string | null;
}
export interface GogLibrary {
  account: GogAccount;
  games: GogGame[];
  /** Jeux possédés au total (DLC et lots compris). */
  owned: number;
  /** Dernière relecture de la liste (secondes Unix). */
  checked: number | null;
  error: string | null;
  job: GogProgress | null;
}
export const gogAccount = () => invoke<GogAccount>("gog_account");
export const gogLogin = () => invoke<GogAccount>("gog_login");
export const gogLogout = () => invoke<GogAccount>("gog_logout");
export const gogLibrary = (refresh: boolean) => invoke<GogLibrary>("gog_library", { refresh });
/** Ouvre le sélecteur de dossier côté Rust ; `false` si annulé. */
export const gogInstall = (id: number) => invoke<boolean>("gog_install", { id });
export const gogInstallPause = (id: number) => invoke<void>("gog_install_pause", { id });
export const gogInstallResume = (id: number) => invoke<void>("gog_install_resume", { id });
export const gogInstallCancel = (id: number) => invoke<void>("gog_install_cancel", { id });
export const gogInstallDismiss = (id: number) => invoke<void>("gog_install_dismiss", { id });
export const onGogAccount = (handler: (account: GogAccount) => void): Promise<UnlistenFn> =>
  listen<GogAccount>("gog-account", (e) => handler(e.payload));
export const onGogInstall = (handler: (progress: GogProgress) => void): Promise<UnlistenFn> =>
  listen<GogProgress>("gog-install", (e) => handler(e.payload));

// Compte Epic facultatif (`epic_online`) : même modèle que GOG (état et pseudo seulement, aucun
// jeton). Installation confiée au launcher Epic ; le front n'envoie qu'un `appName` d'Epic.
export interface EpicGame {
  /** `appName` d'Epic. */
  id: string;
  title: string;
  /** Vignette 16:9 du CDN d'Epic (`cdn1.epicgames.com`, `cdn2.unrealengine.com`), `null` si absente. */
  imageUrl: string | null;
}
export interface EpicLibrary {
  account: GogAccount;
  games: EpicGame[];
  /** Entrées de la bibliothèque (DLC et contenus compris). */
  owned: number;
  checked: number | null;
  error: string | null;
  /** Launcher Epic installé (sinon « Installer » ne peut rien ouvrir). */
  launcher: boolean;
}
export const epicAccount = () => invoke<GogAccount>("epic_account");
export const epicLogin = () => invoke<GogAccount>("epic_login");
export const epicLogout = () => invoke<GogAccount>("epic_logout");
export const epicLibrary = (refresh: boolean) => invoke<EpicLibrary>("epic_library", { refresh });
/** Ouvre le launcher Epic sur l'installation du jeu (URI reconstruite côté Rust). */
export const epicInstall = (id: string) => invoke<void>("epic_install", { id });
export const onEpicAccount = (handler: (account: GogAccount) => void): Promise<UnlistenFn> =>
  listen<GogAccount>("epic-account", (e) => handler(e.payload));

// Jeux Steam possédés pas installés (`steam_owned`) : liste locale sans compte (jeux déjà lancés
// sur le compte de ce PC), ou liste complète avec une clé Web API Steam facultative. La clé ne
// revient jamais au front : seulement son état. Le front n'envoie qu'un appid numérique.
export interface SteamKeyView {
  state: GogAccountState;
  error: string | null;
}
export interface SteamGame {
  /** Appid Steam. */
  id: number;
  title: string;
  /** En-tête de la boutique Steam (`header.jpg`). */
  imageUrl: string;
}
export interface SteamOwnedLibrary {
  key: SteamKeyView;
  /** `local` : `localconfig.vdf` ; `key` : `GetOwnedGames` avec la clé. */
  source: "local" | "key";
  games: SteamGame[];
  /** Jeux de la liste avant de retirer ceux qui sont installés. */
  owned: number;
  /** Dernière lecture de la liste complète, `null` pour la liste locale. */
  checked: number | null;
  error: string | null;
  /** Steam installé et un compte connu sur ce PC. */
  steam: boolean;
}
export const steamOwned = (refresh: boolean) => invoke<SteamOwnedLibrary>("steam_owned", { refresh });
export const steamKey = () => invoke<SteamKeyView>("steam_key");
/** Vérifie la clé auprès de Steam puis l'enregistre (chiffrée côté Rust) ; erreur = rien d'enregistré. */
export const steamKeySave = (key: string) => invoke<SteamOwnedLibrary>("steam_key_save", { key });
export const steamKeyRemove = () => invoke<SteamOwnedLibrary>("steam_key_remove");
/** Ouvre la page de Steam où l'utilisateur crée sa clé (adresse fixée côté Rust). */
export const steamKeyPage = () => invoke<void>("steam_key_page");
/** Ouvre Steam sur l'installation du jeu (`steam://install/<appid>` reconstruite côté Rust). */
export const steamInstall = (appid: number) => invoke<void>("steam_install", { appid });
export const onSteamKey = (handler: (key: SteamKeyView) => void): Promise<UnlistenFn> =>
  listen<SteamKeyView>("steam-key", (e) => handler(e.payload));

export type LocalStore = "ubisoft" | "amazon" | "itch";
export interface LocalOwnedGame {
  id: string;
  title: string;
  imageUrl: string | null;
}
export interface LocalOwnedLibrary {
  store: LocalStore;
  state: "absent" | "empty" | "unreadable" | "ready";
  games: LocalOwnedGame[];
  owned: number;
  elsewhere: number;
  updated: number | null;
  launcher: boolean;
}
export const localOwned = (store: LocalStore) => invoke<LocalOwnedLibrary>("local_owned", { store });
export const localInstall = (store: LocalStore, id: string) => invoke<void>("local_owned_install", { store, id });
export const onLocalOwned = (handler: () => void): Promise<UnlistenFn> => listen("local-owned", () => handler());

/** Émulation (Paramètres) : émulateurs, consoles et dossiers de ROMs vus au dernier scan. */
export interface EmulationInfo {
  /** Faux avant le premier scan complet. */
  scanned: boolean;
  emulators: { key: string; name: string; path: string; systems: string[] }[];
  systems: EmuSystem[];
  /** Dossiers parcourus : choisis (`user`), déclarés par un émulateur, ou trouvés d'après leur nom. */
  folders: { path: string; origin: "user" | "emulator" | "folder"; emulator: string | null; found: boolean }[];
  /** Dossiers choisis dans les Paramètres : clé à renvoyer pour en retirer un, chemin à montrer. */
  romDirs: { key: string; path: string }[];
}
export interface EmuSystem {
  id: string;
  name: string;
  games: number;
  /** Émulateurs installés qui lancent cette console. */
  emulators: { key: string; name: string }[];
  /** Choix de l'utilisateur, `null` : automatique. */
  chosen: string | null;
}
export interface EmulationUpdate {
  info: EmulationInfo;
  scan: ScanResult;
}
export const emulationInfo = () => invoke<EmulationInfo>("emulation_info");
/** Sélecteur de dossier côté Rust ; `null` si annulé. */
export const addRomDir = () => invoke<EmulationUpdate | null>("add_rom_dir");
export const removeRomDir = (key: string) => invoke<EmulationUpdate>("remove_rom_dir", { key });
export const setEmulatorChoice = (system: string, emulator: string | null) => invoke<EmulationUpdate>("set_emulator_choice", { system, emulator });

export interface CardOptions {
  playtime: boolean;
  progress: boolean;
  achievements: boolean;
  unlisted: boolean;
}
export interface FriendGame {
  title: string;
  platform: Platform | null;
  minutes: number | null;
  status: Status | null;
  favorite: boolean;
  achievements: [number, number] | null;
  mine: string[];
}
export interface Friend {
  id: string;
  name: string;
  created: number;
  games: FriendGame[];
}
export interface Friends {
  name: string;
  options: CardOptions;
  friends: Friend[];
}
export interface FriendAdded {
  id: string;
  updated: boolean;
  view: Friends;
}
export const MAX_CARD_NAME = 30;
export interface Profile {
  name: string;
  avatar: string;
  photo: string | null;
}
export const loadProfile = () => invoke<Profile>("profile");
export const saveProfile = (name: string, avatar: string) => invoke<Profile>("save_profile", { name, avatar });
export const chooseProfilePhoto = () => invoke<Profile | null>("choose_profile_photo");
export const loadFriends = () => invoke<Friends>("friends");
export const savePlayerCard = (name: string, options: CardOptions) => invoke<string | null>("save_player_card", { name, options });
export const addFriend = () => invoke<FriendAdded | null>("add_friend");
export const removeFriend = (id: string) => invoke<Friends>("remove_friend", { id });
export const restoreFriend = () => invoke<Friends>("restore_friend");

export type HubVisibility = "friends" | "everyone";
export type HubRelation = "self" | "friend" | "asked" | "asking" | "none";
export interface HubTopGame {
  title: string;
  minutes: number | null;
}
export interface HubStats {
  minutes: number | null;
  games: number | null;
  finished: number | null;
  perfect: number | null;
  top: HubTopGame[];
  syncedAt: number | null;
}
export interface HubPerson {
  id: string;
  name: string;
  bio: string | null;
  relation: HubRelation;
  moderator: boolean;
  stats: HubStats | null;
}
export interface HubMe extends HubPerson {
  friendCode: string;
  role: "member" | "moderator" | "admin";
  visibility: HubVisibility;
  shareTime: boolean;
  shareTop: boolean;
  hidden: boolean;
  notice: string | null;
  suspension: { until: number | null; reason: string | null; appealed: boolean } | null;
}
export interface HubSnapshot {
  me: HubMe;
  people: { people: HubPerson[]; blocked: { id: string; name: string }[] };
  at: number;
}
export interface HubView {
  available: boolean;
  signedIn: boolean;
  snapshot: HubSnapshot | null;
  problem: string | null;
  offline: boolean;
}
export interface HubProfile {
  name: string;
  bio: string | null;
  visibility: HubVisibility;
  shareTime: boolean;
  shareTop: boolean;
}
export const HUB_REASONS = ["insult", "hate", "sexual", "spam", "impersonation", "other"] as const;
export type HubReason = (typeof HUB_REASONS)[number];
export type HubFriendAction = "ask" | "accept" | "refuse" | "remove" | "block" | "unblock";
export type HubModeration = "keep" | "clear" | "rename" | "suspend" | "ban" | "lift";
export interface HubReported {
  id: string;
  name: string;
  bio: string | null;
  top: HubTopGame[];
  role: HubMe["role"];
  hidden: boolean;
  suspended: boolean;
  earlier: number;
  reports: { reason: string; detail: string | null; at: number }[];
}
export interface PlayerGuide {
  id: string;
  author: string;
  mine: boolean;
  game: string;
  achievement: string | null;
  achievementName: string | null;
  title: string;
  body: string;
  lang: string;
  useful: number;
  voted: boolean;
  hidden: boolean;
  removedReason: string | null;
  updatedAt: number;
}
export const GUIDE_REASONS = ["copied", "spam", "insult", "hate", "sexual", "other"] as const;
export type GuideReason = (typeof GUIDE_REASONS)[number];
export interface HubReportedGuide {
  id: string;
  game: string;
  achievement: string | null;
  title: string;
  body: string;
  author: string;
  hidden: boolean;
  reports: HubReported["reports"];
}
export interface PlayerReview {
  id: string;
  author: string;
  mine: boolean;
  friend: boolean;
  game: string;
  gameId: string | null;
  audience: HubVisibility;
  overall: number;
  scores: Partial<Record<Criterion, number>>;
  body: string | null;
  spoiler: string | null;
  bodySpoiler: boolean;
  hidden: boolean;
  removedReason: string | null;
  lang: string;
  minutes: number | null;
  finished: boolean;
  useful: number;
  voted: boolean;
  updatedAt: number;
}
export interface GameReviews {
  count: number;
  average: number | null;
  scores: Partial<Record<Criterion, number>>;
  reviews: PlayerReview[];
}
export interface MemberReviews {
  common: number;
  agreement: number | null;
  reviews: PlayerReview[];
}
export const REVIEW_REASONS = ["spoiler", "insult", "hate", "sexual", "spam", "other"] as const;
export type ReviewReason = (typeof REVIEW_REASONS)[number];
export type ReviewDecision = "keep" | "spoiler" | "remove";
export interface HubReportedReview {
  id: string;
  game: string;
  body: string | null;
  spoiler: string | null;
  bodySpoiler: boolean;
  author: string;
  hidden: boolean;
  reports: HubReported["reports"];
}
export interface HubDecision {
  review: string | null;
  guide: string | null;
  moderator: string | null;
  target: string | null;
  targetId: string;
  action: string;
  reason: string | null;
  at: number;
  suspended: boolean;
}
export interface HubQueue {
  reported: HubReported[];
  guides: HubReportedGuide[];
  reviews: HubReportedReview[];
  log: HubDecision[];
}
export const loadHub = () => invoke<HubView>("hub");
export const refreshHub = () => invoke<HubView>("hub_refresh");
export const hubInviteNeeded = () => invoke<boolean>("hub_invite_needed");
export const hubSignUp = (profile: HubProfile, invite: string, oldEnough: boolean) => invoke<HubView>("hub_sign_up", { profile, invite, oldEnough });
export const hubOpenKey = () => invoke<HubView | null>("hub_open_key");
export const hubSaveKey = () => invoke<string | null>("hub_save_key");
export const hubChangeKey = () => invoke<void>("hub_change_key");
export const hubSignOut = () => invoke<HubView>("hub_sign_out");
export const hubDelete = () => invoke<HubView>("hub_delete");
export const hubExport = () => invoke<string | null>("hub_export");
export const hubUpdateProfile = (profile: HubProfile) => invoke<HubView>("hub_update_profile", { profile });
export const hubFind = (query: string) => invoke<HubPerson | null>("hub_find", { query });
export const hubFriend = (id: string, action: HubFriendAction) => invoke<HubView>("hub_friend", { id, action });
export const hubReport = (id: string, reason: HubReason, detail: string) => invoke<void>("hub_report", { id, reason, detail });
export const hubAppeal = (detail: string) => invoke<HubView>("hub_appeal", { detail });
export const hubInvite = () => invoke<{ code: string; expiresAt: number }>("hub_invite");
export const hubQueue = () => invoke<HubQueue>("hub_queue");
export const hubModerate = (id: string, action: HubModeration, reason: string, days: number | null) => invoke<HubQueue>("hub_moderate", { id, action, reason, days });
export const hubSetModerator = (id: string, moderator: boolean) => invoke<HubView>("hub_set_moderator", { id, moderator });
export const openHubRules = () => invoke<void>("hub_rules");
export const hubGameGuides = (id: string) => invoke<PlayerGuide[]>("hub_game_guides", { id });
export const hubMyGuides = () => invoke<PlayerGuide[]>("hub_my_guides");
export const hubWriteGuide = (id: string, achievement: string | null, title: string, body: string) => invoke<PlayerGuide>("hub_write_guide", { id, achievement, title, body });
export const hubEditGuide = (guide: string, title: string, body: string) => invoke<PlayerGuide>("hub_edit_guide", { guide, title, body });
export const hubDeleteGuide = (guide: string) => invoke<void>("hub_delete_guide", { guide });
export const hubVoteGuide = (guide: string, useful: boolean) => invoke<PlayerGuide>("hub_vote_guide", { guide, useful });
export const hubReportGuide = (guide: string, reason: GuideReason, detail: string) => invoke<void>("hub_report_guide", { guide, reason, detail });
export const hubModerateGuide = (guide: string, remove: boolean, reason: string) => invoke<HubQueue>("hub_moderate_guide", { guide, remove, reason });
export const hubGameReviews = (id: string) => invoke<GameReviews>("hub_game_reviews", { id });
export const hubFriendReviews = () => invoke<PlayerReview[]>("hub_friend_reviews");
export const hubMemberReviews = (member: string | null) => invoke<MemberReviews>("hub_member_reviews", { member });
export const hubMyReview = (id: string) => invoke<PlayerReview | null>("hub_my_review", { id });
export const hubPublishReview = (id: string, audience: HubVisibility) => invoke<PlayerReview>("hub_publish_review", { id, audience });
export const hubWithdrawReview = (review: string) => invoke<void>("hub_withdraw_review", { review });
export const hubVoteReview = (review: string, useful: boolean) => invoke<PlayerReview>("hub_vote_review", { review, useful });
export const hubReportReview = (review: string, reason: ReviewReason, detail: string) => invoke<void>("hub_report_review", { review, reason, detail });
export const hubModerateReview = (review: string, decision: ReviewDecision, reason: string) => invoke<HubQueue>("hub_moderate_review", { review, decision, reason });
