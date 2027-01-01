import { memo, useMemo, useRef, type MouseEvent } from "react";
import { cardKey, platformsLabel, platformsOf } from "../lib/versions";
import { PLATFORM_LABEL, type Game } from "../lib/api";
import { formatAchievements, formatDate, formatPlaytime, formatSize, genreLabel, installBadge, relativeTime, releaseYear } from "../lib/format";
import { t, useLang, type Messages } from "../lib/i18n";
import { virtualDisabled } from "../lib/fake";
import { achievementPercent, isAscending, SORT_LABEL, sortWay, storyMinutes, type Sort } from "../lib/library";
import { isPicked, type Picks } from "../lib/picks";
import { formatScore, scoreOf } from "../lib/review";
import { listKey, VIRTUAL_MIN } from "../lib/virtual";
import { ambientStyle } from "../lib/color";
import { rowLabel } from "../lib/a11y";
import { Cover } from "./Cover";
import { MenuButton } from "./CoverActions";
import { LauncherIcon } from "./LauncherIcon";
import { CheckIcon, PlayIcon, StarIcon } from "./Icons";
import { useVirtualRows } from "./useVirtualRows";

type Column = keyof Messages["library"]["list"]["columns"];

/**
 * Colonnes triables : en-tête cliquable, tri de la barre (même sens que dans la grille). Libellé
 * lu dans la langue actuelle au rendu (`t.library.list.columns[id]`).
 */
const COLUMNS: { id: Column; sort: Sort | null; className: string }[] = [
  { id: "title", sort: "title", className: "lc--title" },
  { id: "launcher", sort: null, className: "lc--plat" },
  { id: "genres", sort: null, className: "lc--genres" },
  { id: "year", sort: "year", className: "lc--year" },
  { id: "playtime", sort: "playtime", className: "lc--num" },
  { id: "recent", sort: "recent", className: "lc--when" },
  { id: "achievements", sort: "achievements", className: "lc--num" },
  { id: "story", sort: "lifespan", className: "lc--num" },
  { id: "size", sort: "size", className: "lc--num" },
];

/** Donnée absente : un point discret plutôt qu'un texte (le nom de la ligne dit déjà ce qui est connu). */
const Missing = () => <span className="lrow__none" aria-hidden="true">·</span>;

interface Props {
  games: Game[];
  selectedId: string | null;
  picks: Picks | null;
  ambient: string | null;
  sort: Sort;
  reversed: boolean;
  playing: ReadonlySet<string>;
  onSort: (sort: Sort) => void;
  onSelect: (game: Game, e: MouseEvent) => void;
  onPlay: (game: Game) => void;
  onMenu: (game: Game, from: HTMLElement) => void;
}

/** Hauteur d'une ligne (estimation avant la première mesure). */
const ROW_H = 50;

/**
 * Bibliothèque en liste dense : une ligne par jeu, en-têtes qui trient.
 * Au-delà de `VIRTUAL_MIN` jeux, seules les lignes proches de l'écran et celle du jeu choisi sont
 * rendues (`useVirtualRows`), les autres remplacées par des cales `.vgap`.
 */
export function LibraryList({ games, selectedId, picks, ambient, sort, reversed, playing, onSort, onSelect, onPlay, onMenu }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const index = games.findIndex((g) => g.id === selectedId);
  const ids = useMemo(() => games.map((g) => g.id), [games]);
  const segments = useVirtualRows(ref, {
    enabled: games.length >= VIRTUAL_MIN && !virtualDisabled(),
    count: games.length,
    keep: index,
    estimate: ROW_H,
    item: ":scope > .lrow",
    list: listKey(ids),
  });
  const row = (g: Game) => (
    <ListRow key={cardKey(g)} game={g} selected={g.id === selectedId} picked={picks && isPicked(picks, g)} ambient={g.id === selectedId ? ambient : null} playing={playing.has(g.id)} onSelect={onSelect} onPlay={onPlay} onMenu={onMenu} />
  );
  return (
    <div className="lib-list" ref={ref}>
      <div className="lhead" role="group" aria-label={t.library.list.sortGroup}>
        <span aria-hidden />
        {COLUMNS.map((c) =>
          c.sort ? (
            <button
              key={c.id}
              type="button"
              className={`lhead__sort ${c.className}`}
              aria-pressed={sort === c.sort}
              title={sort === c.sort ? sortWay(sort, reversed) : t.library.list.sortBy(SORT_LABEL[c.sort])}
              onClick={() => onSort(c.sort!)}
            >
              <span className="lhead__label">{t.library.list.columns[c.id]}</span>
              {sort === c.sort && <span className="lhead__dir" aria-hidden>{isAscending(c.sort, reversed) ? "↑" : "↓"}</span>}
            </button>
          ) : (
            <span key={c.id} className={c.className}>{t.library.list.columns[c.id]}</span>
          ),
        )}
      </div>
      {segments
        ? // Une seule liste à plat : une ligne garde sa clé (et son état) quand les morceaux changent.
          segments.flatMap((s, n) =>
            s.kind === "space" ? [<div key={`vgap-${n}`} className="vgap" style={{ height: s.size }} aria-hidden />] : games.slice(s.first, s.last + 1).map(row),
          )
        : games.map(row)}
    </div>
  );
}

