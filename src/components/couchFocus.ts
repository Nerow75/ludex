import { scrollBehavior } from "../lib/accessibility";

export function reveal(el: HTMLElement) {
  const area = el.closest<HTMLElement>("[data-scroll]");
  if (!area) return;
  const margin = parseFloat(getComputedStyle(area).paddingTop) || 0;
  const top = el.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop;
  const high = top - margin;
  const low = top + el.offsetHeight + margin - area.clientHeight;
  const y = high < area.scrollTop ? high : low > area.scrollTop ? low : null;
  if (y !== null) area.scrollTo({ top: y, behavior: scrollBehavior() });
}
