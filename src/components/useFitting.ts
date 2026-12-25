import { useLayoutEffect, useState, type RefObject } from "react";

export function useFitting(root: RefObject<HTMLElement | null>, count: (width: number) => number): number {
  const [fitting, setFitting] = useState(0);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => setFitting(count(el.clientWidth));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [root, count]);
  return fitting;
}
