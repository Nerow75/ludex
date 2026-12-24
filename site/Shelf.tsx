import type { CSSProperties, ReactNode } from "react";
import { LauncherIcon } from "../src/components/LauncherIcon";
import { SHELF, type SiteGame } from "./games";

function Box({ game, up, front, order }: { game: SiteGame; up: string; front: boolean; order: number }) {
  const style = { "--box": game.color, "--order": order } as CSSProperties;
  return (
    <li className={`box ${front ? "is-front" : ""} ${game.dark ? "is-dark" : ""}`} style={style}>
      <span className="box__spine">
        <b>{game.title}</b>
        <LauncherIcon platform={game.platform} size={20} />
      </span>
      <img className="box__cover" src={`${up}img/covers/${game.id}.webp`} alt="" width={300} height={450} loading={front ? undefined : "lazy"} decoding="async" />
    </li>
  );
}

export function Shelf({ left, right, up, cat, label, children }: { left: readonly SiteGame[]; right: readonly SiteGame[]; up: string; cat: ReactNode; label?: string; children?: ReactNode }) {
  const box = (game: SiteGame, order: number) => <Box key={game.id} game={game} up={up} front={SHELF.front.includes(game.id)} order={order} />;
  return (
    <div className="shelf" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <ul className="shelf__row">
        {left.map(box)}
        <li className="shelf__cat">{cat}</li>
        {right.map((game, i) => box(game, left.length + i))}
      </ul>
      <div className="shelf__plank">{children}</div>
    </div>
  );
}
