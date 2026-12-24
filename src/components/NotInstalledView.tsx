import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { epicInstall, gogInstall, gogInstallDismiss, localInstall, steamInstall } from "../lib/api";
import type { MenuEntry, Point } from "../lib/contextMenu";
import { relativeTime } from "../lib/format";
import { jobActive, librarySummary } from "../lib/gog";
import { t } from "../lib/i18n";
import { LETTERS_MIN } from "../lib/libraryBar";
import {
  accountNote,
  activeStore,
  elsewhereNote,
  epicSummary,
  filterStores,
  inStore,
  installChoice,
  installHint,
  LOCAL_STORES,
  localNote,
  localSummary,
  mergeOwned,
  noLauncherText,
  oldestCheck,
  openedText,
  readStoreFilter,
  saveStoreFilter,
  searchOwned,
  steamNote,
  steamSummary,
  storeCounts,
  storeName,
  storeReady,
  STORES,
  type OwnedCopy,
  type OwnedGame,
  type OwnedLibraries,
  type Store,
  type StoreFilter,
} from "../lib/notInstalled";
import type { SectionContext } from "../lib/sections";
import { ContextMenu } from "./ContextMenu";
import { FilterRow } from "./FilterRow";
import { GogJob } from "./GogJob";
import { SearchIcon } from "./Icons";
import { LauncherIcon } from "./LauncherIcon";
import { LetterRail } from "./LetterRail";
import { OwnedGrid, type OwnedGridHandle } from "./OwnedGrid";
import { EmptyState } from "./States";
import { useOwnedLibraries } from "./useOwnedLibraries";

interface Choice {
  game: OwnedGame;
  at: Point;
  keyboard: boolean;
  origin: HTMLElement;
}

interface NoteProps {
  store: Store;
  warn?: boolean;
  action?: { label: string; run: () => void };
  children: ReactNode;
}

function Note({ store, warn = false, action, children }: NoteProps) {
  return (
    <p className={`wishes__note ni__note${warn ? " ni__warn" : ""}`}>
      <LauncherIcon platform={store} size={14} />
      <span>{children}</span>
      {action && <button type="button" className="btn-ghost set__small" data-nav onClick={action.run}>{action.label}</button>}
    </p>
  );
}

function SteamKeyNote({ libs, openSettings }: { libs: OwnedLibraries; openSettings: () => void }) {
  const st = t.library.steam;
  const note = libs.steam?.steam ? steamNote(libs.steam) : null;
  if (!note) return null;
  const refused = note === "refused";
  return (
    <Note store="steam" warn={refused} action={{ label: refused ? st.fixKey : st.addKey, run: openSettings }}>
      {refused ? st.keyRefused : st.localNote}
    </Note>
  );
}

function summaryOf(libs: OwnedLibraries, store: Store): string | null {
  if (!storeReady(libs, store)) return null;
  switch (store) {
    case "steam":
      return libs.steam ? steamSummary(libs.steam) : null;
    case "gog":
      return libs.gog ? librarySummary(libs.gog) : null;
    case "epic":
      return libs.epic ? epicSummary(libs.epic) : null;
    default: {
      const lib = libs[store];
      return lib ? [localSummary(lib), t.library.localStore.source[store], elsewhereNote(lib)].filter(Boolean).join(" ") : null;
    }
  }
}

