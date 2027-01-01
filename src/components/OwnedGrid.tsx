import { useImperativeHandle, useMemo, useState, type ReactNode, type Ref } from "react";
import { flushSync } from "react-dom";
import type { GogProgress } from "../lib/api";
import { gogPercent, gogShortText, jobActive } from "../lib/gog";
import { t } from "../lib/i18n";
import { installLabel, storeName, type OwnedGame, type StoreFilter } from "../lib/notInstalled";
import { listKey, VIRTUAL_MIN } from "../lib/virtual";
import { DownloadIcon } from "./Icons";
import { LauncherIcon } from "./LauncherIcon";
import { useColumns } from "./LibraryGrid";
import { useVirtualRows } from "./useVirtualRows";

const TILE_MIN = 208;
const GAP_X = 16;
const TEXT_H = 48;

export interface OwnedGridHandle {
  reveal: (game: OwnedGame) => void;
}

interface Props {
  games: OwnedGame[];
  filter: StoreFilter;
  job: GogProgress | null;
  label: string;
  onInstall: (game: OwnedGame, tile: HTMLElement, keyboard: boolean) => void;
  handle: Ref<OwnedGridHandle>;
}

function TileArt({ game }: { game: OwnedGame }) {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const url = game.copies.map((c) => c.imageUrl).find((u) => u && !failed.includes(u));
  if (!url) return <span className="owned__none">{game.title}</span>;
  return <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed((f) => [...f, url])} />;
}

export function OwnedGrid({ games, filter, job, label, onInstall, handle }: Props) {
  const { ref, width, cols } = useColumns<HTMLUListElement>(TILE_MIN);
  const [current, setCurrent] = useState<string | null>(null);
  const index = games.findIndex((g) => g.key === current);
  const tileWidth = (width - (cols - 1) * GAP_X) / cols;
  const ids = useMemo(() => games.map((g) => g.key), [games]);
  const segments = useVirtualRows(ref, {
    enabled: games.length >= VIRTUAL_MIN,
    count: Math.ceil(games.length / cols),
    keep: index < 0 ? -1 : Math.floor(index / cols),
    estimate: Math.max(120, (tileWidth * 215) / 460 + TEXT_H),
    item: ":scope > .owned",
    list: listKey(ids),
  });

  useImperativeHandle(handle, () => ({
    reveal: (game) => {
      flushSync(() => setCurrent(game.key));
      const tile = ref.current?.querySelector<HTMLElement>(`[data-owned="${CSS.escape(game.key)}"]`);
      tile?.scrollIntoView({ block: "center" });
      tile?.focus({ preventScroll: true });
    },
  }), [ref]);

  const tile = (game: OwnedGame) => {
    const mine = job && job.phase !== "cancelled" && game.copies.some((c) => c.store === "gog" && c.id === String(job.id)) ? job : null;
    const only = filter !== "all" ? filter : game.copies.length === 1 ? game.copies[0].store : null;
    const stores = game.copies.map((c) => storeName(c.store)).join(", ");
    const state = mine ? gogShortText(mine) : null;
    const action = only ? installLabel(only, game.title) : t.library.gog.installLabel(game.title);
    return (
      <li key={game.key} className="owned">
        <button
          type="button"
          className="owned__hit"
          data-nav
          data-owned={game.key}
          aria-label={state ? `${game.title}, ${state}` : only ? action : `${action}, ${stores}`}
          aria-haspopup={only || state ? undefined : "menu"}
          title={game.title}
          onFocus={() => setCurrent(game.key)}
          onClick={(e) => onInstall(game, e.currentTarget, e.detail === 0)}
        >
          <span className="owned__art">
            <TileArt game={game} />
            <span className="owned__stores">
              {game.copies.map((c) => <LauncherIcon key={c.store} platform={c.store} size={16} />)}
            </span>
            {mine && jobActive(mine) ? (
              <span className={`owned__bar is-${mine.phase}`}><span style={{ width: `${gogPercent(mine) ?? 0}%` }} /></span>
            ) : (
              <span className="owned__go"><DownloadIcon />{t.library.gog.install}</span>
            )}
          </span>
          <span className="owned__title">{game.title}</span>
          <span className={`owned__meta${state ? ` is-${mine?.phase}` : ""}`}>{state ?? stores}</span>
        </button>
      </li>
    );
  };

  const content: ReactNode = segments
    ? segments.flatMap((s, n) =>
        s.kind === "space"
          ? <li key={`vgap-${n}`} className="vgap" style={{ height: s.size }} aria-hidden />
          : games.slice(s.first * cols, (s.last + 1) * cols).map(tile),
      )
    : games.map(tile);

  return (
    <ul className="owned-grid" ref={ref} aria-label={label} style={{ ["--tile-min" as string]: `${TILE_MIN}px`, ["--gap-x" as string]: `${GAP_X}px` }}>
      {content}
    </ul>
  );
}
