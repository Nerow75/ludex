import { useEffect, useRef, useState, type FocusEvent, type PointerEvent as ReactPointerEvent } from "react";
import { MAX_COLLECTION_NAME, recentPlaytime, type Game, type RecentPlaytime } from "../lib/api";
import { formatPlaytime, relativeTime } from "../lib/format";
import { t } from "../lib/i18n";
import { ACTIVITY_GROUP, groupOpen, MEMORIES_GROUP, MINE_GROUP, OPEN_GROUPS_DEFAULT, sideGroups, STEAM_GROUP, TOOLS_GROUP, type Section } from "../lib/sections";
import { ChevronRightIcon, PlusIcon, ReportIcon, SidebarIcon, SparkIcon, SlidersIcon, TvIcon } from "./Icons";
import { InlineInput } from "./InlineInput";

export const SIDEBAR_NARROW = "(max-width: 900px)";

interface Props {
  sections: readonly Section[];
  active: string;
  onSelect: (id: string) => void;
  collapsed: boolean;
  floating: boolean;
  onToggle: () => void;
  onFloatClose: () => void;
  lastGame: Game | null;
  onOpenGame: (game: Game) => void;
  playing: ReadonlySet<string>;
  historyKey: number;
  onCreateCollection: (name: string) => void;
  /** Ouvre l'éditeur d'une nouvelle collection automatique. */
  onCreateSmart: () => void;
  settingsActive: boolean;
  onSettings: () => void;
  onReport: () => void;
  onCouch: () => void;
}

interface Tip {
  label: string;
  keys: string | null;
  top: number;
  left: number;
}

const recentText = (r: RecentPlaytime | null) => (!r ? "…" : r.secs < 60 ? t.library.sidebar.noSession : formatPlaytime(r.secs / 60));

function groupLabel(group: string): string {
  const names = t.library.sidebar.groups;
  const known: Record<string, string> = {
    [ACTIVITY_GROUP]: names.activity,
    [MEMORIES_GROUP]: names.memories,
    [TOOLS_GROUP]: names.tools,
    [MINE_GROUP]: names.mine,
    [STEAM_GROUP]: names.steam,
  };
  return Object.prototype.hasOwnProperty.call(known, group) ? known[group] : group;
}

const GROUPS_KEY = "ludex.sideGroups";

function readOpenGroups(): Set<string> {
  try {
    const raw = localStorage.getItem(GROUPS_KEY);
    const list: unknown = raw ? JSON.parse(raw) : null;
    if (Array.isArray(list)) return new Set(list.filter((g): g is string => typeof g === "string"));
  } catch {
    return new Set(OPEN_GROUPS_DEFAULT);
  }
  return new Set(OPEN_GROUPS_DEFAULT);
}

function saveOpenGroups(groups: ReadonlySet<string>) {
  try {
    localStorage.setItem(GROUPS_KEY, JSON.stringify([...groups]));
  } catch {
    return;
  }
}

export function useNarrowWindow(): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia?.(SIDEBAR_NARROW).matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.(SIDEBAR_NARROW);
    if (!query) return;
    const update = () => setNarrow(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return narrow;
}

