// Mode canapé : la bibliothèque lisible à 3 mètres, pour la TV. Mêmes données, autre mise en page :
// grande image de fond du jeu choisi, rangées de grandes jaquettes, fiche simplifiée en grand.
// Manette d'abord (relayée par App), clavier aussi ; la souris n'est jamais obligatoire.
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { scrollBehavior } from "../lib/accessibility";
import { recap, type Collection, type Game } from "../lib/api";
import { ambientFromImage, titleColor } from "../lib/color";
import { cardAt, couchKey, couchKeyAction, couchRows, initialFocus, letterStep, stepRow, TIME_ROW, todaySecs, withTimeRow, type CouchAction } from "../lib/couch";
import { couchTyped } from "../lib/couchSearch";
import { formatAchievements, formatClock, formatDuration, formatPlaytime, genreLabel, installBadge, relativeTime, releaseYear } from "../lib/format";
import { DEFAULT_FREE_TIME, FREE_TIMES, fitText, nearestTime, timedIdeas, timeLabel, timesWithIdeas, whyText, type FreeTime, type TimedIdea } from "../lib/freeTime";
import { t, useLang } from "../lib/i18n";
import { remember, remembered } from "../lib/library";
import { latestEntry } from "../lib/resume";
import { spatialNext } from "../lib/spatial";
import { readTaste } from "../lib/taste";
import { hasVersion, platformsLabel, versionsOf } from "../lib/versions";
import { Art, Logo } from "./Art";
import { reveal } from "./couchFocus";
import { CouchFx, useCouchBackdrop } from "./CouchBackdrop";
import { CouchFiche } from "./CouchFiche";
import { CouchAsk, CouchNotes } from "./CouchNotes";
import { CouchHints, hint, type CouchPanelControl, type PanelHint } from "./CouchPanel";
import {
  CouchAchievements,
  CouchBackdrops,
  CouchCollections,
  CouchMenu,
  CouchNewCollection,
  CouchRowsPanel,
  CouchSaves,
  CouchScreen,
  CouchSettings,
  CouchShots,
  CouchStatus,
  CouchThemes,
  CouchVersions,
  type CouchActions,
  type CouchPanelKind,
  type PanelBase,
} from "./CouchPanels";
import { CouchSearch, type CouchSearchControl } from "./CouchSearch";
import { CouchShelf } from "./CouchShelf";
import { ClockIcon, CloseIcon, ListIcon, LudexMark, NoteIcon, SearchIcon, StarIcon } from "./Icons";
import { useHabits } from "./useHabits";

interface Props {
  games: Game[];
  collections: readonly Collection[];
  playing: ReadonlySet<string>;
  scanning: boolean;
  actions: CouchActions;
  asking: { game: Game; secs: number } | null;
  onAsked: () => void;
  /** Indices de la manette plutôt que du clavier. */
  pad: boolean;
  onPlay: (game: Game) => void;
  onFavorite: (game: Game) => void;
  onExit: () => void;
  /** F11 : vrai plein écran si le réglage le permet (sinon App quitte le mode). */
  onFullscreen: () => void;
  /** Actions de la manette, relayées par App (une seule boucle de lecture des manettes). */
  control: MutableRefObject<((a: CouchAction) => void) | null>;
}

/** Image de fond changée seulement quand la sélection se pose : défiler vite ne fait pas clignoter. */
const BACKDROP_DELAY = 140;

