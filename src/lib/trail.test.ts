import { describe, expect, it } from "vitest";
import { leaveFor, NO_TRAIL, walk, wayOfButton, wayOfKey, type Trail } from "./trail";

const lieu = (id: string, top = 0) => ({ id, top });
const partout = () => true;

describe("leaveFor et walk", () => {
  it("revient à l'écran quitté, à la même hauteur, puis repart", () => {
    const chemin = leaveFor(leaveFor(NO_TRAIL, lieu("all", 900)), lieu("stats", 40));
    const retour = walk(chemin, "back", lieu("settings", 10), partout)!;
    expect(retour.to).toEqual(lieu("stats", 40));
    const encore = walk(retour.trail, "back", retour.to, partout)!;
    expect(encore.to).toEqual(lieu("all", 900));
    const devant = walk(encore.trail, "ahead", encore.to, partout)!;
    expect(devant.to).toEqual(lieu("stats", 40));
    expect(walk(devant.trail, "ahead", devant.to, partout)!.to).toEqual(lieu("settings", 10));
  });

  it("aller ailleurs oublie ce qui était devant", () => {
    const retour = walk(leaveFor(NO_TRAIL, lieu("all")), "back", lieu("stats"), partout)!;
    expect(leaveFor(retour.trail, lieu("all")).ahead).toEqual([]);
  });

  it("saute une collection supprimée", () => {
    const chemin = leaveFor(leaveFor(NO_TRAIL, lieu("all")), lieu("col:c-1"));
    expect(walk(chemin, "back", lieu("stats"), (id) => id !== "col:c-1")!.to.id).toBe("all");
    expect(walk(leaveFor(NO_TRAIL, lieu("col:c-1")), "back", lieu("stats"), () => false)).toBeNull();
  });

  it("ne bouge pas au bout du chemin", () => {
    expect(walk(NO_TRAIL, "back", lieu("all"), partout)).toBeNull();
    expect(walk(NO_TRAIL, "ahead", lieu("all"), partout)).toBeNull();
  });

  it("garde les cinquante derniers écrans", () => {
    let chemin: Trail = NO_TRAIL;
    for (let i = 0; i < 80; i++) chemin = leaveFor(chemin, lieu(`e${i}`));
    expect(chemin.back).toHaveLength(50);
    expect(chemin.back[49].id).toBe("e79");
  });
});

describe("boutons et touches", () => {
  const touche = (key: string, plus = {}) => wayOfKey({ key, altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, ...plus });

  it("boutons de côté de la souris", () => {
    expect([0, 1, 2, 3, 4].map(wayOfButton)).toEqual([null, null, null, "back", "ahead"]);
  });

  it("Alt + flèches, sans autre touche", () => {
    expect(touche("ArrowLeft")).toBe("back");
    expect(touche("ArrowRight")).toBe("ahead");
    expect(touche("ArrowUp")).toBeNull();
    expect(touche("ArrowLeft", { altKey: false })).toBeNull();
    expect(touche("ArrowLeft", { ctrlKey: true })).toBeNull();
  });
});
