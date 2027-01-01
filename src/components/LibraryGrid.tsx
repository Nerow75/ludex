import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { cardKey } from "../lib/versions";
import type { Game } from "../lib/api";
import { virtualDisabled } from "../lib/fake";
import type { CoverSize } from "../lib/library";
import { isPicked, type Picks } from "../lib/picks";
import { listKey, VIRTUAL_MIN } from "../lib/virtual";
import { GameCard } from "./GameCard";
import { useVirtualRows } from "./useVirtualRows";

const CARD_MIN: Record<CoverSize, number> = { small: 104, medium: 138, large: 196 };
const GAP_X = 16;
/** Hauteur du titre et de la ligne sous la jaquette (estimation avant la première mesure). */
const TEXT_H = 46;

let lastWidth = 0;

/** Nombre de colonnes réel de la grille : même calcul que `repeat(auto-fill, minmax(<taille>, 1fr))`. */
export function useColumns<E extends HTMLElement = HTMLDivElement>(cardMin: number) {
  const ref = useRef<E>(null);
  const [width, setWidth] = useState(lastWidth);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const keep = (width: number) => {
      lastWidth = width || lastWidth;
      setWidth(width);
    };
    // Largeur lue tout de suite : le premier affichage a déjà ses vraies colonnes.
    keep(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([entry]) => keep(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cols = Math.max(1, Math.floor((width + GAP_X) / (cardMin + GAP_X)));
  return { ref, width, cols };
}

interface Props {
  games: Game[];
  size: CoverSize;
  selectedId: string | null;
  picks: Picks | null;
  ambient: string | null;
  meta: (game: Game) => string;
  /** Jeux dont une session est en cours. */
  playing: ReadonlySet<string>;
  onSelect: (game: Game, e: MouseEvent) => void;
  onPlay: (game: Game) => void;
  onFavorite: (game: Game) => void;
  onMenu: (game: Game, from: HTMLElement) => void;
  oneLauncher: boolean;
}

/**
 * Grille de jaquettes. Au-delà de `VIRTUAL_MIN` jeux, seules
 * les rangées proches de l'écran et celle du jeu choisi sont rendues (`useVirtualRows`), les autres
 * remplacées par des cales `.vgap` : les colonnes calculées ici doivent donc rester celles du CSS.
 */
export function LibraryGrid({ games, size, selectedId, picks, ambient, meta, playing, onSelect, onPlay, onFavorite, onMenu, oneLauncher }: Props) {
  const { ref, width, cols } = useColumns(CARD_MIN[size]);
  const index = games.findIndex((g) => g.id === selectedId);
  const selRow = index < 0 ? -1 : Math.floor(index / cols);
  const cardWidth = (width - (cols - 1) * GAP_X) / cols;

  const ids = useMemo(() => games.map((g) => g.id), [games]);
  const segments = useVirtualRows(ref, {
    enabled: games.length >= VIRTUAL_MIN && !virtualDisabled(),
    count: Math.ceil(games.length / cols),
    keep: selRow,
    estimate: Math.max(200, cardWidth * 1.5 + TEXT_H),
    item: ":scope > .card",
    list: listKey(ids),
  });

  const card = (g: Game) => (
    <GameCard key={cardKey(g)} game={g} selected={g.id === selectedId} picked={picks && isPicked(picks, g)} ambient={g.id === selectedId ? ambient : null} meta={meta(g)} playing={playing.has(g.id)} onSelect={onSelect} onPlay={onPlay} onFavorite={onFavorite} onMenu={onMenu} oneLauncher={oneLauncher} />
  );

  let content: ReactNode;
  if (segments) {
    const items: ReactNode[] = [];
    segments.forEach((s, n) => {
      if (s.kind === "space") {
        items.push(<div key={`vgap-${n}`} className="vgap" style={{ height: s.size }} aria-hidden />);
        return;
      }
      items.push(...games.slice(s.first * cols, (s.last + 1) * cols).map(card));
    });
    content = items;
  } else {
    content = games.map(card);
  }

  return (
    <div
      className="grid"
      ref={ref}
      data-cols={cols}
      data-size={size}
      style={{ ["--card-min" as string]: `${CARD_MIN[size]}px`, ["--gap-x" as string]: `${GAP_X}px` }}
    >
      {content}
    </div>
  );
}
