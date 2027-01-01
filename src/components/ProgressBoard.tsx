import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { PLATFORM_LABEL, STATUS_LABEL, STATUSES, type Game, type Status } from "../lib/api";
import { formatAchievements, formatPlaytime } from "../lib/format";
import { finishOf, finishText, habitOf, type Habits } from "../lib/freeTime";
import { byTitle } from "../lib/library";
import { t } from "../lib/i18n";
import type { SectionContext } from "../lib/sections";
import { Cover } from "./Cover";
import { EmptyState } from "./States";
import { useCardDrag } from "./useCardDrag";
import { useGrowing } from "./useGrowing";
import { useHabits } from "./useHabits";
import { PageTools } from "./PageHead";

/** Événement envoyé par la manette (LT/RT) à l'élément qui a le focus : `detail` = -1 ou 1. */
export const SHIFT_EVENT = "ludex-shift";

const byRecent = (a: Game, b: Game) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || byTitle(a, b);

function progressLine(g: Game): string {
  const facts = [
    g.playtimeMinutes ? formatPlaytime(g.playtimeMinutes) : null,
    g.achievements?.total ? t.common.sortMeta.achievements(formatAchievements(g.achievements.unlocked, g.achievements.total)) : null,
  ].filter(Boolean);
  return facts.length ? facts.join(" · ") : PLATFORM_LABEL[g.platform];
}

function finishLine(g: Game, habits: Habits | null): string | null {
  if (g.status !== "playing" || !habits) return null;
  const finish = finishOf(g, habitOf(g, habits));
  return finish && finishText(finish);
}

/** Statut voisin dans l'ordre des colonnes ; rien avant « À faire » ni après « Abandonné ». */
function neighbour(status: Status, delta: number): Status | null {
  const next = STATUSES[STATUSES.indexOf(status) + delta];
  return next ?? null;
}

/**
 * Section « Progression » : les jeux suivis, rangés en quatre colonnes par statut. Clavier :
 * Maj+← et Maj+→ passent le jeu au statut voisin, Suppr lui retire son statut. Manette : LT/RT.
 */
/** Une carte par rangée dans chaque colonne, à sa plus petite hauteur. */
const CELL = { width: Infinity, height: 44 };

export function ProgressBoard({ games, playing, openGame, play, setStatus }: SectionContext) {
  const columns = useMemo(() => {
    const by = new Map<Status, Game[]>(STATUSES.map((s) => [s, []]));
    for (const g of games) if (g.status && !g.hidden) by.get(g.status)?.push(g);
    by.forEach((list) => list.sort(byRecent));
    return by;
  }, [games]);
  const total = [...columns.values()].reduce((n, list) => n + list.length, 0);
  const habits = useHabits(playing);
  const { shown, more, showAtLeast } = useGrowing(Math.max(...[...columns.values()].map((list) => list.length)), 60, CELL);

  // Le focus suit le jeu dans sa nouvelle colonne (l'ancien bouton disparaît au changement).
  const follow = useRef<string | null>(null);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const id = follow.current;
    if (!id) return;
    const at = Math.max(...[...columns.values()].map((list) => list.findIndex((g) => g.id === id)));
    if (at >= shown) return showAtLeast(at + 1);
    follow.current = null;
    root.current?.querySelector<HTMLElement>(`[data-progress="${CSS.escape(id)}"]`)?.focus();
  }, [columns, shown, showAtLeast]);

  const move = (game: Game, delta: number) => {
    if (!game.status) return;
    const next = neighbour(game.status, delta);
    if (!next) return;
    follow.current = game.id;
    setStatus(game, next);
  };

  // LT/RT de la manette : relayés par l'application sous forme d'événement sur le jeu qui a le focus.
  const live = useRef({ games, move });
  live.current = { games, move };
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onShift = (e: Event) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>("[data-progress]")?.dataset.progress;
      const game = live.current.games.find((g) => g.id === id);
      if (game) live.current.move(game, (e as CustomEvent<number>).detail);
    };
    el.addEventListener(SHIFT_EVENT, onShift);
    return () => el.removeEventListener(SHIFT_EVENT, onShift);
  }, [total > 0]);

  const onKeyDown = (game: Game) => (e: React.KeyboardEvent) => {
    if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      e.stopPropagation(); // pas de navigation globale (barre latérale)
      move(game, e.key === "ArrowLeft" ? -1 : 1);
    } else if (e.key === "Delete") {
      e.preventDefault();
      e.stopPropagation();
      setStatus(game, null);
    }
  };

  const { drag, grab } = useCardDrag("data-column", (id, over) => {
    const game = games.find((g) => g.id === id);
    const status = STATUSES.find((s) => s === over);
    if (game && status && game.status !== status) setStatus(game, status);
  });
  const dragged = drag && games.find((g) => g.id === drag.id);

  const text = t.extras.progress;
  const keys = t.extras.keys;
  if (total === 0) {
    return (
      <EmptyState title={text.emptyTitle}>
        {text.emptyText}
      </EmptyState>
    );
  }
  return (
    <section aria-label={text.title} ref={root}>
      <PageTools>
        <p className="board__hint board__hint--mouse">{text.hintDrag}</p>
        <p className="board__hint board__hint--keys">
          <kbd>{keys.shift}</kbd><kbd>←</kbd><kbd>→</kbd>{text.hintOr}<kbd>LT</kbd><kbd>RT</kbd>{text.hintChange}<kbd>{keys.del}</kbd>{text.hintRemove}
        </p>
      </PageTools>
      <div className="board">
        {STATUSES.map((status) => {
          const list = columns.get(status) ?? [];
          return (
            <section key={status} data-column={status} className={`board__col${dragged && drag.over === status && dragged.status !== status ? " is-over" : ""}`} aria-labelledby={`board-${status}`}>
              <h3 id={`board-${status}`}>{STATUS_LABEL[status]}<span><span className="sr-only">, </span>{list.length}</span></h3>
              {list.length === 0 ? (
                <p className="board__empty">{text.noGame}</p>
              ) : (
                <ul>
                  {list.slice(0, shown).map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        className={`board__item${drag?.id === g.id ? " is-dragged" : ""}`}
                        data-nav
                        data-progress={g.id}
                        onPointerDown={grab(g.id)}
                        onClick={() => openGame(g)}
                        onDoubleClick={() => play(g)}
                        onKeyDown={onKeyDown(g)}
                        aria-label={text.itemLabel(g.title, STATUS_LABEL[status])}
                        title={g.note ?? undefined}
                      >
                        <Cover game={g} className="board__cover" />
                        <span className="board__text">
                          <b>{g.title}</b>
                          <small>{playing.has(g.id) ? <span className="live">{text.inGame}</span> : g.note ?? progressLine(g)}</small>
                          {finishLine(g, habits) && <small>{finishLine(g, habits)}</small>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      <div ref={more} aria-hidden="true" />
      {dragged && createPortal(
        <div className="board__ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          <Cover game={dragged} className="board__cover" />
          <b>{dragged.title}</b>
        </div>,
        document.body,
      )}
    </section>
  );
}
