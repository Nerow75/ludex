import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { covers, mostlyNew, nextRange, onScreen, plan, rowTop, type Rows, type Segment } from "../lib/virtual";

interface Options {
  /** Virtualisation active (au-delà de `VIRTUAL_MIN` jeux) ; sinon `null` : tout est rendu. */
  enabled: boolean;
  /** Nombre de rangées (grille) ou de lignes (liste). */
  count: number;
  /** Rangée toujours rendue (jeu choisi : son focus, le défilement vers lui), -1 : aucune. */
  keep: number;
  /** Hauteur estimée d'une rangée avant la première mesure. */
  estimate: number;
  /** Sélecteur d'une rangée rendue, enfant direct du conteneur (`:scope > .card`). */
  item: string;
  /** Éléments de la liste, dans l'ordre, et combien par rangée. */
  ids: readonly string[];
  perRow: number;
}

interface Layout {
  size: number;
  gap: number;
  origin: number;
  view: number;
}

/** Écart de hauteur à partir duquel c'est une autre taille de jaquette, pas la fenêtre qu'on étire. */
const RESIZED = 0.15;

/** Dernières mesures par sorte de rangée : une page rouverte tombe juste dès son premier rendu. */
const layouts = new Map<string, Layout>();

/** Ancêtre qui défile (`.scroll` de l'app), sinon la page. */
function scrollParent(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  }
  return document.scrollingElement as HTMLElement;
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.5;

/**
 * Rangées à rendre d'une grille ou d'une liste longue : celles qui touchent l'écran plus une hauteur
 * d'écran de marge de chaque côté, et la rangée `keep`. Hauteurs mesurées sur le DOM (première rangée
 * rendue, écart du conteneur), relues à chaque rendu et quand le conteneur change
 * de taille. Le plan suit le défilement : nouveau rendu seulement quand les rangées changent, fait avant
 * l'affichage de l'image suivante pour ne jamais montrer de vide.
 */
export function useVirtualRows(ref: RefObject<HTMLElement | null>, o: Options): Segment[] | null {
  const kind = `${o.item} ${Math.round(o.estimate)}`;
  const known = layouts.get(kind);
  const [size, setSize] = useState(known?.size ?? 0);
  const [gap, setGap] = useState(known?.gap ?? 0);
  const [range, setRange] = useState<[number, number]>(() => (known ? onScreen({ count: o.count, size: known.size, gap: known.gap }, -known.origin, known.view) : [0, 0]));
  const [last, setLast] = useState({ ids: o.ids, estimate: o.estimate, perRow: o.perRow });
  const shown = useRef(range);
  /** Haut de la rangée 0 dans le contenu de l'ancêtre qui défile. */
  const origin = useRef(known?.origin ?? 0);
  const scroller = useRef<HTMLElement | null>(null);
  const later = useRef(0);

  const rows: Rows = {
    count: o.count,
    size: size || o.estimate,
    gap,
  };
  if (last.ids !== o.ids || last.estimate !== o.estimate || last.perRow !== o.perRow) {
    setLast({ ids: o.ids, estimate: o.estimate, perRow: o.perRow });
    const resized = Math.abs(o.estimate / last.estimate - 1) > RESIZED;
    const part = (ids: readonly string[], perRow: number) => ids.slice(range[0] * perRow, (range[1] + 1) * perRow);
    const el = scroller.current;
    if (el && o.enabled && (resized || mostlyNew(part(last.ids, last.perRow), part(o.ids, o.perRow)))) {
      if (resized) {
        rows.size = known?.size ?? o.estimate;
        setSize(rows.size);
      }
      setRange(onScreen(rows, el.scrollTop - origin.current, el.clientHeight));
    }
  }
  const segments = o.enabled ? plan(rows, range, o.keep >= 0 ? [o.keep] : []) : null;
  const live = useRef({ rows, segments, range, kind, o });
  live.current = { rows, segments, range, kind, o };

  /**
   * Rangées à rendre. Celles à l'écran le sont tout de suite (`sync` : pendant un défilement, avant que
   * l'image soit peinte), la marge autour juste après l'image suivante, sans bloquer.
   */
  const update = useCallback((sync: boolean) => {
    const el = scroller.current;
    const { rows, o } = live.current;
    if (!el || !o.enabled) return;
    const top = el.scrollTop - origin.current;
    const view = el.clientHeight;
    const next = nextRange(rows, shown.current, top, view);
    if (next[0] === shown.current[0] && next[1] === shown.current[1]) return;
    const seen = onScreen(rows, top, view);
    const ready = covers(shown.current, seen);
    if (sync && ready) {
      shown.current = next;
      startTransition(() => setRange(next));
      return;
    }
    if (!ready) {
      shown.current = seen;
      if (sync) flushSync(() => setRange(seen));
      else setRange(seen);
    }
    later.current ||= requestAnimationFrame(() => {
      later.current = window.setTimeout(() => {
        later.current = 0;
        update(true);
      });
    });
  }, []);

  /** Relit les hauteurs et la position de la rangée 0, puis les rangées à rendre. */
  const measure = useCallback(() => {
    const box = ref.current;
    const { rows, segments, range, kind, o } = live.current;
    if (!box || !o.enabled) return;
    if (!later.current) shown.current = range;
    const el = (scroller.current ??= scrollParent(box));
    const first = box.querySelector<HTMLElement>(o.item);
    // Hauteurs fractionnaires (largeur de colonne × 1,5) : `offsetHeight` arrondi dériverait sur des centaines de rangées.
    const h = first ? first.getBoundingClientRect().height : 0;
    if (h && Math.abs(h - rows.size) > 0.01) setSize(h);
    const g = parseFloat(getComputedStyle(box).rowGap) || 0;
    if (!near(g, rows.gap)) setGap(g);
    const firstRow = segments?.find((s) => s.kind === "rows");
    if (first && firstRow?.kind === "rows") {
      const y = first.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      origin.current = y - rowTop({ ...rows, size: h || rows.size, gap: g }, firstRow.first);
      layouts.set(kind, { size: h || rows.size, gap: g, origin: origin.current, view: el.clientHeight });
    }
    update(false);
  }, [ref, update]);

  // Après chaque rendu : hauteurs, position, rangées (un écart = nouveau rendu avant l'affichage).
  useLayoutEffect(() => {
    measure();
  });

  // Défilement et changements de taille (fenêtre, colonnes).
  useEffect(() => {
    const box = ref.current;
    if (!o.enabled || !box) return;
    const el = (scroller.current ??= scrollParent(box));
    const onScroll = () => update(true);
    let frame = 0;
    const onResize = () => {
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(onResize);
    ro.observe(el);
    ro.observe(box);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(later.current);
      clearTimeout(later.current);
      later.current = 0;
    };
  }, [o.enabled, ref, update, measure]);

  return segments;
}
