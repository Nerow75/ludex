import { useId, useMemo, useRef, useState } from "react";
import { formatDuration, relativeTime } from "../lib/format";
import { DEFAULT_FREE_TIME, FREE_TIMES, fitText, pageOf, timedIdeas, whyText, type FreeTime as Minutes, type Habits, type TimedIdea } from "../lib/freeTime";
import { t } from "../lib/i18n";
import { remember, remembered } from "../lib/library";
import type { SectionContext } from "../lib/sections";
import { readTaste } from "../lib/taste";
import { Cover } from "./Cover";
import { PlayIcon, RefreshIcon } from "./Icons";
import { useFitting } from "./useFitting";

const CARD_WIDTH = 340;
const GAP = 12;
const columnsIn = (width: number) => Math.max(1, Math.floor((width + GAP) / (CARD_WIDTH + GAP)));
const ideasFor = (columns: number) => (columns < 3 ? columns * 2 : columns);

const label = (value: Minutes) => (value === "240" ? t.library.freeTime.evening : formatDuration(Number(value) * 60));

interface Props extends Pick<SectionContext, "games" | "playing" | "openGame" | "play"> {
  habits: Habits | null;
}

export function FreeTime({ games, playing, openGame, play, habits }: Props) {
  const text = t.library.freeTime;
  const [minutes, setMinutes] = useState<Minutes>(() => remembered("freeTime", FREE_TIMES, DEFAULT_FREE_TIME));
  const [page, setPage] = useState(0);
  const root = useRef<HTMLElement>(null);
  const columns = useFitting(root, columnsIn);
  const size = ideasFor(Math.max(1, columns));
  const taste = useMemo(() => readTaste(games), [games]);
  const all = useMemo(() => (habits ? timedIdeas(games, habits, taste, Number(minutes), playing) : null), [games, habits, taste, minutes, playing]);
  const shown = all ? pageOf(all, page, size) : [];

  const choose = (value: Minutes) => {
    setMinutes(value);
    setPage(0);
    remember("freeTime", value);
  };

  return (
    <section className="free" aria-labelledby="free-title" ref={root}>
      <div className="free__bar">
        <h2 id="free-title">{text.title}<span className="sr-only"> {label(minutes)}</span></h2>
        <div className="seg" role="group" aria-label={text.choose}>
          {FREE_TIMES.map((value) => (
            <button key={value} type="button" data-nav aria-pressed={minutes === value} onClick={() => choose(value)}>{label(value)}</button>
          ))}
        </div>
        {all && all.length > size && (
          <button type="button" className="btn-ghost free__more" data-nav onClick={() => setPage((p) => p + 1)}><RefreshIcon /> {text.more}</button>
        )}
      </div>
      {all?.length === 0 ? (
        <p className="free__none">{text.none}</p>
      ) : (
        <ul className="free__list" aria-busy={all === null} style={{ gridTemplateColumns: `repeat(${Math.max(1, columns)}, minmax(0, 1fr))` }}>
          {all === null && <li className="free__card" aria-hidden="true" />}
          {shown.map((idea) => <IdeaCard key={idea.game.id} idea={idea} openGame={openGame} play={play} />)}
        </ul>
      )}
    </section>
  );
}

function IdeaCard({ idea, openGame, play }: { idea: TimedIdea } & Pick<Props, "openGame" | "play">) {
  const { game, fit } = idea;
  const whyId = useId();
  const why = whyText(idea, relativeTime(game.lastPlayed));
  return (
    <li className="free__card" data-game={game.id}>
      <button type="button" className="free__hit" data-nav onClick={() => openGame(game)} onDoubleClick={() => play(game)} aria-label={game.title} aria-describedby={whyId}>
        <Cover game={game} className="free__cover" />
        <span className="free__text">
          <b>{game.title}</b>
          <span id={whyId}>
            <span>{fitText(fit)}</span>
            <small><span className="sr-only">, </span>{why}</small>
          </span>
        </span>
      </button>
      <button type="button" className="btn-icon free__play" data-nav aria-label={t.library.playGame(game.title)} onClick={() => play(game)}><PlayIcon /></button>
    </li>
  );
}
