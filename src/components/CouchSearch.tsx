// Recherche et filtres du mode canapé : clavier à l'écran et filtres à gauche, jeux trouvés à droite.
// Tout se fait à la croix et avec A ; un vrai clavier écrit directement. Calculs dans `couchSearch.ts`.
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { PLATFORM_LABEL, type Game } from "../lib/api";
import type { CouchAction } from "../lib/couch";
import {
  choiceLabel,
  choiceValue,
  COUCH_BATCH,
  COUCH_FILTER_KINDS,
  COUCH_LETTERS,
  couchChoices,
  couchSearch,
  couchSearchKey,
  cycleLauncher,
  eraseText,
  hasCouchFilters,
  isFiltered,
  NO_COUCH_FILTERS,
  resultLimit,
  typeText,
  withChoice,
  type CouchFilterKind,
  type CouchFilters,
} from "../lib/couchSearch";
import { formatPlaytime } from "../lib/format";
import { formatNumber, t, useLang } from "../lib/i18n";
import { spatialNext } from "../lib/spatial";
import { CouchCard } from "./CouchCard";
import { ChevronRightIcon, SearchIcon } from "./Icons";

/** Ce que `CouchMode` relaie à la recherche : actions de la manette et touches du clavier. */
export interface CouchSearchControl {
  act: (a: CouchAction) => void;
  /** `true` : touche prise par la recherche. */
  key: (e: KeyboardEvent) => boolean;
}

interface Props {
  games: Game[];
  playing: ReadonlySet<string>;
  pad: boolean;
  /** Lettre déjà tapée depuis les rangées. */
  initial: string;
  /** Fiche ouverte par-dessus : la recherche reste en place, cachée. */
  hidden: boolean;
  onPlay: (game: Game) => void;
  onFiche: (game: Game) => void;
  onFavorite: (game: Game) => void;
  /** Jeu choisi, pour l'image de fond ; `null` : aucun. */
  onChosen: (game: Game | null) => void;
  onClose: () => void;
  control: RefObject<CouchSearchControl | null>;
}

/** Premier résultat, quel qu'il soit : choix par défaut quand on tape sur un vrai clavier. */
const FIRST = "g:";
const FIRST_KEY = `k:${COUCH_LETTERS[0]}`;

const scrollBehavior = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/** Garde un élément entier dans sa zone qui défile (`data-scroll`), avec la place du contour. */
function reveal(el: HTMLElement) {
  const area = el.closest<HTMLElement>("[data-scroll]");
  if (!area) return;
  const margin = parseFloat(getComputedStyle(area).paddingTop) || 0;
  const top = el.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop;
  const high = top - margin;
  const low = top + el.offsetHeight + margin - area.clientHeight;
  const y = high < area.scrollTop ? high : low > area.scrollTop ? low : null;
  if (y !== null) area.scrollTo({ top: y, behavior: scrollBehavior() });
}

