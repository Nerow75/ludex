import type { Game } from "../lib/api";
import { cardFacts } from "../lib/card";
import { t } from "../lib/i18n";
import { MoreIcon, PlayIcon } from "./Icons";

interface Props {
  game: Game;
  onPlay: (game: Game) => void;
  onMenu: (game: Game, from: HTMLElement) => void;
}

export function MenuButton({ game, className, onMenu }: { game: Game; className: string } & Pick<Props, "onMenu">) {
  const card = t.library.card;
  return (
    <button type="button" className={className} tabIndex={-1} aria-haspopup="menu" aria-label={card.more(game.title)} title={card.moreHint} onClick={(e) => onMenu(game, e.currentTarget)}>
      <MoreIcon />
    </button>
  );
}

export function CoverActions({ game, onPlay, onMenu }: Props) {
  const facts = cardFacts(game);
  return (
    <div className="card__over">
      {facts.length > 0 && <p className="card__facts" aria-hidden="true">{facts.map((f) => <span key={f}>{f}</span>)}</p>}
      <div className="card__acts">
        <button type="button" className="card__go" tabIndex={-1} aria-label={t.library.playGame(game.title)} onClick={() => onPlay(game)}>
          <PlayIcon />
          <span>{t.fiche.play}</span>
        </button>
        <MenuButton game={game} className="card__more" onMenu={onMenu} />
      </div>
    </div>
  );
}
