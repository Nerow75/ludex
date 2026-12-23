import type { TextStep } from "./shortcuts";

export type TextSize = "100" | "115" | "130" | "150" | "175" | "200";
export const TEXT_SIZES: readonly TextSize[] = ["100", "115", "130", "150", "175", "200"];
export type Motion = "system" | "reduced";
export const MOTIONS: readonly Motion[] = ["system", "reduced"];

export const knownTextSize = (value: unknown): TextSize => TEXT_SIZES.find((size) => size === value) ?? "100";
export const knownMotion = (value: unknown): Motion => MOTIONS.find((motion) => motion === value) ?? "system";

export function nextTextSize(current: TextSize, step: TextStep): TextSize {
  if (step === "reset") return "100";
  const at = TEXT_SIZES.indexOf(current) + (step === "bigger" ? 1 : -1);
  return TEXT_SIZES[Math.min(Math.max(at, 0), TEXT_SIZES.length - 1)];
}

export const motionReduced = (motion: Motion, windowsReduced: boolean) => motion === "reduced" || windowsReduced;

export const reducedMotion = () => document.documentElement.dataset.motion === "reduced";
export const scrollBehavior = (): ScrollBehavior => (reducedMotion() ? "auto" : "smooth");