export function CouchSearch({ games, playing, pad, initial, hidden, onPlay, onFiche, onFavorite, onChosen, onClose, control }: Props) {
  const lang = useLang();
  const text = t.extras.couch.search;
  const [query, setQuery] = useState(initial);
  const [filters, setFilters] = useState<CouchFilters>(NO_COUCH_FILTERS);
  /** Filtre dont la liste de choix remplace le clavier. */
  const [picker, setPicker] = useState<CouchFilterKind | null>(null);
  /** Élément choisi : `k:` touche, `f:` filtre, `c:` choix d'un filtre, `g:` jeu. */
  const [focus, setFocus] = useState(initial ? FIRST : FIRST_KEY);
  const [limit, setLimit] = useState(COUCH_BATCH);
  const lastPanel = useRef(FIRST_KEY);
  const root = useRef<HTMLElement>(null);

  const results = useMemo(() => couchSearch(games, query, filters), [games, query, filters, lang]);
  const choices = useMemo(() => (picker ? couchChoices(games, query, filters, picker) : []), [games, query, filters, picker, lang]);
  // Autres résultats : la grille repart du haut (le jeu choisi, s'il y est encore, est ramené ensuite).
  useEffect(() => {
    setLimit(COUCH_BATCH);
    root.current?.querySelector(".couch__grid")?.scrollTo(0, 0);
  }, [query, filters]);

  // Jeu choisi disparu des résultats (lettre, filtre, rescan) : le premier le remplace.
  const onGames = focus.startsWith(FIRST);
  const index = onGames ? Math.max(0, results.findIndex((g) => g.id === focus.slice(FIRST.length))) : -1;
  const chosen = index >= 0 ? results[index] ?? null : null;
  const current = onGames ? (chosen ? FIRST + chosen.id : null) : focus;
  const shown = results.slice(0, resultLimit(limit, index, results.length));
  if (!onGames && !picker) lastPanel.current = focus;

  useEffect(() => onChosen(chosen), [chosen, onChosen]);

  useEffect(() => {
    if (hidden || !current) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(current)}"]`);
    if (!el) return;
    el.focus({ preventScroll: true });
    reveal(el);
  }, [current, hidden, picker, results]);

  const items = (zone: string) => [...(root.current?.querySelectorAll<HTMLElement>(`${zone} [data-key]`) ?? [])];
  const panelItems = () => items(".couch__panel");
  const gameItems = () => items(".couch__found");

  const closePicker = () => {
    setPicker(null);
    if (picker) setFocus(`f:${picker}`);
  };

  /** Touche, filtre ou choix validé, à la manette comme à la souris. */
  const press = (key: string) => {
    const value = key.slice(2);
    setFocus(key);
    if (key.startsWith("k:")) {
      if (value === "erase") setQuery(eraseText);
      else if (value === "clear") setQuery("");
      else setQuery((q) => typeText(q, value === "space" ? " " : value));
    } else if (key === "f:reset") {
      setFilters(NO_COUCH_FILTERS);
      setFocus("f:launcher"); // le bouton disparaît avec les filtres
    } else if (key.startsWith("f:")) {
      const kind = value as CouchFilterKind;
      setPicker(kind);
      setFocus(`c:${choiceValue(filters, kind)}`);
    } else if (picker) {
      setFilters((f) => withChoice(f, picker, value));
      closePicker();
    }
  };

  const move = (dir: "up" | "down" | "left" | "right") => {
    const from = current && root.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(current)}"]`);
    if (!from) return setFocus(lastPanel.current);
    const near = spatialNext(onGames ? gameItems() : panelItems(), from, dir)?.dataset.key;
    if (near !== undefined) return setFocus(near);
    if (picker) return;
    // Bord d'une zone : l'autre. À gauche, la dernière touche utilisée ; à droite, le jeu en face.
    if (onGames && dir === "left") setFocus(lastPanel.current);
    if (!onGames && dir === "right" && results.length) setFocus(spatialNext(gameItems(), from, "right")?.dataset.key ?? FIRST);
  };

  /** Un écran de résultats plus bas ou plus haut ; au-dessus du premier, retour au clavier. */
  const page = (delta: 1 | -1) => {
    if (picker || !results.length) return;
    if (!onGames) return delta > 0 ? setFocus(FIRST) : undefined;
    const cards = gameItems();
    const top = cards[0].offsetTop;
    const columns = cards.filter((c) => c.offsetTop === top).length;
    const step = (cards[columns]?.offsetTop ?? Infinity) - top;
    const height = cards[0].closest<HTMLElement>("[data-scroll]")?.clientHeight ?? 0;
    const next = index + delta * columns * Math.max(1, Math.floor(height / step));
    if (next < 0) return setFocus(index < columns ? lastPanel.current : FIRST + results[index % columns].id);
    setFocus(FIRST + results[Math.min(results.length - 1, next)].id);
  };

  const act = (a: CouchAction) => {
    switch (a) {
      case "up":
      case "down":
      case "left":
      case "right":
        return move(a);
      case "prevRow":
      case "nextRow":
        return page(a === "nextRow" ? 1 : -1);
      case "first":
      case "last":
        if (!picker && results.length) setFocus(FIRST + results[a === "first" ? 0 : results.length - 1].id);
        return;
      case "confirm":
        return chosen ? onPlay(chosen) : current ? press(current) : undefined;
      // Sur un jeu, X et Y gardent leur sens ; sur le clavier, effacer et espace sans déplacer le choix.
      case "fiche":
        return chosen ? onFiche(chosen) : picker ? undefined : setQuery(eraseText);
      case "favorite":
        return chosen ? onFavorite(chosen) : picker ? undefined : setQuery((q) => typeText(q, " "));
      case "erase":
        setPicker(null);
        setQuery(eraseText);
        return setFocus(FIRST);
      case "search":
        setPicker(null);
        return setFocus(FIRST_KEY);
      case "prevFilter":
      case "nextFilter":
        if (!picker) setFilters((f) => cycleLauncher(games, query, f, a === "nextFilter" ? 1 : -1));
        return;
      case "back":
        return picker ? closePicker() : onClose();
      default:
        return;
    }
  };

  const key = (e: KeyboardEvent): boolean => {
    const input = couchSearchKey(e, !!chosen && focus !== FIRST);
    if (!input || ("action" in input && (input.action === "exit" || input.action === "fullscreen"))) return false;
    if ("action" in input) act(input.action);
    else {
      setPicker(null);
      setQuery((q) => typeText(q, input.text));
      setFocus(FIRST); // Entrée lance alors le premier résultat
    }
    return true;
  };
  const latest = useRef({ act, key });
  latest.current = { act, key };
  useEffect(() => {
    control.current = { act: (a) => latest.current.act(a), key: (e) => latest.current.key(e) };
    return () => {
      control.current = null;
      onChosen(null);
    };
  }, [control, onChosen]);

  const button = (id: string, className: string, label: React.ReactNode, extra?: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button
      key={id}
      type="button"
      className={`couch__key ${className} ${current === id ? "is-focus" : ""}`}
      data-key={id}
      tabIndex={current === id ? 0 : -1}
      onClick={() => press(id)}
      {...extra}
    >
      {label}
    </button>
  );

  const hints = t.extras.couch.hints;
  const names = t.extras.keys;
  return (
    <>
      <section ref={root} className="couch__search" role="search" aria-label={text.label} hidden={hidden}>
        <div className="couch__panel">
          <p className={`couch__field ${query ? "" : "is-empty"}`} aria-live="polite">
            <SearchIcon />
            <span>{query || text.placeholder}</span>
          </p>
          <div className="couch__pane" data-scroll>
            {picker ? (
              <div className="couch__choices" role="group" aria-label={text.kind[picker]}>
                <h2>{text.kind[picker]}</h2>
                {choices.map((c) =>
                  button(`c:${c.value}`, "couch__key--row", <><span>{c.label}</span><em>{formatNumber(c.count)}</em></>, {
                    "aria-pressed": c.value === choiceValue(filters, picker),
                  }),
                )}
              </div>
            ) : (
              <>
                <div className="couch__letters" role="group" aria-label={text.keyboard}>
                  {COUCH_LETTERS.map((l) => button(`k:${l}`, "", l.toUpperCase()))}
                  {button("k:space", "couch__key--wide", text.space)}
                  {button("k:erase", "couch__key--wide", text.erase)}
                  {button("k:clear", "couch__key--wide", text.clear)}
                </div>
                <div className="couch__filters" role="group" aria-label={text.filters}>
                  {COUCH_FILTER_KINDS.map((kind) =>
                    button(
                      `f:${kind}`,
                      `couch__key--row ${isFiltered(filters, kind) ? "is-set" : ""}`,
                      <><span>{text.kind[kind]}</span><b>{choiceLabel(kind, choiceValue(filters, kind))}</b><ChevronRightIcon /></>,
                    ),
                  )}
                  {hasCouchFilters(filters) && button("f:reset", "couch__key--row", text.reset)}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="couch__found">
          <h2 aria-live="polite">
            {query || hasCouchFilters(filters) ? text.results : text.all}
            <em><span className="sr-only">, </span>{formatNumber(results.length)}</em>
          </h2>
          <p className="couch__chosen">
            {chosen && (
              <>
                <b>{chosen.title}</b>
                <span>{[PLATFORM_LABEL[chosen.platform], chosen.playtimeMinutes ? t.extras.couch.played(formatPlaytime(chosen.playtimeMinutes)) : null].filter(Boolean).join(" · ")}</span>
              </>
            )}
          </p>
          {results.length === 0 ? (
            <div className="couch__none">
              <p>{query ? text.noneQuery(query.trim()) : text.none}</p>
              {hasCouchFilters(filters) && <p>{text.noneNote}</p>}
            </div>
          ) : (
            <ul
              className="couch__grid"
              data-scroll
              onScroll={(e) => {
                const el = e.currentTarget;
                if (shown.length < results.length && el.scrollTop + el.clientHeight * 2 > el.scrollHeight) setLimit(shown.length + COUCH_BATCH);
              }}
            >
              {shown.map((g) => (
                <li key={g.id}>
                  <CouchCard
                    game={g}
                    id={FIRST + g.id}
                    on={chosen?.id === g.id}
                    live={playing.has(g.id)}
                    onChoose={() => setFocus(FIRST + g.id)}
                    onFiche={() => onFiche(g)}
                    onPlay={onPlay}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {!hidden && (
        <footer className="couch__keys" aria-hidden>
          {pad ? (
            <>
              <span><kbd className="pad">A</kbd> {chosen ? hints.play : hints.confirm}</span>
              {!picker && <span><kbd className="pad">X</kbd> {chosen ? hints.fiche : text.erase}</span>}
              {!picker && <span><kbd className="pad">Y</kbd> {chosen ? hints.favorite : text.space}</span>}
              {!picker && <span><kbd>LT</kbd><kbd>RT</kbd> {text.hints.launcher}</span>}
              {onGames && <span><kbd>{t.app.key.view}</kbd> {text.hints.keyboard}</span>}
              <span><kbd className="pad">B</kbd> {picker ? hints.back : text.hints.close}</span>
            </>
          ) : (
            <>
              <span><kbd>A</kbd>…<kbd>Z</kbd> {text.hints.type}</span>
              <span><kbd>{names.enter}</kbd> {chosen ? hints.play : hints.confirm}</span>
              {chosen && focus !== FIRST && <span><kbd>{names.space}</kbd> {hints.fiche}</span>}
              {chosen && focus !== FIRST && <span><kbd>Ctrl</kbd><kbd>D</kbd> {hints.favorite}</span>}
              <span><kbd>{names.esc}</kbd> {picker ? hints.back : text.hints.close}</span>
            </>
          )}
        </footer>
      )}
    </>
  );
}
