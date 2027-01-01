import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { fittingItems } from "../lib/libraryBar";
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

export function FilterRow<T extends string>({ label, items, active, none, nav, onPick }: Props<T>) {
  const rowRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<number[]>(() => items.map((_, i) => i));
  const activeIndex = items.findIndex((i) => i.id === active);
  const signature = items.map((i) => `${i.label} ${i.count}`).join("|");

  useLayoutEffect(() => {
    const row = rowRef.current;
    const ghost = ghostRef.current;
    if (!row || !ghost) return;
    const fit = () => {
      const cells = [...ghost.children].map((el) => el.getBoundingClientRect().width);
      const more = cells.pop() ?? 0;
      const style = getComputedStyle(ghost);
      const frame = ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce((sum, k) => sum + (parseFloat(style[k as "paddingLeft"]) || 0), 0);
      const next = fittingItems(cells, parseFloat(style.columnGap) || 0, row.clientWidth - frame, more, activeIndex);
      setShown((prev) => (prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(row);
    ro.observe(ghost);
    return () => ro.disconnect();
  }, [signature, activeIndex]);

  const visible = shown.filter((i) => i < items.length);
  const hidden = items.filter((_, i) => !visible.includes(i));
  const content = (i: Item<T>) => i.id === active
    ? <>{i.icon}<span className="filter-row__name">{i.label}</span> <em>{i.count}</em><CloseIcon /></>
    : <>{i.icon}<span className="sr-only">{i.label}, </span><em>{i.count}</em></>;
  return (
    <div className="filter-row" ref={rowRef}>
      <div className="seg filter-row__ghost" ref={ghostRef} aria-hidden="true">
        {items.map((i) => <button key={i.id} type="button" tabIndex={-1}>{content(i)}</button>)}
        <button type="button" tabIndex={-1} className="filter-row__more">{t.app.bar.more(items.length)}</button>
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
