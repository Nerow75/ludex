import { useRef, useState, type CSSProperties } from "react";
import type { Game } from "../lib/api";
import { couchKey, shelfPlan, type CouchRow } from "../lib/couch";
import { CouchCard } from "./CouchCard";

const DRIFT = 8;

interface Props {
  row: CouchRow;
  focused: string | null;
  playing: ReadonlySet<string>;
  onChoose: (key: string) => void;
  onFiche: (game: Game) => void;
  onPlay: (game: Game) => void;
}

export function CouchShelf({ row, focused, playing, onChoose, onFiche, onPlay }: Props) {
  const [at, setAt] = useState(0);
  const last = useRef(0);
  const count = row.games.length;
  const focus = focused === null ? -1 : row.games.findIndex((g) => g.id === focused);
  const follow = (list: HTMLElement) => {
    const now = Math.floor((list.scrollLeft / list.scrollWidth) * count);
    if (Math.abs(now - last.current) < DRIFT) return;
    last.current = now;
    setAt(now);
  };
  return (
    <ul className="couch__list" onScroll={(e) => follow(e.currentTarget)}>
      {shelfPlan(count, at, focus).flatMap((part, n) =>
        part.kind === "space" ? (
          <li key={`space-${n}`} className="couch__space" style={{ ["--couch-missing" as string]: part.size } as CSSProperties} role="presentation" />
        ) : (
          row.games.slice(part.first, part.last + 1).map((g) => {
            const key = couchKey(row.id, g.id);
            return (
              <li key={g.id}>
                <CouchCard game={g} id={key} on={g.id === focused} live={playing.has(g.id)} onChoose={() => onChoose(key)} onFiche={() => onFiche(g)} onPlay={onPlay} />
              </li>
            );
          })
        ),
      )}
    </ul>
  );
}
