import { useEffect, useRef, useState, type FocusEvent, type PointerEvent as ReactPointerEvent } from "react";
import { MAX_COLLECTION_NAME, type Profile } from "../lib/api";
import { formatNumber, t } from "../lib/i18n";
import { groupOpen, GROUP_FACES, MINE_GROUP, OPEN_GROUPS_DEFAULT, sideGroups, STEAM_GROUP, type CollectionFace, type Section, type SectionScreen } from "../lib/sections";
import { Cover } from "./Cover";
import { Glide } from "./Glide";
import { ChevronRightIcon, LudexMark, PlusIcon, SidebarIcon, SparkIcon, SlidersIcon, TvIcon } from "./Icons";
import { InlineInput } from "./InlineInput";
import { Avatar } from "./ProfileForm";
import { hasProfile } from "../lib/profile";

export const SIDEBAR_NARROW = "(max-width: 900px)";

interface Props {
  sections: readonly Section[];
  active: string;
  onSelect: (id: string) => void;
  collapsed: boolean;
  floating: boolean;
  onToggle: () => void;
  onFloatClose: () => void;
  onCreateCollection: (name: string) => void;
  /** Ouvre l'éditeur d'une nouvelle collection automatique. */
  onCreateSmart: () => void;
  settingsActive: boolean;
  onSettings: () => void;
  faces: ReadonlyMap<string, CollectionFace>;
  /** Écran affiché de l'entrée en cours, et nombre de jeux des écrans qui en ont un. */
  screen: string | null;
  counts: Readonly<Record<string, number>>;
  onCouch: () => void;
  profile: Profile;
  onProfile: () => void;
}

interface Tip {
  label: string;
  keys: string | null;
  top: number;
  left: number;
}

function groupLabel(group: string): string {
  const names = t.library.sidebar.groups;
  const known: Record<string, string> = {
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

function Faces({ face, icon }: { face: CollectionFace; icon: Section["icon"] }) {
  if (face.covers.length === 0) return <span className="side__faces side__faces--none">{icon()}</span>;
  const covers = face.covers.length < GROUP_FACES ? face.covers.slice(0, 1) : face.covers;
  return (
    <span className={covers.length === 1 ? "side__faces side__faces--one" : "side__faces"} aria-hidden="true">
      {covers.map((g) => <Cover key={g.id} game={g} />)}
    </span>
  );
}

export function Sidebar({ sections, active, onSelect, collapsed, floating, onToggle, onFloatClose, onCreateCollection, onCreateSmart, settingsActive, onSettings, faces, screen, counts, onCouch, profile, onProfile }: Props) {
  const [peek, setPeek] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [opened, setOpened] = useState(readOpenGroups);
  const [tip, setTip] = useState<Tip | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const narrow = useNarrowWindow();
  const float = narrow && floating;
  const rail = narrow ? !floating : collapsed;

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

  const side = t.library.sidebar;
  const hint = (label: string, keys: string | null) => (rail ? undefined : keys ? `${label} (${keys})` : label);

  const mark = <Glide group="side" className="side__pill" />;
  const screenName = (x: SectionScreen) => (counts[x.id] === undefined ? x.label : `${x.label} · ${formatNumber(counts[x.id])}`);
  const item = (s: Section) => {
    const i = sections.indexOf(s);
    const keys = i < 9 && !s.foot ? `Ctrl+${i + 1}` : null;
    const face = faces.get(s.id);
    const name = face ? `${s.label}, ${t.library.gameCount(face.count)}` : s.label;
    const current = s.id === active;
    const screens = current && screen ? s.screens : undefined;
    const shown = screens?.find((x) => x.id === peek) ?? screens?.find((x) => x.id === screen);
    return (
      <li key={s.id}>
        {current && mark}
        <button
          type="button"
          className={face ? "side__item side__col" : "side__item"}
          data-section={s.id}
          data-drop={s.collection?.drop ? s.collection.id : undefined}
          data-tip={s.label}
          data-keys={keys ?? undefined}
          aria-current={current ? "page" : undefined}
          aria-label={name}
          title={hint(s.label, keys)}
          onClick={() => pick(() => onSelect(s.id))}
        >
          {face ? <Faces face={face} icon={s.icon} /> : s.icon()}
          <span className="side__label">{s.label}{face ? <small>{t.library.gameCount(face.count)}</small> : shown && !rail && <small>{screenName(shown)}</small>}</span>
        </button>
        {screens && (
          <div className="side__screens" role="group" aria-label={s.label} onPointerLeave={() => setPeek(null)} onBlur={() => setPeek(null)}>
            {screens.map((x) => (
              <button
                key={x.id}
                type="button"
                className="side__screen"
                data-screen={x.id}
                data-tip={screenName(x)}
                aria-current={x.id === screen ? "page" : undefined}
                aria-label={screenName(x)}
                title={hint(screenName(x), null)}
                onPointerEnter={() => setPeek(x.id)}
                onFocus={() => setPeek(x.id)}
                onClick={() => pick(() => onSelect(x.id))}
              >
                {x.icon()}
              </button>
            ))}
          </div>
        )}
      </li>
    );
  };
  const mine = hasProfile(profile) ? t.welcome.profile.edit : t.welcome.profile.create;
  const me = profile.name || t.library.sidebar.profile;
  const fixed = sections.filter((s) => !s.group && !s.foot);
  const foot = sections.filter((s) => s.foot);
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
        data-glide
      >
        <div className="side__top" data-tauri-drag-region>
          <h1 className="brand" data-tauri-drag-region="deep"><LudexMark /><span className="brand__name">Ludex</span></h1>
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
                    {!open && members.length > 0 && (group === MINE_GROUP || group === STEAM_GROUP) && <em>{members.length}</em>}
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
          <button type="button" className="side__item side__me" data-group="profile" data-tip={profile.name || mine} aria-label={profile.name ? `${mine}, ${profile.name}` : mine} title={rail ? undefined : mine} onClick={() => pick(onProfile)}>
            <Avatar profile={profile} size={28} />
            <span className="side__label">{me}</span>
          </button>
          {foot.map((s) => (
            <button
              key={s.id}
              type="button"
              className="side__item side__extra"
              data-section={s.id}
              data-tip={s.label}
              aria-current={s.id === active ? "page" : undefined}
              aria-label={s.label}
              title={hint(s.label, null)}
              onClick={() => pick(() => onSelect(s.id))}
            >
              {s.icon()}
            </button>
          ))}
          <button type="button" className="side__item side__extra" data-group="couch" onClick={() => pick(onCouch)} aria-label={side.couch} data-tip={side.couch} data-keys="F11" title={rail ? undefined : side.couchHint}>
            <TvIcon />
          </button>
          <button
            type="button"
            className="side__item side__extra"
            data-section="settings"
            data-tip={side.settings}
            data-keys="Ctrl+,"
            aria-current={settingsActive ? "page" : undefined}
            aria-label={side.settings}
            title={rail ? undefined : side.settingsHint}
            onClick={() => pick(onSettings)}
          >
            <SlidersIcon />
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
