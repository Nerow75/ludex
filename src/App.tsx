import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type SetStateAction } from "react";
import {
  availableUpdate,
  addFoundGames,
  addGame,
  addGameFolder,
  changeExecutable,
  chooseBuild,
  createCollection,
  createSmartCollection,
  deleteCollection,
  closeWindow,
  enterCouchWindow,
  leaveCouchWindow,
  toggleCouchFullscreen,
  gameSessions,
  getCollections,
  installUpdate,
  launchGame,
  onDropHover,
  onImageDrag,
  onImagesDropped,
  pickImages,
  placeImages,
  onGamesDropped,
  onSettingsChanged,
  settings as readSettings,
  onGameArt,
  onGameDetails,
  onGameSize,
  onGameInstall,
  onGameHltb,
  onGameAchievements,
  onGameNews,
  onNotificationOpen,
  onWishlistSale,
  onEpicFreeNew,
  onGiveawaysNew,
  onGameSession,
  onLibraryChanged,
  onUpdateAvailable,
  onScreenProblem,
  onTrayHint,
  onTrayLaunch,
  openInstallDir,
  createShortcut,
  MOOD_LABEL,
  PLATFORM_LABEL,
  PLATFORMS,
  MAX_COLLECTION_NAME,
  removeGame,
  renameCollection,
  renameGame,
  allowScan,
  loadProfile,
  type Profile,
  scanLibrary,
  setFavorite,
  setHunt,
  setGames,
  setHidden,
  setInCollection,
  updateSmartCollection,
  quietResume,
  setNote,
  writeResume,
  setReview,
  setAliases,
  setGenres,
  setLaunchArgs,
  setStatus,
  setVersions,
  STATUS_LABEL,
  type AddReport,
  type Collection,
  type CollectionsInfo,
  type ArtEvent,
  type ArtKind,
  type ImageBatch as ImageBatchData,
  type Game,
  type GameEdit,
  type Platform,
  type LibraryUpdate,
  type Mood,
  type Review,
  type ScanResult,
  type SessionEvent,
  type SettingsInfo,
  type Status,
  type UpdateInfo,
  type WelcomeInfo,
  type WhatsNewInfo,
  welcome as getWelcome,
  welcomeAgain,
  welcomeDone,
  whatsNew as getWhatsNew,
  whatsNewDone,
  setTextSize,
} from "./lib/api";
import { newsToast } from "./lib/news";
import { saleToast } from "./lib/wishlist";
import { freeToast } from "./lib/freeGames";
import { giftToast } from "./lib/giveaways";
import { AMBIENT_DELAY_MS, ambientFromImage, knownAmbient, titleColor } from "./lib/color";
import { useGamepad, type PadAction } from "./lib/gamepad";
import { COUCH_KEY, COUCH_VALUES, couchPadAction, type CouchAction } from "./lib/couch";
import {
  hasFacets,
  isAscending,
  COVER_SIZES,
  type CoverSize,
  LAYOUTS,
  libraryGenres,
  libraryMoods,
  libraryTags,
  tagsBesidesGenres,
  matchesFilter,
  matchesStatuses,
  NO_FACETS,
  recentGames,
  remember,
  rememberFacets,
  remembered,
  rememberedFacets,
  rememberedText,
  countFilters,
  rememberedStatuses,
  rememberStatuses,
  rememberedNotStatuses,
  rememberNotStatuses,
  sortLabel,
  sortMeta,
  sortWay,
  SORTS,
  STATUS_FILTER_LABEL,
  type Facets,
  type Filter,
  type Layout,
  type Sort,
  type StatusChoice,
} from "./lib/library";
import { pageIn, pageMove } from "./lib/pageMotion";
import { leaveFor, NO_TRAIL, walk, wayOfButton, wayOfKey, type TrailWay } from "./lib/trail";
import { arrangeSections, collectionFaces, collectionSections, entryId, hasOwnPage, MINE_GROUP, screenOf, sectionOf, SECTIONS, worksWithoutGames, type Section, type SectionContext } from "./lib/sections";
import { formatScore, overallScore, scoreChoices, scoreFilterLabel } from "./lib/review";
import { matchesRules, NO_RULES, rulesFromFilters, rulesSummary, toggled } from "./lib/smart";
import { completions, findGames, mindOf, refinements, searchIdeas } from "./lib/understand";
import { LETTERS_MIN } from "./lib/libraryBar";
import { gameMenu, selectEntries, type MenuAction, type MenuEntry, type Point } from "./lib/contextMenu";
import { NO_PICKS, pickAll, pickedGames, pickRange, picksFavorite, picksHidden, picksMenu, picksStatus, picksTargets, togglePick, type Picks, type PicksAction } from "./lib/picks";
import { addToast } from "./lib/addGames";
import { addPatch, applyPatches, PATCH_WAIT_MS, type Patches } from "./lib/patches";
import { awaitingGames, libraryToast, nextScan, splitSources, welcomeReady } from "./lib/scan";
import { ContextMenu } from "./components/ContextMenu";
import { GamePage } from "./components/GamePage";
import { ficheNext, GameStrip, type FicheEdit } from "./components/GameStrip";
import { Sidebar, SIDEBAR_NARROW } from "./components/Sidebar";
import { OwnedHint } from "./components/OwnedHint";
import { ideaId, SearchIdeas } from "./components/SearchIdeas";
import { Understood } from "./components/Understood";
import { SmartEditor, type SmartDraft } from "./components/SmartEditor";
import { LauncherIcon } from "./components/LauncherIcon";
import { LibraryGrid } from "./components/LibraryGrid";
import { PickBar } from "./components/PickBar";
import { PlaceRow } from "./components/PlaceRow";
import { CollectionDrag } from "./components/CollectionDrag";
import { showKeyHints, useInputMode } from "./components/useInputMode";
import { FilterMenu } from "./components/FilterMenu";
import { FilterRow } from "./components/FilterRow";
import { LetterRail } from "./components/LetterRail";
import { LibraryList } from "./components/LibraryList";
import { SHIFT_EVENT } from "./components/ProgressBoard";
import { leftBehind, SCROLL_STEP, spatialNext, type Direction } from "./lib/spatial";
import { installPatch } from "./lib/install";
import {
  cardKey,
  collectionTargets,
  faceFor,
  favoriteChanges,
  ficheOf,
  groupVersions,
  hasVersion,
  hiddenChanges,
  inverse,
  linkChanges,
  versionPlatforms,
  reviewChanges,
  playingCards,
  preferChanges,
  separateChanges,
  statusChanges,
  versionLabel,
  versionsOf,
  withFace,
  type Change,
  type VersionPrefs,
} from "./lib/versions";
import { FAKE_GAMES, withFakeGames } from "./lib/fake";
import { revealScroll } from "./lib/virtual";
import { InlineInput } from "./components/InlineInput";
import { DownloadIcon, EyeOffIcon, GridIcon, GridLargeIcon, GridSmallIcon, ListIcon, PencilIcon, PlusIcon, RefreshIcon, SearchIcon, SlidersIcon, SortWayIcon, SparkIcon, StarIcon, TrashIcon } from "./components/Icons";
import { PageHead, PageTools, PageToolsSlot } from "./components/PageHead";
import { AddGames } from "./components/AddGames";
import { ReportDialog } from "./components/ReportDialog";
import { ReviewDialog } from "./components/ReviewDialog";
import { DragMark, dragTargetAt, type DragTarget } from "./components/DragMark";
import { GameImages } from "./components/GameImages";
import { ImageBatch } from "./components/ImageBatch";
import { SettingsView } from "./components/SettingsView";
import { EmptyState, LibrarySkeleton } from "./components/States";
import WelcomeScreen from "./components/WelcomeScreen";
import { ProfileDialog } from "./components/ProfileForm";
import { TourCard } from "./components/TourCard";
import { NO_PROFILE } from "./lib/profile";
import { dueTour, freshTour, readTour, saveTour, withSeen, type TourState } from "./lib/tour";
import type { WelcomeStep } from "./lib/welcome";
import WhatsNew from "./components/WhatsNew";
import { gamesCount, libraryAnnouncement } from "./lib/a11y";
import { nextTextSize, scrollBehavior } from "./lib/accessibility";
import { digitOf, textStep } from "./lib/shortcuts";
import { noteTextSize, textSize } from "./lib/theme";
import CouchMode from "./components/CouchMode";
import { LaunchScreen } from "./components/LaunchScreen";
import { clipStage } from "./lib/clips";
import { outsideLaunchScreen } from "./lib/launch";
import { asksResume } from "./lib/resume";
import { ResumeAsk } from "./components/ResumeAsk";
import { WindowControls } from "./components/WindowControls";
import { rememberSettingsPage } from "./lib/settingsPages";
import { allPlaces, findPlaces, type Place } from "./lib/places";
import { formatNumber, t, useLang } from "./lib/i18n";
import { genreLabel, ludexVersion } from "./lib/format";

interface Toast {
  title: string;
  detail?: string;
  error?: boolean;
  spin?: boolean;
  /** `undo` : « Annuler » d'une action réversible (Ctrl+Z le déclenche). */
  action?: { label: string; run: () => void; undo?: boolean };
}

/** Durée du « Annuler » des actions réversibles (masquer, favori, statut, collection). */
const UNDO_MS = 5000;
const NO_COLLECTIONS: readonly Collection[] = [];

/** Menu contextuel ouvert sur un jeu ; `origin` reprend le focus à la fermeture. */
interface MenuState {
  gameId: string;
  at: Point;
  keyboard: boolean;
  origin: HTMLElement | null;
}

/** Manette pendant le menu contextuel : mêmes touches que le clavier. */
const PAD_MENU_KEYS: Partial<Record<PadAction, string>> = {
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  confirm: "Enter",
  details: "Enter",
  back: "Escape",
  menu: "Escape",
};

/** Élément d'un jeu qui reçoit le focus : sa jaquette, sa tuile ou sa ligne. */
const FICHE_SETTLES_MS = 400;

const focusTarget = (holder: HTMLElement) => holder.querySelector<HTMLElement>("button") ?? holder;

/** Section des Paramètres : hors de la liste (ni Ctrl+chiffre ni LB/RB), ouverte par Ctrl+, ou le bas de la barre. */
const SETTINGS_ID = "settings";
/** Collection automatique pas encore créée : hors de la barre latérale, jamais retenue. */
const DRAFT_ID = "smart-draft";

const FILTERS: readonly Filter[] = ["all", "favorites", ...PLATFORMS, "hidden"];
/** Libellé d'un filtre, lu dans la langue actuelle. */
const filterLabel = (f: Filter): string =>
  f === "all" || f === "favorites" || f === "hidden" ? t.app.filter[f] : PLATFORM_LABEL[f];

const SIZE_ICON: Record<CoverSize, () => React.JSX.Element> = { small: GridSmallIcon, medium: GridIcon, large: GridLargeIcon };

