import { useEffect, useState, type RefObject } from "react";
import { rarityStore } from "../lib/achievements";
import { canChoose, hasBuilds } from "../lib/addGames";
import {
  achievementTodo,
  COUCH_BACKDROPS,
  gameAchievements,
  gameBuilds,
  gameScreenshots,
  onSettingsChanged,
  revealAchievement,
  setAchievementDone,
  setAchievementTodo,
  setAutoSaves,
  setCouchBackdrop,
  setCouchFullscreen,
  setCustomTheme,
  setLaunchScreen,
  setVideoClips,
  setTheme,
  settings,
  STATUS_LABEL,
  STATUSES,
  THEME_LABEL,
  THEMES,
  type Achievement,
  type BuildChoices,
  type Collection,
  type Game,
  type Screenshot,
  type ScreenChoices,
  type ScreenPrefs,
  type SettingsInfo,
  type Status,
} from "../lib/api";
import { achievementsOwner, nameFrom, neighbour, type CouchAction, type CouchRow } from "../lib/couch";
import { chosenTheme } from "../lib/editions";
import { formatBytes, formatDateTime, formatPercent, formatPlaytime, relativeTime } from "../lib/format";
import { isSecret, progressOf, shown, todoCount, type GuideMode } from "../lib/guide";
import { formatNumber, t } from "../lib/i18n";
import { canSetHdr, HDR_CHOICES, hdrChoice, outputList, rateList, withHdr } from "../lib/screen";
import { activeCustomTheme, applyCustomTheme, applyTheme, withThemeFade } from "../lib/theme";
import { listed, versionLabel, versionsOf } from "../lib/versions";
import { AchievementIcon } from "./AchievementRow";
import { useCouchKeyboard } from "./CouchKeyboard";
import { CouchHint, CouchPanel, hint, type CouchPanelControl, type PanelItem, type PanelSection } from "./CouchPanel";
import { CloseIcon, PlusIcon, RefreshIcon, SaveIcon, SearchIcon, SlidersIcon, StackIcon, TvIcon } from "./Icons";
import { LauncherIcon } from "./LauncherIcon";
import { shotMeta } from "./ScreenshotViewer";
import { useGameScreen } from "./useGameScreen";
import { copyTitle, useSaves } from "./useSaves";

export type CouchPanelKind =
  | "menu"
  | "rows"
  | "settings"
  | "theme"
  | "backdrop"
  | "status"
  | "versions"
  | "collections"
  | "newCollection"
  | "achievements"
  | "saves"
  | "shots"
  | "notes"
  | "screen";

export interface CouchActions {
  onStatus: (game: Game, status: Status | null) => void;
  onVersion: (game: Game, id: string) => void;
  onBuild: (game: Game, key: string | null) => Promise<void>;
  onToggleCollection: (game: Game, collection: Collection, value: boolean) => void;
  onCreateCollection: (name: string, game: Game) => void;
  onWriteNote: (game: Game, at: number | null, text: string) => Promise<boolean>;
  onQuiet: (game: Game, value: boolean) => void;
  onRefresh: () => void;
  onCloseApp: () => void;
}

export interface PanelBase {
  pad: boolean;
  first: string | null;
  onFocusItem: (id: string) => void;
  onBack: () => void;
  control: RefObject<CouchPanelControl | null>;
}

export interface GamePanel {
  base: PanelBase;
  game: Game;
}

interface MenuProps {
  base: PanelBase;
  rowTitle: string | null;
  scanning: boolean;
  onOpen: (kind: CouchPanelKind) => void;
  onSearch: () => void;
  onRefresh: () => void;
  onExit: () => void;
  onCloseApp: () => void;
}

export function CouchMenu({ base, rowTitle, scanning, onOpen, onSearch, onRefresh, onExit, onCloseApp }: MenuProps) {
  const text = t.extras.couch;
  const items: PanelItem[] = [
    { id: "search", label: text.search.open, art: <SearchIcon />, onPress: onSearch },
    ...(rowTitle !== null ? [{ id: "rows", label: text.menu.rows, value: rowTitle, art: <StackIcon />, more: true, onPress: () => onOpen("rows") }] : []),
    { id: "rescan", label: text.menu.rescan, value: scanning ? text.menu.rescanning : null, art: <RefreshIcon />, onPress: scanning ? undefined : onRefresh },
    { id: "settings", label: text.menu.settings, art: <SlidersIcon />, more: true, onPress: () => onOpen("settings") },
    { id: "quit", label: text.quit, art: <TvIcon />, onPress: onExit },
    { id: "close", label: text.menu.close, art: <CloseIcon />, onPress: onCloseApp },
  ];
  return <CouchPanel {...base} title={text.menu.title} sections={[{ id: "menu", items }]} />;
}

