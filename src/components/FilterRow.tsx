import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { fittingItems, widthKey, zeros } from "../lib/libraryBar";
import { t } from "../lib/i18n";
import { CloseIcon } from "./Icons";

interface Item<T extends string> {
  id: T;
  label: string;
  count: string;
  icon: ReactNode;
}

interface Props<T extends string> {
  label: string;
  items: Item<T>[];
  active: T;
  /** Valeur « aucun filtre » : jamais dans `items`, reprise en recliquant le logo choisi. */
  none: T;
  nav?: boolean;
  onPick: (id: T) => void;
}

interface Frame {
  gap: number;
  edges: number;
}

const widths = new Map<string, number>();
let frame: Frame | null = null;
let rowWidth = 0;

const EDGES = ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"] as const;

function readGhost(ghost: HTMLElement, keys: readonly string[]) {
  [...ghost.children].forEach((el, i) => widths.set(keys[i], el.getBoundingClientRect().width));
  const style = getComputedStyle(ghost);
  frame = { gap: parseFloat(style.columnGap) || 0, edges: EDGES.reduce((sum, k) => sum + (parseFloat(style[k]) || 0), 0) };
}

export function FilterRow<T extends string>({ label, items, active, none, nav, onPick }: Props<T>) {
  const rowRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(rowWidth);
  const [, remeasured] = useState(0);
  const moreText = t.app.bar.more(items.length);
  const keys = [...items.map((i) => widthKey(i.count, i.id === active ? i.label : null)), widthKey(moreText, null)];
  const latest = useRef(keys);
  latest.current = keys;
  const unknown = !frame || keys.some((k) => !widths.has(k));

  useLayoutEffect(() => {
    if (!unknown || !ghostRef.current) return;
    readGhost(ghostRef.current, keys);
    remeasured((n) => n + 1);
  });

  useLayoutEffect(() => {
    const row = rowRef.current!;
    const ghost = ghostRef.current!;
    const sample = ghost.lastElementChild!;
    const resized = () => {
      const width = sample.getBoundingClientRect().width;
      if (width && Math.abs(width - (widths.get(latest.current[latest.current.length - 1]) ?? width)) > 0.1) {
        widths.clear();
        readGhost(ghost, latest.current);
        remeasured((n) => n + 1);
      }
      if (!row.clientWidth) return;
      rowWidth = row.clientWidth;
      setRoom(rowWidth);
    };
    if (!rowWidth) resized();
    const ro = new ResizeObserver(() => flushSync(resized));
    ro.observe(row);
    ro.observe(sample);
    return () => ro.disconnect();
  }, []);

  const visible = unknown || !room
    ? items.map((_, i) => i)
    : fittingItems(keys.slice(0, -1).map((k) => widths.get(k)!), frame!.gap, room - frame!.edges, widths.get(keys[items.length])!, items.findIndex((i) => i.id === active));
  const hidden = items.filter((_, i) => !visible.includes(i));
  const content = (i: Item<T>, count = i.count) => i.id === active
    ? <>{i.icon}<span className="filter-row__name">{i.label}</span> <em>{count}</em><CloseIcon /></>
    : <>{i.icon}<span className="sr-only">{i.label}, </span><em>{count}</em></>;
  return (
    <div className="filter-row" ref={rowRef}>
      <div className="seg filter-row__ghost" ref={ghostRef} aria-hidden="true">
        {items.map((i) => <button key={i.id} type="button" tabIndex={-1}>{content(i, zeros(i.count))}</button>)}
        <button type="button" tabIndex={-1} className="filter-row__more">{zeros(moreText)}</button>
      </div>
      <div className="seg" role="group" aria-label={label}>
        {visible.map((n) => {
          const i = items[n];
          return (
            <button key={i.id} type="button" aria-pressed={i.id === active} title={i.id === active ? t.app.bar.allLaunchers : i.label} data-nav={nav || undefined} onClick={() => onPick(i.id === active ? none : i.id)}>
              {content(i)}
            </button>
          );
        })}
        {hidden.length > 0 && (
          <select
            className="filter-row__more"
            value=""
            aria-label={t.app.bar.moreLabel}
            title={t.app.bar.moreLabel}
            data-nav-pad={nav || undefined}
            onChange={(e) => onPick(e.target.value as T)}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <option value="" hidden>{t.app.bar.more(hidden.length)}</option>
            {hidden.map((i) => (
              <option key={i.id} value={i.id}>{i.label} ({i.count})</option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
