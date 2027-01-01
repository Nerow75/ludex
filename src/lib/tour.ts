import type { t } from "./i18n";
import { remember, rememberedText } from "./library";

export type TourPointId = keyof typeof t.welcome.tour.points;
export interface TourPoint {
  id: TourPointId;
  target: string;
}
export interface TourState {
  on: boolean;
  seen: readonly string[];
}

export const FICHE_TOUR = "fiche";

export const TOURS: Readonly<Record<string, readonly TourPoint[]>> = {
  "for-you": [
    { id: "home", target: ".tonight" },
    { id: "search", target: ".top .search" },
    { id: "menu", target: ".side" },
  ],
  all: [
    { id: "grid", target: ".grid .card, .lrow" },
    { id: "filters", target: ".filters" },
    { id: "add", target: ".top__add" },
  ],
  [FICHE_TOUR]: [
    { id: "fiche", target: ".fiche__tabs" },
    { id: "ficheSide", target: ".strip__side" },
  ],
  tags: [{ id: "explore", target: ".explore__grid" }],
  progress: [{ id: "progress", target: ".board" }],
  history: [{ id: "past", target: ".side__screens" }],
  stats: [{ id: "figures", target: ".side__screens" }],
  friends: [{ id: "friends", target: ".empty__acts, .friends__acts" }],
  showcase: [{ id: "showcase", target: ".vitrine__stats" }],
  screenshots: [{ id: "screenshots", target: ".shots-list" }],
  saves: [{ id: "saves", target: ".saves-page__list" }],
  storage: [{ id: "storage", target: ".disks" }],
  wishlist: [{ id: "wishlist", target: ".wishes__field" }],
  gog: [{ id: "gog", target: ".ni__search" }],
  settings: [{ id: "settings", target: ".set__nav" }],
};

const KEY = "tour";
const OFF: TourState = { on: false, seen: [] };

export function parseTour(raw: string | null): TourState {
  if (!raw) return OFF;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return OFF;
    const { on, seen } = value as { on?: unknown; seen?: unknown };
    return { on: on === true, seen: Array.isArray(seen) ? seen.filter((s): s is string => typeof s === "string") : [] };
  } catch {
    return OFF;
  }
}

export const readTour = (): TourState => parseTour(rememberedText(KEY));
export const saveTour = (state: TourState) => remember(KEY, JSON.stringify(state));

export const freshTour = (on: boolean): TourState => ({ on, seen: [] });

export const withSeen = (state: TourState, id: string): TourState => (state.seen.includes(id) ? state : { ...state, seen: [...state.seen, id] });

export function dueTour(state: TourState, section: string, ficheOpen: boolean): string | null {
  if (!state.on) return null;
  const id = ficheOpen ? FICHE_TOUR : section;
  return id in TOURS && !state.seen.includes(id) ? id : null;
}
