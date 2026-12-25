import type { AudioOutput, ScreenChoices, ScreenPrefs } from "./api";

export const HDR_CHOICES = ["keep", "on", "off"] as const;
export type HdrChoice = (typeof HDR_CHOICES)[number];

export const hdrChoice = (prefs: ScreenPrefs): HdrChoice => (prefs.hdr === undefined ? "keep" : prefs.hdr ? "on" : "off");

export function withHdr(prefs: ScreenPrefs, choice: HdrChoice): ScreenPrefs {
  return { ...prefs, hdr: choice === "keep" ? undefined : choice === "on" };
}

export interface Listed<T> {
  value: T;
  missing: boolean;
}

export function rateList({ prefs, rates }: Pick<ScreenChoices, "prefs" | "rates">): Listed<number>[] {
  const all = prefs.rate === undefined || rates.includes(prefs.rate) ? rates : [...rates, prefs.rate];
  return [...all].sort((a, b) => b - a).map((value) => ({ value, missing: !rates.includes(value) }));
}

export function outputList({ prefs, outputs }: Pick<ScreenChoices, "prefs" | "outputs">): Listed<AudioOutput>[] {
  const listed = outputs.map((value) => ({ value, missing: false }));
  const chosen = prefs.output;
  return !chosen || outputs.some((o) => o.id === chosen.id) ? listed : [...listed, { value: chosen, missing: true }];
}

export const canSetHdr = ({ prefs, hdr }: Pick<ScreenChoices, "prefs" | "hdr">): boolean => hdr !== null || prefs.hdr !== undefined;
