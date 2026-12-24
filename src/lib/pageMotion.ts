import { reducedMotion } from "./accessibility";
import { sectionOf, type Section } from "./sections";

export type PageMove = "rise" | "left" | "right";

export function pageMove(sections: readonly Section[], from: string, to: string): PageMove {
  const screens = sectionOf(sections, to)?.screens;
  const before = screens?.findIndex((s) => s.id === from) ?? -1;
  if (!screens || before < 0) return "rise";
  return screens.findIndex((s) => s.id === to) > before ? "left" : "right";
}

const START: Record<PageMove, string> = {
  rise: "0 var(--lx-space-4)",
  left: "var(--lx-space-8) 0",
  right: "calc(var(--lx-space-8) * -1) 0",
};

export function pageIn(page: Element, move: PageMove) {
  if (reducedMotion()) return;
  const style = getComputedStyle(page);
  const duration = parseFloat(style.getPropertyValue("--lx-dur-4"));
  const easing = style.getPropertyValue("--lx-ease").trim();
  for (const part of page.children) {
    if (part.matches(".page-head")) continue;
    part.animate([{ opacity: 0, translate: START[move] }, { opacity: 1, translate: "0 0" }], { duration, easing });
  }
}
