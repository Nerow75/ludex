import { describe, expect, it } from "vitest";
import { addPatch, applyPatches, type Patches } from "./patches";
import { jeu } from "../test/jeu";

describe("changements groupés", () => {
  it("réunit les changements d'un même jeu, le dernier l'emporte", () => {
    const attente: Patches = new Map();
    addPatch(attente, "a", { coverUrl: "1", note: "x" });
    addPatch(attente, "a", { coverUrl: "2" });
    addPatch(attente, "b", { sizeOnDisk: 5 });
    expect([...attente]).toEqual([["a", { coverUrl: "2", note: "x" }], ["b", { sizeOnDisk: 5 }]]);
  });

  it("donne la même liste que des changements appliqués un par un", () => {
    const jeux = ["a", "b", "c"].map((id) => jeu({ id }));
    const attente: Patches = new Map([["a", { coverUrl: "1" }], ["c", { note: "n" }]]);
    const fait = applyPatches(jeux, attente);
    expect(fait).toEqual([{ ...jeux[0], coverUrl: "1" }, jeux[1], { ...jeux[2], note: "n" }]);
    expect(fait[1]).toBe(jeux[1]);
  });

  it("garde la même liste si aucun jeu n'est concerné", () => {
    const jeux = [jeu({ id: "a" })];
    expect(applyPatches(jeux, new Map([["parti", { note: "n" }]]))).toBe(jeux);
  });
});
