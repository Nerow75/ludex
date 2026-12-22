import { describe, expect, it } from "vitest";
import { areaOf, batchRows, CENTERED, cropStyle, doubled, dragged, frameOf, framingOf, toPlace } from "./gameImages";

const COVER = 2 / 3;

describe("cadrage d'une image", () => {
  it("garde la plus grande partie possible au centre", () => {
    expect(areaOf(CENTERED, 16 / 9, COVER)).toEqual({ x: 3125, y: 0, w: 3750, h: 10_000 });
    expect(areaOf(CENTERED, COVER, COVER)).toEqual({ x: 0, y: 0, w: 10_000, h: 10_000 });
    expect(areaOf(CENTERED, 0.5, COVER)).toEqual({ x: 0, y: 1250, w: 10_000, h: 7500 });
  });

  it("reste dans l'image quel que soit le zoom", () => {
    for (const zoom of [0, 1, 2.3, 4, 99]) {
      for (const at of [-1, 0, 0.4, 1, 3]) {
        const a = areaOf({ zoom, x: at, y: at }, 1.3, COVER);
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.y).toBeGreaterThanOrEqual(0);
        expect(a.x + a.w).toBeLessThanOrEqual(10_000);
        expect(a.y + a.h).toBeLessThanOrEqual(10_000);
      }
    }
  });

  it("retrouve le réglage d'un cadrage enregistré", () => {
    const framing = { zoom: 2, x: 0.25, y: 0.8 };
    const back = framingOf(areaOf(framing, 16 / 9, COVER), 16 / 9, COVER);
    expect(back.zoom).toBeCloseTo(2, 2);
    expect(back.x).toBeCloseTo(0.25, 2);
    expect(back.y).toBeCloseTo(0.8, 2);
    expect(framingOf(null, 16 / 9, COVER)).toEqual(CENTERED);
  });

  it("suit la souris et s'arrête au bord", () => {
    expect(dragged(CENTERED, 16 / 9, COVER, 0.5, 0.5)).toEqual({ zoom: 1, x: 0.2, y: 0.5 });
    expect(dragged(CENTERED, 16 / 9, COVER, 9, 0).x).toBe(0);
    expect(dragged(CENTERED, 16 / 9, COVER, -9, 0).x).toBe(1);
  });

  it("place l'image derrière son cadre", () => {
    expect(cropStyle({ x: 2500, y: 0, w: 5000, h: 10_000 })).toEqual({ width: "200%", height: "100%", left: "-50%", top: "0%" });
  });

  it("ne cadre pas un logo", () => {
    expect(frameOf("logo")).toBeNull();
    expect(frameOf("cover")).toBe(COVER);
  });
});

describe("plusieurs images à la fois", () => {
  const image = (index: number, gameId: string | null, kind: "cover" | "hero" = "cover") => ({ index, name: `${index}.png`, url: "", kind, gameId });

  it("pose seulement les images qui ont un jeu", () => {
    expect(toPlace(batchRows([image(0, "a"), image(1, null), image(2, "a", "hero")]))).toEqual([
      { index: 0, id: "a", kind: "cover" },
      { index: 2, id: "a", kind: "hero" },
    ]);
  });

  it("signale deux images pour la même place et garde la première", () => {
    const rows = batchRows([image(0, "a"), image(1, "a"), image(2, null), image(3, null)]);
    expect([...doubled(rows)]).toEqual([1]);
    expect(toPlace(rows)).toEqual([{ index: 0, id: "a", kind: "cover" }]);
  });
});
