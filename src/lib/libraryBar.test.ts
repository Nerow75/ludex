import { describe, expect, it } from "vitest";
import { firstByLetter, fittingItems, JUMP_LETTERS, titleLetter, widthKey } from "./libraryBar";

describe("fittingItems", () => {
  const largeurs = [50, 60, 70, 80];

  it("montre tout quand la place suffit, sans réserver le bouton du reste", () => {
    expect(fittingItems(largeurs, 2, 266, 40, 0)).toEqual([0, 1, 2, 3]);
  });

  it("garde les premiers et la place du bouton du reste", () => {
    expect(fittingItems(largeurs, 2, 200, 40, 0)).toEqual([0, 1]);
    expect(fittingItems(largeurs, 2, 226, 40, 0)).toEqual([0, 1, 2]);
  });

  it("garde visible le filtre choisi, à la place des derniers", () => {
    expect(fittingItems(largeurs, 2, 200, 40, 3)).toEqual([0, 3]);
    expect(fittingItems(largeurs, 2, 236, 40, 3)).toEqual([0, 1, 3]);
  });

  it("garde au moins le premier et le choisi quand la place manque vraiment", () => {
    expect(fittingItems(largeurs, 2, 100, 40, 3)).toEqual([0, 3]);
  });

  it("ne montre rien de plus sans filtre choisi", () => {
    expect(fittingItems(largeurs, 2, 200, 40, -1)).toEqual([0, 1]);
    expect(fittingItems([], 2, 200, 40, -1)).toEqual([]);
  });
});

describe("titleLetter", () => {
  it("ignore les accents, la casse et les marques", () => {
    expect(titleLetter("Écho")).toBe("E");
    expect(titleLetter("™ hades")).toBe("H");
  });

  it("range chiffres, symboles et autres écritures sous #", () => {
    expect(titleLetter("7 Days to Die")).toBe("#");
    expect(titleLetter("[REDACTED]")).toBe("#");
    expect(titleLetter("原神")).toBe("#");
    expect(titleLetter("")).toBe("#");
  });
});

describe("firstByLetter", () => {
  it("retient le premier jeu de chaque lettre", () => {
    const jeux = ["2048", "Abzu", "Alba", "Éden", "Zelda"].map((title) => ({ title }));
    const premiers = firstByLetter(jeux);
    expect([...premiers].map(([l, g]) => [l, g.title])).toEqual([["#", "2048"], ["A", "Abzu"], ["E", "Éden"], ["Z", "Zelda"]]);
    expect([...premiers.keys()].every((l) => JUMP_LETTERS.includes(l))).toBe(true);
  });
});

describe("widthKey", () => {
  it("donne la même clé à deux comptes d'autant de chiffres, le nom n'étant écrit que sur le launcher choisi", () => {
    expect(widthKey("218", null)).toBe(widthKey("190", null));
    expect(widthKey("218", "Steam")).toBe(widthKey("190", "Steam"));
  });
  it("distingue le nombre de chiffres et le launcher choisi", () => {
    expect(widthKey("18", null)).not.toBe(widthKey("218", null));
    expect(widthKey("218", "Steam")).not.toBe(widthKey("218", null));
    expect(widthKey("218", "Epic")).not.toBe(widthKey("218", "Steam"));
  });
});
