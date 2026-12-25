export interface Stop {
  id: string;
  top: number;
}

export interface Trail {
  back: readonly Stop[];
  ahead: readonly Stop[];
}

export type TrailWay = "back" | "ahead";

export const NO_TRAIL: Trail = { back: [], ahead: [] };

const LONGEST = 50;

export const leaveFor = (trail: Trail, from: Stop): Trail => ({ back: [...trail.back, from].slice(-LONGEST), ahead: [] });

export function walk(trail: Trail, way: TrailWay, here: Stop, exists: (id: string) => boolean): { trail: Trail; to: Stop } | null {
  const other = way === "back" ? "ahead" : "back";
  const left = [...trail[way]];
  for (let to = left.pop(); to; to = left.pop()) {
    if (to.id === here.id || !exists(to.id)) continue;
    return { trail: { ...trail, [way]: left, [other]: [...trail[other], here] }, to };
  }
  return null;
}

export const wayOfButton = (button: number): TrailWay | null => (button === 3 ? "back" : button === 4 ? "ahead" : null);

export const wayOfKey = (e: { key: string; altKey: boolean; ctrlKey: boolean; shiftKey: boolean; metaKey: boolean }): TrailWay | null =>
  !e.altKey || e.ctrlKey || e.shiftKey || e.metaKey ? null : e.key === "ArrowLeft" ? "back" : e.key === "ArrowRight" ? "ahead" : null;
