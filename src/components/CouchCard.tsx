// Grande jaquette du mode canapé, commune aux rangées et à la recherche.
import type { Game } from "../lib/api";
import { t } from "../lib/i18n";
import { Cover } from "./Cover";

interface Props {
  game: Game;
  /** Clé lue par la navigation (`data-key`). */
  id: string;
  on: boolean;
  live: boolean;
  onChoose: () => void;
  onFiche: () => void;
  onPlay: (game: Game) => void;
}

export function CouchCard({ game, id, on, live, onChoose, onFiche, onPlay }: Props) {
  return (
    <button
      type="button"
      className={`couch__card ${on ? "is-focus" : ""}`}
      data-key={id}
      data-game={game.id}
      tabIndex={on ? 0 : -1}
      aria-label={game.title}
      // Souris facultative : un clic choisit, un second ouvre la fiche, double clic = jouer.
      onClick={on ? onFiche : onChoose}
      onDoubleClick={() => onPlay(game)}
    >
      <Cover game={game} progress />
      {live && <span className="couch__live live">{t.extras.couch.inGame}</span>}
    </button>
  );
}