export function CouchRowsPanel({ base, rows, current, onRow }: { base: PanelBase; rows: CouchRow[]; current: string | null; onRow: (row: CouchRow) => void }) {
  const items = rows.map((r): PanelItem => ({ id: r.id, label: r.title, value: formatNumber(r.games.length), onPress: () => onRow(r) }));
  return <CouchPanel {...base} first={base.first ?? current} title={t.extras.couch.menu.rows} sections={[{ id: "rows", items }]} />;
}

function useSettings() {
  const [info, setInfo] = useState<SettingsInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const fail = (e: unknown) => alive && setError(String(e));
    settings().then((s) => alive && setInfo(s)).catch(fail);
    const off = onSettingsChanged(setInfo);
    return () => {
      alive = false;
      off.then((f) => f()).catch(() => {});
    };
  }, []);
  const change = (patch: Partial<SettingsInfo>, save: () => Promise<SettingsInfo | void>, undo?: () => void) => {
    const before = info;
    setError(null);
    setInfo((i) => i && { ...i, ...patch });
    save()
      .then((s) => s && setInfo(s))
      .catch((e) => {
        setInfo(before);
        undo?.();
        setError(t.extras.couch.settings.failed(String(e)));
      });
  };
  return { info, error, change };
}

const errorMessage = (error: string | null) => (error ? { text: error, error: true } : null);

export function CouchSettings({ base, onOpen }: { base: PanelBase; onOpen: (kind: CouchPanelKind) => void }) {
  const { info, error, change } = useSettings();
  const text = t.extras.couch.settings;
  const look = t.settings.look;
  const onOff = (value: boolean) => (value ? text.on : text.off);
  const items: PanelItem[] = info
    ? [
        { id: "theme", label: look.theme, value: chosenTheme(info)?.name ?? THEME_LABEL[info.theme], more: true, onPress: () => onOpen("theme") },
        { id: "backdrop", label: look.couchBackdrop, value: look.backdrops[info.couchBackdrop], more: true, onPress: () => onOpen("backdrop") },
        {
          id: "fullscreen",
          label: text.fullscreen,
          detail: text.fullscreenNote,
          value: onOff(info.couchFullscreen),
          onPress: () => change({ couchFullscreen: !info.couchFullscreen }, () => setCouchFullscreen(!info.couchFullscreen)),
        },
        {
          id: "launchScreen",
          label: look.launchScreen,
          value: onOff(info.launchScreen),
          onPress: () => change({ launchScreen: !info.launchScreen }, () => setLaunchScreen(!info.launchScreen)),
        },
        {
          id: "videoClips",
          label: look.videoClips,
          value: onOff(info.videoClips),
          onPress: () => change({ videoClips: !info.videoClips }, () => setVideoClips(!info.videoClips)),
        },
        {
          id: "autoSaves",
          label: text.autoSaves,
          detail: text.autoSavesNote,
          value: onOff(info.autoSaves),
          onPress: () => change({ autoSaves: !info.autoSaves }, () => setAutoSaves(!info.autoSaves)),
        },
      ]
    : [];
  return <CouchPanel {...base} title={t.extras.couch.menu.settings} subtitle={text.more} sections={[{ id: "settings", items }]} message={errorMessage(error)} />;
}

