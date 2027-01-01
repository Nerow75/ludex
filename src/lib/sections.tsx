import type { ReactNode } from "react";
import type { CollectionsInfo, Game, Mood, Status } from "./api";
import { t } from "./i18n";
import { titleOrder, type Filter } from "./library";
import { inCollection } from "./smart";
import { versionsOf } from "./versions";
import { DiscoverView } from "../components/DiscoverView";
import { FriendsView } from "../components/FriendsView";
import { HistoryList } from "../components/HistoryList";
import { HomeView } from "../components/HomeView";
import { ProgressBoard } from "../components/ProgressBoard";
import { BoardIcon, ChartIcon, ClockIcon, CompassIcon, DownloadIcon, DriveIcon, FriendsIcon, GiftIcon, GridIcon, GridSmallIcon, HeartIcon, HomeIcon, ImageIcon, JournalIcon, SaveIcon, SparkIcon, StackIcon, StarIcon, StorageIcon, TagIcon, TrophyIcon } from "../components/Icons";
import { JournalView } from "../components/JournalView";
import { OffersView } from "../components/OffersView";
import { SavesPage } from "../components/SavesPage";
import { ScreenshotsPage } from "../components/ScreenshotsPage";
import { RecapView } from "../components/RecapView";
import { ShowcaseView } from "../components/ShowcaseView";
import { StatsView } from "../components/StatsView";
import { TagsView } from "../components/TagsView";
import { StorageView } from "../components/StorageView";
import { WishlistView } from "../components/WishlistView";
import { NotInstalledView } from "../components/NotInstalledView";

/** Ce que l'écran d'une section reçoit de l'application. À compléter quand une section en a besoin. */
export interface SectionContext {
  games: Game[];
  cards: Game[];
  /** Premier affichage du démarrage : EA, Battle.net et « Autres » encore en lecture. */
  partial: boolean;
  remembered: boolean;
  /** Jeux dont une session est en cours. */
  playing: ReadonlySet<string>;
  /** Ouvre la fiche d'un jeu dans « Tous les jeux ». */
  openGame: (game: Game) => void;
  openMenu: (game: Game, from: HTMLElement) => void;
  play: (game: Game) => void;
  /** Montre les jeux d'un tag Steam, ou d'une ambiance, dans « Tous les jeux ». */
  showTag: (tag: string) => void;
  showMood: (mood: Mood) => void;
  /** « Tous les jeux » restreint à un genre (page Explorer). */
  showGenre: (genre: string) => void;
  /** Change le statut de progression (`null` : aucun), avec « Annuler » dans le toast. */
  setStatus: (game: Game, status: Status | null) => void;
  /** Choisit le jeu à platiner, montré sur l'Accueil (`null` : aucun), avec « Annuler » dans le toast. */
  hunt: (game: Game | null) => void;
  /** Journal restreint à un jeu (« Voir son journal » de la fiche), `null` : tout le journal. */
  journalGame: Game | null;
  /** Revient au journal complet. */
  showWholeJournal: () => void;
  /** Toast de 5 s avec « Annuler » (le même que pour un favori ou un statut). */
  showUndo: (title: string, undo: () => void) => void;
  notify: (notice: { title: string; detail?: string; error?: boolean }) => void;
  /** Ouvre les Paramètres (compte GOG à connecter). */
  openSettings: () => void;
  shopQuery: string | null;
}

export interface SectionScreen {
  id: string;
  label: string;
  icon: () => ReactNode;
  render?: (ctx: SectionContext) => ReactNode;
  scope?: (game: Game) => boolean;
  filters?: (filter: Filter) => boolean;
  empty?: string;
  withoutGames?: boolean;
}

/**
 * Section de la barre latérale. Deux sortes :
 * - avec `render` : un écran à elle (Historique…). Ses éléments navigables au clavier et à la
 *   manette portent l'attribut `data-nav` (flèches haut/bas, gauche vers la barre) ; dans un
 *   conteneur `data-nav-2d` (« Pour toi »), les flèches suivent l'écran : rangées à gauche et à droite ;
 * - sans `render` : la bibliothèque (grille, filtres, tri, fiche), restreinte par `scope`.
 * Taper une recherche affiche toujours les résultats, quelle que soit la section.
 */
export interface Section {
  id: string;
  label: string;
  icon: () => ReactNode;
  render?: (ctx: SectionContext) => ReactNode;
  /** Jeux de la section (tous par défaut). */
  scope?: (game: Game) => boolean;
  /** Filtres proposés au-dessus de la grille (tous par défaut). */
  filters?: (filter: Filter) => boolean;
  /** Titre sous lequel la barre range la section (« Mes collections »…), aucun pour les fixes. */
  group?: string;
  /** Section d'une collection : `mine` se renomme et se supprime, `steam` est en lecture seule. */
  collection?: { id: string; kind: "mine" | "steam"; drop?: boolean };
  /** Texte de la grille vide (sans recherche ni filtre). */
  empty?: string;
  withoutGames?: boolean;
  /** Écrans réunis sous l'entrée, en logos dans la barre latérale (en onglets en haut de la page pour le pied). L'écran affiché décide alors seul
      de `render`, `scope`, `filters`, `empty` et `withoutGames`. */
  screens?: readonly SectionScreen[];
  /** Entrée du pied de la barre, en icône. */
  foot?: boolean;
}

