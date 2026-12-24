import { describe, expect, it } from "vitest";
import { pageMove } from "./pageMotion";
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