export function NotInstalledView(ctx: SectionContext) {
  const { libs, errors, busy, job, setJob, load } = useOwnedLibraries(ctx.games);
  const [saved, setSaved] = useState<StoreFilter>(readStoreFilter);
  const [query, setQuery] = useState(ctx.shopQuery ?? "");
  const [choice, setChoice] = useState<Choice | null>(null);
  const [frame, setFrame] = useState<Element | null>(null);
  const root = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const grid = useRef<OwnedGridHandle>(null);
  const n = t.library.notInstalled;
  const g = t.library.gog;

  useEffect(() => setFrame(root.current?.closest(".app") ?? null), []);

  const games = useMemo(() => mergeOwned(libs), [libs]);
  const filter = activeStore(saved, games, (s) => busy[s] && !libs[s]);
  const found = useMemo(() => searchOwned(games, query), [games, query]);
  const shown = useMemo(() => found.filter((x) => inStore(x, filter)), [found, filter]);
  const counts = storeCounts(found);
  const visible: readonly Store[] = filter === "all" ? STORES : [filter];
  const reading = visible.some((s) => busy[s]);
  const checked = filter === "all" ? oldestCheck(libs) : null;
  const searching = query.trim() !== "";
  const off = (["gog", "epic"] as const).filter((s) => libs[s]?.account.state === "off");
  const expired = (["gog", "epic"] as const).filter((s) => libs[s]?.account.state === "expired");
  const missingLauncher = filter !== "all" && storeReady(libs, filter) && games.some((x) => x.copies.some((c) => c.store === filter && !c.launcher));

  const pick = (next: StoreFilter) => {
    setSaved(next);
    saveStoreFilter(next);
  };

  const install = async (game: OwnedGame, copy: OwnedCopy) => {
    if (!copy.launcher) return ctx.notify({ title: noLauncherText(copy.store), error: true });
    if (copy.store === "gog" && jobActive(job)) return ctx.notify({ title: g.busy, detail: job?.title });
    try {
      if (copy.store === "gog") {
        await gogInstall(Number(copy.id));
        return;
      }
      if (copy.store === "steam") await steamInstall(Number(copy.id));
      else if (copy.store === "epic") await epicInstall(copy.id);
      else await localInstall(copy.store, copy.id);
      ctx.notify({ title: openedText(copy.store, game.title), detail: copy.store === "amazon" ? installHint("amazon") : undefined });
    } catch (e) {
      ctx.notify({ title: game.title, detail: String(e), error: true });
    }
  };

  const onTile = (game: OwnedGame, tile: HTMLElement, keyboard: boolean) => {
    const mine = job && job.phase !== "cancelled" && job.phase !== "done" && game.copies.some((c) => c.store === "gog" && c.id === String(job.id));
    if (mine) {
      panel.current?.scrollIntoView({ block: "center" });
      panel.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
      return;
    }
    const copies = filter === "all" ? game.copies : game.copies.filter((c) => c.store === filter);
    if (copies.length === 1) return void install(game, copies[0]);
    const r = (tile.firstElementChild ?? tile).getBoundingClientRect();
    setChoice({ game, at: { x: r.left, y: r.bottom }, keyboard, origin: tile });
  };

  const closeChoice = (restore: boolean) => {
    if (restore && choice?.origin.isConnected) choice.origin.focus({ preventScroll: true });
    setChoice(null);
  };

  const retry = async () => {
    if (!job) return;
    try {
      await gogInstall(job.id);
    } catch (e) {
      ctx.notify({ title: job.title, detail: String(e), error: true });
    }
  };

  const dismiss = () => {
    if (job) gogInstallDismiss(job.id).catch(() => {});
    setJob(null);
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === "ArrowDown" || e.key === "Enter") && shown.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      grid.current?.reveal(shown[0]);
    } else if (e.key === "Escape" && query) {
      e.preventDefault();
      e.stopPropagation();
      setQuery("");
    }
  };

  const items = [
    { id: "all" as StoreFilter, label: n.all, count: String(found.length) },
    ...filterStores(filter, counts).map((s) => ({ id: s as StoreFilter, label: storeName(s), count: String(counts[s]), icon: <LauncherIcon platform={s} size={14} /> })),
  ];
  const entries: MenuEntry<OwnedCopy>[] = (choice?.game.copies ?? []).map((copy) => ({ kind: "item", key: copy.store, label: installChoice(copy.store), action: copy }));
  const connect = { label: n.connect, run: ctx.openSettings };
  const settings = <button type="button" className="btn-ghost" data-nav onClick={ctx.openSettings}>{g.openSettings}</button>;

  const ready = STORES.some((s) => storeReady(libs, s));
  let empty: ReactNode = null;
  if (games.length === 0) {
    if (reading) empty = <p className="wishes__note" role="status">{n.loading}</p>;
    else if (ready) empty = <EmptyState title={n.doneTitle}>{n.doneBody}</EmptyState>;
    else empty = <EmptyState title={n.subtitle} action={settings}>{n.nothing}</EmptyState>;
  } else if (shown.length === 0 && searching) {
    empty = (
      <EmptyState awake title={t.app.noResults.query(query.trim())} action={<button type="button" className="btn-ghost" data-nav onClick={() => setQuery("")}>{t.app.noResults.clearQuery}</button>} />
    );
  }

  return (
    <section className="ni" aria-label={n.title} data-nav-2d ref={root}>
      <div className="bar">
        <h2>
          {n.title}
          {games.length > 0 && <span><span className="sr-only">, </span>{games.length}</span>}
        </h2>
        {games.length > 0 && (
          <label className="search ni__search" role="search">
            <SearchIcon />
            <span className="sr-only">{n.search}</span>
            <input data-nav type="search" value={query} maxLength={100} placeholder={n.search} onChange={(e) => setQuery(e.target.value)} onKeyDown={onSearchKey} />
          </label>
        )}
      </div>

      {games.length > 0 && (
        <div className="filters">
          <FilterRow label={n.filter} items={items} active={filter} nav onPick={pick} />
          <span className="ni__fresh" role="status">{reading ? n.loading : checked ? n.fresh(relativeTime(checked)) : ""}</span>
          <button type="button" className="btn-ghost" data-nav aria-disabled={reading} onClick={() => !reading && visible.forEach((s) => void load(s, true))}>{g.refresh}</button>
        </div>
      )}
      <p className="sr-only" role="status">{searching ? t.library.gameCount(shown.length) : ""}</p>

      <div className="ni__notes">
        {STORES.map((s) => errors[s] && <p key={s} className="wishes__msg ni__note" role="alert"><LauncherIcon platform={s} size={14} /><span>{errors[s]}</span></p>)}
        {expired.map((s) => <Note key={s} store={s} warn action={connect}>{accountNote("expired", s)}</Note>)}
        {(filter === "all" || filter === "steam") && <SteamKeyNote libs={libs} openSettings={ctx.openSettings} />}
        {filter !== "all" && summaryOf(libs, filter) && <Note store={filter}>{summaryOf(libs, filter)} {installHint(filter)}</Note>}
        {missingLauncher && <Note store={filter as Store} warn>{noLauncherText(filter as Store)}</Note>}
      </div>

      {job && (
        <div ref={panel}>
          <GogJob job={job} ctx={ctx} onDismiss={dismiss} onRetry={retry} />
        </div>
      )}

      {empty ?? <OwnedGrid games={shown} filter={filter} job={job} label={n.subtitle} onInstall={onTile} handle={grid} />}

      {filter === "all" && !searching && (
        <div className="ni__notes ni__notes--end">
          {ready && off.map((s) => <Note key={s} store={s} action={connect}>{accountNote("off", s)}</Note>)}
          {LOCAL_STORES.map((s) => {
            const lib = libs[s];
            return lib && lib.state !== "absent" && lib.state !== "ready" ? <Note key={s} store={s}>{localNote(lib)}</Note> : null;
          })}
          <p className="wishes__note">{n.notCovered}</p>
        </div>
      )}

      {frame && !searching && shown.length >= LETTERS_MIN && createPortal(<LetterRail games={shown} onJump={(x) => grid.current?.reveal(x)} />, frame)}
      {choice && (
        <ContextMenu entries={entries} at={choice.at} label={g.installLabel(choice.game.title)} keyboard={choice.keyboard} onAction={(copy) => void install(choice.game, copy)} onClose={closeChoice} />
      )}
    </section>
  );
}
