import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gamesCount } from "../lib/a11y";
import { launchGame, PLATFORM_LABEL, type Game } from "../lib/api";
import { cleanTitle, installBadge, relativeTime } from "../lib/format";
import { t, useLang } from "../lib/i18n";
import { hideQuick, onLibraryChanged, onQuickShow, quickGames, quickSearch } from "../lib/quick";
import { groupVersions } from "../lib/versions";
import { Cover } from "./Cover";
import { LauncherIcon } from "./LauncherIcon";
import { reasonText } from "./SearchIdeas";
import { LudexMark, SparkIcon } from "./Icons";

const errorText = (e: unknown) => (typeof e === "string" ? e : e instanceof Error ? e.message : t.extras.quick.unknownError);

/**
 * Recherche rapide, ouverte par le raccourci global (`quick.rs`) : quelques lettres, ↑ ↓ pour
 * choisir, Entrée lance le jeu, Échap ferme. Le focus reste toujours dans le champ.
 */
export function QuickLauncher() {
  // Racine de la fenêtre de recherche rapide : tout se redessine au changement de langue.
  useLang();
  const [games, setGames] = useState<Game[] | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [launching, setLaunching] = useState<string | null>(null);
  const [error, setError] = useState<{ title: string; detail: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const { games: results, reasons, understood } = useMemo(() => quickSearch(games ?? [], query), [games, query]);
  const current = results[Math.min(selected, results.length - 1)] ?? null;

  const load = useCallback(() => {
    quickGames()
      .then((list) => setGames(groupVersions(list)))
      .catch((e) => setError({ title: t.extras.quick.libraryError, detail: errorText(e) }));
  }, []);

  useEffect(() => {
    load();
    const focus = () => input.current?.focus();
    const shown = onQuickShow(() => {
      setQuery("");
      setSelected(0);
      setError(null);
      setLaunching(null);
      list.current?.scrollTo({ top: 0 });
      load();
      focus();
    });
    const changed = onLibraryChanged(load);
    window.addEventListener("focus", focus);
    // Menu natif de la WebView inutile ici (gardé dans le champ, pour coller).
    const noMenu = (e: MouseEvent) => {
      if (e.target !== input.current) e.preventDefault();
    };
    document.addEventListener("contextmenu", noMenu);
    return () => {
      shown.then((stop) => stop()).catch(() => {});
      changed.then((stop) => stop()).catch(() => {});
      window.removeEventListener("focus", focus);
      document.removeEventListener("contextmenu", noMenu);
    };
  }, [load]);

  // Le jeu choisi reste visible quand on descend dans la liste.
  useEffect(() => {
    if (current) document.getElementById(`quick-${current.id}`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const launch = async (game: Game) => {
    if (launching) return;
    setLaunching(game.id);
    setError(null);
    try {
      // Rust cache la fenêtre et prévient la fenêtre principale.
      await launchGame(game.id);
    } catch (e) {
      setError({ title: t.extras.quick.cantLaunch(cleanTitle(game.title)), detail: errorText(e) });
    } finally {
      setLaunching(null);
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const last = results.length - 1;
    const index = Math.min(selected, last);
    switch (e.key) {
      case "ArrowDown":
        setSelected(Math.min(index + 1, last));
        break;
      case "ArrowUp":
        setSelected(Math.max(index - 1, 0));
        break;
      case "PageDown":
        setSelected(Math.min(index + 5, last));
        break;
      case "PageUp":
        setSelected(Math.max(index - 5, 0));
        break;
      case "Enter":
        if (current && !e.repeat) void launch(current);
        break;
      case "Escape":
        void hideQuick();
        break;
      case "Tab":
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const text = t.extras.quick;
  const keys = t.extras.keys;
  const empty =
    games === null
      ? null
      : games.length === 0
        ? text.notScanned
        : results.length === 0
          ? text.noMatch(query.trim())
          : null;

  return (
    <div className="quick">
      <div className="quick__search">
        <LudexMark size={24} />
        <input
          ref={input}
          className="quick__input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelected(0);
            setError(null);
          }}
          onKeyDown={onKey}
          placeholder={text.placeholder}
          aria-label={text.inputLabel}
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls="quick-list"
          aria-activedescendant={current ? `quick-${current.id}` : undefined}
          autoFocus
          spellCheck={false}
          autoComplete="off"
        />
      </div>
      {error && (
        <p className="quick__error" role="alert">
          <strong>{error.title}</strong> {error.detail}
        </p>
      )}
      {understood.length > 0 && <p className="quick__understood"><SparkIcon />{understood.join(" · ")}</p>}
      <p className="sr-only" aria-live="polite">{query.trim() ? (results.length ? gamesCount(results.length) : empty) : ""}</p>
      <div className="quick__list" id="quick-list" role="listbox" aria-label={query.trim() ? text.results : text.recent} ref={list}>
        {empty && <p className="quick__empty">{empty}</p>}
        {results.map((g, i) => {
          const badge = installBadge(g.installState);
          const isCurrent = g === current;
          return (
            <div
              key={g.id}
              id={`quick-${g.id}`}
              role="option"
              aria-selected={isCurrent}
              className={`quick__item${isCurrent ? " is-selected" : ""}${launching === g.id ? " is-launching" : ""}`}
              // Le focus reste dans le champ : la frappe continue après un clic.
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => i !== selected && setSelected(i)}
              onClick={() => void launch(g)}
            >
              <Cover game={g} className="quick__cover" />
              <span className="quick__text">
                <span className="quick__title">{cleanTitle(g.title)}</span>
                <span className="quick__meta">
                  <LauncherIcon platform={g.platform} size={12} />{PLATFORM_LABEL[g.platform]}{g.versions ? ` +${g.versions.length - 1}` : ""} · {badge ? <span className="is-pending">{badge}</span> : reasons.has(g.id) ? reasonText(reasons.get(g.id)!) : relativeTime(g.lastPlayed)}
                </span>
              </span>
              {/* « Entrée » est une aide visuelle : hors du nom de l'option ; « Lancement… » reste lu. */}
              <kbd className="quick__enter" aria-hidden={launching !== g.id}>{launching === g.id ? text.launching : keys.enter}</kbd>
            </div>
          );
        })}
      </div>
      <div className="quick__keys" aria-hidden>
        <span>
          <kbd>↑</kbd> <kbd>↓</kbd> {text.choose}
        </span>
        <span>
          <kbd>{keys.enter}</kbd> {text.play}
        </span>
        <span>
          <kbd>{keys.esc}</kbd> {text.close}
        </span>
      </div>
    </div>
  );
}
