import { useEffect, useRef, useState } from "react";

const START = 6;
const EDGE = 64;
const SCROLL = 14;

export interface CardDrag {
  id: string;
  over: string | null;
  x: number;
  y: number;
}

interface Grabbed {
  button: number;
  pointerType: string;
  clientX: number;
  clientY: number;
  currentTarget: EventTarget | null;
}

export function useCardDrag(zone: string, onDrop: (id: string, over: string) => void) {
  const [drag, setDrag] = useState<CardDrag | null>(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const grab = (id: string) => (e: Grabbed) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const from = { x: e.clientX, y: e.clientY };
    const scroller = (e.currentTarget as Element).closest<HTMLElement>(".scroll");
    let at: CardDrag | null = null;
    let frame = 0;

    const zoneAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>(`[${zone}]`)?.getAttribute(zone) ?? null;
    const follow = (x: number, y: number) => {
      at = { id, x, y, over: zoneAt(x, y) };
      setDrag(at);
    };
    const edgeScroll = () => {
      if (at && scroller) {
        const box = scroller.getBoundingClientRect();
        const by = at.x < box.left ? 0 : at.y < box.top + EDGE ? -SCROLL : at.y > box.bottom - EDGE ? SCROLL : 0;
        if (by) {
          scroller.scrollBy(0, by);
          follow(at.x, at.y);
        }
      }
      frame = requestAnimationFrame(edgeScroll);
    };
    const move = (ev: globalThis.PointerEvent) => {
      if (!at && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < START) return;
      if (!at) frame = requestAnimationFrame(edgeScroll);
      follow(ev.clientX, ev.clientY);
    };
    const end = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("blur", end);
      window.removeEventListener("keydown", key, true);
      stop.current = null;
      setDrag(null);
    };
    const up = () => {
      const done = at;
      end();
      if (!done) return;
      const swallow = (ev: Event) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, true));
      if (done.over) drop.current(done.id, done.over);
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !at) return;
      ev.preventDefault();
      ev.stopPropagation();
      end();
    };
    stop.current?.();
    stop.current = end;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
    window.addEventListener("blur", end);
    window.addEventListener("keydown", key, true);
  };

  return { drag, grab };
}