export default function CouchMode({ games, collections, playing, scanning, actions, asking, onAsked, pad, onPlay, onFavorite, onExit, onFullscreen, control }: Props) {
  // Titres des rangées dans la langue actuelle : recalculées au changement de langue.
  const lang = useLang();
  const plain = useMemo(() => couchRows(games, playing, collections), [games, playing, collections, lang]);
  const habits = useHabits(playing);
  const taste = useMemo(() => readTaste(games), [games]);
  const [wanted, setWanted] = useState<FreeTime>(() => remembered("freeTime", FREE_TIMES, DEFAULT_FREE_TIME));
  const times = useMemo(() => (habits ? timesWithIdeas(games, habits, playing) : []), [games, habits, playing]);
  const time = nearestTime(times, wanted);
  const ideasIn = (value: FreeTime) => timedIdeas(games, habits ?? {}, taste, Number(value), playing);
  const ideas = useMemo(() => (time ? ideasIn(time) : []), [games, habits, taste, playing, time]);
  const rows = useMemo(() => withTimeRow(plain, time, ideas.map((i) => i.game)), [plain, time, ideas]);
  const byId = useMemo(() => new Map(games.flatMap((g) => versionsOf(g).map((v) => [v.id, g] as const))), [games]);
  const [focusKey, setFocusKey] = useState<string | null>(() => initialFocus(plain, games, playing));
  const [ficheId, setFicheId] = useState<string | null>(null);
  /** Recherche ouverte, avec la lettre qui l'a ouverte ; `null` : les rangées. */
  const [search, setSearch] = useState<string | null>(null);
  /** Jeu choisi dans la recherche, montré en fond. */
  const [found, setFound] = useState<Game | null>(null);
  const searchControl = useRef<CouchSearchControl | null>(null);
  const [panels, setPanels] = useState<readonly CouchPanelKind[]>([]);
  const panelControl = useRef<CouchPanelControl | null>(null);
  const panelFocus = useRef(new Map<CouchPanelKind, string>());
  const ficheButton = useRef("play");
  const root = useRef<HTMLDivElement>(null);
  const shelves = useRef<HTMLDivElement>(null);

  // Jaquette choisie : celle retenue si elle existe encore (rescan, jeu masqué), sinon le même jeu
  // dans une autre rangée, sinon la jaquette de départ.
  const current = useMemo(() => {
    const id = focusKey?.slice(focusKey.indexOf("/") + 1);
    const at = (key: string | null) => cardAt(rows, (g, row) => couchKey(row, g.id) === key);
    return at(focusKey) ?? cardAt(plain, (g) => hasVersion(g, id)) ?? at(initialFocus(plain, games, playing));
  }, [plain, rows, focusKey, games, playing]);
  const game = current?.game ?? null;
  const fiche = ficheId ? byId.get(ficheId) ?? null : null;
  const panel = panels[panels.length - 1] ?? null;
  const ask = panel === null && search === null ? asking : null;
  const idle = panel !== null || ask !== null;
  const drafts = useRef(new Map<string, string>());

  const openPanel = (kind: CouchPanelKind, first?: string) => {
    if (first) panelFocus.current.set(kind, first);
    else panelFocus.current.delete(kind);
    setPanels((list) => [...list, kind]);
  };
  const closePanel = () => setPanels((list) => list.slice(0, -1));
  const closePanels = () => setPanels([]);
  const openFiche = (id: string) => {
    ficheButton.current = "play";
    setFicheId(id);
  };

  // Image de fond et couleur du contour : posées un instant après la sélection.
  // Couches numérotées : revenir au jeu d'avant refait le fondu au lieu de déplacer l'ancienne couche.
  const [backdrop, setBackdrop] = useState<{ game: Game; n: number }[]>(() => (game ? [{ game, n: 0 }] : []));
  const [ambient, setAmbient] = useState<string | null>(null);
  const shown = fiche ?? found ?? game;
  useEffect(() => {
    if (!shown) return;
    let alive = true;
    const t = window.setTimeout(() => {
      // Deux couches : la nouvelle image arrive en fondu par-dessus la précédente.
      // Même jeu (image trouvée entre-temps) : la couche est mise à jour sans nouveau fondu.
      setBackdrop((list) => {
        const top = list[list.length - 1];
        if (top?.game.id === shown.id) return [...list.slice(0, -1), { game: shown, n: top.n }];
        return [...list.slice(-1), { game: shown, n: (top?.n ?? 0) + 1 }];
      });
      setAmbient(titleColor(shown.title));
      const image = shown.coverUrl ?? shown.iconUrl;
      if (image) ambientFromImage(image).then((c) => alive && c && setAmbient(c));
    }, BACKDROP_DELAY);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [shown?.id, shown?.heroUrl, shown?.coverUrl]);

  // Focus réel sur la jaquette choisie, rangée remontée en haut de la zone, jaquette gardée visible.
  useEffect(() => {
    if (fiche || idle || search !== null || !current) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(couchKey(current.row, current.game.id))}"]`);
    if (!el) return;
    el.focus({ preventScroll: true });
    const behavior = scrollBehavior();
    const item = el.closest("li");
    const list = item?.parentElement;
    if (item && list) {
      const gutter = parseFloat(getComputedStyle(list).paddingLeft) || 0;
      const left = item.offsetLeft - gutter;
      const right = item.offsetLeft + item.offsetWidth + gutter - list.clientWidth;
      const x = left < list.scrollLeft ? left : right > list.scrollLeft ? right : list.scrollLeft;
      if (x !== list.scrollLeft) list.scrollTo({ left: x, behavior });
    }
    const row = el.closest<HTMLElement>(".couch__row");
    const area = shelves.current;
    if (row && area) {
      const top = row.offsetTop - (parseFloat(getComputedStyle(area).paddingTop) || 0);
      if (Math.abs(area.scrollTop - top) > 1) area.scrollTo({ top, behavior });
    }
  }, [current?.row, current?.game.id, fiche, idle, search, rows]);

  useEffect(() => {
    if (!fiche || idle) return;
    const buttons = ficheButtons();
    focusButton(buttons.find((b) => b.dataset.couchBtn === ficheButton.current) ?? buttons[0]);
  }, [fiche?.id, idle]);
  // Jeu de la fiche disparu (rescan) : retour aux rangées.
  useEffect(() => {
    if (!ficheId || byId.has(ficheId)) return;
    setFicheId(null);
    setPanels([]);
  }, [ficheId, byId]);

  const focusButton = (el: HTMLElement | null | undefined) => {
    if (!el) return;
    el.focus({ preventScroll: true });
    reveal(el);
  };
  const ficheButtons = () => [...(root.current?.querySelectorAll<HTMLElement>(".couch__fiche [data-couch-btn]") ?? [])];
  const cards = () => [...(root.current?.querySelectorAll<HTMLElement>(".couch__card") ?? [])];
  const focusEl = (el: HTMLElement | null | undefined) => el?.dataset.key && setFocusKey(el.dataset.key);

  const chooseTime = (value: FreeTime) => {
    setWanted(value);
    remember("freeTime", value);
    setFocusKey(couchKey(TIME_ROW, ideasIn(value)[0].game.id));
  };

  const act = (a: CouchAction) => {
    if (a === "exit") return onExit();
    if (a === "fullscreen") return onFullscreen();
    if (a === "menu") return ask ? onAsked() : panel ? closePanels() : openPanel("menu");
    if (idle) return panelControl.current?.act(a);
    if (fiche) {
      const buttons = ficheButtons();
      const from = buttons.find((b) => b === document.activeElement) ?? buttons[0];
      switch (a) {
        case "back":
        case "fiche":
          return setFicheId(null);
        case "confirm":
          return void (from ? from.click() : onPlay(fiche));
        case "favorite":
          return onFavorite(fiche);
        case "up":
        case "down":
        case "left":
        case "right": {
          const next = from && spatialNext(buttons, from, a);
          if (next?.dataset.couchBtn) ficheButton.current = next.dataset.couchBtn;
          return focusButton(next);
        }
        default:
          return;
      }
    }
    if (search !== null) return searchControl.current?.act(a);
    if (a === "search") return setSearch("");
    if (a === "back") return openPanel("menu", "quit");
    if (!current) return;
    const from = root.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(couchKey(current.row, current.game.id))}"]`);
    const rowIndex = rows.findIndex((r) => r.id === current.row);
    switch (a) {
      case "up":
      case "down":
      case "left":
      case "right":
        return void (from && focusEl(spatialNext(cards(), from, a)));
      case "prevRow":
      case "nextRow": {
        const next = stepRow(rows.length, rowIndex, a === "nextRow" ? 1 : -1);
        if (next !== null) setFocusKey(couchKey(rows[next].id, rows[next].games[0].id));
        return;
      }
      case "first":
      case "last": {
        const list = rows[rowIndex].games;
        return setFocusKey(couchKey(current.row, (a === "first" ? list[0] : list[list.length - 1]).id));
      }
      case "confirm":
        return onPlay(current.game);
      case "fiche":
        return openFiche(current.game.id);
      case "favorite":
        return onFavorite(current.game);
      case "prevFilter":
      case "nextFilter": {
        const { games: list, sorted } = rows[rowIndex];
        const delta = a === "nextFilter" ? 1 : -1;
        if (current.row === TIME_ROW && time) {
          const next = stepRow(times.length, times.indexOf(time), delta);
          return next === null ? undefined : chooseTime(times[next]);
        }
        const at = sorted ? letterStep(list, list.indexOf(current.game), delta) : delta > 0 ? list.length - 1 : 0;
        return setFocusKey(couchKey(current.row, list[at].id));
      }
    }
  };
  const actRef = useRef(act);
  actRef.current = act;
  /** Touche écrite : dans la recherche, ou une lettre qui l'ouvre depuis les rangées. */
  const typed = (e: KeyboardEvent): boolean => {
    if (idle) return panelControl.current?.key(e) ?? false;
    if (fiche) return false;
    if (search !== null) return searchControl.current?.key(e) ?? false;
    const letter = couchTyped(e);
    if (letter) setSearch(letter);
    return letter !== null;
  };
  const typedRef = useRef(typed);
  typedRef.current = typed;

  // Manette (par App) et clavier : toutes les touches s'arrêtent ici (phase de capture), aucun
  // raccourci de la bibliothèque derrière, taper ouvre la recherche du mode.
  useEffect(() => {
    control.current = (a) => actRef.current(a);
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      // Écran de lancement par-dessus : la touche qui le ferme ne fait rien d'autre.
      if (document.documentElement.classList.contains("has-launch")) return;
      if (typedRef.current(e)) return e.preventDefault();
      const a = couchKeyAction(e);
      if (a) {
        e.preventDefault();
        actRef.current(a);
      } else if (e.key === "Tab" || e.key === "F5" || e.ctrlKey || e.metaKey) {
        e.preventDefault(); // le focus reste dans le mode, ni rechargement ni raccourci du navigateur
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      control.current = null;
      window.removeEventListener("keydown", onKey, true);
    };
  }, [control]);

  const fx = useCouchBackdrop();
  const hints = t.extras.couch.hints;
  const own = t.extras.couch.panels;
  const keys = t.extras.keys;
  const row = rows.find((r) => r.id === current?.row) ?? null;
  const footer: PanelHint[] = fiche
    ? [
        hint(["A"], [keys.enter], hints.confirm),
        hint(["Y"], ["Ctrl", "D"], hints.favorite),
        hint(["menu"], ["F10"], t.extras.couch.menu.title),
        hint(["B"], [keys.esc], hints.back),
      ]
    : [
        hint(["A"], [keys.enter], hints.play),
        hint(["X"], [keys.space], hints.fiche),
        hint(["Y"], ["Ctrl", "D"], hints.favorite),
        hint(["LB", "RB"], [keys.pageUp, keys.pageDown], hints.row),
        ...(row?.id === TIME_ROW && times.length > 1 ? [hint(["LT", "RT"], ["Ctrl", "←", "→"], own.duration)] : []),
        ...(row?.sorted ? [hint(["LT", "RT"], ["Ctrl", "←", "→"], own.letter)] : []),
        hint(["view"], ["A", "…", "Z"], hints.search),
        hint(["menu"], [keys.esc], t.extras.couch.menu.title),
      ];
  const base: PanelBase = {
    pad,
    first: panel ? panelFocus.current.get(panel) ?? null : null,
    onFocusItem: (id) => panel && panelFocus.current.set(panel, id),
    onBack: closePanel,
    control: panelControl,
  };
  const goToRow = (id: string, first: string) => {
    closePanels();
    setFicheId(null);
    setSearch(null);
    setFocusKey(couchKey(id, first));
  };
  const panelView = () => {
    if (ask)
      return (
        <CouchAsk
          key={ask.game.id}
          base={{ ...base, onBack: onAsked }}
          game={ask.game}
          secs={ask.secs}
          drafts={drafts.current}
          onWrite={actions.onWriteNote}
          onDone={onAsked}
          onQuiet={() => {
            onAsked();
            actions.onQuiet(ask.game, true);
          }}
        />
      );
    switch (panel) {
      case null:
        return null;
      case "menu":
        return (
          <CouchMenu
            base={base}
            rowTitle={row?.title ?? null}
            scanning={scanning}
            onOpen={openPanel}
            onSearch={() => {
              closePanels();
              setFicheId(null);
              setSearch((s) => s ?? "");
            }}
            onRefresh={actions.onRefresh}
            onExit={onExit}
            onCloseApp={actions.onCloseApp}
          />
        );
      case "rows":
        return <CouchRowsPanel base={base} rows={rows} current={current?.row ?? null} onRow={(r) => goToRow(r.id, r.games[0].id)} />;
      case "settings":
        return <CouchSettings base={base} onOpen={openPanel} />;
      case "theme":
        return <CouchThemes base={base} />;
      case "backdrop":
        return <CouchBackdrops base={base} />;
    }
    if (!fiche) return null;
    switch (panel) {
      case "status":
        return (
          <CouchStatus
            base={base}
            game={fiche}
            onStatus={(status) => {
              actions.onStatus(fiche, status);
              closePanel();
            }}
          />
        );
      case "versions":
        return (
          <CouchVersions
            base={base}
            game={fiche}
            playing={playing}
            onVersion={(id) => {
              actions.onVersion(fiche, id);
              ficheButton.current = "play";
              closePanel();
            }}
            onBuild={(key) =>
              actions.onBuild(fiche, key).then(() => {
                ficheButton.current = "play";
                setPanels((list) => list.filter((k) => k !== "versions"));
              })
            }
          />
        );
      case "collections":
        return <CouchCollections base={base} game={fiche} collections={collections} onToggle={(c, value) => actions.onToggleCollection(fiche, c, value)} onNew={() => openPanel("newCollection")} />;
      case "newCollection":
        return (
          <CouchNewCollection
            base={base}
            game={fiche}
            onCreate={(name) => {
              actions.onCreateCollection(name, fiche);
              closePanel();
            }}
          />
        );
      case "achievements":
        return <CouchAchievements base={base} game={fiche} />;
      case "saves":
        return <CouchSaves base={base} game={fiche} live={playing.has(fiche.id)} />;
      case "shots":
        return <CouchShots base={base} game={fiche} />;
      case "notes":
        return <CouchNotes base={base} game={fiche} drafts={drafts.current} onWrite={actions.onWriteNote} onQuiet={actions.onQuiet} />;
      case "screen":
        return <CouchScreen base={base} game={fiche} live={playing.has(fiche.id)} />;
    }
  };
  return (
    <div
      ref={root}
      className="couch"
      role="dialog"
      aria-modal="true"
      aria-label={t.extras.couch.dialog}
      style={ambient ? ({ ["--lx-ambient" as string]: ambient } as React.CSSProperties) : undefined}
    >
      <div className={`couch__backdrop${fx.paused || playing.size > 0 ? " is-paused" : ""}`} data-backdrop={fx.kind} aria-hidden>
        {backdrop.map(({ game: g, n }) => <Art key={n} game={g} className="couch__art" clip />)}
        <CouchFx kind={fx.kind} />
      </div>

      <header className="couch__top">
        <span className="couch__brand"><LudexMark size={28} />Ludex</span>
        <TopInfo playing={playing} />
        {search === null && !fiche && (
          <button type="button" className="couch__quit" tabIndex={-1} onClick={() => setSearch("")} aria-label={t.extras.couch.search.open} title={t.extras.couch.search.openTitle}>
            <SearchIcon />
          </button>
        )}
        <button type="button" className="couch__quit" tabIndex={-1} onClick={() => openPanel("menu")} aria-label={t.extras.couch.menu.open} title={t.extras.couch.menu.openTitle}>
          <ListIcon />
        </button>
        <button type="button" className="couch__quit" tabIndex={-1} onClick={onExit} aria-label={t.extras.couch.quit} title={t.extras.couch.quitTitle}>
          <CloseIcon />
        </button>
      </header>

      {search !== null && (
        <CouchSearch
          games={games}
          playing={playing}
          pad={pad}
          initial={search}
          hidden={fiche !== null}
          idle={idle}
          onPlay={onPlay}
          onFiche={(g) => openFiche(g.id)}
          onFavorite={onFavorite}
          onChosen={setFound}
          onClose={() => setSearch(null)}
          control={searchControl}
        />
      )}
      {fiche && (
        <CouchFiche
          game={fiche}
          live={playing.has(fiche.id)}
          habits={habits}
          collections={collections}
          onPlay={onPlay}
          onFavorite={onFavorite}
          onOpen={(kind) => {
            ficheButton.current = kind;
            openPanel(kind);
          }}
        />
      )}
      {!fiche && search === null && (
        <>
          <section className="couch__info" aria-live="polite">{game && <GameInfo game={game} live={playing.has(game.id)} idea={current?.row === TIME_ROW ? ideas.find((i) => i.game.id === game.id) : undefined} />}</section>
          <div className="couch__shelves" ref={shelves}>
            {rows.length === 0 && <p className="couch__empty">{t.extras.couch.empty}</p>}
            {rows.map((row) => (
              <section key={row.id} className="couch__row" aria-label={row.title}>
                {row.id === TIME_ROW ? (
                  <div className="couch__row-head">
                    <h2>{t.library.freeTime.title}<span className="sr-only"> {time && timeLabel(time)}</span></h2>
                    <div className="couch__tabs" role="group" aria-label={t.library.freeTime.choose}>
                      {FREE_TIMES.map((value) => (
                        <button key={value} type="button" tabIndex={-1} aria-pressed={value === time} disabled={!times.includes(value)} onClick={() => chooseTime(value)}>{timeLabel(value)}</button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <h2>{row.title}<em><span className="sr-only">, </span>{row.games.length}</em></h2>
                )}
                <CouchShelf
                  row={row}
                  focused={current?.row === row.id ? current.game.id : null}
                  playing={playing}
                  onChoose={setFocusKey}
                  onFiche={(g) => openFiche(g.id)}
                  onPlay={onPlay}
                />
              </section>
            ))}
          </div>
        </>
      )}

      {(fiche || search === null) && <CouchHints pad={pad} hints={footer} hidden={idle} />}
      {panelView()}
    </div>
  );
}

/** Heure et temps de jeu du jour, discrets en haut à droite. */
function TopInfo({ playing }: { playing: ReadonlySet<string> }) {
  const now = useClock();
  const [today, setToday] = useState(0);
  // Relu à l'ouverture, quand une partie commence ou se termine, et au changement de jour.
  const day = now.toDateString();
  useEffect(() => {
    let alive = true;
    recap("week", 0)
      .then((r) => alive && setToday(todaySecs(r, new Date())))
      .catch(() => {}); // sans historique, l'heure seule
    return () => {
      alive = false;
    };
  }, [playing, day]);
  return (
    <p className="couch__now">
      {today >= 60 && <span title={t.extras.couch.todayTitle}>{t.extras.couch.today} <b>{formatDuration(today)}</b></span>}
      <time>{formatClock(now.getTime() / 1000)}</time>
    </p>
  );
}

/** Heure courante, mise à jour à chaque changement de minute. */
function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setTimeout(() => setNow(new Date()), 60_000 - (now.getTime() % 60_000) + 50);
    return () => window.clearTimeout(t);
  }, [now]);
  return now;
}

