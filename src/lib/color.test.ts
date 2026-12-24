import { describe, expect, it } from "vitest";
import { logoTone } from "./color";

const pixels = (...groups: [number, number, number, number, number][]) =>
  groups.flatMap(([count, r, g, b, a]) => Array.from({ length: count }, () => [r, g, b, a]).flat());

describe("logoTone", () => {
  it("reconnaît un logo noir, même avec un détail de couleur", () => {
    expect(logoTone(pixels([90, 0, 0, 0, 255], [10, 200, 30, 30, 255]))).toBe("dark");
  });

  it("reconnaît un logo clair, blanc ou jaune", () => {
    expect(logoTone(pixels([100, 255, 255, 255, 255]))).toBe("light");
    expect(logoTone(pixels([100, 240, 230, 20, 255]))).toBe("light");
  });

  it("laisse tel quel un logo qui se lit sur les deux fonds", () => {
    expect(logoTone(pixels([50, 255, 255, 255, 255], [50, 0, 0, 0, 255]))).toBe("mixed");
    expect(logoTone(pixels([100, 30, 120, 220, 255]))).toBe("mixed");
  });

  it("ignore les pixels transparents et une image vide", () => {
    expect(logoTone(pixels([500, 0, 0, 0, 0], [20, 255, 255, 255, 255]))).toBe("light");
    expect(logoTone([])).toBe("mixed");
  });
});