export const sectionOf = (sections: readonly Section[], id: string): Section | undefined =>
  sections.find((s) => s.id === id || s.screens?.some((screen) => screen.id === id));

export const screenOf = (section: Section, id: string): SectionScreen | undefined =>
  section.screens?.find((screen) => screen.id === id) ?? section.screens?.[0];

export function entryId(sections: readonly Section[], id: string, lastScreen: (section: string) => string | null): string {
  const section = sections.find((s) => s.id === id);
  return section?.screens ? screenOf(section, lastScreen(id) ?? "")!.id : id;
}

export function hasOwnPage(sections: readonly Section[], id: string): boolean {
  const section = sectionOf(sections, id);
  return !!section && !!(screenOf(section, id) ?? section).render;
}

export const worksWithoutGames = (section: SectionScreen): boolean => section.withoutGames === true;

/** Filtres par launcher seulement : « Favoris » et « Masqués » n'ont pas de sens dans ces sections. */
const launchersOnly = (f: Filter) => f !== "favorites" && f !== "hidden";

/**
 * Catégories repliables de la barre, sous les entrées fixes : les collections. Ces noms
 * français sont des identifiants (`Section.group`, catégories ouvertes gardées dans
 * `ludex.sideGroups`) : la barre latérale les traduit à l'affichage, ne pas les traduire ici.
 */
export const MINE_GROUP = "Mes collections";
export const STEAM_GROUP = "Collections Steam";
/** Catégories ouvertes au premier lancement : les collections perso, où l'on crée. */
export const OPEN_GROUPS_DEFAULT: readonly string[] = [MINE_GROUP];

/** Libellés des sections fixes, relus à chaque accès (langue actuelle). */
const text = () => t.common.sections;

/**
 * Sections fixes, dans l'ordre de la barre (et des raccourcis Ctrl+1, Ctrl+2…). Les écrans d'une
 * même famille sont des onglets (`screens`) : un nouvel écran se range dans l'une d'elles.
 * Libellés et textes en accesseurs : relus dans la langue actuelle, ids inchangés.
 */
export const SECTIONS: readonly Section[] = [
  // Accueil : bannière « Ce soir », Reprendre, idées par ambiance, pile des jeux pas commencés.
  {
    id: "for-you",
    get label() { return text().home; },
    icon: HomeIcon,
    render: (ctx) => <HomeView {...ctx} games={ctx.cards} />,
  },
  {
    id: "library",
    get label() { return text().library; },
    icon: GridIcon,
    screens: [
      { id: "all", icon: GridSmallIcon, get label() { return text().all; }, filters: (f) => f !== "favorites" },
      {
        id: "favorites",
        icon: () => <StarIcon />,
        get label() { return text().favorites; },
        scope: (g) => g.favorite,
        filters: launchersOnly,
        get empty() { return text().favoritesEmpty; },
      },
      { id: "tags", icon: TagIcon, get label() { return text().tags; }, render: (ctx) => <TagsView {...ctx} games={ctx.cards} /> },
      { id: "gog", icon: DownloadIcon, get label() { return text().gog; }, withoutGames: true, render: (ctx) => <NotInstalledView {...ctx} /> },
    ],
  },
  {
    id: "finds",
    get label() { return text().finds; },
    icon: CompassIcon,
    screens: [
      { id: "discover", icon: SparkIcon, get label() { return text().discover; }, render: (ctx) => <DiscoverView {...ctx} /> },
      { id: "wishlist", icon: HeartIcon, get label() { return text().wishlist; }, withoutGames: true, render: (ctx) => <WishlistView {...ctx} /> },
      { id: "offers", icon: GiftIcon, get label() { return text().offers; }, withoutGames: true, render: (ctx) => <OffersView {...ctx} /> },
    ],
  },
  {
    id: "activity",
    get label() { return text().activity; },
    icon: ChartIcon,
    screens: [
      { id: "progress", icon: BoardIcon, get label() { return text().progress; }, render: (ctx) => <ProgressBoard {...ctx} games={ctx.cards} /> },
      { id: "history", icon: ClockIcon, get label() { return text().history; }, render: (ctx) => <HistoryList {...ctx} games={ctx.cards} /> },
      { id: "journal", icon: JournalIcon, get label() { return text().journal; }, render: (ctx) => <JournalView {...ctx} /> },
      { id: "stats", icon: ChartIcon, get label() { return text().stats; }, render: (ctx) => <StatsView {...ctx} /> },
      { id: "recap", icon: SparkIcon, get label() { return text().recap; }, render: (ctx) => <RecapView {...ctx} /> },
    ],
  },
  {
    id: "trophies",
    get label() { return text().trophies; },
    icon: TrophyIcon,
    screens: [
      // Succès Steam : total, jeux à 100 %, les plus rares, derniers déblocages.
      { id: "showcase", icon: TrophyIcon, get label() { return text().showcase; }, render: (ctx) => <ShowcaseView {...ctx} /> },
      // Captures Steam et Xbox Game Bar, jeu par jeu.
      {
        id: "screenshots",
        icon: ImageIcon,
        get label() { return text().screenshots; },
        render: (ctx) => (
          <ScreenshotsPage
            onOpenGame={(id) => {
              const game = ctx.games.find((g) => g.id === id);
              if (game) ctx.openGame(game);
            }}
          />
        ),
      },
    ],
  },
  {
    id: "friends",
    get label() { return text().friends; },
    icon: FriendsIcon,
    render: (ctx) => <FriendsView {...ctx} games={ctx.cards} />,
  },
  {
    id: "care",
    get label() { return text().care; },
    icon: StorageIcon,
    foot: true,
    screens: [
      { id: "storage", icon: DriveIcon, get label() { return text().storage; }, render: (ctx) => <StorageView {...ctx} /> },
      // Copies de sécurité des sauvegardes (base Ludusavi).
      { id: "saves", icon: SaveIcon, get label() { return text().saves; }, render: (ctx) => <SavesPage games={ctx.games} /> },
    ],
  },
];

