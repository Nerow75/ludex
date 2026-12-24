import { describe, expect, it } from "vitest";
import type { AudioOutput } from "./api";
import { canSetHdr, hdrChoice, outputList, rateList, withHdr } from "./screen";

const casque: AudioOutput = { id: "casque", name: "Casque" };
const tele: AudioOutput = { id: "tele", name: "Télé" };

describe("écran et son d'un jeu", () => {
  it("lit et change le HDR sans toucher au reste", () => {
    expect([{}, { hdr: true }, { hdr: false }].map(hdrChoice)).toEqual(["keep", "on", "off"]);
    expect(withHdr({ rate: 144 }, "on")).toEqual({ rate: 144, hdr: true });
    expect(hdrChoice(withHdr({ hdr: true }, "keep"))).toBe("keep");
    expect(withHdr({ hdr: true }, "off").hdr).toBe(false);
  });

  it("range les fréquences de la plus haute à la plus basse", () => {
    expect(rateList({ prefs: {}, rates: [60, 144, 120] }).map((r) => r.value)).toEqual([144, 120, 60]);
  });

  it("garde une fréquence choisie que l'écran ne propose plus", () => {
    expect(rateList({ prefs: { rate: 165 }, rates: [60, 144] })).toEqual([
      { value: 165, missing: true },
      { value: 144, missing: false },
      { value: 60, missing: false },
    ]);
  });

  it("garde une sortie audio choisie mais débranchée", () => {
    expect(outputList({ prefs: { output: tele }, outputs: [casque] })).toEqual([
      { value: casque, missing: false },
      { value: tele, missing: true },
    ]);
    expect(outputList({ prefs: { output: casque }, outputs: [casque, tele] }).every((o) => !o.missing)).toBe(true);
  });

  it("propose le HDR si l'écran l'a, ou s'il est déjà réglé", () => {
    expect(canSetHdr({ prefs: {}, hdr: false })).toBe(true);
    expect(canSetHdr({ prefs: {}, hdr: null })).toBe(false);
    expect(canSetHdr({ prefs: { hdr: true }, hdr: null })).toBe(true);
  });
});
