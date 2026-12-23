import { useEffect, useMemo, useState } from "react";
import { lastSessions, PLATFORM_LABEL, type PastSession } from "../lib/api";
import { formatDate } from "../lib/format";
import { firstGames, historyGroups } from "../lib/history";
import { t, useLang } from "../lib/i18n";
import { recentGames } from "../lib/library";
import type { SectionContext } from "../lib/sections";
import { Cover } from "./Cover";
import { MenuButton } from "./CoverActions";
import { LauncherIcon } from "./LauncherIcon";
import { lastSessionText } from "./GameStrip";
import { PlayIcon } from "./Icons";
import { ScreenTabs } from "./ScreenTabs";
import { EmptyState } from "./States";
import { useGrowing } from "./useGrowing";

/**
 * Section « Historique » : les jeux lancés, du plus récent au plus ancien (date du launcher ou de
 * Ludex), avec la durée de la dernière session quand Ludex l'a mesurée et qu'elle est la dernière connue.
 */
export function HistoryList({ games, playing, openGame, openMenu, play, screens }: SectionContext) {
  const list = useMemo(() => recentGames(games, games.length), [games]);
  const language = useLang();
  // Libellés des périodes (« Aujourd'hui ») relus au changement de langue.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => historyGroups(list), [list, language]);
  const { shown, more } = useGrowing(list.length);
  const visible = useMemo(() => firstGames(groups, shown), [groups, shown]);
  const [sessions, setSessions] = useState<ReadonlyMap<string, PastSession>>(() => new Map());

  // Relu à l'ouverture et quand une partie commence ou se termine.
  useEffect(() => {
    let alive = true;
    lastSessions()
      .then((all) => alive && setSessions(new Map(all.map((s) => [s.gameId, s]))))
      .catch(() => {}); // sans historique, les dates seules restent affichées
    return () => {
      alive = false;
    };
  }, [playing]);

  if (list.length === 0) {
    return (
      <section aria-labelledby="history-title">
        <div className="bar">
          <ScreenTabs screens={screens} titleId="history-title" title={t.library.history.title} />
        </div>
        <EmptyState title={t.library.history.emptyTitle}>{t.library.history.emptyBody}</EmptyState>
      </section>
    );
  }
  return (
    <section aria-labelledby="history-title">
      <div className="bar">
        <ScreenTabs screens={screens} titleId="history-title" title={t.library.history.title} count={list.length} />
      </div>
      {/* Par période, en grille qui suit la largeur ; flèches à l'écran (`data-nav-2d`). */}
      <div className="hist-groups" data-nav-2d>
        {visible.map(({ group, games: part }) => (
          <section key={group.label} className="hist-group" aria-label={group.label}>
            <h3 className="hist-group__h">{group.label}<span><span className="sr-only">, </span>{group.games.length}</span></h3>
            <ol className="hist">
              {part.map((g) => {
                const live = playing.has(g.id);
                const last = lastSessionText(g, sessions.get(g.id) ?? null);
                return (
                  <li key={g.id} className="hist__item" data-game={g.id}>
                    <button
                      type="button"
                      className="hist__row"
                      data-nav
                      onClick={() => openGame(g)}
                      onDoubleClick={() => play(g)}
                      title={g.lastPlayed ? `${formatDate(g.lastPlayed)}${last.title ? `. ${last.title}` : ""}` : undefined}
                    >
                      <Cover game={g} className="hist__cover" />
                      <span className="hist__title">{g.title}</span>
                      <span className="hist__meta"><LauncherIcon platform={g.platform} size={12} />{PLATFORM_LABEL[g.platform]}</span>
                      <span className="hist__when">{live ? <span className="live">{t.library.inGame}</span> : last.text}</span>
                    </button>
                    <MenuButton game={g} className="card__menu" onMenu={openMenu} />
                    <button type="button" className="card__play" tabIndex={-1} aria-label={t.library.playGame(g.title)} onClick={() => play(g)}>
                      <PlayIcon />
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
      <div ref={more} aria-hidden="true" />
    </section>
  );
}
