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

function tempo(el: Element): { duration: number; easing: string } {
  const style = getComputedStyle(el);
  return { duration: parseFloat(style.getPropertyValue("--lx-dur-4")), easing: style.getPropertyValue("--lx-ease").trim() };
}

export function slideIn(parts: Iterable<Element>, move: PageMove) {
  if (reducedMotion()) return;
  for (const part of parts) part.animate([{ opacity: 0, translate: START[move] }, { opacity: 1, translate: "0 0" }], tempo(part));
}

export function pageIn(page: Element, move: PageMove) {
  slideIn([...page.children].filter((part) => !part.matches(".page-tools")), move);
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function flight(from: Box, to: Box): { x: number; y: number; scale: number } | null {
  if (!from.width || !from.height || !to.width || !to.height) return null;
  const hidden = from.left >= to.left + to.width || from.left + from.width <= to.left || from.top >= to.top + to.height || from.top + from.height <= to.top;
  if (hidden) return null;
  return {
    x: to.left + to.width / 2 - (from.left + from.width / 2),
    y: to.top + to.height / 2 - (from.top + from.height / 2),
    scale: Math.max(to.width / from.width, to.height / from.height),
  };
}

function fly(page: HTMLElement, source: Element | null, back: boolean): Promise<unknown> | null {
  const area = page.getBoundingClientRect();
  const box = source?.getBoundingClientRect();
  const path = box && flight(box, area);
  if (!source || !box || !path) return null;
  const frame = document.createElement("div");
  frame.className = "flight";
  frame.inert = true;
  Object.assign(frame.style, { left: `${area.left}px`, top: `${area.top}px`, width: `${area.width}px`, height: `${area.height}px` });
  const ghost = source.cloneNode(true) as HTMLElement;
  Object.assign(ghost.style, {
    left: `${box.left - area.left}px`,
    top: `${box.top - area.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    borderRadius: getComputedStyle(source.closest("button") ?? source).borderRadius,
  });
  frame.append(ghost);
  page.after(frame);
  const near = { transform: "none", opacity: 1 };
  const far = { transform: `translate(${path.x}px, ${path.y}px) scale(${path.scale})`, opacity: 0 };
  const steps = back ? [far, { opacity: 1, offset: 0.5 }, near] : [near, { opacity: 1, offset: 0.2 }, far];
  return ghost.animate(steps, tempo(page)).finished.catch(() => {}).finally(() => frame.remove());
}

export function openPage(page: HTMLElement, source: Element | null, parts: Iterable<Element>) {
  if (reducedMotion()) return;
  const { duration, easing } = tempo(page);
  fly(page, source, false);
  page.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration / 2, easing });
  slideIn(parts, "rise");
}

export async function closePage(page: HTMLElement, source: Element | null) {
  if (reducedMotion()) return;
  const { duration, easing } = tempo(page);
  const flown = fly(page, source, true);
  const faded = page.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration / 2, easing, fill: "forwards" }).finished.catch(() => {});
  await Promise.all([flown, faded]);
}
