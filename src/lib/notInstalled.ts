// Section « Pas installés » : boutiques montrées, filtre retenu, textes des groupes Steam et Epic,
// du compte Epic et de la clé Web API Steam. Calculs purs (testés par Vitest), le reste dans `NotInstalledView.tsx`.
import { PLATFORM_LABEL, type EpicLibrary, type GogAccount, type GogAccountState, type GogLibrary, type LocalOwnedLibrary, type LocalStore, type SteamOwnedLibrary } from "./api";
import { cleanTitle, relativeTime } from "./format";
import { t } from "./i18n";
import { titleOrder } from "./library";
import { prepareQuery, titleRank } from "./search";
import { titleKey } from "./versions";

/** Boutiques de la section, dans l'ordre d'affichage. */
export const LOCAL_STORES = ["ubisoft", "amazon", "itch"] as const satisfies readonly LocalStore[];
export const STORES = ["steam", "gog", "epic", ...LOCAL_STORES] as const;
export type Store = (typeof STORES)[number];
export type StoreFilter = Store | "all";

const FILTER_KEY = "ludex.notInstalledStore";

/** Filtre retenu ; valeur inconnue = toutes les boutiques. */
export function readStoreFilter(): StoreFilter {
  try {
    const v = localStorage.getItem(FILTER_KEY);
    return v && (STORES as readonly string[]).includes(v) ? (v as Store) : "all";
  } catch {
    return "all";
  }
}

export function saveStoreFilter(filter: StoreFilter): void {
  try {
    if (filter === "all") localStorage.removeItem(FILTER_KEY);
    else localStorage.setItem(FILTER_KEY, filter);
  } catch {
    // localStorage indisponible : filtre gardé le temps de la page.
  }
}

/** Nom affiché d'une boutique. */
export function storeName(store: Store): string {
  return PLATFORM_LABEL[store];
}

export interface OwnedLibraries {
  steam?: SteamOwnedLibrary;
  gog?: GogLibrary;
  epic?: EpicLibrary;
  ubisoft?: LocalOwnedLibrary;
  amazon?: LocalOwnedLibrary;
  itch?: LocalOwnedLibrary;
}

export interface OwnedCopy {
  store: Store;
  id: string;
  imageUrl: string | null;
  launcher: boolean;
}

export interface OwnedGame {
  key: string;
  title: string;
  copies: OwnedCopy[];
}

const isLocal = (store: Store): store is LocalStore => (LOCAL_STORES as readonly string[]).includes(store);

export function storeReady(libs: OwnedLibraries, store: Store): boolean {
  if (store === "steam") return libs.steam?.steam === true;
  if (isLocal(store)) return libs[store]?.state === "ready";
  return libs[store]?.account.state === "connected";
}

export function mergeOwned(libs: OwnedLibraries): OwnedGame[] {
  const games: OwnedGame[] = [];
  const known = new Map<string, OwnedGame[]>();
  for (const store of STORES) {
    const lib = libs[store];
    if (!lib || !storeReady(libs, store)) continue;
    const launcher = "launcher" in lib ? lib.launcher : true;
    for (const g of lib.games) {
      const copy: OwnedCopy = { store, id: String(g.id), imageUrl: g.imageUrl, launcher };
      const same = titleKey(g.title) || g.title;
      const group = known.get(same) ?? [];
      const free = group.find((x) => x.copies.every((c) => c.store !== store));
      if (free) {
        free.copies.push(copy);
        continue;
      }
      const game: OwnedGame = { key: `${store}:${copy.id}`, title: g.title, copies: [copy] };
      games.push(game);
      known.set(same, [...group, game]);
    }
  }
  const order = titleOrder();
  return games.sort((a, b) => order.compare(cleanTitle(a.title), cleanTitle(b.title)));
}

