import { describe, expect, it } from "vitest";
import { markArt, markPaths, markSize, type MarkRect } from "./mark";

const surface = (rects: readonly MarkRect[]) => rects.reduce((total, r) => total + r.width, 0);

describe("tête du chat en pixels", () => {
  it("choisit le dessin dont la grille tombe juste dans la taille demandée", () => {
    expect([16, 24, 28, 32, 48, 56, 64, 84].map((size) => markArt(size).grid)).toEqual([16, 24, 28, 16, 24, 28, 16, 28]);
  });

  it("prend le dessin le plus détaillé qui tient quand aucune grille ne tombe juste", () => {
    expect([12, 18, 26, 37, 100].map((size) => markArt(size).grid)).toEqual([16, 16, 24, 28, 28]);
  });

  it("donne la plus grande taille nette qui tient dans la place", () => {
    expect([10, 18, 32, 40, 74].map(markSize)).toEqual([16, 16, 32, 32, 72]);
  });

  it("garde tout le dessin dans sa grille", () => {
    for (const size of [16, 24, 28]) {
      const art = markArt(size);
      for (const r of [...art.body, ...art.eyes, ...art.asleep]) {
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(size);
        expect(r.y).toBeLessThan(size);
      }
    }
  });

  it("dessine deux yeux ouverts ou fermés, sans trou dessous", () => {
    for (const size of [16, 24, 28]) {
      const art = markArt(size);
      expect(surface(art.eyes)).toBeGreaterThan(surface(art.asleep));
      expect(art.asleep).toHaveLength(2);
      for (const eye of art.asleep) expect(art.body.some((r) => r.y === eye.y && r.x <= eye.x && r.x + r.width >= eye.x + eye.width)).toBe(true);
    }
  });

  it("regroupe les pixels d'une même couleur dans un seul tracé", () => {
    expect(markPaths([{ x: 0, y: 0, width: 2, color: "base" }, { x: 3, y: 0, width: 1, color: "eyes" }, { x: 1, y: 1, width: 1, color: "base" }])).toEqual([
      ["base", "M0 0h2v1h-2zM1 1h1v1h-1z"],
      ["eyes", "M3 0h1v1h-1z"],
    ]);
  });
});
