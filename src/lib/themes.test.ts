import { describe, expect, it } from "vitest";
import { previewCovers } from "./themes";

const jeu = (coverUrl: string | null, playtimeMinutes: number | null, hidden = false) => ({ coverUrl, playtimeMinutes, hidden });

describe("previewCovers", () => {
  it("prend les jaquettes des jeux les plus joués", () => {
    expect(previewCovers([jeu("a", 5), jeu("b", 90), jeu("c", null), jeu("d", 20)], 3)).toEqual(["b", "d", "a"]);
  });

  it("ignore les jeux masqués ou sans jaquette", () => {
    expect(previewCovers([jeu(null, 500), jeu("a", 10, true), jeu("b", 1)], 3)).toEqual(["b"]);
    expect(previewCovers([], 3)).toEqual([]);
  });

  it("ne change pas l'ordre de la liste reçue", () => {
    const jeux = [jeu("a", 1), jeu("b", 2)];
    previewCovers(jeux, 2);
    expect(jeux.map((g) => g.coverUrl)).toEqual(["a", "b"]);
  });
});
