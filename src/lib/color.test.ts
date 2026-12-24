import { describe, expect, it } from "vitest";
import { ambientFromImage, ambientStyle, keepAmbient, knownAmbient, logoTone } from "./color";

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

describe("couleur d'une jaquette", () => {
  it("est retenue : l'image n'est pas relue", async () => {
    expect(knownAmbient("a.jpg")).toBeNull();
    keepAmbient("a.jpg", "hsl(10 60% 66%)");
    expect(knownAmbient("a.jpg")).toBe("hsl(10 60% 66%)");
    await expect(ambientFromImage("a.jpg")).resolves.toBe("hsl(10 60% 66%)");
  });

  it("oublie les plus anciennes au-delà de 500", () => {
    for (let i = 0; i <= 500; i++) keepAmbient(`${i}.jpg`, `c${i}`);
    expect(knownAmbient("0.jpg")).toBeNull();
    expect(knownAmbient("500.jpg")).toBe("c500");
  });

  it("n'est posée que sur le jeu choisi", () => {
    expect(ambientStyle(null)).toBeUndefined();
    expect(ambientStyle("red")).toEqual({ "--lx-ambient": "red" });
  });
});
