import type { Game } from "../lib/api";
import { cleanTitle } from "../lib/format";
import { t } from "../lib/i18n";
import type { SuggestionReason } from "../lib/taste";
import type { Ideas } from "../lib/understand";
import { Cover } from "./Cover";
import { SearchIcon } from "./Icons";

export function reasonText(reason: SuggestionReason): string {
  const text = t.common.suggestion;
  if (reason.kind === "like") return text.like(cleanTitle(reason.game.title));
  if (reason.kind === "trait") return text.trait(reason.name);
  return text[reason.kind];
}

export const ideaId = (index: number) => `search-idea-${index}`;

interface Props {
  ideas: Ideas;
  active: number;
  known: boolean;
  onActive: (index: number) => void;
  onGame: (game: Game) => void;
  onPhrase: (phrase: string) => void;
}

export function SearchIdeas({ ideas, active, known, onActive, onGame, onPhrase }: Props) {
  const text = t.app.ideas;
  const { suggestions, phrases } = ideas;
  const option = (index: number, run: () => void) => ({
    id: ideaId(index),
    role: "option",
    "aria-selected": index === active,
    onMouseMove: () => index !== active && onActive(index),
    onClick: run,
  });
  return (
    <div className="ideas" id="search-ideas" role="listbox" aria-label={text.label} onMouseDown={(e) => e.preventDefault()}>
      {suggestions.length > 0 && (
        <div role="group" aria-labelledby="ideas-games">
          <p className="ideas__title" id="ideas-games">{known ? text.games : text.newGames}</p>
          {suggestions.map(({ game, reason }, i) => (
            <div key={game.id} className={`ideas__game${i === active ? " is-active" : ""}`} {...option(i, () => onGame(game))}>
              <Cover game={game} className="ideas__cover" />
              <span className="ideas__text">
                <span className="ideas__name">{cleanTitle(game.title)}</span>
                <span className="ideas__why">{reasonText(reason)}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      {phrases.length > 0 && (
        <div role="group" aria-labelledby="ideas-phrases">
          <p className="ideas__title" id="ideas-phrases">{text.phrases}</p>
          <div className="ideas__phrases">
            {phrases.map((phrase, n) => {
              const i = suggestions.length + n;
              return (
                <span key={phrase} className={`chip ideas__phrase${i === active ? " is-active" : ""}`} {...option(i, () => onPhrase(phrase))}>
                  <SearchIcon />
                  {phrase}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
