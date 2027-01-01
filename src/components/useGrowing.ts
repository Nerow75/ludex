import { startTransition, useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { firstPage, type Cell } from "../lib/virtual";

const STEP = 120;
const AHEAD = "1600px 0px";

export function useGrowing(total: number, step = STEP, cell?: Cell): { shown: number; more: RefObject<HTMLDivElement | null>; showAtLeast: (count: number) => void } {
  const [limit, setLimit] = useState(() => (cell ? firstPage(window.innerWidth, window.innerHeight, cell, step) : step));
  const more = useRef<HTMLDivElement>(null);
  const left = limit < total;

  useEffect(() => {
    const el = more.current;
    if (!el || !left) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && startTransition(() => setLimit((n) => (n < step ? step : n + step))), {
      root: el.closest(".scroll"),
      rootMargin: AHEAD,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [left, limit, step]);

  const showAtLeast = useCallback((count: number) => setLimit((n) => Math.max(n, count)), []);
  return { shown: Math.min(limit, total), more, showAtLeast };
}