export function CouchThemes({ base }: { base: PanelBase }) {
  const { info, error, change } = useSettings();
  const themes = t.settings;
  const undo = () => {
    if (!info) return;
    withThemeFade(() => {
      applyTheme(info.theme);
      applyCustomTheme(activeCustomTheme(info));
    });
  };
  const own = info ? [...info.customThemes, ...(info.editions?.list ?? [])] : [];
  const sections: PanelSection[] = info
    ? [
        {
          id: "base",
          items: THEMES.map((theme) => ({
            id: theme,
            label: THEME_LABEL[theme],
            detail: themes.gallery.notes[theme],
            pressed: info.customTheme === null && info.theme === theme,
            onPress: () => {
              withThemeFade(() => {
                applyCustomTheme(null);
                applyTheme(theme);
              });
              change({ theme, customTheme: null }, () => setTheme(theme), undo);
            },
          })),
        },
        ...(own.length
          ? [
              {
                id: "own",
                title: themes.themes.title,
                items: own.map((theme) => ({
                  id: `own:${theme.id}`,
                  label: theme.name,
                  pressed: info.customTheme === theme.id,
                  onPress: () => {
                    withThemeFade(() => applyCustomTheme(theme));
                    change({ customTheme: theme.id }, () => setCustomTheme(theme.id), undo);
                  },
                })),
              },
            ]
          : []),
      ]
    : [];
  const chosen = info && (info.customTheme ? `own:${info.customTheme}` : info.theme);
  return <CouchPanel {...base} key={info ? "ready" : "wait"} first={base.first ?? chosen} title={themes.look.theme} sections={sections} message={errorMessage(error)} />;
}

export function CouchBackdrops({ base }: { base: PanelBase }) {
  const { info, error, change } = useSettings();
  const look = t.settings.look;
  const items: PanelItem[] = info
    ? COUCH_BACKDROPS.map((kind) => ({
        id: kind,
        label: look.backdrops[kind],
        pressed: info.couchBackdrop === kind,
        onPress: () => change({ couchBackdrop: kind }, () => setCouchBackdrop(kind)),
      }))
    : [];
  return <CouchPanel {...base} key={info ? "ready" : "wait"} first={base.first ?? info?.couchBackdrop} title={look.couchBackdrop} subtitle={look.couchBackdropHelp} sections={[{ id: "backdrop", items }]} message={errorMessage(error)} />;
}

export function CouchStatus({ base, game, onStatus }: GamePanel & { onStatus: (status: Status | null) => void }) {
  const text = t.extras.couch.panels;
  const items = [...STATUSES, null].map((status): PanelItem => ({
    id: status ?? "none",
    label: status ? STATUS_LABEL[status] : text.noStatus,
    pressed: game.status === status,
    onPress: () => onStatus(status),
  }));
  return <CouchPanel {...base} first={game.status ?? "none"} title={text.status} subtitle={game.title} sections={[{ id: "status", items }]} />;
}