interface RowProps {
  game: Game;
  selected: boolean;
  picked: boolean | null;
  ambient: string | null;
  playing: boolean;
  onSelect: (game: Game, e: MouseEvent) => void;
  onPlay: (game: Game) => void;
  onMenu: (game: Game, from: HTMLElement) => void;
}

const ListRow = memo(function ListRow({ game, selected, picked, ambient, playing, onSelect, onPlay, onMenu }: RowProps) {
  useLang();
  const list = t.library.list;
  const genres = game.details?.genres.map(genreLabel).join(", ");
  const badge = installBadge(game.installState);
  const year = releaseYear(game.details?.releaseDate ?? null);
  const ach = game.achievements && game.achievements.total > 0 ? game.achievements : null;
  const percent = achievementPercent(game);
  const story = storyMinutes(game);
  const score = scoreOf(game);
  return (
    <div className={`lrow${selected ? " is-sel" : ""}${picked === null ? "" : picked ? " is-pickable is-picked" : " is-pickable"}`} style={ambientStyle(ambient)} data-game={game.id}>
      <button
        type="button"
        className="lrow__hit"
        data-nav
        aria-label={rowLabel(game, playing)}
        aria-pressed={picked ?? undefined}
        onClick={(e) => onSelect(game, e)}
        onDoubleClick={(e) => picked === null && !e.ctrlKey && !e.shiftKey && onPlay(game)}
      >
        <span className="lrow__art">
          <Cover game={game} className="lrow__cover" />
          {picked !== null && <span className="card__pick" aria-hidden="true">{picked && <CheckIcon />}</span>}
        </span>
        <span className="lc--title lrow__title">
          <span className="lrow__name">{game.title}</span>
          {game.favorite && <span className="lrow__fav"><StarIcon filled /></span>}
          {score !== null && <span className="lrow__score" title={t.common.sortMeta.rating(formatScore(score))}>{formatScore(score)}</span>}
          {playing ? <span className="live">{t.library.inGame}</span> : badge && <span className="live is-pending">{badge}</span>}
        </span>
        <span className="lc--plat" title={platformsLabel(game)}>{platformsOf(game).map((p) => <LauncherIcon key={p} platform={p} />)}<span className="lrow__plat">{game.versions ? list.versions(game.versions.length) : PLATFORM_LABEL[game.platform]}</span></span>
        <span className="lc--genres" title={genres}>
          {genres ? genres : <Missing />}
        </span>
        <span className="lc--year">{year ?? <Missing />}</span>
        <span className="lc--num" title={game.playtimeSource === "ludex" ? list.trackedByLudex : undefined}>
          {game.playtimeMinutes === null ? <Missing /> : formatPlaytime(game.playtimeMinutes)}
        </span>
        <span className="lc--when" title={game.lastPlayed ? formatDate(game.lastPlayed) : undefined}>
          {game.lastPlayed ? relativeTime(game.lastPlayed) : <Missing />}
        </span>
        <span className={`lc--num ${percent === 100 ? "is-perfect" : ""}`} title={percent === null ? undefined : list.achievementShare(percent)}>
          {ach ? formatAchievements(ach.unlocked, ach.total) : <Missing />}
        </span>
        <span className="lc--num" title={game.hltb ? list.hltb(game.hltb.name) : undefined}>
          {story === null ? <Missing /> : formatPlaytime(story)}
        </span>
        <span className="lc--num">{game.sizeOnDisk ? formatSize(game.sizeOnDisk) : <Missing />}</span>
      </button>
      <MenuButton game={game} className="card__menu" onMenu={onMenu} />
      <button type="button" className="card__play" tabIndex={-1} aria-label={t.library.playGame(game.title)} onClick={() => onPlay(game)}>
        <PlayIcon />
      </button>
    </div>
  );
});