export default function App() {
  // Toute l'interface se redessine au changement de langue.
  useLang();
  const [scan, setScanNow] = useState<ScanResult | null>(null);
  const waiting = useRef<Patches>(new Map());
  const waitTimer = useRef<number | undefined>(undefined);
  const applyWaiting = useCallback(() => {
    window.clearTimeout(waitTimer.current);
    waitTimer.current = undefined;
    if (!waiting.current.size) return;
    const patches = waiting.current;
    waiting.current = new Map();
    setScanNow((s) => {
      const games = s && applyPatches(s.games, patches);
      return !s || !games || games === s.games ? s : { ...s, games };
    });
  }, []);
  const setScan = useCallback((next: SetStateAction<ScanResult | null>) => {
    applyWaiting();
    setScanNow(next);
  }, [applyWaiting]);
  const patchSoon = useCallback((id: string, patch: Partial<Game>) => {
    addPatch(waiting.current, id, patch);
    waitTimer.current ??= window.setTimeout(applyWaiting, PATCH_WAIT_MS);
  }, [applyWaiting]);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fiche, setFiche] = useState<{ id: string; key: number; settled: boolean; leaving: boolean } | null>(null);
  const ficheCount = useRef(0);
  const [picks, setPicks] = useState<Picks>(NO_PICKS);
  const pickAnchor = useRef<string | null>(null);
  const [namingPicks, setNamingPicks] = useState(false);
  const ficheOrigin = useRef<HTMLElement | null>(null);
  /** Jeu visé par l'index des lettres : jaquette à amener à l'écran, avec le focus. */
  const [reveal, setReveal] = useState<{ id: string; key: number } | null>(null);
  const revealing = useRef(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>(() => remembered("filter", FILTERS, "all"));
  const [sort, setSort] = useState<Sort>(() => remembered("sort", SORTS, "recent"));
  const [sortReversed, setSortReversed] = useState(() => remembered("sortReversed", ["yes", "no"], "no") === "yes");
  // Grille de jaquettes ou liste dense.
  const [layout, setLayout] = useState<Layout>(() => remembered("layout", LAYOUTS, "grid"));
  const [coverSize, setCoverSize] = useState<CoverSize>(() => remembered("coverSize", COVER_SIZES, "medium"));
  // Tag Steam, ambiance et genre choisis, en plus du filtre par launcher.
  const [facets, setFacets] = useState<Facets>(rememberedFacets);
  const [statuses, setStatuses] = useState<StatusChoice[]>(rememberedStatuses);
  const [notStatuses, setNotStatuses] = useState<StatusChoice[]>(rememberedNotStatuses);
  // Barre latérale : section affichée et barre repliée (icônes seules), gardées entre deux lancements.
  // Une section de collection est vérifiée à l'affichage (collection supprimée : première section).
  const [shopQuery, setShopQuery] = useState<string | null>(null);
  const [sectionId, setSectionId] = useState(() => rememberedText("section") ?? SECTIONS[0].id);
  /** Collections de l'utilisateur et de Steam, relues avec la bibliothèque. */
  const [collections, setCollections] = useState<CollectionsInfo | null>(null);
  /** Collection automatique en cours d'écriture : la grille montre en direct les jeux trouvés. */
  const [draft, setDraft] = useState<SmartDraft | null>(null);
  const [settingsSpot, setSettingsSpot] = useState<string | null>(null);
  const spotted = useCallback(() => setSettingsSpot(null), []);
  const [savingDraft, setSavingDraft] = useState(false);
  const [collapsed, setCollapsed] = useState(() => remembered("sidebar", ["open", "collapsed"], "open") === "collapsed");
  /** Journal restreint à un jeu (« Voir son journal » de la fiche). Quitte la restriction en changeant de section. */
  const [journalGameId, setJournalGameId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  // Menu contextuel : l'état pour l'affichage, une copie dans une ref pour les écouteurs globaux.
  const [menu, setMenu] = useState<MenuState | null>(null);
  const menuRef = useRef<MenuState | null>(null);
  /** Heure de la dernière ouverture au clavier : le `contextmenu` que la WebView envoie ensuite est ignoré. */
  const keyMenuAt = useRef(0);
  /** Champ de la fiche à ouvrir dès qu'elle est affichée (Renommer, Nouvelle collection… du menu). */
  const [ficheEdit, setFicheEdit] = useState<{ id: string; kind: FicheEdit } | null>(null);
  const [ambient, setAmbient] = useState<string | null>(null);
  /** Jeux suivis par Ludex, lancés d'ici ou non, dont un processus tourne. */
  const [playing, setPlaying] = useState<ReadonlySet<string>>(() => new Set());
  const playingRef = useRef(playing);
  playingRef.current = playing;
  /** Écran de lancement : réglage des Paramètres (vrai par défaut), puis lancement affiché. */
  const launchScreenOn = useRef(true);
  const askResumeOn = useRef(true);
  const gamesNow = useRef<readonly Game[]>([]);
  const [asking, setAsking] = useState<{ id: string; secs: number } | null>(null);
  const [launching, setLaunching] = useState<{ id: string; key: number; alreadyPlaying: boolean; error: string | null } | null>(null);
  const launchingRef = useRef(launching);
  launchingRef.current = launching;
  /** Fermeture de l'écran de lancement depuis la manette (posée par LaunchScreen). */
  const launchClose = useRef<(() => void) | null>(null);
  /** « Signaler un problème » ouvert. */
  const [reporting, setReporting] = useState(false);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const toastTimer = useRef<number>(undefined);
  /** Toast affiché et sa durée, pour Ctrl+Z et pour reprendre le compte à rebours après un survol. */
  const toastLive = useRef<{ toast: Toast | null; ms: number }>({ toast: null, ms: 0 });
  const searchRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLElement>(null);
  const placeRef = useRef<HTMLDivElement>(null);
  /** Mode canapé (plein écran, pour la TV), retenu : Ludex se rouvre ainsi s'il a été quitté ainsi. */
  const [couch, setCouch] = useState(() => remembered(COUCH_KEY, COUCH_VALUES, "off") === "on");
  const couchOpen = useRef(false);
  /** Actions de la manette pendant le mode canapé (posé par CouchMode). */
  const couchControl = useRef<((a: CouchAction) => void) | null>(null);
  const setCouchMode = useCallback((on: boolean) => {
    setCouch(on);
    remember(COUCH_KEY, on ? "on" : "off");
  }, []);

  // Les applis masquées (Wallpaper Engine…) restent dans le scan mais n'apparaissent que dans « Masqués ».
  // Bibliothèque factice (mesures avec beaucoup de jeux) seulement dans une build faite pour : `FAKE_GAMES` vaut 0 sinon.
  const games = useMemo(() => (FAKE_GAMES ? withFakeGames(scan?.games ?? [], FAKE_GAMES) : scan?.games ?? []), [scan]);
  gamesNow.current = games;
  const cards = useMemo(() => groupVersions(games), [games]);
  const cardOf = useMemo(() => {
    const byId = new Map(cards.flatMap((c) => versionsOf(c).map((v) => [v.id, c] as const)));
    return (id: string | null | undefined): Game | null => {
      const card = id ? byId.get(id) : undefined;
      return card ? withFace(card, id) : null;
    };
  }, [cards]);
  const cardPlaying = useMemo(() => playingCards(cards, playing), [cards, playing]);
  useEffect(() => clipStage.hold(playing.size > 0), [playing]);
  // Sections fixes, puis une par collection (après : les raccourcis Ctrl+1… des fixes ne bougent pas).
  const sections = useMemo<Section[]>(() => arrangeSections(collectionSections(collections, games)), [collections, games]);
  // Rendu appelé plus bas, une fois l'état (mise à jour, écran d'accueil) déclaré.
  const settingsSection: Section = {
    id: SETTINGS_ID,
    label: t.app.settings,
    icon: SlidersIcon,
    render: () => (
      <SettingsView
        scan={scan}
        onScan={(result) => {
          setScan(result);
          loadCollections();
        }}
        onShown={(ids) => {
          const shown = new Set(ids);
          setScan((s) => s && { ...s, games: s.games.map((g) => (shown.has(g.id) ? { ...g, hidden: false } : g)) });
          if (ids.length) showToast({ title: t.app.toast.gamesBack(ids.length) });
        }}
        onWelcome={(next) => {
          setWelcomeStart("profile");
          setWelcomeInfo(next);
        }}
        tips={tour.on}
        onTips={(on) => changeTour((s) => (on ? freshTour(true) : { ...s, on: false }))}
        onWhatsNew={setNewsInfo}
        update={update}
        onInstallUpdate={runUpdate}
        onReport={() => setReporting(true)}
        onAddGames={openAddGames}
        onImported={(done) => {
          setScan(done.scan);
          loadCollections();
        }}
        onToast={showToast}
        spot={settingsSpot}
        onSpotted={spotted}
      />
    ),
  };
  // Section : un écran à elle (`render`, sauf pendant une recherche), sinon la grille restreinte à `scope`.
  // Une collection automatique en cours d'écriture remplace la section, sans les filtres de la barre.
  const draftRules = draft?.rules;
  const draftId = draft?.id;
  const draftSection = useMemo<Section | null>(
    () =>
      draftRules
        ? {
            id: draftId ? `col:${draftId}` : DRAFT_ID,
            label: draftId ? t.app.smart.edit : t.library.sidebar.newSmartCollection,
            icon: SparkIcon,
            scope: (g) => matchesRules(g, draftRules),
            filters: (f) => f === "all",
            group: MINE_GROUP,
          }
        : null,
    [draftRules, draftId],
  );
  const view = draftSection ?? (sectionId === SETTINGS_ID ? settingsSection : sectionOf(sections, sectionId) ?? sections[0]);
  const screen = screenOf(view, sectionId);
  const place = screen ?? view;
  const render = place.render;
  const custom = !query && !!render;
  /** Paramètres affichés : toujours accessibles, même bibliothèque vide (tous les launchers désactivés). */
  const inSettings = custom && view.id === SETTINGS_ID;
  const lastPlace = useRef(place.id);
  useLayoutEffect(() => {
    const from = lastPlace.current;
    lastPlace.current = place.id;
    if (from !== place.id) setPicks(NO_PICKS);
    if (from !== place.id && scrollRef.current) pageIn(scrollRef.current, pageMove(SECTIONS, from, place.id));
  }, [place.id]);
  const [toolsSlot, setToolsSlot] = useState<HTMLElement | null>(null);
  const tabCounts = useMemo(() => {
    const shown = cards.filter((g) => !g.hidden);
    return { all: shown.length, favorites: shown.filter((g) => g.favorite).length };
  }, [cards]);
  const faces = useMemo(() => collectionFaces(sections, cards), [sections, cards]);
  const scoped = useMemo(
    () => (place.scope ? cards.filter(place.scope) : cards).filter((g) => !!draftSection || matchesStatuses(g, statuses, notStatuses)),
    [cards, place, draftSection, statuses, notStatuses],
  );
  const activeFilter: Filter = place.filters && !place.filters(filter) ? "all" : filter;
  const search = useMemo(
    () => findGames(scoped, activeFilter, sort, query, draftSection ? NO_FACETS : facets, () => mindOf(cards), sortReversed),
    [scoped, activeFilter, sort, sortReversed, query, draftSection, facets, cards],
  );
  const found = useMemo(() => {
    if (activeFilter === "all" || activeFilter === "favorites" || activeFilter === "hidden") return search.games;
    return search.games.map((g) => faceFor(g, activeFilter));
  }, [search, activeFilter]);
  const completing = useMemo(() => (query.trim() ? completions(query, scoped, 4, mindOf(cards)) : []), [query, scoped, cards]);
  const refining = useMemo(() => (query.trim() && !completing.length ? refinements(query, search, 4, mindOf(cards)) : []), [query, completing, search, cards]);
  const results = useMemo(() => {
    const i = found.findIndex((g) => g.id !== selectedId && hasVersion(g, selectedId));
    return i < 0 ? found : found.map((g, n) => (n === i ? withFace(g, selectedId) : g));
  }, [found, selectedId]);
  const picked = useMemo(() => (custom || draftSection ? [] : pickedGames(results, picks)), [custom, draftSection, results, picks]);
  const places = useMemo(() => (query.trim() ? findPlaces(query, allPlaces(sections)) : []), [query, sections]);
  const recent = useMemo(() => recentGames(cards, 4), [cards]);
  const selected =
    results.find((g) => g.id === selectedId) ??
    (query ? results[0] : results.find((g) => hasVersion(g, recent[0]?.id)) ?? results[0]) ??
    null;

  const ficheGame = fiche && cardOf(fiche.id);
  const ficheRank = ficheGame && !custom ? results.findIndex((g) => hasVersion(g, ficheGame.id)) : -1;
  const covered = !!ficheGame && !!fiche && fiche.settled && !fiche.leaving;

  const showToast = useCallback((next: Toast, ms = 3600) => {
    setToast(next);
    toastLive.current = { toast: next, ms };
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  // Accessibilité : un toast survolé ou qui a le focus (Tab jusqu'à « Annuler ») ne disparaît pas ;
  // le compte à rebours reprend en entier quand la souris ou le focus le quittent.
  const holdToast = useCallback(() => window.clearTimeout(toastTimer.current), []);
  const releaseToast = useCallback(() => {
    window.clearTimeout(toastTimer.current);
    if (toastLive.current.toast) toastTimer.current = window.setTimeout(() => setToast(null), toastLive.current.ms);
  }, []);

  /**
   * Toast d'une action réversible, d'où qu'elle vienne (fiche, menu contextuel, Ctrl+D, manette) :
   * « Annuler » pendant 5 s rejoue l'action en sens inverse, qui propose à son tour « Annuler ».
   */
  const showUndo = useCallback((title: string, undo: () => void) => {
    showToast({ title, action: { label: t.app.toast.undo, run: undo, undo: true } }, UNDO_MS);
  }, [showToast]);

  const here = useRef(sectionId);
  const trail = useRef(NO_TRAIL);
  const resumeAt = useRef(0);
  const goTo = useCallback((target: string) => {
    const id = entryId(SECTIONS, target, (section) => rememberedText(`screen.${section}`));
    const top = scrollRef.current?.scrollTop ?? 0;
    if (id !== here.current) trail.current = leaveFor(trail.current, { id: here.current, top });
    openScreen(id, 0);
  }, []);
  const openScreen = useCallback((id: string, top: number) => {
    here.current = id;
    resumeAt.current = top;
    const owner = sectionOf(SECTIONS, id);
    if (owner?.screens) remember(`screen.${owner.id}`, id);
    setSectionId(id);
    setDraft(null); // une collection automatique pas enregistrée s'oublie en changeant de section
    setJournalGameId(null);
    setShopQuery(null);
    if (id === SETTINGS_ID || hasOwnPage(SECTIONS, id)) setQuery("");
    setFiche(null);
    // Les Paramètres ne sont pas rouverts au lancement suivant.
    if (id !== SETTINGS_ID) remember("section", id);
    scrollRef.current?.scrollTo({ top: 0 });
  }, []);

  const [sideFloat, setSideFloat] = useState(false);
  const closeSideFloat = useCallback(() => setSideFloat(false), []);
  const toggleSidebar = useCallback(() => {
    if (window.matchMedia?.(SIDEBAR_NARROW).matches) {
      setSideFloat((f) => !f);
      return;
    }
    setSideFloat(false);
    setCollapsed((c) => {
      remember("sidebar", c ? "open" : "collapsed");
      return !c;
    });
  }, []);

  const changeFacets = useCallback((f: Facets) => {
    setFacets(f);
    setFiche(null);
    rememberFacets(f);
  }, []);

  /** Ouvre la fiche d'un jeu en pleine page, par-dessus l'écran affiché, qui garde sa place dessous. */
  const openGame = useCallback((target: Game) => {
    const holder = document.activeElement?.closest<HTMLElement>("[data-game]") ?? null;
    ficheOrigin.current = holder && scrollRef.current?.contains(holder) ? holder : null;
    setSelectedId(target.id);
    setFiche({ id: target.id, key: ++ficheCount.current, settled: false, leaving: false });
  }, []);
  const closeFiche = useCallback(() => setFiche((f) => f && { ...f, leaving: true }), []);
  const ficheLost = !!fiche && !ficheGame && scan !== null && !scan.partial && !scan.remembered;
  useEffect(() => {
    if (ficheLost) setFiche(null);
  }, [ficheLost]);

  useEffect(() => {
    if (!fiche || fiche.settled) return;
    const timer = window.setTimeout(() => setFiche((f) => f && { ...f, settled: true }), FICHE_SETTLES_MS);
    return () => window.clearTimeout(timer);
  }, [fiche?.key]);

  const ficheHolder = (game: Game | null): HTMLElement | null => {
    const box = scrollRef.current;
    if (!game || !box) return null;
    const ids = versionsOf(game).map((v) => v.id);
    const origin = ficheOrigin.current;
    if (origin?.isConnected && ids.includes(origin.dataset.game ?? "")) return origin;
    const area = box.getBoundingClientRect();
    return [...box.querySelectorAll<HTMLElement>("[data-game]")].find((el) => {
      const r = el.getBoundingClientRect();
      return ids.includes(el.dataset.game ?? "") && r.height > 0 && r.bottom > area.top && r.top < area.bottom;
    }) ?? null;
  };
  const ficheSource = () => ficheHolder(ficheGame)?.querySelector(".cover, .art") ?? null;

  /** Jeux d'un tag ou d'une ambiance (page Tags, fiche) : « Tous les jeux », tous launchers confondus. */
  const showFacets = useCallback((f: Facets) => {
    goTo("all");
    setQuery("");
    setFilter("all");
    remember("filter", "all");
    changeFacets(f);
    setSelectedId(null);
  }, [goTo, changeFacets]);
  const showTag = useCallback((tag: string) => showFacets({ ...NO_FACETS, tags: [tag] }), [showFacets]);
  const showMood = useCallback((mood: Mood) => showFacets({ ...NO_FACETS, moods: [mood] }), [showFacets]);
  const showGenre = useCallback((genre: string) => showFacets({ ...NO_FACETS, genres: [genre] }), [showFacets]);
  /** Collections relues (celles de Steam ont pu changer) ; sans elles, la barre n'a que les sections fixes. */
  const loadCollections = useCallback(() => {
    getCollections()
      .then(setCollections)
      .catch(() => {});
  }, []);
  /** Journal d'un seul jeu, depuis sa fiche. */
  const openJournal = useCallback((game: Game) => {
    goTo("journal");
    setQuery("");
    setJournalGameId(game.id);
  }, [goTo]);

  /** `manual` : rescan demandé par l'utilisateur, confirmé par un toast. */
  const refresh = useCallback(async (manual = false) => {
    setScanning(true);
    setScanError(null);
    loadCollections();
    try {
      const result = await scanLibrary();
      setScan((current) => nextScan(current, result));
      if (manual) {
        const n = result.games.filter((g) => !g.hidden).length;
        showToast({ title: t.app.toast.libraryUpToDate, detail: t.app.toast.detected(n) });
      }
    } catch (e) {
      setScanError(String(e));
    } finally {
      setScanning(false);
    }
  }, [showToast, loadCollections]);

  useEffect(() => void refresh(), [refresh]);

  // Couleur ambiante : teinte de la jaquette, sinon couleur dérivée du titre.
  useEffect(() => {
    if (!selected) return;
    const image = selected.coverUrl ?? selected.iconUrl;
    const known = image ? knownAmbient(image) : null;
    setAmbient(known ?? titleColor(selected.title));
    if (!image || known) return;
    let alive = true;
    const timer = window.setTimeout(() => ambientFromImage(image).then((c) => alive && c && setAmbient(c)), AMBIENT_DELAY_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [selected?.id, selected?.coverUrl]);

  /** Défilement qui montre la jaquette (ou la ligne) d'un jeu (`revealScroll`) ; `null` si elle n'est pas rendue. */
  const cardScroll = (box: HTMLElement, id: string) => {
    const item = box.querySelector<HTMLElement>(`[data-game="${CSS.escape(id)}"]`);
    if (!item) return null;
    const origin = box.getBoundingClientRect().top - box.scrollTop;
    const { top, bottom } = item.getBoundingClientRect();
    const pad = getComputedStyle(box);
    const next = revealScroll(box.scrollTop, top - origin, bottom - origin, box.clientHeight, parseFloat(pad.scrollPaddingTop) || 0, parseFloat(pad.scrollPaddingBottom) || 0);
    return { item, top: top - origin, next };
  };

  // Garde la jaquette sélectionnée visible, sans animation sous une fiche ouverte. Pendant `reveal`, c'est lui qui défile.
  const underFiche = useRef(false);
  underFiche.current = !!fiche;
  useEffect(() => {
    const box = scrollRef.current;
    if (revealing.current || !box) return;
    // Critères en cours de choix : la grille change à chaque clic, l'éditeur ne doit pas quitter l'écran.
    if (document.activeElement?.closest(".smart")) return;
    box.querySelector(".card.is-sel, .lrow.is-sel")?.scrollIntoView({ block: "nearest", behavior: underFiche.current ? "auto" : scrollBehavior() });
  }, [selected?.id]);

  useLayoutEffect(() => {
    const top = resumeAt.current;
    const box = scrollRef.current;
    resumeAt.current = 0;
    if (!top || !box) return;
    let frame = 0;
    let count = 0;
    revealing.current = true;
    const stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", stop, true);
      window.removeEventListener("pointerdown", stop, true);
      box.removeEventListener("wheel", stop);
      revealing.current = false;
    };
    const step = () => {
      box.scrollTo({ top, behavior: "auto" });
      if (++count > 40 || (count > 3 && Math.abs(box.scrollTop - top) <= 1)) stop();
      else frame = requestAnimationFrame(step);
    };
    window.addEventListener("keydown", stop, true);
    window.addEventListener("pointerdown", stop, true);
    box.addEventListener("wheel", stop, { passive: true });
    step();
    return stop;
  }, [sectionId]);

  // Saut à une lettre : la grille ou la liste (virtualisée) corrige ses hauteurs sur quelques images.
  // Jaquette ramenée à l'écran à chaque image jusqu'à ce que sa place ne bouge plus (sans animation :
  // le saut peut faire des milliers de pixels), focus dessus. Arrêté par une touche, un clic
  // ou la molette (l'utilisateur reprend la main).
  useEffect(() => {
    if (!reveal) return;
    const box = scrollRef.current;
    if (!box) return;
    let frame = 0;
    let count = 0;
    let still = 0;
    let last = NaN;
    /** Nettoyage seul (un nouveau `reveal` prend la suite) ; `finish` rend la main au défilement habituel. */
    const stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", finish, true);
      window.removeEventListener("pointerdown", finish, true);
      box.removeEventListener("wheel", finish);
    };
    const finish = () => {
      stop();
      revealing.current = false;
    };
    const step = () => {
      const r = cardScroll(box, reveal.id);
      if (r) {
        if (Math.abs(r.next - box.scrollTop) > 1) box.scrollTop = r.next;
        const hit = r.item.querySelector<HTMLElement>(".card__hit, .lrow__hit");
        if (hit && document.activeElement !== hit) hit.focus({ preventScroll: true });
        // Place stable sur trois images de suite : fini.
        still = Math.abs(r.top - last) < 1 ? still + 1 : 0;
        last = r.top;
      }
      if (still >= 3 || ++count > 60) finish();
      else frame = requestAnimationFrame(step);
    };
    window.addEventListener("keydown", finish, true);
    window.addEventListener("pointerdown", finish, true);
    box.addEventListener("wheel", finish, { passive: true });
    frame = requestAnimationFrame(step);
    return stop;
  }, [reveal]);

  /** Met à jour un jeu dans le scan courant sans rescanner. */
  const patchGame = useCallback((id: string, patch: Partial<Game>) => {
    setScan((s) => s && { ...s, games: s.games.map((g) => (g.id === id ? { ...g, ...patch } : g)) });
  }, []);

  // Sessions suivies par Ludex : état « En jeu » et temps de jeu mis à jour pendant la partie.
  useEffect(() => {
    let alive = true;
    let rescan: number | undefined;
    const apply = (e: SessionEvent) => {
      setPlaying((current) => {
        if ((e.phase === "running") === current.has(e.id)) return current;
        const next = new Set(current);
        if (e.phase === "running") next.add(e.id);
        else next.delete(e.id);
        return next;
      });
      if (e.playtimeMinutes !== null) patchGame(e.id, { playtimeMinutes: e.playtimeMinutes, playtimeSource: e.playtimeSource });
      // Partie terminée : relit les launchers (temps de Steam, dernière session) sans prévenir.
      if (e.phase === "running") setAsking((a) => (a?.id === e.id ? null : a));
      if (askResumeOn.current && asksResume(gamesNow.current.find((g) => g.id === e.id), e)) setAsking({ id: e.id, secs: e.finishedSecs ?? 0 });
      if (e.phase === "ended") {
        window.clearTimeout(rescan);
        rescan = window.setTimeout(() => alive && refresh(), 10_000);
      }
    };
    const unlisten = onGameSession(apply);
    gameSessions()
      .then((sessions) => alive && sessions.forEach(apply))
      .catch(() => {}); // sans état « En jeu », le reste de l'interface fonctionne
    return () => {
      alive = false;
      window.clearTimeout(rescan);
      unlisten.then((stop) => stop()).catch(() => {});
    };
  }, [patchGame, refresh]);

  // Jaquettes retrouvées en arrière-plan après le scan : elles remplacent la jaquette générée.
  useEffect(() => {
    const unlisten = onGameArt(({ id, coverUrl, heroUrl, logoUrl, customArt }) => patchSoon(id, { coverUrl, heroUrl, logoUrl, customArt }));
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [patchSoon]);

  // Rescan fait tout seul par Ludex (jeu installé ou désinstallé) : bibliothèque remplacée sans
  // spinner, toast seulement si des jeux sont apparus ou ont disparu.
  useEffect(() => {
    const unlisten = onLibraryChanged((e) => {
      // Complément du premier scan : la jaquette choisie par défaut reste la même (le premier jeu
      // de la liste ou le dernier lancé peut changer avec les jeux « Autres »).
      if (e.complement) setSelectedId((id) => id ?? current.current ?? null);
      setScan(e.scan);
      setScanError(null);
      loadCollections();
      const toast = libraryToast(e);
      if (toast) showToast(toast, 5000);
    });
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [showToast, loadCollections]);

  // Zone de notification : jeu lancé depuis son menu, et explication à la première fermeture
  // (la fenêtre se cache quelques secondes après).
  useEffect(() => {
    const launched = onTrayLaunch((e) => {
      const { id, title, lastPlayed, error } = e;
      if (lastPlayed !== null) patchGame(id, { lastPlayed });
      // Fenêtre à l'écran (recherche rapide par-dessus, menu de la zone de notification, lien) : même
      // écran de lancement qu'un clic sur Jouer, le jeu étant déjà parti.
      if (outsideLaunchScreen(e, launchScreenOn.current)) {
        setLaunching({ id, key: Date.now(), alreadyPlaying: playingRef.current.has(id), error: null });
      }
      if (error) showToast({ title: t.app.toast.cannotLaunch(title), detail: error, error: true }, 6000);
    });
    const hint = onTrayHint(() =>
      showToast({ title: t.app.toast.trayTitle, detail: t.app.toast.trayDetail }, 3600),
    );
    const screen = onScreenProblem((detail) => showToast({ title: t.app.toast.screenProblem, detail, error: true }, 8000));
    return () => {
      launched.then((stop) => stop()).catch(() => {});
      hint.then((stop) => stop()).catch(() => {});
      screen.then((stop) => stop()).catch(() => {});
    };
  }, [patchGame, showToast]);

  // Fiches (genres, studio, sortie) reçues en arrière-plan après le scan.
  useEffect(() => {
    const unlisten = onGameDetails(({ id, details }) => patchSoon(id, { details }));
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [patchSoon]);

  // Tailles mesurées par Ludex (jeux sans taille du launcher) : tri « Taille » et section Stockage.
  useEffect(() => {
    const unlisten = onGameSize(({ id, sizeOnDisk }) => patchSoon(id, { sizeOnDisk }));
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [patchSoon]);

  // Téléchargements et mises à jour Steam suivis en direct (manifeste relu, sans rescan ni spinner).
  useEffect(() => {
    const unlisten = onGameInstall((e) => patchSoon(e.id, installPatch(e)));
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [patchSoon]);

  // Durées de vie (HowLongToBeat) reçues en arrière-plan après le scan.
  useEffect(() => {
    const unlisten = onGameHltb(({ id, hltb }) => patchSoon(id, { hltb }));
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [patchSoon]);

  // Succès GOG relus en arrière-plan (compte GOG connecté), ou retirés à la déconnexion.
  useEffect(() => {
    const unlisten = onGameAchievements(({ id, achievements }) => patchSoon(id, { achievements }));
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [patchSoon]);

  // Mise à jour de Ludex : toast à l'arrivée, puis bouton dans la barre du haut tant qu'elle attend.
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [updating, setUpdating] = useState(false);
  const runUpdate = useCallback(async (info: UpdateInfo) => {
    setUpdating(true);
    showToast({ spin: true, title: t.app.toast.updating(ludexVersion(info.version)), detail: t.app.toast.updatingDetail }, 10 * 60_000);
    try {
      await installUpdate(); // sous Windows, Ludex se ferme ici
    } catch (e) {
      showToast({ title: t.app.toast.updateFailed, detail: String(e), error: true }, 6000);
    } finally {
      setUpdating(false);
    }
  }, [showToast]);
  useEffect(() => {
    let alive = true;
    const announce = (info: UpdateInfo) => {
      if (!alive) return;
      setUpdate(info);
      showToast({
        title: t.app.toast.updateAvailable(ludexVersion(info.version)),
        detail: t.app.toast.currentVersion(ludexVersion(info.currentVersion)),
        action: { label: t.app.toast.installAndRestart, run: () => runUpdate(info) },
      }, 12_000);
    };
    const unlisten = onUpdateAvailable(announce);
    const reread = () => {
      availableUpdate()
        .then((info) => alive && setUpdate(info))
        .catch(() => {}); // sans mise à jour connue, rien à afficher
    };
    reread();
    // Canal bêta quitté dans les Paramètres : une bêta en attente n'est plus proposée.
    const unlistenSettings = onSettingsChanged(reread);
    return () => {
      alive = false;
      unlisten.then((stop) => stop()).catch(() => {});
      unlistenSettings.then((stop) => stop()).catch(() => {});
    };
  }, [runUpdate, showToast]);

  // Premier lancement : écran montré une fois, après le premier scan. `null` : déjà vu.
  const [welcomeInfo, setWelcomeInfo] = useState<WelcomeInfo | null>(null);
  const [welcomeStart, setWelcomeStart] = useState<WelcomeStep>("profile");
  const [searching, setSearching] = useState(false);
  const [inSearch, setInSearch] = useState(false);
  const [idea, setIdea] = useState(-1);
  const [profile, setProfile] = useState<Profile>(NO_PROFILE);
  const [editingProfile, setEditingProfile] = useState(false);
  const [tour, setTour] = useState<TourState>(readTour);
  const changeTour = useCallback((next: (state: TourState) => TourState) => {
    setTour((current) => {
      const state = next(current);
      if (state !== current) saveTour(state);
      return state;
    });
  }, []);
  const tourSeen = useCallback((id: string) => changeTour((s) => withSeen(s, id)), [changeTour]);
  useEffect(() => {
    loadProfile()
      .then(setProfile)
      .catch(() => {});
  }, [view.id === "friends"]);
  const welcomeOpen = useRef(false);
  useEffect(() => {
    getWelcome()
      .then(setWelcomeInfo)
      .catch(() => {}); // sans réponse, pas d'écran d'accueil : la bibliothèque reste utilisable
  }, []);

  // « Quoi de neuf » : ouvert seul après une mise à jour, ou depuis les Paramètres.
  const [newsInfo, setNewsInfo] = useState<WhatsNewInfo | null>(null);
  const newsOpen = useRef(false);
  useEffect(() => {
    getWhatsNew()
      .then((info) => info.due && setNewsInfo(info))
      .catch(() => {}); // sans réponse, rien à montrer
  }, []);

  // Réglage « Écran de lancement », gardé côté Rust : relu au démarrage et à chaque changement.
  useEffect(() => {
    const readChoices = (s: SettingsInfo) => {
      launchScreenOn.current = s.launchScreen;
      askResumeOn.current = s.askResume;
    };
    readSettings()
      .then(readChoices)
      .catch(() => {}); // sans réponse, l'écran reste actif (défaut)
    const unlisten = onSettingsChanged(readChoices);
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, []);

  const play = useCallback(async (game: Game) => {
    setSelectedId(game.id);
    // Écran de lancement par-dessus l'app, sinon le toast d'avant. `key` distingue deux lancements.
    const key = Date.now();
    const screen = launchScreenOn.current;
    if (screen) setLaunching({ id: game.id, key, alreadyPlaying: playingRef.current.has(game.id), error: null });
    else showToast({ spin: true, title: t.app.toast.launching(game.title), detail: t.app.toast.via(PLATFORM_LABEL[game.platform], game.launchLabel) });
    try {
      patchGame(game.id, { lastPlayed: await launchGame(game.id) });
    } catch (e) {
      // Écran encore ouvert pour ce lancement : l'erreur y est affichée ; sinon (fermé entre-temps) un toast.
      if (screen && launchingRef.current?.key === key) setLaunching((l) => (l?.key === key ? { ...l, error: String(e) } : l));
      else showToast({ title: t.app.toast.cannotLaunch(game.title), detail: String(e), error: true }, 6000);
    }
  }, [patchGame, showToast]);

  const current = useRef(selected?.id);
  current.current = selected?.id;

  const writeEach = useCallback(async <T,>(changes: readonly Change<T>[], patch: (value: T) => Partial<Game>, save: (id: string, value: T) => Promise<unknown>) => {
    for (const c of changes) patchGame(c.id, patch(c.value));
    const saved: Change<T>[] = [];
    try {
      for (const c of changes) {
        await save(c.id, c.value);
        saved.push(c);
      }
    } catch (e) {
      for (const c of changes) patchGame(c.id, patch(c.before));
      for (const c of saved) await save(c.id, c.before).catch(() => {});
      throw e;
    }
  }, [patchGame]);

  const writeFavorites = useCallback(async (title: string, changes: Change<boolean>[]) => {
    if (!changes.length) return;
    try {
      await writeEach(changes, (favorite) => ({ favorite }), setFavorite);
      showUndo(changes[0].value ? t.app.toast.favoriteAdded(title) : t.app.toast.favoriteRemoved(title), () => writeFavorites(title, inverse(changes)));
    } catch (e) {
      showToast({ title: t.app.toast.favoriteFailed, detail: String(e), error: true }, 5000);
    }
  }, [writeEach, showToast, showUndo]);
  const toggleFavorite = useCallback((game: Game) => writeFavorites(game.title, favoriteChanges(game, !game.favorite)), [writeFavorites]);

  const changeHunt = useCallback(async (next: Game | null) => {
    const before = gamesNow.current.find((g) => g.hunted) ?? null;
    if (before?.id === next?.id) return;
    const show = (game: Game | null) => {
      for (const g of [before, next]) if (g) patchGame(g.id, { hunted: g.id === game?.id });
    };
    show(next);
    try {
      await setHunt(next?.id ?? null);
      showUndo(next ? t.app.toast.huntStarted(next.title) : t.app.toast.huntStopped(before!.title), () => void changeHunt(before));
    } catch (e) {
      show(before);
      showToast({ title: t.app.toast.huntFailed, detail: String(e), error: true }, 5000);
    }
  }, [patchGame, showToast, showUndo]);

  const writeHidden = useCallback(async (title: string, changes: Change<boolean>[]) => {
    if (!changes.length) return;
    const value = changes[0].value;
    try {
      await writeEach(changes, (hidden) => ({ hidden }), setHidden);
      if (value) closeFiche();
      showUndo(value ? t.app.toast.hidden(title) : t.app.toast.unhidden(title), () => writeHidden(title, inverse(changes)));
    } catch (e) {
      showToast({ title: t.app.toast.hiddenFailed, detail: String(e), error: true }, 5000);
    }
  }, [writeEach, showToast, showUndo]);
  const toggleHidden = useCallback((game: Game) => writeHidden(game.title, hiddenChanges(game, !game.hidden)), [writeHidden]);

  const writeStatus = useCallback(async (title: string, status: Status | null, before: Status | null, changes: Change<Status | null>[]) => {
    if (!changes.length) return;
    try {
      await writeEach(changes, (value) => ({ status: value }), setStatus);
      showUndo(status ? t.app.toast.status(title, STATUS_LABEL[status]) : t.app.toast.statusCleared(title), () => writeStatus(title, before, status, inverse(changes)));
    } catch (e) {
      showToast({ title: t.app.toast.statusFailed, detail: String(e), error: true }, 5000);
    }
  }, [writeEach, showToast, showUndo]);
  const writeReview = useCallback(async (title: string, review: Review | null, before: Review | null, changes: Change<Review | null>[]) => {
    if (!changes.length) return;
    await writeEach(changes, (value) => ({ review: value }), setReview);
    const score = overallScore(review);
    showUndo(score === null ? t.review.toast.removed(title) : t.review.toast.saved(title, formatScore(score)), () =>
      writeReview(title, before, review, inverse(changes)).catch((e) => showToast({ title: t.review.toast.failed, detail: String(e), error: true }, 5000)),
    );
  }, [writeEach, showToast, showUndo]);
  const changeReview = useCallback((game: Game, review: Review | null) => writeReview(game.title, review, game.review, reviewChanges(game, review)), [writeReview]);
  /** Statut de progression, affiché tout de suite, puis « Annuler » pendant 5 s. */
  const changeStatus = useCallback((game: Game, status: Status | null) => writeStatus(game.title, status, game.status, statusChanges(game, status)), [writeStatus]);

  const writeVersions = useCallback(async (changes: Change<VersionPrefs>[], done?: { title: string; undone: string }) => {
    if (!changes.length) return;
    for (const c of changes) patchGame(c.id, c.value);
    try {
      await setVersions(changes.map((c) => ({ id: c.id, ...c.value })));
      if (done) showUndo(done.title, () => writeVersions(inverse(changes), { title: done.undone, undone: done.title }));
    } catch (e) {
      for (const c of changes) patchGame(c.id, c.before);
      showToast({ title: t.app.toast.versionsFailed, detail: String(e), error: true }, 5000);
    }
  }, [patchGame, showToast, showUndo]);
  const writeGroup = useCallback(async <T,>(changes: readonly Change<T>[], patch: (value: T) => Partial<Game>, edit: (value: T) => GameEdit, done: string, undone: string, failed: string) => {
    if (!changes.length) return;
    for (const c of changes) patchGame(c.id, patch(c.value));
    try {
      await setGames(changes.map((c) => ({ id: c.id, edit: edit(c.value) })));
      showUndo(done, () => writeGroup(inverse(changes), patch, edit, undone, done, failed));
    } catch (e) {
      for (const c of changes) patchGame(c.id, patch(c.before));
      showToast({ title: failed, detail: String(e), error: true }, 5000);
    }
  }, [patchGame, showToast, showUndo]);

  const chooseVersion = useCallback((game: Game, id: string) => {
    setSelectedId(id);
    setFiche((f) => f && { ...f, id });
    return writeVersions(preferChanges(game, id));
  }, [writeVersions]);
  const separateVersion = useCallback((game: Game, id: string) => {
    const version = versionsOf(game).find((v) => v.id === id);
    if (!version) return;
    const text = t.app.toast;
    return writeVersions(separateChanges(game, id), {
      title: text.separated(version.title, versionLabel(version, versionsOf(game))),
      undone: text.grouped(version.title),
    });
  }, [writeVersions]);
  const linkGames = useCallback((game: Game, other: Game) => {
    const text = t.app.toast;
    return writeVersions(linkChanges(game, other, `v-${Date.now().toString(36)}`), { title: text.grouped(game.title), undone: text.ungrouped(game.title) });
  }, [writeVersions]);

  const changeNote = useCallback(async (game: Game, note: string) => {
    patchGame(game.id, { note: note.trim() || null });
    try {
      patchGame(game.id, { note: await setNote(game.id, note) });
    } catch (e) {
      patchGame(game.id, { note: game.note });
      showToast({ title: t.app.toast.noteFailed, detail: String(e), error: true }, 5000);
    }
  }, [patchGame, showToast]);

  const changeResume = useCallback(async (game: Game, at: number | null, text: string): Promise<boolean> => {
    const before = game.resume?.entries.find((e) => e.at === at);
    try {
      patchGame(game.id, { resume: await writeResume(game.id, at, text) });
      if (text.trim() || !before) showToast({ title: t.app.toast.resumeSaved });
      else showUndo(t.app.toast.resumeRemoved, () => void changeResume(game, before.at, before.text));
      return true;
    } catch (e) {
      showToast({ title: t.app.toast.resumeFailed, detail: String(e), error: true }, 5000);
      return false;
    }
  }, [patchGame, showToast, showUndo]);

  const quiet = useCallback(async (game: Game, value: boolean) => {
    try {
      patchGame(game.id, { resume: await quietResume(game.id, value) });
      showUndo(value ? t.app.toast.resumeQuiet(game.title) : t.app.toast.resumeAsks(game.title), () => void quiet(game, !value));
    } catch (e) {
      showToast({ title: t.app.toast.resumeFailed, detail: String(e), error: true }, 5000);
    }
  }, [patchGame, showToast, showUndo]);

  // Rejette avec le message de Rust : la fiche l'affiche sous le champ rouvert.
  const changeAliases = useCallback(async (game: Game, text: string) => {
    const saved = await setAliases(game.id, text);
    patchGame(game.id, { aliases: saved });
    showToast({ title: saved.length ? t.app.toast.aliasesSaved : t.app.toast.aliasesCleared, detail: saved.join(", ") || undefined }, 3000);
  }, [patchGame, showToast]);

  const changeGenres = useCallback(async (game: Game, genres: string[]) => {
    try {
      const { details, customGenres } = await setGenres(game.id, genres);
      patchGame(game.id, { details, customGenres });
      const list = details?.genres.map(genreLabel).join(", ");
      showToast(
        customGenres ? { title: t.app.toast.genresFixed, detail: list } : { title: t.app.toast.genresRestored, detail: list || t.app.toast.noSteamGenres },
        3000,
      );
    } catch (e) {
      showToast({ title: t.app.toast.genresFailed, detail: String(e), error: true }, 5000);
    }
  }, [patchGame, showToast]);

  // Rejette avec le message de Rust : la fiche l'affiche sous le champ rouvert.
  const changeLaunchArgs = useCallback(async (game: Game, text: string) => {
    const saved = await setLaunchArgs(game.id, text);
    patchGame(game.id, { launchArgs: saved });
    showToast({ title: saved ? t.app.toast.argsSaved : t.app.toast.argsCleared, detail: saved ?? undefined }, 3000);
  }, [patchGame, showToast]);

  const setMine = (mine: Collection[]) => setCollections((c) => ({ steam: c?.steam ?? [], mine }));

  const writeCollection = useCallback(async (title: string, collection: Collection, ids: readonly string[], value: boolean) => {
    try {
      for (const id of ids) setMine(await setInCollection(collection.id, id, value));
      showUndo(value ? t.app.toast.addedTo(title, collection.name) : t.app.toast.removedFrom(title, collection.name), () => writeCollection(title, collection, ids, !value));
    } catch (e) {
      showToast({ title: t.app.toast.collectionFailed, detail: String(e), error: true }, 5000);
    }
  }, [showToast, showUndo]);
  /** Ajoute un jeu à une collection ou l'en retire, puis « Annuler » pendant 5 s. */
  const toggleCollection = useCallback(async (game: Game, collection: Collection, value: boolean) => {
    const ids = collectionTargets(collection, game, value);
    if (ids.length) await writeCollection(game.title, collection, ids, value);
  }, [writeCollection]);

  const writeGroupCollection = useCallback(async (collection: Collection, ids: readonly string[], value: boolean) => {
    const text = t.app.picks;
    if (!ids.length) return;
    try {
      setMine(await setGames(ids.map((id) => ({ id, edit: { kind: "collection", collection: collection.id, value } }))));
      showUndo(value ? text.addedTo(ids.length, collection.name) : text.removedFrom(ids.length, collection.name), () => writeGroupCollection(collection, ids, !value));
    } catch (e) {
      showToast({ title: t.app.toast.collectionFailed, detail: String(e), error: true }, 5000);
    }
  }, [showToast, showUndo]);

  const nameGroup = useCallback(async (name: string, group: readonly Game[]) => {
    try {
      const { id, mine } = await createCollection(name, null);
      setMine(mine);
      const created = mine.find((c) => c.id === id);
      if (created) await writeGroupCollection(created, group.map((g) => g.id), true);
    } catch (e) {
      showToast({ title: t.app.toast.collectionNotCreated, detail: String(e), error: true }, 5000);
    }
  }, [showToast, writeGroupCollection]);

  /** Nouvelle collection : depuis une fiche (le jeu y entre), ou depuis la barre (on l'ouvre). */
  const newCollection = useCallback(async (name: string, game: Game | null) => {
    try {
      const { id, mine } = await createCollection(name, game?.id ?? null);
      setMine(mine);
      const created = mine.find((c) => c.id === id);
      if (game && created) {
        showUndo(t.app.toast.addedTo(game.title, created.name), () => writeCollection(game.title, created, [game.id], false));
      } else if (game) {
        showToast({ title: t.app.toast.addedTo(game.title, name) });
      } else {
        showToast({ title: t.app.toast.collectionCreated(created?.name ?? name), detail: t.app.toast.collectionCreatedDetail });
        goTo(`col:${id}`);
      }
    } catch (e) {
      showToast({ title: t.app.toast.collectionNotCreated, detail: String(e), error: true }, 5000);
    }
  }, [goTo, showToast, showUndo, writeCollection]);

  /** Ouvre l'éditeur : collection existante, ou nouvelle avec les critères donnés. */
  const editSmart = useCallback((next: SmartDraft) => {
    setDraft(next);
    setQuery("");
    setFiche(null);
    scrollRef.current?.scrollTo({ top: 0 });
  }, []);
  const closeDraft = useCallback(() => {
    setDraft(null);
    setFiche(null);
  }, []);
  const saveSmart = useCallback(async (name: string) => {
    if (!draft) return;
    setSavingDraft(true);
    try {
      if (draft.id) {
        const mine = await updateSmartCollection(draft.id, name, draft.rules);
        setMine(mine);
        goTo(`col:${draft.id}`);
        showToast({ title: t.app.toast.smartSaved(mine.find((c) => c.id === draft.id)?.name ?? name) });
      } else {
        const { id, mine } = await createSmartCollection(name, draft.rules);
        setMine(mine);
        goTo(`col:${id}`);
        showToast({ title: t.app.toast.collectionCreated(mine.find((c) => c.id === id)?.name ?? name), detail: t.app.toast.smartCreatedDetail });
      }
    } catch (e) {
      showToast({ title: t.app.toast.smartNotSaved, detail: String(e), error: true }, 5000);
    } finally {
      setSavingDraft(false);
    }
  }, [draft, goTo, showToast]);

  const [renamingCollection, setRenamingCollection] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    setRenamingCollection(false);
    setConfirmDelete(false);
  }, [sectionId]);

  const renameCol = useCallback(async (id: string, name: string) => {
    try {
      setMine(await renameCollection(id, name));
    } catch (e) {
      showToast({ title: t.app.toast.collectionNotRenamed, detail: String(e), error: true }, 5000);
    }
  }, [showToast]);

  const deleteCol = useCallback(async (id: string, name: string) => {
    try {
      setMine(await deleteCollection(id));
      goTo(SECTIONS[0].id);
      showToast({ title: t.app.toast.collectionDeleted(name), detail: t.app.toast.collectionDeletedDetail });
    } catch (e) {
      showToast({ title: t.app.toast.collectionNotDeleted, detail: String(e), error: true }, 5000);
    }
  }, [goTo, showToast]);

  const openFolder = useCallback(async (game: Game) => {
    try {
      await openInstallDir(game.id);
    } catch (e) {
      showToast({ title: t.app.toast.folderNotFound, detail: String(e), error: true }, 5000);
    }
  }, [showToast]);

  const makeShortcut = useCallback(async (game: Game) => {
    try {
      const name = await createShortcut(game.id);
      showToast({ title: t.app.toast.shortcutCreated, detail: name });
    } catch (e) {
      showToast({ title: t.app.toast.shortcutFailed, detail: String(e), error: true }, 5000);
    }
  }, [showToast]);

  /** Bibliothèque relue par une commande (ajout, correction) : remplace le scan et sélectionne le jeu. */
  const applyUpdate = useCallback((u: LibraryUpdate) => {
    setScan(u.scan);
    setScanError(null);
    setSelectedId(u.id);
  }, []);

  const showAdded = useCallback((report: AddReport) => {
    if (report.scan) {
      setScan(report.scan);
      setScanError(null);
    }
    const [first] = report.added;
    if (first) {
      setSelectedId(first.id);
      setFilter((f) => (f === "all" || f === "other" ? f : "all"));
      changeFacets(NO_FACETS);
      setStatuses((list) => (list.includes("none") ? list : []));
      setNotStatuses((list) => (list.includes("none") ? [] : list));
      goTo("all");
      setQuery("");
      if (report.added.length === 1) setFiche({ id: first.id, key: ++ficheCount.current, settled: false, leaving: false });
    }
    showToast(addToast(report), report.refused.length ? 8000 : 5000);
  }, [goTo, changeFacets, showToast]);

  const pickGames = useCallback(async () => {
    const report = await addGame();
    if (report) showAdded(report);
    return !!report;
  }, [showAdded]);

  const pickFolder = useCallback(async () => {
    const u = await addGameFolder();
    if (!u) return false;
    setScan(u.scan);
    setScanError(null);
    showToast({ title: t.settings.gameFolders.added, detail: t.app.toast.folderAddedDetail }, 5000);
    return true;
  }, [showToast]);

  const addFound = useCallback(async (keys: string[]) => {
    const report = await addFoundGames(keys);
    showAdded(report);
    return report;
  }, [showAdded]);

  const [addingGames, setAddingGames] = useState(false);
  const openAddGames = useCallback(() => setAddingGames(true), []);

  const [dropping, setDropping] = useState(false);
  useEffect(() => {
    const hover = onDropHover(setDropping);
    const dropped = onGamesDropped((report) => {
      setAddingGames(false);
      showAdded(report);
    });
    return () => {
      hover.then((stop) => stop()).catch(() => {});
      dropped.then((stop) => stop()).catch(() => {});
    };
  }, [showAdded]);

  const pickBuild = useCallback(async (game: Game, key: string | null) => {
    const u = await chooseBuild(game.id, key);
    applyUpdate(u);
    const now = u.scan.games.find((g) => g.id === u.id);
    const title = key === null ? t.app.toast.versionAutomatic(u.title) : t.app.toast.versionChosen(u.title, now?.version ?? now?.launchLabel ?? "");
    showToast({ title });
  }, [applyUpdate, showToast]);

  const changeExe = useCallback(async (game: Game) => {
    try {
      const u = await changeExecutable(game.id);
      if (!u) return;
      applyUpdate(u);
      const label = u.scan.games.find((g) => g.id === u.id)?.launchLabel;
      showToast({ title: t.app.toast.exeChanged(u.title), detail: label });
    } catch (e) {
      showToast({ title: t.app.toast.exeNotChanged, detail: String(e), error: true }, 6000);
    }
  }, [applyUpdate, showToast]);

  const rename = useCallback(async (game: Game, title: string) => {
    // Affiché tout de suite ; le titre nettoyé par Ludex arrive avec la bibliothèque relue.
    if (title.trim()) patchGame(game.id, { title: title.trim() });
    try {
      const u = await renameGame(game.id, title);
      applyUpdate(u);
      showToast({ title: t.app.toast.renamed(u.title) });
    } catch (e) {
      patchGame(game.id, { title: game.title });
      showToast({ title: t.app.toast.titleNotSaved, detail: String(e), error: true }, 5000);
    }
  }, [applyUpdate, patchGame, showToast]);

  const [imagesFor, setImagesFor] = useState<{ id: string; kind: ArtKind } | null>(null);
  const [batch, setBatch] = useState<ImageBatchData | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const openImages = useCallback((game: Game, kind: ArtKind = "cover") => setImagesFor({ id: game.id, kind }), []);
  const artChanged = useCallback(({ id, ...art }: ArtEvent) => patchGame(id, art), [patchGame]);
  const pickSeveral = useCallback(async () => {
    const picked = await pickImages();
    if (!picked) return;
    setImagesFor(null);
    setBatch(picked);
  }, []);
  const imagesOpen = useRef(imagesFor);
  imagesOpen.current = imagesFor;

  useEffect(() => {
    const drag = onImageDrag((at) => setDragTarget(at && dragTargetAt(at.x, at.y, imagesOpen.current?.id ?? null)));
    const dropped = onImagesDropped(async (list) => {
      setDragTarget(null);
      const target = list.at && dragTargetAt(list.at[0], list.at[1], imagesOpen.current?.id ?? null);
      const [image] = list.images;
      if (!target?.gameId || list.images.length !== 1 || list.refused.length) {
        if (list.images.length) {
          setImagesFor(null);
          setBatch(list);
        } else if (list.refused.length) {
          showToast({ title: t.fiche.images.notPlaced, detail: t.app.toast.refused(list.refused[0].name, list.refused[0].reason), error: true }, 6000);
        }
        return;
      }
      try {
        const kind = target.kind ?? image.kind;
        const result = await placeImages([{ index: image.index, id: target.gameId, kind }]);
        if (result.refused.length) throw result.refused[0].reason;
        if (imagesOpen.current) setImagesFor({ id: target.gameId, kind });
        showToast({ title: t.fiche.images.changed[kind] });
      } catch (e) {
        showToast({ title: t.fiche.images.notPlaced, detail: String(e), error: true }, 6000);
      }
    });
    return () => {
      drag.then((stop) => stop()).catch(() => {});
      dropped.then((stop) => stop()).catch(() => {});
    };
  }, [showToast]);

  const remove = useCallback(async (game: Game) => {
    try {
      setScan(await removeGame(game.id));
      setFiche(null);
      showToast({ title: t.app.toast.removed(game.title), detail: t.app.toast.removedDetail });
    } catch (e) {
      showToast({ title: t.app.toast.notRemoved, detail: String(e), error: true }, 5000);
    }
  }, [showToast]);

  /** Focus sur la jaquette (grille) ou la ligne (liste) d'un jeu de la bibliothèque. */
  const focusCard = (id: string | undefined) =>
    requestAnimationFrame(() =>
      scrollRef.current?.querySelector<HTMLElement>(`[data-game="${id}"] .card__hit, [data-game="${id}"] .lrow__hit`)?.focus({ preventScroll: true }),
    );

  // Raccourcis globaux. L'état courant passe par une ref pour n'abonner l'écouteur qu'une fois.
  const sectionIds = sections.map((s) => s.id);
  const live = useRef({ draft, results, selected, custom, fiche: fiche && !fiche.leaving ? ficheGame : null, query, facets, changeFacets, play, toggleFavorite, refresh, openAddGames, sectionId: view.id, sectionIds, goTo, toggleSidebar, cardOf, layout, picked, known: (id: string) => !!sectionOf(sections, id) });
  live.current = { draft, results, selected, custom, fiche: fiche && !fiche.leaving ? ficheGame : null, query, facets, changeFacets, play, toggleFavorite, refresh, openAddGames, sectionId: view.id, sectionIds, goTo, toggleSidebar, cardOf, layout, picked, known: (id: string) => !!sectionOf(sections, id) };

  // Annonce récente d'un jeu « En cours » (vérifiée une fois par jour côté Rust) : toast, « Voir »
  // ouvre sa fiche sur l'onglet Actualités.
  useEffect(() => {
    const unlisten = onGameNews((alerts) => {
      const news = newsToast(alerts);
      if (!news) return;
      const first = alerts[0];
      const show = () => {
        const game = live.current.cardOf(first.id);
        if (!game) return;
        remember("ficheTab", "news");
        openGame(game);
      };
      showToast({ ...news, action: { label: t.app.toast.see, run: show } }, 8000);
    });
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [openGame, showToast]);

  // Promos nouvelles de la liste de souhaits, quand aucune notification Windows n'est partie.
  useEffect(() => {
    const unlisten = onWishlistSale((sales) => {
      const sale = saleToast(sales);
      if (sale) showToast({ ...sale, action: { label: t.app.toast.see, run: () => live.current.goTo("wishlist") } }, 8000);
    });
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [showToast]);

  // Nouvelle fournée de jeux gratuits d'Epic, quand aucune notification Windows n'est partie.
  useEffect(() => {
    const unlisten = onEpicFreeNew((titles) => {
      const free = freeToast(titles);
      if (free) showToast({ ...free, action: { label: t.app.toast.see, run: () => live.current.goTo("offers") } }, 8000);
    });
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [showToast]);

  useEffect(() => {
    const unlisten = onGiveawaysNew((gifts) => {
      const toast = giftToast(gifts);
      if (toast) showToast({ ...toast, action: { label: t.app.toast.see, run: () => live.current.goTo("offers") } }, 8000);
    });
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [showToast]);

  // Clic sur une notification Windows (fenêtre déjà affichée côté Rust) : fiche du jeu, sur
  // l'onglet voulu, ou section Stockage.
  useEffect(() => {
    const unlisten = onNotificationOpen((n) => {
      if (n.target === "storage") {
        live.current.goTo("storage");
      } else if (n.target === "wishlist") {
        live.current.goTo("wishlist");
      } else if (n.target === "offers") {
        live.current.goTo("offers");
      } else if (n.target === "game") {
        const game = live.current.cardOf(n.id);
        if (!game) return;
        if (n.tab) remember("ficheTab", n.tab);
        openGame(game);
      }
    });
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [openGame]);

  /** Ouvre la fiche d'un jeu (menu contextuel), avec un champ prêt à remplir ; déjà ouverte, elle reste en place. */
  const showFiche = (game: Game, edit?: FicheEdit) => {
    if (!hasVersion(game, live.current.fiche?.id ?? null)) openGame(game);
    setFicheEdit(edit ? { id: game.id, kind: edit } : null);
  };
  const stepFiche = (delta: number) => {
    const s = live.current;
    if (!s.fiche || s.custom) return;
    const i = s.results.findIndex((g) => hasVersion(g, s.fiche!.id));
    const next = i < 0 ? undefined : s.results[i + delta];
    if (!next) return;
    ficheOrigin.current = null;
    setSelectedId(next.id);
    setFiche((f) => f && { ...f, id: next.id });
  };
  const leaveFiche = () => {
    const holder = ficheHolder(live.current.fiche);
    closeFiche();
    requestAnimationFrame(() => holder?.isConnected && focusTarget(holder).focus({ preventScroll: true }));
  };
  const focusFiche = () => document.querySelector<HTMLElement>(".sheet .btn-play")?.focus();
  const clickStep = (delta: number) => document.querySelector<HTMLElement>(`.sheet [data-step="${delta}"]`)?.click();

  const pickOne = useCallback((game: Game) => {
    pickAnchor.current = game.id;
    setSelectedId(game.id);
    setPicks((p) => togglePick(p, game));
  }, []);
  const clearPicks = useCallback(() => {
    setPicks(NO_PICKS);
    setNamingPicks(false);
  }, []);
  const selectCard = useCallback((game: Game, e: ReactMouseEvent) => {
    const s = live.current;
    if (e.shiftKey) {
      const from = s.picked.length ? pickAnchor.current : s.selected?.id ?? null;
      setSelectedId(game.id);
      setPicks((p) => pickRange(s.results, p, from, game));
      pickAnchor.current = game.id;
    } else if (e.ctrlKey || e.metaKey || s.picked.length) pickOne(game);
    else openGame(game);
  }, [openGame, pickOne]);
  const runPicks = (group: readonly Game[], a: PicksAction) => {
    const text = t.app.picks;
    const n = group.length;
    switch (a.kind) {
      case "favorite": {
        const [done, undone] = [text.favoriteAdded(n), text.favoriteRemoved(n)];
        return void writeGroup(picksFavorite(group, a.value), (favorite) => ({ favorite }), (value) => ({ kind: "favorite", value }), a.value ? done : undone, a.value ? undone : done, t.app.toast.favoriteFailed);
      }
      case "status":
        return void writeGroup(picksStatus(group, a.status), (status) => ({ status }), (value) => ({ kind: "status", value }), a.status ? text.status(n, STATUS_LABEL[a.status]) : text.statusCleared(n), text.statusRestored(n), t.app.toast.statusFailed);
      case "hide": {
        const [done, undone] = [text.hidden(n), text.unhidden(n)];
        return void writeGroup(picksHidden(group, a.value), (hidden) => ({ hidden }), (value) => ({ kind: "hidden", value }), a.value ? done : undone, a.value ? undone : done, t.app.toast.hiddenFailed);
      }
      case "collection": {
        const c = collections?.mine.find((c) => c.id === a.id);
        return void (c && writeGroupCollection(c, picksTargets(c, group, a.value), a.value));
      }
      case "newCollection":
        return setNamingPicks(true);
      case "clear":
        clearPicks();
        return focusCard(live.current.selected?.id);
    }
  };

  const dragGroup = (id: string): readonly Game[] => {
    if (picked.some((g) => hasVersion(g, id))) return picked;
    const game = cardOf(id);
    return game ? [game] : [];
  };
  const dropInCollection = (id: string, target: string) => {
    const collection = collections?.mine.find((c) => c.id === target);
    const group = dragGroup(id);
    if (!collection || !group.length) return;
    const ids = picksTargets(collection, group, true);
    if (!ids.length) showToast({ title: t.app.picks.already(group.length, collection.name) });
    else if (group.length > 1) void writeGroupCollection(collection, ids, true);
    else void writeCollection(group[0].title, collection, ids, true);
  };

  const openMenu = (m: MenuState) => {
    if (!live.current.cardOf(m.gameId)) return;
    menuRef.current = m;
    setMenu(m);
  };
  /** `restore` : le focus revient à la jaquette, la tuile ou la ligne d'où le menu est parti. */
  const closeMenu = useCallback((restore: boolean) => {
    const m = menuRef.current;
    menuRef.current = null;
    setMenu(null);
    if (restore && m?.origin?.isConnected) m.origin.focus({ preventScroll: true });
  }, []);

  const menuFromButton = useCallback((game: Game, from: HTMLElement) => {
    const r = from.getBoundingClientRect();
    const holder = from.closest<HTMLElement>("[data-game]");
    openMenu({ gameId: game.id, at: { x: r.left, y: r.bottom + 4 }, keyboard: from.matches(":focus-visible"), origin: holder ? focusTarget(holder) : from });
  }, []);

  /**
   * Touche Menu, Maj+F10 ou bouton Menu de la manette : menu du jeu qui a le focus (jaquette, tuile,
   * ligne de l'historique), sinon du jeu sélectionné dans la grille, ouvert au milieu de son élément.
   */
  const menuFromFocus = () => {
    const s = live.current;
    if (s.fiche) return document.querySelector<HTMLElement>(".sheet .strip__acts [aria-haspopup]")?.click();
    const focused = document.activeElement?.closest<HTMLElement>("[data-game]");
    const holder = focused && scrollRef.current?.contains(focused) ? focused : null;
    const id = holder?.dataset.game ?? (s.custom ? undefined : s.selected?.id);
    if (!id) return;
    const el = holder ?? scrollRef.current?.querySelector<HTMLElement>(`[data-game="${CSS.escape(id)}"]`) ?? null;
    const r = el?.getBoundingClientRect();
    const at = r ? { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 120) } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    keyMenuAt.current = Date.now();
    openMenu({ gameId: id, at, keyboard: true, origin: el && focusTarget(el) });
  };

  const runMenu = (game: Game, a: MenuAction) => {
    switch (a.kind) {
      case "play":
        return void play(game);
      case "playVersion": {
        const version = cardOf(a.id);
        return void (version && play(version));
      }
      case "separate":
        return void separateVersion(game, a.id);
      case "link":
        return showFiche(game, "link");
      case "open":
        return showFiche(game);
      case "pick":
        return pickOne(game);
      case "favorite":
        return void toggleFavorite(game);
      case "status":
        return void changeStatus(game, a.status);
      case "review":
        return setReviewId(game.id);
      case "collection": {
        const c = collections?.mine.find((c) => c.id === a.id);
        return void (c && toggleCollection(game, c, a.value));
      }
      case "newCollection":
        return showFiche(game, "collection");
      case "folder":
        return void openFolder(game);
      case "shortcut":
        return void makeShortcut(game);
      case "rename":
        return showFiche(game, "rename");
      case "images":
        return openImages(game);
      case "hide":
        return void toggleHidden(game);
    }
  };
  const imagesGame = imagesFor ? games.find((g) => g.id === imagesFor.id) : undefined;
  const menuGame = menu ? cardOf(menu.gameId) : null;
  const menuPicks = menuGame && picked.some((g) => g.id === menuGame.id) ? picked : null;
  const menuEntries = useMemo(() => (menuGame ? gameMenu(menuGame, collections?.mine ?? [], !custom) : []), [menuGame, collections, custom]);

  // Clic droit : menu maison sur une jaquette, une tuile ou une ligne de l'historique ; ailleurs, le
  // menu natif de la WebView (Recharger, Inspecter…) est coupé, sauf dans les champs de saisie
  // (copier, coller, correcteur) et, en développement, avec Maj pour garder « Inspecter ».
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, [contenteditable]:not([contenteditable='false'])")) return;
      if (import.meta.env.DEV && e.shiftKey) return;
      e.preventDefault();
      if (Date.now() - keyMenuAt.current < 1000) return; // déjà ouvert par la touche Menu ou Maj+F10
      const holder = target.closest<HTMLElement>("[data-game]");
      if (!holder?.dataset.game || !scrollRef.current?.contains(holder)) return;
      openMenu({ gameId: holder.dataset.game, at: { x: e.clientX, y: e.clientY }, keyboard: false, origin: focusTarget(holder) });
    };
    document.addEventListener("contextmenu", onContextMenu);
    return () => document.removeEventListener("contextmenu", onContextMenu);
  }, []);

  // Navigation par zones, au clavier comme à la manette : la barre latérale à gauche, le contenu à
  // droite. Gauche depuis la première colonne (ou depuis une section à elle) entre dans la barre ;
  // dans la barre, haut et bas changent de section, droite ou Entrée (A) reviennent au contenu.
  const sideItems = () => [...document.querySelectorAll<HTMLElement>(".side__item")];
  const screenItems = () => [...document.querySelectorAll<HTMLElement>(".side__screen")];
  const inSidebar = () => !!document.activeElement?.closest(".side");
  const focusSidebar = () => sideItems().find((b) => b.getAttribute("aria-current") === "page")?.focus();
  const inPage = (selector: string) => [placeRef.current, scrollRef.current].flatMap((zone) => [...(zone?.querySelectorAll<HTMLElement>(selector) ?? [])]);
  const navItems = (pad = false) => inPage(pad ? "[data-nav], [data-nav-pad]" : "[data-nav]").filter((el) => el.offsetParent !== null && !el.matches(":disabled"));
  const toolItems = (pad: boolean) =>
    inPage(`[data-tools] button${pad ? ", [data-tools] select" : ""}`).filter(
      (el) => el.offsetParent !== null && el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest(".fmenu__panel"),
    );
  const inTools = () => !!document.activeElement?.closest("[data-tools]");
  const focusTools = (pad: boolean) => {
    const items = toolItems(pad);
    const card = document.activeElement?.closest<HTMLElement>("[data-game]");
    const target = (card && spatialNext(items, card, "up")) ?? items.find((el) => el.getAttribute("aria-pressed") === "true") ?? items[0];
    target?.focus();
  };
  const focusContent = () => {
    const s = live.current;
    if (s.fiche) return focusFiche();
    if (s.custom) {
      const items = navItems();
      (items.find((el) => !el.closest(".page-head, .page-tools")) ?? items[0])?.focus();
    }
    else if (s.selected) focusCard(s.selected.id);
    else (document.activeElement as HTMLElement | null)?.blur(); // grille vide : la barre rend la main
  };
  /** Section voisine (LB/RB), en boucle ; le focus suit si la barre l'avait. */
  const stepSection = (delta: number) => {
    const s = live.current;
    // Les Paramètres ferment la boucle : dernier élément de la barre, joignables au clavier et à la manette.
    const ids = [...s.sectionIds, SETTINGS_ID];
    const i = Math.max(0, ids.indexOf(s.sectionId));
    const next = ids[(i + delta + ids.length) % ids.length];
    const follow = inSidebar();
    s.goTo(next);
    // La catégorie de la section s'ouvre au rendu suivant : le focus attend qu'elle soit là.
    if (follow) requestAnimationFrame(() => document.querySelector<HTMLElement>(`.side__item[data-section="${CSS.escape(next)}"]`)?.focus());
  };
  /**
   * Haut et bas dans la barre : élément visible voisin, en boucle. Une section s'ouvre aussitôt ;
   * un titre de catégorie prend seulement le focus (Entrée l'ouvre ou la ferme).
   */
  const stepSidebar = (delta: number) => {
    const items = sideItems();
    if (!items.length) return;
    const at = document.activeElement?.closest("li")?.querySelector<HTMLElement>(".side__item") ?? (document.activeElement as HTMLElement);
    const i = items.indexOf(at);
    const next = items[(i < 0 ? 0 : i + delta + items.length) % items.length];
    next.focus();
    if (next.dataset.section) live.current.goTo(next.dataset.section);
  };

  const stepScreens = (dir: Direction) => {
    const screens = screenItems();
    const at = document.activeElement as HTMLElement;
    const inside = screens.includes(at);
    if (!inside && (dir !== "down" || at.getAttribute("aria-current") !== "page" || !at.closest("li")?.contains(screens[0] ?? null))) return false;
    const next = inside ? spatialNext(screens, at, dir) : screens.find((b) => b.hasAttribute("aria-current")) ?? screens[0];
    if (next) {
      next.focus();
      live.current.goTo(next.dataset.screen!);
    } else if (dir === "up") focusSidebar();
    return !!next || dir === "up";
  };

  const scrollOn = (page: HTMLElement, dir: Direction) => {
    if (dir === "up" || dir === "down") page.scrollBy({ top: (dir === "down" ? 1 : -1) * page.clientHeight * SCROLL_STEP, behavior: scrollBehavior() });
  };
  const scrollBack = (page: HTMLElement, from: HTMLElement, dir: Direction) => {
    const box = page.getBoundingClientRect();
    if (!leftBehind(from.getBoundingClientRect(), box, dir)) return false;
    scrollOn(page, dir);
    return true;
  };
  const shownTab = (next: HTMLElement | null, from: HTMLElement, dir: Direction) => {
    const tabs = dir === "up" || dir === "down" ? next?.closest(".tabs") : null;
    return tabs && !tabs.contains(from) ? (tabs.querySelector<HTMLElement>("[aria-current]") ?? next) : next;
  };

  /** Flèche ou croix : barre latérale, élément `[data-nav]` d'une section à elle, ou grille. */
  const navigate = (dir: "up" | "down" | "left" | "right", pad = false) => {
    const current = document.activeElement as HTMLElement | null;
    if (live.current.fiche && !inSidebar()) {
      const page = current?.closest<HTMLElement>(".sheet");
      if (!page || !current?.matches("[data-nav], [data-nav-pad]")) return focusFiche();
      if (scrollBack(page, current, dir)) return;
      const next = ficheNext(page, current, dir, pad);
      if (next) next.focus();
      else if (dir === "left") focusSidebar();
      else scrollOn(page, dir);
      return;
    }
    if (!live.current.custom && current?.closest("[data-tools]")) {
      const next = spatialNext(toolItems(pad), current, dir);
      if (next) next.focus();
      else if (dir === "down") focusContent();
      else if (dir === "left") focusSidebar();
      return;
    }
    if (inSidebar()) {
      if (stepScreens(dir)) return;
      if (dir === "right") focusContent();
      else if (dir !== "left") stepSidebar(dir === "down" ? 1 : -1);
    } else if (live.current.custom) {
      const current = document.activeElement as HTMLElement;
      const page = scrollRef.current!;
      const within = page.contains(current);
      // Page descendue : la flèche du haut remonte la page avant d'aller aux onglets, toujours à l'écran.
      const items = navItems(pad).filter((el) => dir !== "up" || !within || page.scrollTop <= 1 || page.contains(el));
      const i = items.indexOf(current);
      if (within && scrollBack(page, current, dir)) return;
      // Écran en rangées (« Pour toi ») : l'élément voisin à l'écran ; à gauche du premier, la barre.
      if (i >= 0 && current.closest("[data-nav-2d]")) {
        const next = shownTab(spatialNext(items, current, dir), current, dir);
        if (next) next.focus();
        else if (dir === "left") focusSidebar();
        else scrollOn(page, dir);
      } else if (dir === "left") focusSidebar();
      else if (i < 0) focusContent();
      else {
        const next = shownTab(items[i + (dir === "up" ? -1 : 1)] ?? null, current, dir);
        if (next) next.focus();
        else scrollOn(page, dir);
      }
    } else {
      moveSelection(dir, pad);
    }
  };

  /** Déplace la sélection dans la grille, comme les flèches du clavier. */
  const moveSelection = (dir: "up" | "down" | "left" | "right", pad = false) => {
    const s = live.current;
    if (!s.results.length) return void (dir === "left" ? focusSidebar() : dir === "up" && focusTools(pad));
    // Liste : une seule colonne, droite ne fait rien.
    if (s.layout === "list" && dir === "right") return;
    // Colonnes calculées par la grille (une grille virtualisée ne rend pas toutes ses jaquettes).
    const grid = scrollRef.current?.querySelector<HTMLElement>(".grid");
    const cols = s.layout === "list" ? 1 : Math.max(1, Number(grid?.dataset.cols) || 1);
    const i = Math.max(0, s.results.findIndex((g) => g.id === s.selected?.id));
    if (dir === "left" && i % cols === 0) return focusSidebar();
    if (dir === "up" && i < cols) return focusTools(pad);
    const step = { left: -1, right: 1, up: -cols, down: cols }[dir];
    const next = s.results[Math.min(s.results.length - 1, Math.max(0, i + step))];
    setSelectedId(next.id);
    focusCard(next.id);
  };

  /** Échap ou B : ferme la fiche, sinon efface la recherche, sinon retire le tag et l'ambiance. */
  const back = () => {
    const s = live.current;
    if (s.fiche) leaveFiche();
    else if (s.picked.length) clearPicks();
    else if (s.query) setQuery("");
    else if (s.draft) closeDraft();
    else if (!s.custom && hasFacets(s.facets)) s.changeFacets(NO_FACETS);
  };

  const walkTrail = (way: TrailWay) => {
    if (document.querySelector('[aria-modal="true"]')) return;
    if (live.current.fiche && way === "back") return leaveFiche();
    const step = walk(trail.current, way, { id: here.current, top: scrollRef.current?.scrollTop ?? 0 }, (id) => id === SETTINGS_ID || live.current.known(id));
    if (!step) return;
    trail.current = step.trail;
    openScreen(step.to.id, step.to.top);
  };
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wayOfButton(e.button)) e.preventDefault();
    };
    const onUp = (e: MouseEvent) => {
      const way = wayOfButton(e.button);
      if (!way) return;
      e.preventDefault();
      walkTrail(way);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  // Indices de la barre du bas : ceux de la manette après une action à la manette, ceux du clavier sinon.
  const [padHints, setPadHints] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [picking, setPicking] = useState<{ select: HTMLSelectElement; at: Point } | null>(null);
  useInputMode();
  useEffect(() => {
    const toKeyboard = (e: Event) => {
      if (e.isTrusted) setPadHints(false);
    };
    // Phase de capture : vu aussi quand un écran par-dessus (bienvenue, mode canapé) arrête les touches.
    window.addEventListener("keydown", toKeyboard, true);
    window.addEventListener("pointerdown", toKeyboard, true);
    const onFocus = (e: FocusEvent) => setChoosing(!!(e.target as Element).closest?.("[data-tools], .cmenu-layer"));
    window.addEventListener("focusin", onFocus);
    return () => {
      window.removeEventListener("focusin", onFocus);
      window.removeEventListener("keydown", toKeyboard, true);
      window.removeEventListener("pointerdown", toKeyboard, true);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = live.current;
      const target = e.target as HTMLElement;
      const inInput = target instanceof HTMLInputElement;
      // Une section à elle (Historique…) n'a pas de jeu sélectionné visible : Entrée, Espace et Ctrl+D n'y agissent pas.
      const game = s.fiche ?? (s.custom ? null : s.selected);
      const onGame = !!game && (target === document.body || target.matches(".card__hit, .tile__hit, .lrow__hit"));
      const onNav = target === document.body || target.matches(".card__hit, .tile__hit, .lrow__hit, .side__item, .side__screen, [data-nav], [data-tools] button");
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key;
      // Liste déroulante (tag, ambiance, genre, tri) : ses touches lui reviennent, sauf les raccourcis avec Ctrl et F5.
      if (target instanceof HTMLSelectElement && !ctrl && key !== "F5") return;

      const way = wayOfKey(e);
      if (way) {
        e.preventDefault();
        walkTrail(way);
      } else if ((ctrl && key.toLowerCase() === "k") || (key === "/" && !inInput)) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (key === "F5") {
        e.preventDefault(); // sinon la WebView recharge la page
        s.refresh(true);
      } else if (key === "F11") {
        e.preventDefault();
        setCouchMode(true); // la sortie (F11, Échap) est gérée par le mode canapé
      } else if (ctrl && digitOf(e)) {
        e.preventDefault(); // Ctrl+1, Ctrl+2… : section de la barre latérale
        const id = s.sectionIds[digitOf(e)! - 1];
        if (id) s.goTo(id);
      } else if (ctrl && textStep(e)) {
        e.preventDefault();
        const size = nextTextSize(textSize(), textStep(e)!);
        noteTextSize(size);
        setTextSize(size)
          .then(() => showToast({ title: t.settings.accessibility.textSizeToast(size) }))
          .catch((reason) => showToast({ title: String(reason), error: true }));
      } else if (ctrl && key.toLowerCase() === "b") {
        e.preventDefault();
        s.toggleSidebar();
      } else if (ctrl && key.toLowerCase() === "d") {
        e.preventDefault();
        if (game) s.toggleFavorite(game);
      } else if (ctrl && key.toLowerCase() === "n") {
        e.preventDefault(); // sinon la WebView ouvre une nouvelle fenêtre
        s.openAddGames();
      } else if (ctrl && key === ",") {
        e.preventDefault();
        s.goTo(SETTINGS_ID);
      } else if (ctrl && !e.shiftKey && key.toLowerCase() === "z" && !inInput && toastLive.current.toast?.action?.undo) {
        // Ctrl+Z = « Annuler » du toast affiché, sans aller le chercher à la souris (hors champ de texte).
        e.preventDefault();
        const run = toastLive.current.toast.action!.run;
        setToast(null);
        toastLive.current = { toast: null, ms: 0 };
        run();
      } else if (inInput) {
        if (key === "ArrowDown" && s.fiche) {
          e.preventDefault();
          focusFiche();
        } else if (key === "ArrowDown" && s.selected) {
          e.preventDefault();
          setSelectedId(s.selected.id);
          focusCard(s.selected.id);
        }
      } else if (key === "ContextMenu" || (e.shiftKey && key === "F10")) {
        e.preventDefault(); // sinon le menu natif de la WebView
        menuFromFocus();
      } else if (s.fiche && ctrl && (key === "ArrowLeft" || key === "ArrowRight")) {
        e.preventDefault();
        clickStep(key === "ArrowLeft" ? -1 : 1);
      } else if (key === "Escape") {
        back();
      } else if (key.length === 1 && key !== " " && !ctrl && !e.altKey) {
        // Taper n'importe où commence une recherche : le caractère arrive dans le champ.
        searchRef.current?.focus();
      } else if (key === "Enter" && target.matches(".side__item, .side__screen")) {
        // Entrée dans la barre : ouvre la section et passe à son contenu ; sur une catégorie, l'ouvre ou la ferme.
        e.preventDefault();
        target.click();
        if (!target.dataset.group) requestAnimationFrame(focusContent);
      } else if (ctrl && key.toLowerCase() === "a" && !s.custom && !s.fiche && !s.draft) {
        e.preventDefault();
        setPicks((p) => pickAll(s.results, p));
      } else if (onGame && !s.fiche && ((ctrl && key === " ") || (s.picked.length > 0 && (key === "Enter" || key === " ")))) {
        e.preventDefault();
        pickOne(game);
      } else if (onGame && key === "Enter") {
        e.preventDefault();
        s.play(game);
      } else if (onGame && !s.fiche && key === " ") {
        e.preventDefault();
        openGame(game);
      } else if (onNav && key.startsWith("Arrow")) {
        e.preventDefault();
        navigate(key.slice(5).toLowerCase() as "up" | "down" | "left" | "right");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const emptyLibrary = scan !== null && games.every((g) => g.isTool);
  const showIdeas = inSearch && !query && !draft && scan !== null && (!scan.partial || scan.remembered) && !emptyLibrary;
  const ideas = useMemo(() => (showIdeas ? searchIdeas(cards, 4) : null), [showIdeas, cards]);
  const ideaCount = ideas ? ideas.suggestions.length + ideas.phrases.length : 0;
  const changeQuery = (next: string) => {
    setQuery(next);
    setSelectedId(null);
    setFiche(null);
    setIdea(-1);
  };
  const openIdea = (game: Game) => {
    searchRef.current?.blur();
    openGame(game);
  };
  const tryPhrase = (phrase: string) => {
    changeQuery(phrase);
    searchRef.current?.focus();
  };

  const openPlace = (place: Place) => {
    searchRef.current?.blur();
    setQuery("");
    if (place.settings) {
      rememberSettingsPage(place.settings);
      setSettingsSpot(place.label);
      goTo(SETTINGS_ID);
    } else goTo(place.id);
  };

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (ideas && ideaCount && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      e.stopPropagation();
      setIdea((i) => (e.key === "ArrowDown" ? (i + 1) % ideaCount : i <= 0 ? ideaCount - 1 : i - 1));
    } else if (ideas && idea >= 0 && idea < ideaCount && e.key === "Enter") {
      e.preventDefault();
      const game = ideas.suggestions[idea]?.game;
      if (game) openIdea(game);
      else tryPhrase(ideas.phrases[idea - ideas.suggestions.length]);
    } else if (e.key === "Enter" && query.trim() && selected) {
      e.preventDefault();
      play(selected);
    } else if (e.key === "Enter" && places.length > 0) {
      e.preventDefault();
      openPlace(places[0]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (query) setQuery("");
      else e.currentTarget.blur();
    }
  };

  const errors = scan?.sources.filter((s) => s.error) ?? [];
  const showsWithoutGames = inSettings || (custom && scan !== null && worksWithoutGames(place) && !(scan.waiting && place.id === "gog"));

  // Annonce pour les lecteurs d'écran (région `aria-live` discrète) : nombre de jeux à chaque
  // recherche, filtre ou section de bibliothèque, fin du premier scan puis nom de la section sur un écran à part.
  // Attendue 500 ms : une recherche tapée n'est lue qu'une fois la frappe posée.
  const changeStatuses = (list: StatusChoice[], not: StatusChoice[] = notStatuses) => {
    setStatuses(list);
    setNotStatuses(not);
    setFiche(null);
    rememberStatuses(list);
    rememberNotStatuses(not);
  };
  const except = (label: string, remove: () => void) => ({ text: t.common.understood.not(label), name: label, remove });
  const exclusions = [
    ...notStatuses.map((v) => except(STATUS_FILTER_LABEL[v], () => changeStatuses(statuses, toggled(notStatuses, v)))),
    ...facets.notMoods.map((m) => except(MOOD_LABEL[m], () => changeFacets({ ...facets, notMoods: toggled(facets.notMoods, m) }))),
    ...facets.notTags.map((tag) => except(tag, () => changeFacets({ ...facets, notTags: toggled(facets.notTags, tag) }))),
    ...facets.notGenres.map((g) => except(genreLabel(g), () => changeFacets({ ...facets, notGenres: toggled(facets.notGenres, g) }))),
  ];
  const clearFilters = () => {
    changeStatuses([], []);
    changeFacets(NO_FACETS);
  };
  const announceText = !scan || emptyLibrary
    ? ""
    : custom
      ? scan.partial ? "" : place.label
      : libraryAnnouncement({
          section: place.label,
          count: results.length,
          query,
          filter: activeFilter === "all" ? null : filterLabel(activeFilter),
          extra: [
            facets.moods.length && t.app.announce.mood(anyOf(facets.moods.map((m) => MOOD_LABEL[m]))),
            facets.tags.length && t.app.announce.tag(anyOf(facets.tags)),
            facets.genres.length && t.app.announce.genre(anyOf(facets.genres.map(genreLabel))),
            facets.score && t.app.announce.score(scoreFilterLabel(facets.score)),
            statuses.length && t.app.announce.status(anyOf(statuses.map((v) => STATUS_FILTER_LABEL[v]))),
            ...exclusions.map((x) => x.text),
          ].filter((x): x is string => !!x),
        }) + (query.trim() && selected ? t.app.announce.enterLaunches(selected.title) : "");
  const [announce, setAnnounce] = useState("");
  const loadSaid = useRef(false);
  const loadedCount = useRef("");
  loadedCount.current = gamesCount(cards.filter((g) => !g.hidden && !g.isTool).length);
  useEffect(() => {
    if (!announceText) return;
    const timer = window.setTimeout(() => {
      const first = custom && !loadSaid.current;
      loadSaid.current = true;
      setAnnounce(first ? t.app.announce.loaded(loadedCount.current) : announceText);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [announceText, custom]);
  const meta = useCallback((g: Game) => sortMeta(g, sort), [sort]);
  // Comptes des pastilles mémorisés : refaits à chaque rendu (chaque flèche), ils coûtaient ~250 ms avec 3 000 jeux.
  const counts = useMemo(() => {
    if (!query.trim()) return countFilters(scoped, facets);
    const among = (f: Filter) => (f === activeFilter ? search.games : findGames(scoped, f, sort, query, facets, () => mindOf(cards)).games);
    return countFilters([...among("all"), ...(scoped.some((g) => g.hidden) ? among("hidden") : [])]);
  }, [scoped, facets, query, search, activeFilter, sort, cards]);
  const present = useMemo(() => new Set<Filter>(scoped.flatMap(versionPlatforms)), [scoped]);
  const count = (f: Filter) => counts.get(f) ?? 0;
  // Choix des listes Tag, Ambiance et Genre : jeux de la section et du filtre par launcher.
  const facetPool = useMemo(() => scoped.filter((g) => matchesFilter(g, activeFilter)), [scoped, activeFilter]);
  const genreChoices = useMemo(() => libraryGenres(facetPool), [facetPool]);
  const tagChoices = useMemo(() => tagsBesidesGenres(libraryTags(facetPool), genreChoices, genreLabel), [facetPool, genreChoices]);
  const moodChoices = useMemo(() => libraryMoods(facetPool).filter((m) => m.count > 0 || facets.moods.includes(m.mood) || facets.notMoods.includes(m.mood)), [facetPool, facets.moods, facets.notMoods]);
  const ratings = useMemo(() => scoreChoices(facetPool, facets.score), [facetPool, facets.score]);
  // Un filtre par launcher qui a au moins un jeu (un launcher installé mais vide n'encombre pas la barre),
  // parmi ceux que la section propose.
  const filters = FILTERS.filter(
    (f) => (place.filters?.(f) ?? true) && (f === "all" || f === "favorites" || f === activeFilter || (f === "hidden" ? count(f) > 0 : query.trim() ? count(f) > 0 : present.has(f))),
  );
  const changeFilter = (f: Filter) => {
    setFilter(f);
    setFiche(null);
    remember("filter", f);
  };
  const reverseSort = (reversed: boolean) => {
    setSortReversed(reversed);
    remember("sortReversed", reversed ? "yes" : "no");
  };
  const changeSort = (s: Sort) => {
    setSort(s);
    remember("sort", s);
    reverseSort(false);
  };
  const changeLayout = (l: Layout) => {
    setLayout(l);
    remember("layout", l);
  };
  const changeCoverSize = (size: CoverSize) => {
    setCoverSize(size);
    remember("coverSize", size);
    changeLayout("grid");
  };
  const jumpTo = (g: Game) => {
    setSelectedId(g.id);
    revealing.current = true;
    setReveal((r) => ({ id: g.id, key: (r?.key ?? 0) + 1 }));
  };
  /** Passe au filtre ou au tri voisin, en boucle. */
  const cycle = <T,>(list: readonly T[], current: T, delta: number) =>
    list[(Math.max(0, list.indexOf(current)) + delta + list.length) % list.length];

  const activate = (el: HTMLElement) => {
    if (!(el instanceof HTMLSelectElement)) return el.click();
    const r = el.getBoundingClientRect();
    setPicking({ select: el, at: { x: r.left, y: r.bottom } });
  };
  const pickEntries = useMemo<MenuEntry<string>[]>(
    () => (picking ? selectEntries([...picking.select.options].map((o) => ({ value: o.value, label: o.label, hidden: !!o.hidden })), picking.select.value) : []),
    [picking],
  );
  const pick = (value: string) => {
    if (!picking) return;
    picking.select.value = value;
    picking.select.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const padConnected = useGamepad((action) => {
    setPadHints(true);
    showKeyHints();
    const s = live.current;
    // Écran de lancement : n'importe quel bouton le ferme.
    if (launchingRef.current) {
      launchClose.current?.();
      return;
    }
    // Mode canapé : il a ses propres actions (A jouer, X fiche, LB/RB rangée, B retour…).
    if (couchOpen.current) {
      const a = couchPadAction(action);
      if (a) couchControl.current?.(a);
      return;
    }
    // Story du récap, dialogue, écran de premier lancement, « Quoi de neuf » ou menu contextuel ouvert : la manette les pilote
    // comme le clavier (B ou Menu ferment la story, croix et stick changent de page).
    const root = document.documentElement.classList;
    if (root.contains("has-story") || root.contains("has-dialog") || welcomeOpen.current || newsOpen.current) {
      const key = PAD_MENU_KEYS[action];
      if (key) (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      return;
    }
    if (menuRef.current || document.querySelector(".cmenu-layer")) {
      const key = PAD_MENU_KEYS[action];
      const target = document.activeElement?.closest(".cmenu-layer") ? document.activeElement : document.querySelector(".cmenu");
      if (key) target?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      return;
    }
    const filterPanel = document.querySelector<HTMLElement>(".fmenu__panel");
    if (filterPanel && (action === "confirm" || PAD_MENU_KEYS[action])) {
      const at = document.activeElement as HTMLElement | null;
      if (!at || !filterPanel.contains(at)) {
        if (action !== "back" && action !== "menu") return filterPanel.querySelector<HTMLElement>("button")?.focus();
      } else if (action === "confirm" || action === "details") return activate(at);
      (at && filterPanel.contains(at) ? at : filterPanel).dispatchEvent(new KeyboardEvent("keydown", { key: PAD_MENU_KEYS[action], bubbles: true }));
      return;
    }
    const field = s.fiche && document.activeElement?.closest<HTMLElement>(".sheet :is(.inline-input, .time-form, .saves__confirm)");
    if (field) {
      const typing = document.activeElement instanceof HTMLInputElement;
      const timed = typing && field.matches(".time-form__input") && (action === "up" || action === "down");
      if (action === "back" || timed || (typing && action === "confirm")) {
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: PAD_MENU_KEYS[action], bubbles: true, cancelable: true }));
        return;
      }
    }
    const tool = inTools() && !s.custom && !s.fiche ? (document.activeElement as HTMLElement) : null;
    if (tool && (action === "confirm" || action === "details")) return activate(tool);
    if (tool && action === "back") return focusContent();
    switch (action) {
      case "couch":
        setCouchMode(true);
        break;
      case "menu":
        menuFromFocus();
        break;
      case "up":
      case "down":
      case "left":
      case "right":
        // La sélection quitte le champ de recherche pour la grille (ou la barre, ou la section).
        navigate(action, true);
        break;
      case "confirm":
      case "details":
        // Dans la barre : entrer dans la section. Dans une section à elle : l'élément choisi (fiche du jeu).
        if (inSidebar()) {
          // Sur un titre de catégorie : l'ouvrir ou la fermer, le focus reste dans la barre.
          const head = document.activeElement?.closest<HTMLElement>(".side__item[data-group]");
          if (head) head.click();
          else focusContent();
        }
        // Dans la fiche, A agit sur l'élément choisi (onglet, statut, action) ; X la referme toujours.
        else if (s.fiche) {
          const at = document.activeElement?.closest<HTMLElement>(".sheet :is([data-nav], [data-nav-pad])");
          if (action === "details") leaveFiche();
          else if (at) activate(at);
          else focusFiche();
        } else if (s.custom) {
          const at = document.activeElement?.closest<HTMLElement>("[data-nav], [data-nav-pad]");
          if (at) activate(at);
        }
        else if (action === "confirm" && s.selected && s.picked.length) pickOne(s.selected);
        else if (action === "confirm" && s.selected) s.play(s.selected);
        else if (s.selected) openGame(s.selected);
        break;
      case "back":
        back();
        break;
      case "favorite":
        if (s.fiche) s.toggleFavorite(s.fiche);
        else if (s.selected && !s.custom) s.toggleFavorite(s.selected);
        break;
      case "prevSection":
      case "nextSection":
        stepSection(action === "nextSection" ? 1 : -1);
        break;
      case "prevFilter":
      case "nextFilter":
        if (s.fiche) clickStep(action === "nextFilter" ? 1 : -1);
        // Dans une section à elle (Progression…), LT/RT agissent sur l'élément qui a le focus.
        else if (s.custom) document.activeElement?.dispatchEvent(new CustomEvent(SHIFT_EVENT, { detail: action === "nextFilter" ? 1 : -1, bubbles: true }));
        else changeFilter(cycle(filters, activeFilter, action === "nextFilter" ? 1 : -1));
        break;
      case "nextSort":
        if (!s.custom && !s.fiche) changeSort(cycle(SORTS, sort, 1));
        break;
    }
  });
  const showPadHints = padConnected && padHints;
  const ownPage = custom && !ficheGame;
  const launchedCard = launching ? cardOf(launching.id) : null;
  const launched = launchedCard && ficheOf(launchedCard);
  const journalGame = cardOf(journalGameId);
  const sectionContext: SectionContext = { shopQuery, games, cards, partial: !!scan?.partial, remembered: !!scan?.remembered, playing: cardPlaying, openGame, openMenu: menuFromButton, play, showTag, showMood, showGenre, setStatus: changeStatus, hunt: changeHunt, journalGame, showWholeJournal: () => setJournalGameId(null), showUndo, notify: (notice) => showToast(notice, notice.error ? 6000 : 3600), openSettings: () => { rememberSettingsPage("accounts"); goTo(SETTINGS_ID); } };
  const activePills = [
    ...statuses.map((v) => ({ text: t.app.pills.status(STATUS_FILTER_LABEL[v]), name: STATUS_FILTER_LABEL[v], remove: () => changeStatuses(toggled(statuses, v)) })),
    ...facets.moods.map((m) => ({ text: t.app.pills.mood(MOOD_LABEL[m]), name: MOOD_LABEL[m], remove: () => changeFacets({ ...facets, moods: toggled(facets.moods, m) }) })),
    ...facets.tags.map((tag) => ({ text: t.app.pills.tag(tag), name: tag, remove: () => changeFacets({ ...facets, tags: toggled(facets.tags, tag) }) })),
    ...facets.genres.map((g) => ({ text: t.app.pills.genre(genreLabel(g)), name: genreLabel(g), remove: () => changeFacets({ ...facets, genres: toggled(facets.genres, g) }) })),
    ...(facets.score ? [{ text: t.app.pills.score(scoreFilterLabel(facets.score)), name: scoreFilterLabel(facets.score), remove: () => changeFacets({ ...facets, score: null }) }] : []),
    ...exclusions,
  ];
  const mineCollection = view.collection?.kind === "mine" ? collections?.mine.find((c) => c.id === view.collection?.id) : undefined;

  const mineRules = mineCollection?.rules;

  const renderStrip = (g: Game) => (
    <GameStrip
      key={cardKey(g)}
      game={ficheOf(g)}
      cards={cards}
      onVersion={chooseVersion}
      onSeparate={separateVersion}
      onLink={linkGames}
      playing={playing.has(g.id)}
      onPlay={play}
      onFavorite={toggleFavorite}
      onMenu={menuFromButton}
      onHide={toggleHidden}
      onOpenFolder={openFolder}
      onShortcut={makeShortcut}
      onChangeExe={changeExe}
      onChooseBuild={pickBuild}
      onRename={rename}
      onImages={openImages}
      onRemove={remove}
      onTag={showTag}
      onMood={showMood}
      onJournal={openJournal}
      collections={collections?.mine ?? []}
      onStatus={changeStatus}
      onHunt={changeHunt}
      onNote={changeNote}
      onPlaytime={(game, { playtimeMinutes, playtimeSource }) => patchGame(game.id, { playtimeMinutes, playtimeSource })}
      onReview={(game) => setReviewId(game.id)}
      onResume={changeResume}
      onQuietResume={quiet}
      onAliases={changeAliases}
      onGenres={changeGenres}
      onLaunchArgs={changeLaunchArgs}
      onToggleCollection={toggleCollection}
      onCreateCollection={(name, game) => newCollection(name, game)}
      edit={ficheEdit?.id === g.id ? ficheEdit.kind : null}
      onEditStarted={() => setFicheEdit(null)}
    />
  );

  const reviewCard = cardOf(reviewId);
  const reviewing = reviewCard && ficheOf(reviewCard);

  const showWelcome = welcomeReady(scan, !!welcomeInfo) || (!!welcomeInfo && !!scan && searching);
  welcomeOpen.current = showWelcome;
  // Jamais en même temps que l'écran de premier lancement ni que celui d'un jeu qui démarre,
  // ni par-dessus un signalement en cours.
  const showNews = !!newsInfo && !!scan && !welcomeInfo && !launching && !reporting && !reviewing && !addingGames && !imagesFor && !batch;
  newsOpen.current = showNews;
  // Après le premier scan, jamais par-dessus l'écran de premier lancement.
  // Ni pendant que l'écran est dû mais attend la fin du scan.
  // « Quoi de neuf » passe d'abord : le mode canapé s'ouvre quand il se ferme.
  const showCouch = couch && !!scan && !welcomeInfo && !showNews;
  couchOpen.current = showCouch;
  const leaveCouch = () => {
    setCouchMode(false);
    requestAnimationFrame(focusContent);
  };
  // Fenêtre agrandie le temps du mode canapé (commandes Rust sans argument). Pas de plein écran par
  // défaut : certains écrans VRR clignotent ; F11 le demande si le réglage `couchFullscreen` le permet.
  useEffect(() => {
    (showCouch ? enterCouchWindow() : leaveCouchWindow()).catch((e) => console.error("Fenêtre du mode canapé :", e));
  }, [showCouch]);
  const couchFullscreen = () => {
    toggleCouchFullscreen()
      .then((on) => on === null && leaveCouch())
      .catch((e) => console.error("Plein écran :", e));
  };
  const searchGames = () => {
    setSearching(true);
    allowScan()
      .then(() => refresh())
      .then(getWelcome)
      .then((info) => setWelcomeInfo((shown) => shown && info))
      .catch((e) => setScanError(String(e)));
  };
  const askForGames = () => {
    welcomeAgain()
      .then((info) => {
        setWelcomeStart("games");
        setWelcomeInfo(info);
      })
      .catch((e) => showToast({ title: String(e), error: true }, 5000));
  };
  const uncluttered = !!scan && !scan.waiting && !welcomeInfo && !showNews && !showCouch && !launching && !reporting && !reviewing && !addingGames && !imagesFor && !batch && !editingProfile;
  const asked = uncluttered && asking ? games.find((g) => g.id === asking.id) : undefined;
  const couchAsked = showCouch && !launching && asking ? games.find((g) => g.id === asking.id) : undefined;
  const couchAsking = couchAsked && asking ? { game: couchAsked, secs: asking.secs } : null;
  const tourId = uncluttered && !scan.partial && !asked && !query
    ? dueTour(tour, place.id, covered)
    : null;
  const tabbed = !!scan && !query && !!screen;
  const options = (
    <div className="bar__opts" data-tools>
      <select
        className="bar__select"
        value={sort}
        aria-label={t.app.bar.sortLabel}
        onChange={(e) => changeSort(e.target.value as Sort)}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {SORTS.map((s) => (
          <option key={s} value={s}>{sortLabel(s, sortReversed && s === sort)}</option>
        ))}
      </select>
      <button type="button" className="btn-icon bar__way" aria-label={t.app.bar.reverse(sortWay(sort, sortReversed))} title={t.app.bar.reverse(sortWay(sort, sortReversed))} onClick={() => reverseSort(!sortReversed)}>
        <SortWayIcon up={isAscending(sort, sortReversed)} />
      </button>
      <div className="seg seg--icons" role="group" aria-label={t.app.bar.layout}>
        {COVER_SIZES.map((size) => {
          const Icon = SIZE_ICON[size];
          return (
            <button key={size} type="button" aria-pressed={layout === "grid" && coverSize === size} aria-label={t.app.bar.sizes[size]} title={t.app.bar.sizes[size]} onClick={() => changeCoverSize(size)}><Icon /></button>
          );
        })}
        <button type="button" aria-pressed={layout === "list"} aria-label={t.app.bar.list} title={t.app.bar.list} onClick={() => changeLayout("list")}><ListIcon /></button>
      </div>
    </div>
  );
  const libraryHead = !!scan && !emptyLibrary && !custom && !tabbed;
  const head = tabbed && screen && view.screens && view.foot
    ? <PageHead title={view.label} screens={view.screens} active={screen.id} counts={tabCounts} onSelect={goTo} />
    : libraryHead ? (
      <>
        {renamingCollection && mineCollection && !query ? (
          <InlineInput
            className="bar__rename"
            initial={mineCollection.name}
            maxLength={MAX_COLLECTION_NAME}
            label={t.app.bar.renameLabel(mineCollection.name)}
            onSubmit={(name) => renameCol(mineCollection.id, name)}
            onDone={() => setRenamingCollection(false)}
          />
        ) : (
          <h2 className="top__title" id="lib-title" title={view.collection?.kind === "steam" ? t.app.bar.steamCollection : undefined}>
            {query ? t.app.bar.results : place.label}<span><span className="sr-only">, </span>{formatNumber(results.length)}</span>
          </h2>
        )}
        {mineCollection && !query && (
          confirmDelete ? (
            <span className="bar__confirm" role="group" aria-label={t.app.bar.confirmDeleteLabel}>
              {t.app.bar.confirmDelete(mineCollection.name)}
              <button type="button" className="btn-ghost btn-ghost--danger" onClick={() => deleteCol(mineCollection.id, mineCollection.name)}>{t.app.bar.delete}</button>
              <button type="button" className="btn-ghost" onClick={() => setConfirmDelete(false)}>{t.app.bar.keep}</button>
            </span>
          ) : (
            <span className="bar__tools">
              {mineRules ? (
                <button
                  type="button"
                  className="btn-icon btn-icon--small"
                  aria-label={t.app.smart.edit}
                  title={t.app.smart.edit}
                  onClick={() => editSmart({ id: mineCollection.id, name: mineCollection.name, rules: mineRules })}
                >
                  <PencilIcon />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-icon btn-icon--small"
                  aria-label={t.app.bar.renameCollection}
                  title={t.app.bar.renameCollection}
                  onMouseDown={(e) => renamingCollection && e.preventDefault()}
                  onClick={() => setRenamingCollection((r) => !r)}
                >
                  <PencilIcon />
                </button>
              )}
              <button type="button" className="btn-icon btn-icon--small" aria-label={t.app.bar.deleteCollection} title={t.app.bar.deleteCollection} onClick={() => setConfirmDelete(true)}>
                <TrashIcon />
              </button>
            </span>
          )
        )}
        {query && <span className="search__go">{selected ? <><kbd>{t.app.key.enter}</kbd> {t.app.hint.launches} <b>{selected.title}</b></> : places.length ? <><kbd>{t.app.key.enter}</kbd> {t.app.places.opens} <b>{places[0].label}</b></> : t.app.hint.noMatch}</span>}
      </>
    ) : <h2 className="sr-only">{tabbed && screen ? screen.label : view.label}</h2>;
  /** Écran de premier lancement fermé : il ne reviendra plus, puis `then` (section à ouvrir). */
  const closeWelcome = (then: () => void) => {
    setWelcomeInfo(null);
    setWelcomeStart("profile");
    setSearching(false);
    if (!welcomeInfo?.preview) changeTour((s) => (s.on ? s : freshTour(true)));
    welcomeDone().catch((e) => showToast({ title: t.app.toast.welcomeNotSaved, detail: String(e), error: true }, 5000));
    then();
    requestAnimationFrame(focusContent);
  };

  return (
    <div
      className={`app ${collapsed ? "is-side-collapsed" : ""} ${showCouch ? "is-couch" : ""} ${ficheGame ? "has-fiche" : ""} ${picked.length ? "has-picks" : ""} ${query.trim() ? "is-seeking" : ""}`}
    >
      <Sidebar
        sections={sections}
        active={view.id}
        onSelect={goTo}
        collapsed={collapsed}
        floating={sideFloat}
        onToggle={toggleSidebar}
        onFloatClose={closeSideFloat}
        onCreateCollection={(name) => newCollection(name, null)}
        onCreateSmart={() => editSmart({ id: null, name: "", rules: NO_RULES })}
        settingsActive={view.id === SETTINGS_ID}
        onSettings={() => goTo(SETTINGS_ID)}
        faces={faces}
        screen={scan && screen ? screen.id : null}
        counts={tabCounts}
        profile={profile}
        onProfile={() => setEditingProfile(true)}
        onCouch={() => setCouchMode(true)}
      />

      {/* Barre de titre : le fond de la rangée du haut et de l'indication déplace la fenêtre,
          double clic = agrandir ou restaurer ; boutons de la fenêtre dans le coin (WindowControls). */}
      {/* Mode canapé : pas de boutons de fenêtre (le mode a son ×) ; on en sort par Échap, B, Guide ou Vue + Menu. */}
      {!showCouch && <WindowControls />}
      <header className="top" data-tauri-drag-region>
        <div className="top__search">
          <label className="search">
            <SearchIcon />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => changeQuery(e.target.value)}
              onFocus={() => {
                setInSearch(true);
                requestIdleCallback(() => mindOf(cards), { timeout: 1000 });
              }}
              onBlur={() => {
                setInSearch(false);
                setIdea(-1);
              }}
              onKeyDown={onSearchKey}
              role="combobox"
              aria-expanded={ideaCount > 0}
              aria-controls="search-ideas"
              aria-activedescendant={ideas && idea >= 0 && idea < ideaCount ? ideaId(idea) : undefined}
              placeholder={scan ? t.app.top.searchPlaceholder : t.app.hint.scanning}
              aria-label={t.app.top.searchLabel}
              spellCheck={false}
              autoComplete="off"
            />
            {!query && <><kbd>Ctrl</kbd><kbd>K</kbd></>}
          </label>
          {ideas && ideaCount > 0 && <SearchIdeas ideas={ideas} active={idea} known={mindOf(cards).taste.known} onActive={setIdea} onGame={openIdea} onPhrase={tryPhrase} />}
        </div>
        <div className="top__place" ref={placeRef} inert={covered} data-tauri-drag-region>{head}</div>
        <div className="top__tools">
          {update && (
            <button
              type="button"
              className="top__update"
              aria-label={t.app.top.updateLabel(ludexVersion(update.version))}
              title={t.app.top.updateTitle(ludexVersion(update.version))}
              onClick={() => runUpdate(update)}
              disabled={updating}
            >
              <DownloadIcon />
            </button>
          )}
          <button type="button" className="top__add" title={t.app.top.addTitle} onClick={openAddGames}>
            <PlusIcon /><span>{t.app.top.add}</span>
          </button>
          <button
            type="button"
            aria-label={t.app.top.rescan}
            title={t.app.top.rescan}
            onClick={() => refresh(true)}
            disabled={scanning}
            className={scanning ? "is-spinning" : ""}
          >
            <RefreshIcon />
          </button>
        </div>
      </header>
      <p className="sr-only" aria-live="polite" aria-atomic="true">{announce}</p>
      <main className={`scroll ${custom ? "is-screen" : ""} ${covered ? "is-covered" : ""}`} ref={scrollRef} inert={covered}>
        {scanError && <p className="notice notice--error" role="alert">{t.app.scanFailed(scanError)}</p>}
        {errors.map((s) => (
          <p key={s.platform} className="notice notice--error" role="alert">{t.app.sourceError(PLATFORM_LABEL[s.platform], s.error ?? "")}</p>
        ))}

        {awaitingGames(scan) && !scanError && !showsWithoutGames && <LibrarySkeleton />}

        {scan?.waiting && !showsWithoutGames && (
          <EmptyState
            title={t.welcome.waiting.title}
            action={
              <span className="empty__acts">
                <button type="button" className="btn-play" onClick={askForGames}><SearchIcon /> {t.welcome.games.start}</button>
                <button type="button" className="btn-ghost" onClick={openAddGames}><PlusIcon /> {t.app.top.add}</button>
              </span>
            }
          >
            {t.welcome.waiting.body}
          </EmptyState>
        )}

        {scan && emptyLibrary && !scan.partial && !scan.waiting && !showsWithoutGames && (
          <EmptyState
            title={t.app.empty.title}
            action={
              <span className="empty__acts">
                <button type="button" className="btn-ghost" onClick={() => refresh(true)}><RefreshIcon /> {t.app.empty.rescan}</button>
                <button type="button" className="btn-ghost" onClick={openAddGames}><PlusIcon /> {t.app.top.add}</button>
              </span>
            }
          >
            {t.app.empty.sources}
            {" "}
            {t.app.empty.next}
            <span className="empty__sources">
              {splitSources(scan.sources).here.map((s) => (
                <span key={s.platform}>{t.app.empty.source(PLATFORM_LABEL[s.platform], s.disabled ? t.app.empty.disabled : s.installed ? t.app.empty.count(s.count) : t.app.empty.notDetected)}</span>
              ))}
            </span>
          </EmptyState>
        )}

        <PageToolsSlot value={toolsSlot}>
        <div className="page-tools" ref={setToolsSlot} data-nav-2d />
        {custom && (showsWithoutGames || (scan && !emptyLibrary)) && render?.(sectionContext)}

        {scan && !emptyLibrary && !custom && (
          <section aria-labelledby={tabbed ? undefined : "lib-title"} aria-label={tabbed ? place.label : undefined}>
            {draft && !query && (
              <SmartEditor
                key={draft.id ?? "new"}
                draft={draft}
                games={cards}
                count={results.length}
                saving={savingDraft}
                onChange={setDraft}
                onSave={saveSmart}
                onCancel={closeDraft}
              />
            )}
            {draft && !query && <PageTools>{options}</PageTools>}
            {!draft && (
              <div className="filters" data-tools>
                <FilterRow
                  none="all"
                  label={t.app.bar.filters}
                  active={activeFilter}
                  onPick={changeFilter}
                  items={filters.filter((f) => f !== "all").map((f) => ({
                    id: f,
                    label: filterLabel(f),
                    count: formatNumber(count(f)),
                    icon: f in PLATFORM_LABEL ? <LauncherIcon platform={f as Platform} /> : f === "favorites" ? <StarIcon /> : <EyeOffIcon />,
                  }))}
                />
                {options}
                <FilterMenu
                  statuses={statuses}
                  notStatuses={notStatuses}
                  facets={facets}
                  moods={moodChoices}
                  genres={genreChoices}
                  tags={tagChoices}
                  scores={ratings}
                  results={results.length}
                  onStatuses={changeStatuses}
                  onFacets={changeFacets}
                />
              </div>
            )}
            {mineRules && !query && (
              <p className="bar__rules"><span className="sr-only">{t.app.smart.criteria} </span>{rulesSummary(mineRules).join(" · ")}</p>
            )}
            {!draft && <PlaceRow places={places} onOpen={openPlace} />}
            <Understood
              query={query}
              found={search}
              offers={completing.length ? completing : refining}
              completing={completing.length > 0}
              onQuery={tryPhrase}
              onKeep={place.id === "all" && !draft && activeFilter === "all" && activePills.length === 0 ? (rules) => editSmart({ id: null, name: "", rules }) : null}
            />
            {activePills.length > 0 && !draft && (
              <ul className="pills" data-tools aria-label={t.app.pills.label}>
                {activePills.map((p) => (
                  <li key={p.text} className="pill">
                    {p.text}
                    <button type="button" aria-label={t.app.pills.remove(p.name)} title={t.app.pills.removeTitle} onClick={p.remove}>×</button>
                  </li>
                ))}
                {activePills.length > 1 && (
                  <li>
                    <button
                      type="button"
                      className="chip"
                      onClick={clearFilters}
                    >
                      {t.app.noResults.clearFacets}
                    </button>
                  </li>
                )}
                {place.id === "all" && !query && facets.score !== "none" && (
                  <li>
                    <button type="button" className="chip chip--add" onClick={() => editSmart({ id: null, name: "", rules: rulesFromFilters(activeFilter, statuses, notStatuses, facets) })}>
                      <SparkIcon />{t.app.smart.fromFilters}
                    </button>
                  </li>
                )}
              </ul>
            )}
            {results.length === 0 && (!draft || query) && (
              <NoResults
                filter={activeFilter}
                statuses={statuses}
                section={render ? null : place.label}
                empty={place.empty}
                query={query}
                understood={search.intent !== null}
                facets={facets}
                onClear={() => setQuery("")}
                games={games}
                onOwned={(title) => { goTo("gog"); setShopQuery(title); setQuery(""); }}
                onShops={() => { goTo("wishlist"); setShopQuery(query.trim()); setQuery(""); }}
                onClearStatus={() => changeStatuses([])}
                onClearFacets={() => changeFacets(NO_FACETS)}
                onClearFilters={exclusions.length ? clearFilters : null}
              />
            )}
            {layout === "list" ? (
              <LibraryList
                games={results}
                selectedId={selected?.id ?? null}
                ambient={ambient}
                sort={sort}
                reversed={sortReversed}
                playing={cardPlaying}
                onSort={(s) => (s === sort ? reverseSort(!sortReversed) : changeSort(s))}
                picks={picked.length ? picks : null}
                onSelect={selectCard}
                onPlay={play}
                onMenu={menuFromButton}
              />
            ) : (
              <LibraryGrid
                games={results}
                size={coverSize}
                selectedId={selected?.id ?? null}
                ambient={ambient}
                meta={meta}
                playing={cardPlaying}
                picks={picked.length ? picks : null}
                onSelect={selectCard}
                onPlay={play}
                onFavorite={toggleFavorite}
                onMenu={menuFromButton}
                oneLauncher={activeFilter !== "all" && activeFilter !== "favorites" && activeFilter !== "hidden"}
              />
            )}
          </section>
        )}
        </PageToolsSlot>
      </main>
      {ficheGame && fiche && (
        <GamePage
          key={fiche.key}
          game={ficheGame}
          from={query ? t.app.bar.results : view.label}
          previous={ficheRank > 0 ? results[ficheRank - 1] : null}
          next={ficheRank >= 0 ? results[ficheRank + 1] ?? null : null}
          moving={!fiche.settled}
          leaving={fiche.leaving}
          source={ficheSource}
          onStep={stepFiche}
          onBack={leaveFiche}
          onLeft={() => setFiche(null)}
        >
          {renderStrip(ficheGame)}
        </GamePage>
      )}
      {!ficheGame && scan && !emptyLibrary && !custom && !query && sort === "title" && results.length >= LETTERS_MIN && <LetterRail games={results} onJump={jumpTo} />}

      {showPadHints ? (
        <footer className="keys keys--pad" aria-hidden>
          <span><kbd>{t.app.key.dpad}</kbd> {t.app.keys.navigate}</span>
          <span><kbd className="pad">A</kbd> {choosing || ficheGame || ownPage || picked.length ? t.app.keys.choose : t.app.keys.play}</span>
          {!choosing && !ficheGame && !ownPage && <span><kbd className="pad">X</kbd> {t.app.keys.details}</span>}
          {!choosing && !ownPage && <span><kbd className="pad">Y</kbd> {t.app.keys.favorite}</span>}
          <span><kbd>LB</kbd><kbd>RB</kbd> {t.app.keys.section}</span>
          {!ownPage && <span><kbd>LT</kbd><kbd>RT</kbd> {ficheGame ? t.app.keys.game : t.app.keys.filter}</span>}
          {!ficheGame && !ownPage && <span><kbd>{t.app.key.view}</kbd> {t.app.keys.sort}</span>}
          <span><kbd>{t.app.key.menu}</kbd> {t.app.keys.actions}</span>
          {!ownPage && <span><kbd className="pad">B</kbd> {ficheGame ? t.app.keys.back : t.app.keys.close}</span>}
        </footer>
      ) : (
        <footer className="keys" aria-hidden>
          <span><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> {t.app.keys.navigate}</span>
          {(ficheGame || !picked.length) && <span><kbd>{t.app.key.enter}</kbd> {ownPage ? t.app.keys.choose : t.app.keys.play}</span>}
          {ownPage ? null : ficheGame
            ? <span><kbd>Ctrl</kbd><kbd>←</kbd><kbd>→</kbd> {t.app.keys.game}</span>
            : <span><kbd>{t.app.key.space}</kbd> {picked.length ? t.app.keys.choose : t.app.keys.details}</span>}
          {!ownPage && <span><kbd>Ctrl</kbd><kbd>D</kbd> {t.app.keys.favorite}</span>}
          <span><kbd>{t.app.key.shift}</kbd><kbd>F10</kbd> {t.app.keys.actions}</span>
          <span><kbd>Ctrl</kbd><kbd>1</kbd>…<kbd>{Math.min(9, sections.length)}</kbd> {t.app.keys.section}</span>
          <span><kbd>Ctrl</kbd><kbd>N</kbd> {t.app.keys.add}</span>
          <span><kbd>F5</kbd> {t.app.keys.rescan}</span>
          {!ownPage && <span><kbd>{t.app.key.escape}</kbd> {ficheGame ? t.app.keys.back : t.app.keys.close}</span>}
        </footer>
      )}

      {!custom && !ficheGame && !draft && <CollectionDrag scroll={scrollRef} groupOf={dragGroup} onDrop={dropInCollection} />}
      {picked.length > 0 && !ficheGame && (
        <PickBar
          games={picked}
          total={results.length}
          collections={collections?.mine ?? NO_COLLECTIONS}
          naming={namingPicks}
          onAction={(a) => runPicks(picked, a)}
          onAll={() => setPicks((p) => pickAll(results, p))}
          onName={(name) => nameGroup(name, picked)}
          onNamed={() => setNamingPicks(false)}
        />
      )}

      {menu && menuGame && menuPicks && (
        <ContextMenu
          key={`picks-${menu.at.x}-${menu.at.y}`}
          entries={picksMenu(menuPicks, collections?.mine ?? NO_COLLECTIONS)}
          at={menu.at}
          label={t.app.picks.menuLabel(menuPicks.length)}
          keyboard={menu.keyboard}
          onAction={(a) => runPicks(menuPicks, a)}
          onClose={closeMenu}
        />
      )}
      {menu && menuGame && !menuPicks && (
        <ContextMenu
          key={`${menu.gameId}-${menu.at.x}-${menu.at.y}`}
          entries={menuEntries}
          at={menu.at}
          label={t.app.menuLabel(menuGame.title)}
          keyboard={menu.keyboard}
          onAction={(a) => runMenu(menuGame, a)}
          onClose={closeMenu}
        />
      )}

      {picking && (
        <ContextMenu
          entries={pickEntries}
          at={picking.at}
          label={picking.select.getAttribute("aria-label") ?? ""}
          keyboard
          onAction={pick}
          onClose={() => {
            picking.select.focus();
            setPicking(null);
          }}
        />
      )}

      {addingGames && <AddGames onFiles={pickGames} onFolder={pickFolder} onFound={addFound} onClose={() => setAddingGames(false)} />}

      {dropping && (
        <div className="dropzone" role="status">
          <p>{t.app.drop.title}</p>
          <small>{t.app.drop.detail}</small>
        </div>
      )}

      {reviewing && <ReviewDialog key={reviewing.id} game={reviewing} onSave={changeReview} onClose={() => setReviewId(null)} />}
      {imagesGame && imagesFor && (
        <GameImages
          key={imagesGame.id}
          game={imagesGame}
          kind={imagesFor.kind}
          onKind={(kind) => setImagesFor({ id: imagesGame.id, kind })}
          onChanged={artChanged}
          onSeveral={pickSeveral}
          onClose={() => setImagesFor(null)}
        />
      )}
      {batch && <ImageBatch key={batch.images[0]?.url ?? ""} batch={batch} games={games} onDone={(n) => showToast({ title: t.fiche.images.placed(n) })} onClose={() => setBatch(null)} />}
      {dragTarget && <DragMark target={dragTarget} title={games.find((g) => g.id === dragTarget.gameId)?.title ?? null} />}

      {reporting && <ReportDialog onClose={() => setReporting(false)} />}

      {showWelcome && (
        <WelcomeScreen
          scan={scan!}
          info={welcomeInfo!}
          profile={profile}
          start={welcomeStart}
          scanning={scanning}
          scanError={scanError}
          onProfile={setProfile}
          onSearch={searchGames}
          onAdd={() => closeWelcome(() => { goTo("all"); openAddGames(); })}
          onDone={() => closeWelcome(() => goTo("for-you"))}
          onShowHidden={() =>
            closeWelcome(() => {
              goTo("all");
              setQuery("");
              changeFilter("hidden");
            })
          }
        />
      )}

      {editingProfile && <ProfileDialog profile={profile} onSaved={setProfile} onClose={() => setEditingProfile(false)} />}
      {tourId && (
        <TourCard
          key={tourId}
          id={tourId}
          onSeen={tourSeen}
          onStop={() => {
            changeTour((s) => ({ ...s, on: false }));
            showToast({ title: t.welcome.tour.stopped, detail: t.welcome.tour.stoppedDetail }, 5000);
          }}
        />
      )}

      {asked && asking && (
        <ResumeAsk
          key={asked.id}
          game={asked}
          secs={asking.secs}
          onSave={(text) => changeResume(asked, null, text).then((saved) => void (saved && setAsking(null)))}
          onQuiet={() => {
            setAsking(null);
            void quiet(asked, true);
          }}
          onClose={() => setAsking(null)}
        />
      )}

      {showCouch && (
        <CouchMode
          games={cards}
          collections={collections?.mine ?? NO_COLLECTIONS}
          playing={cardPlaying}
          scanning={scanning}
          actions={{
            onStatus: changeStatus,
            onVersion: chooseVersion,
            onBuild: pickBuild,
            onToggleCollection: toggleCollection,
            onCreateCollection: newCollection,
            onWriteNote: changeResume,
            onQuiet: (game, value) => void quiet(game, value),
            onRefresh: () => void refresh(true),
            onCloseApp: () => void closeWindow().catch((e) => showToast({ title: String(e), error: true }, 5000)),
          }}
          asking={couchAsking}
          onAsked={() => setAsking(null)}
          pad={showPadHints}
          onPlay={play}
          onFavorite={toggleFavorite}
          onExit={leaveCouch}
          onFullscreen={couchFullscreen}
          control={couchControl}
        />
      )}

      {showNews && (
        <WhatsNew
          info={newsInfo}
          pad={padConnected}
          onClose={() => {
            setNewsInfo(null);
            whatsNewDone().catch((e) => showToast({ title: t.app.toast.whatsNewNotSaved, detail: String(e), error: true }, 5000));
          }}
        />
      )}

      {launching && launched && (
        <LaunchScreen
          key={launching.key}
          game={launched}
          alreadyPlaying={launching.alreadyPlaying}
          error={launching.error}
          closeRef={launchClose}
          onClosed={() => setLaunching((l) => (l?.key === launching.key ? null : l))}
        />
      )}

      {/* Erreur annoncée tout de suite (assertive), le reste à la fin de la phrase en cours. */}
      <div
        className={`toast ${toast ? "is-on" : ""} ${toast?.error ? "toast--error" : ""}`}
        role={toast?.error ? "alert" : "status"}
        aria-live={toast?.error ? "assertive" : "polite"}
        onMouseEnter={holdToast}
        onMouseLeave={releaseToast}
        onFocus={holdToast}
        onBlur={releaseToast}
      >
        {toast && (
          <>
            {toast.spin && <span className="toast__spin" aria-hidden />}
            <div>
              <b>{toast.title}</b>
              {toast.detail && <code>{toast.detail}</code>}
            </div>
            {toast.action && (
              <button
                type="button"
                className="toast__action"
                title={toast.action.undo ? t.app.toast.undoTitle : undefined}
                onClick={() => {
                  // Fermé avant l'action : un toast ouvert par l'action reste affiché.
                  const run = toast.action!.run;
                  setToast(null);
                  run();
                }}
              >
                {toast.action.label}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const anyOf = (labels: readonly string[]) => labels.join(t.common.smart.or);

interface NoResultsProps {
  filter: Filter;
  statuses: readonly StatusChoice[];
  section: string | null;
  /** Texte de la section vide (sans recherche ni filtre). */
  empty?: string;
  query: string;
  understood: boolean;
  facets: Facets;
  onClear: () => void;
  games: readonly Game[];
  onOwned: (title: string) => void;
  onShops: () => void;
  onClearStatus: () => void;
  onClearFacets: () => void;
  /** Des valeurs sont exclues : tout se retire d'un coup. */
  onClearFilters: (() => void) | null;
}

function NoResults({ filter, statuses, section, empty, query, understood, facets, onClear, games, onOwned, onShops, onClearStatus, onClearFacets, onClearFilters }: NoResultsProps) {
  const status = anyOf(statuses.map((v) => STATUS_FILTER_LABEL[v]));
  if (!query && onClearFilters) {
    return (
      <EmptyState title={t.app.noResults.filtered} action={<button type="button" className="btn-ghost" onClick={onClearFilters}>{t.app.noResults.clearFacets}</button>}>
        {filter !== "all" ? t.app.noResults.inFilter(filterLabel(filter)) : ""}
      </EmptyState>
    );
  }
  if (!query && hasFacets(facets)) {
    const what = [
      facets.moods.length && t.app.noResults.moodWhat(anyOf(facets.moods.map((m) => MOOD_LABEL[m]))),
      facets.tags.length && t.app.noResults.tagWhat(anyOf(facets.tags)),
      facets.genres.length && t.app.noResults.genreWhat(anyOf(facets.genres.map(genreLabel))),
      facets.score && t.app.noResults.scoreWhat(scoreFilterLabel(facets.score)),
    ]
      .filter(Boolean)
      .join(t.app.noResults.and);
    return (
      <EmptyState
        title={t.app.noResults.facets(what)}
        action={<button type="button" className="btn-ghost" onClick={onClearFacets}>{t.app.noResults.clearFacets}</button>}
      >
        {filter !== "all" ? t.app.noResults.inFilter(filterLabel(filter)) : ""}{facets.moods.length || facets.tags.length || facets.genres.length ? t.app.noResults.facetsNote : ""}
      </EmptyState>
    );
  }
  if (query) {
    return (
      <EmptyState
        awake
        title={t.app.noResults.query(query)}
        action={
          <>
            {!understood && <OwnedHint query={query} games={games} onOpen={onOwned} />}
            {!understood && <button type="button" className="btn-ghost" onClick={onShops}>{t.app.noResults.searchShops}</button>}
            <button type="button" className="btn-ghost" onClick={onClear}>{t.app.noResults.clearQuery}</button>
          </>
        }
      >
        {understood ? t.app.understood.none : t.app.noResults.queryNote(section, filter !== "all" ? filterLabel(filter) : null, status || null)}
      </EmptyState>
    );
  }
  if (status) {
    return (
      <EmptyState
        title={t.app.noResults.status(status, section)}
        action={<button type="button" className="btn-ghost" onClick={onClearStatus}>{t.app.noResults.allStatuses}</button>}
      >
        {t.app.noResults.statusNote}
      </EmptyState>
    );
  }
  if (section && filter === "all") {
    return <EmptyState title={t.app.noResults.section(section)}>{empty}</EmptyState>;
  }
  if (filter === "favorites") {
    return <EmptyState title={t.app.noResults.favorites}>{t.app.noResults.favoritesNote}</EmptyState>;
  }
  if (filter === "hidden") {
    return <EmptyState title={t.app.noResults.hidden}>{t.app.noResults.hiddenNote}</EmptyState>;
  }
  return <EmptyState title={t.app.noResults.launcher(filterLabel(filter))}>{t.app.noResults.launcherNote}</EmptyState>;
}
