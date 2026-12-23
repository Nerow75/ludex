import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

const STEP = 120;
const AHEAD = "1600px 0px";

export function useGrowing(total: number, step = STEP): { shown: number; more: RefObject<HTMLDivElement | null>; showAtLeast: (count: number) => void } {
  const [limit, setLimit] = useState(step);
  const more = useRef<HTMLDivElement>(null);
  const left = limit < total;

  useEffect(() => {
    const el = more.current;
    if (!el || !left) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setLimit((n) => n + step), {
      root: el.closest(".scroll"),
      rootMargin: AHEAD,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [left, limit, step]);

  const showAtLeast = useCallback((count: number) => setLimit((n) => Math.max(n, count)), []);
  return { shown: Math.min(limit, total), more, showAtLeast };
}
