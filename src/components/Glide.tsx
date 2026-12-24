import { useLayoutEffect, useRef } from "react";
import { reducedMotion } from "../lib/accessibility";

interface Spot {
  left: number;
  top: number;
  width: number;
  height: number;
}

const spots = new Map<string, Spot>();

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function Glide({ group, className }: { group: string; className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const placed = useRef<string | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const frame = el?.closest("[data-glide]");
    if (!el || !frame || placed.current === group) return;
    placed.current = group;
    const here = el.getBoundingClientRect();
    const from = frame.getBoundingClientRect();
    const now: Spot = { left: here.left - from.left + frame.scrollLeft, top: here.top - from.top + frame.scrollTop, width: here.width, height: here.height };
    const last = spots.get(group);
    spots.set(group, now);
    if (!last || (last.left === now.left && last.top === now.top) || reducedMotion()) return;
    el.animate(
      [
        { translate: `${last.left - now.left}px ${last.top - now.top}px`, width: `${last.width}px`, height: `${last.height}px` },
        { translate: "0 0", width: `${now.width}px`, height: `${now.height}px` },
      ],
      { duration: parseFloat(token("--lx-dur-4")), easing: token("--lx-ease") },
    );
  }, [group]);
  return <span ref={ref} className={className} aria-hidden="true" />;
}