export function searchOwned(games: readonly OwnedGame[], query: string): OwnedGame[] {
  if (!query.trim()) return [...games];
  const q = prepareQuery(query);
  return games
    .flatMap((game) => {
      const rank = titleRank(game.title, q);
      return rank === null ? [] : [{ game, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.game);
}

const HINT_LETTERS = 3;
const HINT_RANK = 4;

export function ownedMatch(games: readonly OwnedGame[], query: string): OwnedGame | null {
  if (query.trim().length < HINT_LETTERS) return null;
  const first = searchOwned(games, query)[0];
  return first && (titleRank(first.title, query) ?? Infinity) <= HINT_RANK ? first : null;
}

export const inStore = (game: OwnedGame, filter: StoreFilter): boolean => filter === "all" || game.copies.some((c) => c.store === filter);

export function storeCounts(games: readonly OwnedGame[]): Record<Store, number> {
  const counts = Object.fromEntries(STORES.map((s) => [s, 0])) as Record<Store, number>;
  for (const game of games) for (const copy of game.copies) counts[copy.store]++;
  return counts;
}

export function activeStore(filter: StoreFilter, games: readonly OwnedGame[], loading: (store: Store) => boolean): StoreFilter {
  return filter === "all" || loading(filter) || games.some((g) => inStore(g, filter)) ? filter : "all";
}

export function filterStores(filter: StoreFilter, counts: Record<Store, number>): Store[] {
  return STORES.filter((s) => s === filter || counts[s] > 0);
}

export function oldestCheck(libs: OwnedLibraries): number | null {
  const dates = (["steam", "gog", "epic"] as const).flatMap((s) => {
    const checked = storeReady(libs, s) ? libs[s]?.checked : null;
    return checked ? [checked] : [];
  });
  return dates.length ? Math.min(...dates) : null;
}

export function installLabel(store: Store, title: string): string {
  if (store === "gog") return t.library.gog.installLabel(title);
  if (store === "steam") return t.library.steam.installLabel(title);
  if (store === "epic") return t.library.epic.installLabel(title);
  return t.library.localStore.installLabel(storeName(store), title);
}

export function installChoice(store: Store): string {
  return t.library.localStore.install(storeName(store));
}

export function openedText(store: Exclude<Store, "gog">, title: string): string {
  if (store === "steam") return t.library.steam.opened(title);
  if (store === "epic") return t.library.epic.opened(title);
  return t.library.localStore.opened(storeName(store), title);
}

export function installHint(store: Store): string {
  return isLocal(store) ? t.library.localStore.hint[store] : t.library[store].installHint;
}

export function noLauncherText(store: Store): string {
  return store === "epic" ? t.library.epic.noLauncher : t.library.localStore.noLauncher(storeName(store));
}

export function localNote(lib: LocalOwnedLibrary): string | null {
  const l = t.library.localStore;
  const name = storeName(lib.store);
  if (lib.state === "ready") return null;
  return lib.state === "absent" ? l.absent(name) : lib.state === "empty" ? l.empty(name) : l.unreadable(name);
}

export function localSummary(lib: LocalOwnedLibrary): string {
  const l = t.library.localStore;
  const base = lib.games.length === 0 ? l.allInstalled(lib.owned) : l.summary(lib.games.length, lib.owned);
  return lib.updated ? `${base} ${l.updated(storeName(lib.store), relativeTime(lib.updated))}` : base;
}

export function elsewhereNote(lib: LocalOwnedLibrary): string | null {
  return lib.state === "ready" && lib.elsewhere > 0 ? t.library.localStore.elsewhere(lib.elsewhere) : null;
}

/** Ligne d'un groupe dont le compte n'est pas connecté, `null` s'il l'est. */
export function accountNote(state: GogAccountState, store: Store): string | null {
  const n = t.library.notInstalled;
  if (state === "connected") return null;
  return state === "expired" ? n.expiredNote(storeName(store)) : n.offNote(storeName(store));
}

/** « 3 jeux à installer sur 40 éléments de ta bibliothèque Epic. Liste relue il y a 2 h. » */
export function epicSummary(lib: EpicLibrary): string {
  const e = t.library.epic;
  const base = lib.games.length === 0 ? e.allInstalled(lib.owned) : e.summary(lib.games.length, lib.owned);
  return lib.checked ? `${base} ${t.library.gog.checked(relativeTime(lib.checked))}` : base;
}

/** État du compte Epic dans les Paramètres. */
export function epicAccountText(a: GogAccount): string {
  const c = t.settings.accounts;
  switch (a.state) {
    case "off":
      return a.loginOpen ? c.epicLoginOpen : c.off;
    case "connected":
      return a.username ? c.connectedAs(a.username) : c.connected;
    case "expired":
      return c.epicExpired;
  }
}

/** État du compte Epic dans le Diagnostic. */
export function epicDiagState(state: GogAccountState): { text: string; tone: "ok" | "off" | "warn" } {
  const c = t.settings.accounts;
  if (state === "connected") return { text: c.diagConnected, tone: "ok" };
  if (state === "expired") return { text: c.epicExpired, tone: "warn" };
  return { text: c.diagOff, tone: "off" };
}

/** « 3 jeux à installer sur 40 possédés. Liste relue il y a 2 h. », ou la même chose pour la liste locale. */
export function steamSummary(lib: SteamOwnedLibrary): string {
  const st = t.library.steam;
  if (lib.source === "local") return lib.games.length === 0 ? st.localAllInstalled(lib.owned) : st.localSummary(lib.games.length, lib.owned);
  const base = lib.games.length === 0 ? st.allInstalled(lib.owned) : st.summary(lib.games.length, lib.owned);
  return lib.checked ? `${base} ${t.library.gog.checked(relativeTime(lib.checked))}` : base;
}

/** Note sous le titre du groupe Steam : liste locale, clé refusée, ou rien. */
export function steamNote(lib: SteamOwnedLibrary): "local" | "refused" | null {
  if (lib.key.state === "expired") return "refused";
  return lib.source === "local" ? "local" : null;
}

/** État de la clé Web API Steam dans les Paramètres. */
export function steamKeyText(state: GogAccountState): string {
  const c = t.settings.accounts;
  return state === "connected" ? c.steamOn : state === "expired" ? c.steamRefused : c.steamOff;
}

/** État de la clé Web API Steam dans le Diagnostic. */
export function steamKeyDiagState(state: GogAccountState): { text: string; tone: "ok" | "off" | "warn" } {
  const c = t.settings.accounts;
  if (state === "connected") return { text: c.steamDiagOn, tone: "ok" };
  if (state === "expired") return { text: c.steamRefused, tone: "warn" };
  return { text: c.steamDiagOff, tone: "off" };
}
