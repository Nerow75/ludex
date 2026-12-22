import { useMemo } from "react";
import type { Game } from "../lib/api";
import { firstByLetter, JUMP_LETTERS } from "../lib/libraryBar";
import { t } from "../lib/i18n";

interface Props {
  games: Game[];
  onJump: (game: Game) => void;
}

export function LetterRail({ games, onJump }: Props) {
  const first = useMemo(() => firstByLetter(games), [games]);
  return (
    <nav className="letters" aria-label={t.app.bar.letters}>
      {JUMP_LETTERS.map((letter) => {
        const game = first.get(letter);
        return (
          <button key={letter} type="button" tabIndex={-1} disabled={!game} aria-label={t.app.bar.letter(letter)} onClick={() => game && onJump(game)}>
            {letter}
          </button>
        );
      })}
    </nav>
  );
}
