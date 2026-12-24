import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { formatNumber } from "../lib/i18n";
import type { SectionScreen } from "../lib/sections";
import { Glide } from "./Glide";

export const PageToolsSlot = createContext<HTMLElement | null>(null);

export function PageTools({ children }: { children: ReactNode }) {
  const slot = useContext(PageToolsSlot);
  return slot && createPortal(children, slot);
}

interface Props {
  title: string;
  screens: readonly SectionScreen[];
  active: string;
  counts: Readonly<Record<string, number>>;
  onSelect: (id: string) => void;
  onSlot: (slot: HTMLElement | null) => void;
}

export function PageHead({ title, screens, active, counts, onSelect, onSlot }: Props) {
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !tab) return;
    row.scrollLeft = Math.min(tab.offsetLeft, Math.max(row.scrollLeft, tab.offsetLeft + tab.offsetWidth - row.clientWidth));
  }, [active]);
  return (
    <div className="bar page-head" data-nav-2d>
      <h2>{title}</h2>
      <div ref={tabs} className="seg tabs" role="group" aria-label={title} data-tools data-glide>
        {screens.map((s) => (
          <button key={s.id} type="button" className="tabs__tab" data-nav data-screen={s.id} aria-current={s.id === active ? "page" : undefined} onClick={() => s.id !== active && onSelect(s.id)}>
            {s.id === active && <Glide group={`tabs:${screens[0].id}`} className="tabs__pill" />}
            {s.label}
            {counts[s.id] !== undefined && <em><span className="sr-only">, </span>{formatNumber(counts[s.id])}</em>}
          </button>
        ))}
      </div>
      <div className="page-head__tools" ref={onSlot} />
    </div>
  );
}
