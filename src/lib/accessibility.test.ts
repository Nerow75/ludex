import { describe, expect, it } from "vitest";
import { knownMotion, knownTextSize, motionReduced, nextTextSize } from "./accessibility";

describe("taille du texte", () => {
  it("passe à la taille voisine et s'arrête aux deux bouts", () => {
    expect(nextTextSize("100", "bigger")).toBe("115");
    expect(nextTextSize("200", "bigger")).toBe("200");
    expect(nextTextSize("150", "smaller")).toBe("130");
    expect(nextTextSize("100", "smaller")).toBe("100");
  });

  it("revient à 100 %", () => {
    expect(nextTextSize("175", "reset")).toBe("100");
  });

  it("remplace une valeur inconnue par la taille normale", () => {
    expect(knownTextSize("900")).toBe("100");
    expect(knownTextSize(undefined)).toBe("100");
    expect(knownTextSize("130")).toBe("130");
  });
});

describe("animations", () => {
  it("suit Windows sauf si Ludex demande de les réduire", () => {
    expect(motionReduced("system", false)).toBe(false);
    expect(motionReduced("system", true)).toBe(true);
    expect(motionReduced("reduced", false)).toBe(true);
  });

  it("remplace une valeur inconnue par le réglage de Windows", () => {
    expect(knownMotion("fast")).toBe("system");
    expect(knownMotion(null)).toBe("system");
    expect(knownMotion("reduced")).toBe("reduced");
  });
});