export function CouchVersions({ base, game, playing, onVersion, onBuild }: GamePanel & { playing: ReadonlySet<string>; onVersion: (id: string) => void; onBuild: (key: string | null) => Promise<void> }) {
  const [choices, setChoices] = useState<BuildChoices | null>(null);
  const [error, setError] = useState<string | null>(null);
  const text = t.extras.couch;
  const withBuilds = hasBuilds(game);
  useEffect(() => {
    if (!withBuilds) return;
    let alive = true;
    gameBuilds(game.id)
      .then((c) => alive && setChoices(c))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [withBuilds, game.id, game.version]);

  const versions = game.versions
    ? versionsOf(game).map((v): PanelItem => ({
        id: v.id,
        label: versionLabel(v, game.versions),
        detail: [v.playtimeMinutes ? text.played(formatPlaytime(v.playtimeMinutes)) : null, v.lastPlayed ? text.lastPlayed(relativeTime(v.lastPlayed)) : text.neverLaunched].filter(Boolean).join(" · "),
        value: playing.has(v.id) && !playing.has(game.id) ? text.inGame : null,
        art: <LauncherIcon platform={v.platform} />,
        pressed: v.id === game.id,
        onPress: () => onVersion(v.id),
      }))
    : [];
  const choose = (key: string | null) => {
    setError(null);
    onBuild(key).catch((e) => setError(String(e)));
  };
  const builds: PanelItem[] =
    choices && canChoose(choices)
      ? [
          ...(choices.automatic !== null ? [{ id: "build:", label: t.fiche.builds.automatic, detail: t.fiche.builds.automaticHelp, pressed: choices.automatic, onPress: () => choose(null) }] : []),
          ...choices.list.map((c) => ({
            id: `build:${c.key}`,
            label: c.label,
            detail: c.detail !== c.label ? c.detail : null,
            pressed: c.current && choices.automatic !== true,
            onPress: () => choose(c.key),
          })),
        ]
      : [];
  const sections: PanelSection[] = [
    ...(versions.length ? [{ id: "versions", items: versions }] : []),
    ...(withBuilds ? [{ id: "builds", title: t.fiche.builds.title, note: choices ? (builds.length ? null : t.fiche.builds.single) : error ? null : t.fiche.builds.loading, items: builds }] : []),
  ];
  return <CouchPanel {...base} first={versions.length ? game.id : null} title={text.panels.versions} subtitle={game.title} sections={sections} message={errorMessage(error)} />;
}

export function CouchCollections({ base, game, collections, onToggle, onNew }: GamePanel & { collections: readonly Collection[]; onToggle: (collection: Collection, value: boolean) => void; onNew: () => void }) {
  const text = t.extras.couch.panels;
  const mine = collections.filter((c) => !c.rules);
  const items = mine.map((c): PanelItem => {
    const inside = listed(c, game);
    return { id: c.id, label: c.name, value: formatNumber(c.games.length), pressed: inside, onPress: () => onToggle(c, !inside) };
  });
  return (
    <CouchPanel
      {...base}
      title={text.collections}
      subtitle={game.title}
      sections={[
        { id: "mine", note: mine.length ? null : text.noCollection, items },
        { id: "new", items: [{ id: "new", label: text.newCollection, art: <PlusIcon />, more: true, onPress: onNew }] },
      ]}
    />
  );
}

export function CouchNewCollection({ base, game, onCreate }: GamePanel & { onCreate: (name: string) => void }) {
  const [typed, setTyped] = useState("");
  const text = t.extras.couch.panels;
  const name = nameFrom(typed);
  const create = () => name && onCreate(name);
  const keyboard = useCouchKeyboard(setTyped);
  return (
    <CouchPanel
      {...base}
      title={text.newCollection}
      subtitle={game.title}
      field={name}
      placeholder={text.collectionName}
      sections={[
        keyboard.section,
        { id: "create", items: [{ id: "create", label: text.createCollection, art: <PlusIcon />, disabled: !name, onPress: create }] },
      ]}
      hints={keyboard.hints}
      onAct={keyboard.onAct}
      onKey={keyboard.onKey}
    />
  );
}

export function CouchScreen({ base, game, live }: GamePanel & { live: boolean }) {
  const { choices, error, change, restore } = useGameScreen(game.id, live);
  const text = t.fiche.screen;
  const section = (id: string, title: string, none: string | null, items: PanelItem[]): PanelSection[] =>
    items.length || none ? [{ id, title, note: items.length ? null : none, items }] : [];
  const build = (found: ScreenChoices): PanelSection[] => {
    const { prefs } = found;
    const hdr = canSetHdr(found) ? HDR_CHOICES : [];
    const outputs = outputList(found);
    const rates = rateList(found);
    const keep = (id: string, pressed: boolean, next: ScreenPrefs): PanelItem => ({ id, label: text.keep, pressed, onPress: () => change(next) });
    return [
      ...(found.changed ? [{ id: "restore", items: [{ id: "restore", label: text.restore, art: <RefreshIcon />, onPress: restore }] }] : []),
      ...section("hdr", text.hdr, text.noHdr, hdr.map((value) => ({ id: `hdr:${value}`, label: text[value], pressed: hdrChoice(prefs) === value, onPress: () => change(withHdr(prefs, value)) }))),
      ...section("output", text.output, null, outputs.length ? [
        keep("output:", !prefs.output, { ...prefs, output: undefined }),
        ...outputs.map(({ value, missing }) => ({ id: `output:${value.id}`, label: missing ? text.missing(value.name) : value.name, pressed: prefs.output?.id === value.id, onPress: () => change({ ...prefs, output: value }) })),
      ] : []),
      ...section("rate", text.rate, null, rates.length ? [
        keep("rate:", prefs.rate === undefined, { ...prefs, rate: undefined }),
        ...rates.map(({ value, missing }) => ({ id: `rate:${value}`, label: missing ? text.missing(text.hertz(value)) : text.hertz(value), pressed: prefs.rate === value, onPress: () => change({ ...prefs, rate: value }) })),
      ] : []),
    ];
  };
  const waiting = (note: string): PanelSection[] => [{ id: "wait", note, items: [] }];
  const sections = !choices ? (error ? [] : waiting(text.loading)) : choices.refusal ? waiting(choices.refusal) : build(choices);
  return <CouchPanel {...base} title={text.title} subtitle={choices && !choices.refusal ? text.help : game.title} sections={sections} message={errorMessage(error)} />;
}

const MODES = ["all", "remaining", "todo"] as const satisfies readonly GuideMode[];

export function CouchAchievements({ base, game }: GamePanel) {
  const owner = achievementsOwner(game);
  const [list, setList] = useState<Achievement[] | null>(null);
  const [todo, setTodo] = useState<ReadonlySet<string>>(() => new Set());
  const [revealed, setRevealed] = useState<Record<string, Achievement>>({});
  const [mode, setMode] = useState<(typeof MODES)[number]>("all");
  const [message, setMessage] = useState<string | null>(null);
  const text = t.fiche.achievements;
  const own = t.extras.couch.panels;
  const unlocked = owner.achievements?.unlocked ?? 0;
  const manual = owner.achievements?.store === "manual";
  const fail = (e: unknown) => setMessage(String(e));

  useEffect(() => {
    let alive = true;
    gameAchievements(owner.id)
      .then((next) => alive && setList(next))
      .catch(() => alive && setMessage(text.error));
    achievementTodo(owner.id)
      .then((next) => alive && setTodo(new Set(next)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [owner.id, unlocked]);

  const full = (list ?? []).map((a) => (isSecret(a) && revealed[a.apiName] ? revealed[a.apiName] : a));
  const rows = shown(full, mode, todo);
  const p = progressOf(full);
  const counts = { all: p.total, remaining: p.left, todo: todoCount(full, todo) };
  const items = rows.map((a): PanelItem => {
    const secret = isSecret(a);
    const marked = todo.has(a.apiName) && !a.unlocked;
    const toggle = manual
      ? () => void setAchievementDone(owner.id, a.apiName, !a.unlocked).catch(fail)
      : () => void setAchievementTodo(owner.id, a.apiName, !marked).then((next) => setTodo(new Set(next))).catch(fail);
    return {
      id: a.apiName,
      label: secret ? text.hidden : a.name,
      detail: secret ? null : a.description,
      value: marked ? text.todo : a.globalPercent !== null ? formatPercent(a.globalPercent) : null,
      art: <AchievementIcon src={a.unlocked ? a.icon : a.iconGray} />,
      pressed: a.unlocked || undefined,
      dim: !a.unlocked,
      onPress: manual || !a.unlocked ? toggle : undefined,
      action: manual ? (a.unlocked ? own.uncheck : own.check) : marked ? own.unmarkTodo : own.markTodo,
      extra: secret
        ? { label: text.reveal, run: () => void revealAchievement(owner.id, a.apiName).then((found) => setRevealed((r) => ({ ...r, [a.apiName]: found }))).catch(fail) }
        : undefined,
    };
  });
  const note = !list ? (message ? null : text.loading) : full.length === 0 ? text.empty : rows.length ? null : mode === "todo" ? own.noTodo : text.done;
  const rated = full.some((a) => a.globalPercent !== null);
  return (
    <CouchPanel
      {...base}
      title={text.progress(p.unlocked, p.total, p.percent)}
      subtitle={rated ? own.share(rarityStore(full[0].store)) : game.title}
      sections={[{ id: "list", note, items }]}
      tabs={{
        label: text.modeLabel,
        list: MODES.map((m) => ({ id: m, label: `${text.modes[m]} ${formatNumber(counts[m])}` })),
        current: mode,
        onStep: (delta) => setMode((m) => neighbour(MODES, m, delta)),
        onChoose: (id) => setMode(MODES.find((m) => m === id) ?? "all"),
      }}
      message={errorMessage(message)}
    />
  );
}

export function CouchSaves({ base, game, live }: GamePanel & { live: boolean }) {
  const { saves, busy, message, backup, restore } = useSaves(game.id, live);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const text = t.fiche.saves;
  const own = t.extras.couch.panels;
  const copy = saves?.copies.find((c) => c.id === confirming) ?? null;
  const cancel = () => setConfirming(null);
  if (saves && copy) {
    return (
      <CouchPanel
        {...base}
        key="confirm"
        first="keep"
        onFocusItem={undefined}
        title={own.restoreTitle(copyTitle(copy))}
        subtitle={game.title}
        sections={[
          {
            id: "confirm",
            note: saves.shared ? text.confirmShared : text.confirm,
            items: [
              { id: "keep", label: own.keep, onPress: cancel },
              {
                id: "restore",
                label: text.restore,
                onPress: () => {
                  cancel();
                  void restore(copy);
                },
              },
            ],
          },
        ]}
        onBack={cancel}
      />
    );
  }
  const known = !!saves && saves.name !== null;
  const found = saves?.locations.reduce((sum, l) => ({ files: sum.files + l.files, size: sum.size + l.size }), { files: 0, size: 0 });
  const state = !saves
    ? message ? null : text.searching
    : !known
      ? saves.status === "loading" ? text.loading : saves.status === "unavailable" ? text.unavailable : saves.emulator ? text.unknownEmulator(saves.emulator) : text.unknown
      : found && found.files > 0 ? `${text.onThisPc} : ${text.files(found.files)}, ${formatBytes(found.size)}` : text.none;
  const notes = [state, known && saves?.registry ? text.registry : null, known && saves?.shared ? text.shared : null].filter(Boolean).join(" ");
  return (
    <CouchPanel
      {...base}
      key="list"
      first={asked ?? base.first}
      title={own.saves}
      subtitle={game.title}
      sections={[
        { id: "now", note: notes, items: known ? [{ id: "backup", label: text.backupNow, art: <SaveIcon />, disabled: saves!.locations.length === 0, onPress: busy ? undefined : () => void backup() }] : [] },
        ...(saves?.copies.length
          ? [
              {
                id: "copies",
                title: text.copies,
                note: live ? text.closeGame : null,
                items: saves.copies.map((c) => ({
                  id: c.id,
                  label: copyTitle(c),
                  detail: `${c.name ? `${formatDateTime(c.created)}, ` : ""}${text.reason[c.reason]}, ${text.files(c.files)}, ${formatBytes(c.size)}`,
                  action: text.restore,
                  onPress: busy || live || !known ? undefined : () => {
                    setAsked(c.id);
                    setConfirming(c.id);
                  },
                })),
              },
            ]
          : []),
      ]}
      message={message}
    />
  );
}

export function CouchShots({ base, game }: GamePanel) {
  const [shots, setShots] = useState<Screenshot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const text = t.extras.couch;
  const own = text.panels;
  useEffect(() => {
    let alive = true;
    gameScreenshots(game.id)
      .then((list) => alive && setShots(list.filter((s) => !s.video)))
      .catch(() => alive && setError(own.shotsError));
    return () => {
      alive = false;
    };
  }, [game.id]);
  const [at, setAt] = useState<string | null>(base.first);
  const step = (delta: number) => {
    if (open === null || !shots) return;
    const next = Math.min(shots.length - 1, Math.max(0, open + delta));
    setOpen(next);
    setAt(shots[next].key);
  };
  const large = open !== null ? shots?.[open] ?? null : null;
  const viewing = (a: CouchAction): boolean => {
    if (!large) return false;
    if (a === "left" || a === "prevRow" || a === "prevFilter") step(-1);
    else if (a === "right" || a === "nextRow" || a === "nextFilter") step(1);
    else if (a === "back" || a === "confirm" || a === "fiche") setOpen(null);
    return true;
  };
  return (
    <>
      <CouchPanel
        {...base}
        key={large ? "large" : "grid"}
        first={at}
        title={own.shots}
        subtitle={game.title}
        sections={[
          {
            id: "shots",
            layout: "shots",
            note: shots?.length === 0 ? own.noShots : null,
            items: (shots ?? []).map((s, i) => ({ id: s.key, label: shotMeta(s), action: own.see, art: <img src={s.thumbUrl} alt="" loading="lazy" draggable={false} />, onPress: () => {
              setAt(s.key);
              setOpen(i);
            } })),
          },
        ]}
        onAct={viewing}
        message={errorMessage(error)}
      />
      {large && (
        <figure className="couch__photo" onClick={() => setOpen(null)}>
          <img src={large.url} alt={shotMeta(large)} draggable={false} />
          <figcaption>
            <span>{shotMeta(large)}</span>
            <span className="couch__keys couch__keys--side" aria-hidden>
              <CouchHint pad={base.pad} hint={hint(["LB", "RB"], ["←", "→"], `${formatNumber(open! + 1)} / ${formatNumber(shots!.length)}`)} />
              <CouchHint pad={base.pad} hint={hint(["B"], [t.extras.keys.esc], text.hints.back)} />
            </span>
          </figcaption>
        </figure>
      )}
    </>
  );
}