export function Sidebar({ sections, active, onSelect, collapsed, floating, onToggle, onFloatClose, lastGame, onOpenGame, playing, historyKey, onCreateCollection, onCreateSmart, settingsActive, onSettings, onReport, onCouch }: Props) {
  const [recent, setRecent] = useState<RecentPlaytime | null>(null);
  const [creating, setCreating] = useState(false);
  const [opened, setOpened] = useState(readOpenGroups);
  const [tip, setTip] = useState<Tip | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const narrow = useNarrowWindow();
  const float = narrow && floating;
  const rail = narrow ? !floating : collapsed;

  useEffect(() => {
    let alive = true;
    recentPlaytime()
      .then((r) => alive && setRecent(r))
      .catch(() => alive && setRecent(null));
    return () => {
      alive = false;
    };
  }, [playing, historyKey]);

  useEffect(() => {
    if (!rail) setTip(null);
  }, [rail]);

  useEffect(() => {
    if (!float) return;
    const onDown = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) onFloatClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onFloatClose();
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [float, onFloatClose]);

  const toggleGroup = (group: string) => {
    setOpened((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      saveOpenGroups(next);
      return next;
    });
  };

  const showTip = (target: EventTarget | null) => {
    if (!rail || !(target instanceof Element)) return;
    const el = target.closest<HTMLElement>("[data-tip]");
    const nav = navRef.current;
    if (!el || !nav) return setTip(null);
    const box = el.getBoundingClientRect();
    setTip({ label: el.dataset.tip ?? "", keys: el.dataset.keys ?? null, top: box.top + box.height / 2, left: nav.getBoundingClientRect().right });
  };
  const hideTip = () => setTip(null);

  const pick = (go: () => void) => {
    go();
    if (float) onFloatClose();
  };

  const days = recent?.days ?? 14;
  const side = t.library.sidebar;
  const recentTitle = recent ? side.recentTitle(days, recentText(recent), recent.sessions) : undefined;
  const hint = (label: string, keys: string | null) => (rail ? undefined : keys ? `${label} (${keys})` : label);

  const item = (s: Section) => {
    const i = sections.indexOf(s);
    const keys = i < 9 ? `Ctrl+${i + 1}` : null;
    return (
      <li key={s.id}>
        <button
          type="button"
          className="side__item"
          data-section={s.id}
          data-tip={s.label}
          data-keys={keys ?? undefined}
          aria-current={s.id === active ? "page" : undefined}
          aria-label={s.label}
          title={hint(s.label, keys)}
          onClick={() => pick(() => onSelect(s.id))}
        >
          {s.icon()}
          <span>{s.label}</span>
        </button>
      </li>
    );
  };
  const fixed = sections.filter((s) => !s.group);
  const toggleLabel = rail ? side.expand : side.collapse;

  return (
    <>
      <nav
        ref={navRef}
        className={`side${rail ? " is-rail" : ""}${float ? " is-float" : ""}`}
        aria-label={side.nav}
        onPointerOver={(e: ReactPointerEvent) => showTip(e.target)}
        onPointerLeave={hideTip}
        onFocus={(e: FocusEvent) => showTip(e.target)}
        onBlur={(e: FocusEvent) => {
          hideTip();
          if (float && !navRef.current?.contains(e.relatedTarget as Node | null)) onFloatClose();
        }}
        onScroll={hideTip}
      >
        <div className="side__top" data-tauri-drag-region>
          <button
            type="button"
            className="side__toggle"
            onClick={onToggle}
            aria-expanded={!rail}
            aria-label={toggleLabel}
            data-tip={toggleLabel}
            data-keys="Ctrl+B"
            title={rail ? undefined : side.collapseHint}
          >
            <SidebarIcon />
          </button>
        </div>
        <ul className="side__list">{fixed.map(item)}</ul>
        {sideGroups(sections).map((group) => {
          const open = rail || groupOpen(group, opened, sections, active);
          const members = sections.filter((s) => s.group === group);
          return (
            <div key={group} className="side__group" role="group" aria-label={groupLabel(group)}>
              {rail ? (
                <div className="side__rule" aria-hidden="true" />
              ) : (
                <div className="side__head">
                  <button
                    type="button"
                    className="side__item side__item--group"
                    data-group={group}
                    aria-expanded={open}
                    onClick={() => toggleGroup(group)}
                  >
                    <ChevronRightIcon />
                    <span>{groupLabel(group)}</span>
                    {!open && members.length > 0 && <em>{members.length}</em>}
                  </button>
                  {group === MINE_GROUP && (
                    <button
                      type="button"
                      className="side__add"
                      aria-label={side.newSmartCollection}
                      title={side.newSmartCollection}
                      onClick={() => pick(onCreateSmart)}
                    >
                      <SparkIcon />
                    </button>
                  )}
                  {group === MINE_GROUP && (
                    <button
                      type="button"
                      className="side__add"
                      aria-label={side.newCollection}
                      title={side.newCollection}
                      onMouseDown={(e) => creating && e.preventDefault()}
                      onClick={() => {
                        if (!opened.has(group)) toggleGroup(group);
                        setCreating((c) => !c);
                      }}
                    >
                      <PlusIcon />
                    </button>
                  )}
                </div>
              )}
              {open && (
                <ul className="side__list">
                  {members.map(item)}
                  {group === MINE_GROUP && creating && !rail && (
                    <li>
                      <InlineInput
                        className="side__new"
                        maxLength={MAX_COLLECTION_NAME}
                        label={side.newCollectionLabel}
                        placeholder={side.newCollectionPlaceholder}
                        onSubmit={onCreateCollection}
                        onDone={() => setCreating(false)}
                      />
                    </li>
                  )}
                </ul>
              )}
            </div>
          );
        })}
        <div className="side__foot">
          <button
            type="button"
            className="side__couch"
            onClick={() => pick(onCouch)}
            aria-label={side.couch}
            data-tip={side.couch}
            data-keys="F11"
            title={rail ? undefined : side.couchHint}
          >
            <TvIcon />
            <span>{side.couch}</span>
          </button>
          <div className="side__stats" title={recentTitle}>
            <small>{side.lastDays(days)}</small>
            <b>{recentText(recent)}</b>
            {recent && recent.sessions > 0 && (
              <span>
                {side.sessions(recent.sessions)} · {t.library.gameCount(recent.games)}
              </span>
            )}
          </div>
          {lastGame && (
            <button
              type="button"
              className="side__last"
              onClick={() => pick(() => onOpenGame(lastGame))}
              aria-label={side.lastLaunchedLabel(lastGame.title)}
              title={`${lastGame.title}, ${relativeTime(lastGame.lastPlayed)}`}
            >
              <small>{side.lastLaunched}</small>
              <b>{lastGame.title}</b>
            </button>
          )}
          <button type="button" className="side__couch" onClick={() => pick(onReport)} aria-label={side.report} data-tip={side.report}>
            <ReportIcon />
            <span>{side.report}</span>
          </button>
          <button
            type="button"
            className="side__item"
            data-section="settings"
            data-tip={side.settings}
            data-keys="Ctrl+,"
            aria-current={settingsActive ? "page" : undefined}
            aria-label={side.settings}
            title={rail ? undefined : side.settingsHint}
            onClick={() => pick(onSettings)}
          >
            <SlidersIcon />
            <span>{side.settings}</span>
          </button>
        </div>
      </nav>
      {tip && (
        <div className="side-tip" aria-hidden="true" style={{ top: tip.top, left: tip.left }}>
          {tip.label}
          {tip.keys && <kbd>{tip.keys}</kbd>}
        </div>
      )}
    </>
  );
}