/** Sections dans l'ordre de la barre : les fixes, les collections, puis le pied. */
export const arrangeSections = (collections: readonly Section[]): Section[] => [
  ...SECTIONS.filter((s) => !s.foot),
  ...collections,
  ...SECTIONS.filter((s) => s.foot),
];

/** Catégories de la barre : les collections de l'utilisateur, toujours là pour en créer, puis les autres. */
export function sideGroups(sections: readonly Section[]): string[] {
  return [...new Set([MINE_GROUP, ...sections.flatMap((s) => s.group ?? [])])];
}

export const GROUP_FACES = 4;

export interface CollectionFace {
  count: number;
  covers: Game[];
}

/** Aperçu des collections dans la barre : combien de jeux, et les jaquettes des premiers. */
export function collectionFaces(sections: readonly Section[], cards: readonly Game[]): Map<string, CollectionFace> {
  const shown = cards.filter((g) => !g.hidden);
  return new Map(
    sections
      .filter((s) => s.collection)
      .map((s) => {
        const games = shown.filter((g) => s.scope?.(g) ?? true);
        return [s.id, { count: games.length, covers: games.slice(0, GROUP_FACES) }] as const;
      }),
  );
}

/**
 * Une catégorie est dépliée si l'utilisateur l'a ouverte, ou si elle contient la section affichée
 * (on voit toujours où l'on est).
 */
export function groupOpen(group: string, opened: ReadonlySet<string>, sections: readonly Section[], active: string): boolean {
  return opened.has(group) || sections.some((s) => s.id === active && s.group === group);
}

const byName = (a: { name: string }, b: { name: string }) => titleOrder().compare(a.name, b.name);

/**
 * Sections des collections, après les sections fixes (leurs raccourcis Ctrl+1… ne bougent donc
 * pas) : celles de l'utilisateur dans l'ordre de création (automatiques comprises : leurs jeux sont
 * ceux qui remplissent les critères au moment de l'affichage), puis celles de Steam par nom, seulement
 * si au moins un de leurs jeux est dans la bibliothèque.
 */
export function collectionSections(info: CollectionsInfo | null, games: Game[]): Section[] {
  if (!info) return [];
  const mine = info.mine.map((c): Section => {
    return {
      id: `col:${c.id}`,
      label: c.name,
      icon: c.rules ? SparkIcon : StackIcon,
      scope: (g) => inCollection(c, g),
      filters: launchersOnly,
      group: MINE_GROUP,
      collection: { id: c.id, kind: "mine", drop: !c.rules },
      get empty() { return c.rules ? text().smartEmpty : text().mineEmpty; },
    };
  });
  const present = new Set(games.filter((g) => !g.hidden).map((g) => g.id));
  const steam = [...info.steam]
    .filter((c) => c.games.some((id) => present.has(id)))
    .sort(byName)
    .map((c): Section => {
      const ids = new Set(c.games);
      return {
        id: `steam-col:${c.id}`,
        label: c.name,
        icon: TagIcon,
        scope: (g) => versionsOf(g).some((v) => ids.has(v.id)),
        filters: launchersOnly,
        group: STEAM_GROUP,
        collection: { id: c.id, kind: "steam" },
        get empty() { return text().steamEmpty; },
      };
    });
  return [...mine, ...steam];
}
