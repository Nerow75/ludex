import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import type { Game } from "../lib/api";
import { t } from "../lib/i18n";
import { closePage, openPage, slideIn } from "../lib/pageMotion";
import { cardKey } from "../lib/versions";
import { ChevronLeftIcon, ChevronRightIcon } from "./Icons";

const PARTS = ".strip__head, .strip__stats, .pickup, .strip__body";

interface Props {
  game: Game;
  from: string;
  previous: Game | null;
  next: Game | null;
  moving: boolean;
  leaving: boolean;
  source: () => Element | null;
  onStep: (delta: 1 | -1) => void;
  onBack: () => void;
  onLeft: () => void;
  children: ReactNode;
}

export function GamePage({ game, from, previous, next, moving, leaving, source, onStep, onBack, onLeft, children }: Props) {
  const page = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  const forward = useRef(true);
  const key = cardKey(game);
  const text = t.fiche.page;

  useLayoutEffect(() => {
    const el = page.current;
    const before = shown.current;
    if (!el || before === key) return;
    shown.current = key;
    el.scrollTop = 0;
    const parts = el.querySelectorAll(PARTS);
    if (before === null) openPage(el, source(), parts);
    else slideIn(parts, forward.current ? "left" : "right");
    if (before === null || document.activeElement === document.body) el.querySelector<HTMLElement>(".btn-play")?.focus({ preventScroll: true });
  }, [key]);

  useEffect(() => {
    const el = page.current;
    if (!leaving || !el) return;
    let alive = true;
    closePage(el, source()).then(() => alive && onLeft());
    return () => {
      alive = false;
    };
  }, [leaving]);

  const step = (delta: 1 | -1) => {
    forward.current = delta > 0;
    onStep(delta);
  };

  return (
    <div
      className={`sheet ${moving || leaving ? "is-moving" : ""}`}
      ref={page}
      inert={leaving}
      onScroll={(e) => e.currentTarget.toggleAttribute("data-scrolled", e.currentTarget.scrollTop > 8)}
    >
      <div className="sheet__veil" aria-hidden />
      <nav className="sheet__nav" data-nav-zone="nav" data-tauri-drag-region aria-label={text.label}>
        <button type="button" className="btn-ghost" data-nav title={text.backTitle} onClick={onBack}><ChevronLeftIcon />{from}</button>
        {(previous || next) && (
          <span className="sheet__steps">
            <button type="button" className="btn-icon" data-nav data-step="-1" disabled={!previous} aria-label={text.previous(previous?.title ?? null)} title={text.previous(previous?.title ?? null)} onClick={() => step(-1)}><ChevronLeftIcon /></button>
            <button type="button" className="btn-icon" data-nav data-step="1" disabled={!next} aria-label={text.next(next?.title ?? null)} title={text.next(next?.title ?? null)} onClick={() => step(1)}><ChevronRightIcon /></button>
          </span>
        )}
      </nav>
      {children}
    </div>
  );
}
