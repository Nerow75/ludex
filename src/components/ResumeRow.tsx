import { useState } from "react";
import type { Game } from "../lib/api";
import { relativeTime } from "../lib/format";
import { t } from "../lib/i18n";
import { Art, Logo } from "./Art";
import { MenuButton } from "./CoverActions";
import { PlayIcon } from "./Icons";

interface Props {
  games: Game[];
  /** Jeux dont une session est en cours. */
  playing: ReadonlySet<string>;
  onSelect: (game: Game) => void;
  onPlay: (game: Game) => void;
  onMenu: (game: Game, from: HTMLElement) => void;
  /** Tuiles navigables d'une section à elle (`data-nav`, « Pour toi »). */
  nav?: boolean;
}

/** Les derniers jeux joués, en tuiles larges : le premier est mis en avant. */
export function ResumeRow({ games, playing, onSelect, onPlay, onMenu, nav = false }: Props) {
  /** Tuile sous la souris, ou qui a le focus : elle seule joue son extrait. */
  const [over, setOver] = useState<string | null>(null);
  if (games.length === 0) return null;
  const left = (id: string) => setOver((now) => (now === id ? null : now));
  return (
    <section className="resume" aria-labelledby="resume-title">
      <h2 id="resume-title">{t.common.resume}</h2>
      <div className="resume__grid">
        {games.map((g, i) => {
          const live = playing.has(g.id);
          return (
            <div
              key={g.id}
              className={`tile ${i === 0 ? "tile--first" : ""}`}
              data-game={g.id}
              onPointerEnter={() => setOver(g.id)}
              onPointerLeave={() => left(g.id)}
              onFocus={() => setOver(g.id)}
              onBlur={() => left(g.id)}
            >
              <button
                type="button"
                className="tile__hit"
                data-nav={nav || undefined}
                onClick={() => onSelect(g)}
                onDoubleClick={() => onPlay(g)}
                aria-label={`${g.title}, ${live ? t.common.a11y.inGame : relativeTime(g.lastPlayed)}`}
              >
                <Art game={g} clip={over === g.id} />
                <Logo game={g} />
                <small>{live ? <span className="live">{t.common.inGame}</span> : relativeTime(g.lastPlayed)}</small>
              </button>
              <MenuButton game={g} className="card__menu" onMenu={onMenu} />
              <button type="button" className="card__play" tabIndex={-1} aria-label={t.common.playGame(g.title)} onClick={() => onPlay(g)}>
                <PlayIcon />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
