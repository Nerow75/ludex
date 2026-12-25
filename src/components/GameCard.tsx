import { memo, type MouseEvent } from "react";
import type { Game } from "../lib/api";
import { installBadge } from "../lib/format";
import { achievementPercent } from "../lib/library";
import { ambientStyle } from "../lib/color";
import { cardLabel } from "../lib/a11y";
import { t, useLang } from "../lib/i18n";
import { platformsLabel, platformsOf } from "../lib/versions";
import { Cover } from "./Cover";
import { CoverActions } from "./CoverActions";
import { LauncherIcon } from "./LauncherIcon";
import { CheckIcon, StarIcon, TrophyIcon } from "./Icons";

interface Props {
  game: Game;
  selected: boolean;
  picked: boolean | null;
  ambient: string | null;
  /** Information contextuelle sous le titre (dernière session, taille…). */
  meta: string;
  /** Une session suivie par Ludex est en cours : remplace l'information sous le titre. */
  playing: boolean;
  onSelect: (game: Game, e: MouseEvent) => void;
  onPlay: (game: Game) => void;
  /** Étoile au survol : ajoute aux favoris ou en retire. */
  onFavorite: (game: Game) => void;
  onMenu: (game: Game, from: HTMLElement) => void;
  oneLauncher: boolean;
}

export const GameCard = memo(function GameCard({ game, selected, picked, ambient, meta, playing, onSelect, onPlay, onFavorite, onMenu, oneLauncher }: Props) {
  useLang();
  const card = t.library.card;
  const badge = installBadge(game.installState);
  const percent = achievementPercent(game);
  const platforms = platformsOf(game);
  return (
    <div className={`card${selected ? " is-sel" : ""}${picked === null ? "" : picked ? " is-pickable is-picked" : " is-pickable"}`} style={ambientStyle(ambient)} data-game={game.id}>
      <div className="card__art">
        <button
          type="button"
          className="card__hit"
          aria-label={cardLabel(game, playing, meta)}
          aria-pressed={picked ?? undefined}
          onClick={(e) => onSelect(game, e)}
          onDoubleClick={(e) => picked === null && !e.ctrlKey && !e.shiftKey && onPlay(game)}
        >
          <Cover game={game} progress />
          {(!oneLauncher || platforms.length > 1) && (
            <span className="card__plat" title={platformsLabel(game)}>{platforms.map((p) => <LauncherIcon key={p} platform={p} size={13} />)}</span>
          )}
          {percent === 100 && (
            <span className="card__ach" title={card.achievements(game.achievements!.unlocked, game.achievements!.total)}><TrophyIcon /></span>
          )}
        </button>
        {/* Hors du bouton de la jaquette (pas de bouton dans un bouton) ; toujours visible sur un favori. */}
        <button
          type="button"
          className={`card__star${game.favorite ? " is-on" : ""}`}
          tabIndex={-1}
          aria-pressed={game.favorite}
          aria-label={game.favorite ? card.removeFavorite(game.title) : card.addFavorite(game.title)}
          title={game.favorite ? card.removeFavoriteHint : card.addFavoriteHint}
          onClick={() => onFavorite(game)}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <StarIcon filled={game.favorite} badge />
        </button>
        {picked !== null && <span className="card__pick" aria-hidden="true">{picked && <CheckIcon />}</span>}
        <CoverActions game={game} onPlay={onPlay} onMenu={onMenu} />
      </div>
      {/* Déjà dans le nom de la jaquette : caché aux lecteurs d'écran pour ne pas tout lire deux fois. */}
      <div className="card__text" aria-hidden="true" onClick={(e) => onSelect(game, e)} onDoubleClick={(e) => picked === null && !e.ctrlKey && !e.shiftKey && onPlay(game)}>
        <span className="card__title">{game.title}</span>
        <span className="card__meta">
          {playing ? <span className="live">{t.library.inGame}</span> : badge ? <span className="live is-pending">{badge}</span> : <span className="card__info">{meta}</span>}
          {percent !== null && percent < 100 && !playing && !badge && <span className="card__percent"><TrophyIcon />{t.library.percent(percent)}</span>}
        </span>
      </div>
    </div>
  );
});
