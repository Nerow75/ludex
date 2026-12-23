import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t } from "../lib/i18n";
import { stepPage, storyAction } from "../lib/story";
import { ChevronLeftIcon, ChevronRightIcon } from "./Icons";

interface Props {
  label: string;
  count: number;
  pageMs: number;
  tint: (index: number) => string;
  busy: boolean;
  message: string | null;
  backdrop: (index: number) => ReactNode;
  children: (index: number, reduced: boolean) => ReactNode;
  tools: (index: number) => ReactNode;
  onPage?: (index: number) => void;
  onClose: () => void;
}

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function StoryShell({ label, count, pageMs, tint, busy, message, backdrop, children, tools, onPage, onClose }: Props) {
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = useMemo(reducedMotion, []);
  const root = useRef<HTMLDivElement>(null);
  const index = Math.min(at, Math.max(0, count - 1));

  const move = useCallback(
    (action: "next" | "prev") => {
      const next = stepPage(index, count, action);
      if (next === null) return onClose();
      setAt(next);
      onPage?.(next);
    },
    [index, count, onClose, onPage],
  );
  const moveRef = useRef(move);
  moveRef.current = move;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.altKey && e.key === "F4") return;
      const onButton = document.activeElement instanceof HTMLButtonElement && root.current?.contains(document.activeElement);
      if (e.key === "Tab") {
        e.preventDefault();
        const buttons = Array.from(root.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
        if (!buttons.length) return;
        const from = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = from < 0 ? (e.shiftKey ? buttons.length - 1 : 0) : (from + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
        buttons[next].focus();
        return;
      }
      if (e.key === "Enter" && onButton) return;
      e.preventDefault();
      if (e.repeat && e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const action = storyAction(e.key);
      if (action === "close") closeRef.current();
      else if (action === "pause") setPaused((p) => !p);
      else if (action) moveRef.current(action);
    };
    window.addEventListener("keydown", onKey, true);
    document.documentElement.classList.add("has-story");
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.documentElement.classList.remove("has-story");
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  const last = index === count - 1;
  const running = !reduced && !paused && !busy && !last && count > 0;
  const ts = t.activity.story;
  const style = { "--art-tint": tint(index), "--story-ms": `${pageMs}ms` } as CSSProperties;

  return createPortal(
    <div
      ref={root}
      className={`story${reduced ? " is-reduced" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      style={style}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {backdrop(index)}

      <button type="button" className="story__side story__side--prev" aria-label={ts.prevPage} disabled={index === 0} onClick={() => move("prev")}>
        <ChevronLeftIcon />
      </button>

      <div
        className="story__frame"
        onClick={(e) => {
          if (count === 0) return;
          const box = e.currentTarget.getBoundingClientRect();
          move(e.clientX - box.left < box.width * 0.3 ? "prev" : "next");
        }}
      >
        {children(index, reduced)}
        <div className="story__progress" aria-hidden>
          {Array.from({ length: count }, (_, i) => (
            <span key={i} className={i < index ? "is-done" : i === index ? "is-current" : ""}>
              {i === index && (
                <i
                  key={`${index}-${reduced}`}
                  className={running ? "is-running" : reduced || last ? "is-full" : "is-paused"}
                  onAnimationEnd={() => move("next")}
                />
              )}
            </span>
          ))}
        </div>
      </div>

      <button type="button" className="story__side story__side--next" aria-label={last ? ts.close : ts.nextPage} disabled={count === 0} onClick={() => move("next")}>
        <ChevronRightIcon />
      </button>

      <div className="story__tools">
        {count > 0 && (
          <span className="story__count">
            {index + 1} / {count}
          </span>
        )}
        {!reduced && count > 0 && (
          <button type="button" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
            {paused ? ts.resume : ts.pause}
          </button>
        )}
        {count > 0 && tools(index)}
        <button type="button" onClick={onClose}>
          {ts.closeButton}
        </button>
      </div>
      <p className="story__message" role="status">
        {message ?? (reduced ? ts.hintReduced : ts.hint)}
      </p>
    </div>,
    document.body,
  );
}