/** Jeu choisi, au-dessus des rangées : logo, launcher, genres, temps de jeu, dernière partie. */
function GameInfo({ game, live, idea }: { game: Game; live: boolean; idea?: TimedIdea }) {
  const install = installBadge(game.installState);
  const year = releaseYear(game.details?.releaseDate ?? null);
  const text = t.extras.couch;
  const note = latestEntry(game);
  const meta = [platformsLabel(game), ...(game.details?.genres.slice(0, 2).map(genreLabel) ?? []), year].filter(Boolean).join(" · ");
  const facts = [
    game.playtimeMinutes !== null && game.playtimeMinutes > 0 ? text.played(formatPlaytime(game.playtimeMinutes)) : null,
    game.lastPlayed ? text.lastPlayed(relativeTime(game.lastPlayed)) : text.neverLaunched,
    game.achievements ? text.achievements(formatAchievements(game.achievements.unlocked, game.achievements.total)) : null,
  ].filter(Boolean);
  return (
    <div className="couch__game" key={game.id}>
      <Logo game={game} className="couch__logo" />
      <p className="couch__meta">
        {live && <span className="live">{text.inGame}</span>}
        {install && <span className="live is-pending">{install}</span>}
        {game.favorite && <span className="couch__fav"><StarIcon filled /> {text.favorite}</span>}
        <span>{meta}</span>
      </p>
      <p className="couch__facts">{facts.join(" · ")}</p>
      {idea ? (
        <p className="couch__why"><ClockIcon /><span>{[fitText(idea.fit), whyText(idea, "")].filter(Boolean).join(" · ")}</span></p>
      ) : (
        note && <p className="couch__why"><NoteIcon /><span><span className="sr-only">{t.fiche.resume.title} : </span>{note.text}</span></p>
      )}
    </div>
  );
}
