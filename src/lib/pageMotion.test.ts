import { describe, expect, it } from "vitest";
import { flight, pageMove } from "./pageMotion";
import { SECTIONS } from "./sections";

describe("pageMove", () => {
  it("onglet suivant ou précédent d'une même page : glisse dans le sens des onglets", () => {
    expect(pageMove(SECTIONS, "progress", "stats")).toBe("left");
    expect(pageMove(SECTIONS, "stats", "history")).toBe("right");
  });
  it("autre entrée de la barre : la page monte", () => {
    expect(pageMove(SECTIONS, "all", "stats")).toBe("rise");
    expect(pageMove(SECTIONS, "stats", "friends")).toBe("rise");
    expect(pageMove(SECTIONS, "settings", "col:c-1")).toBe("rise");
  });
});

describe("flight", () => {
  const page = { left: 240, top: 0, width: 1200, height: 900 };

  it("amène le centre de la jaquette au centre de la page et la couvre en entier", () => {
    const path = flight({ left: 280, top: 200, width: 150, height: 225 }, page)!;
    expect(path).toEqual({ x: 840 - 355, y: 450 - 312.5, scale: 8 });
    expect(225 * path.scale).toBeGreaterThanOrEqual(page.height);
  });

  it("couvre aussi la page en partant d'une image large", () => {
    expect(flight({ left: 280, top: 200, width: 400, height: 200 }, page)!.scale).toBe(4.5);
  });

  it("ne part pas d'une image hors de l'écran ou sans taille", () => {
    expect(flight({ left: 280, top: 950, width: 150, height: 225 }, page)).toBeNull();
    expect(flight({ left: 280, top: -300, width: 150, height: 225 }, page)).toBeNull();
    expect(flight({ left: 0, top: 0, width: 0, height: 0 }, page)).toBeNull();
  });
});
