import { describe, expect, it, vi } from "vitest";
import { firstOf, memo } from "./memo";

describe("memo", () => {
  it("ne calcule qu'une fois le même texte", () => {
    const make = vi.fn((s: string) => s.toUpperCase());
    const upper = memo(make);
    expect([upper("a"), upper("b"), upper("a")]).toEqual(["A", "B", "A"]);
    expect(make).toHaveBeenCalledTimes(2);
  });

  it("garde un résultat vide", () => {
    const make = vi.fn(() => "");
    const empty = memo(make);
    empty("a");
    empty("a");
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("repart de zéro au-delà de la limite, sans se tromper", () => {
    const make = vi.fn((s: string) => s.length);
    const size = memo(make, 2);
    expect(["a", "bb", "ccc", "a"].map(size)).toEqual([1, 2, 3, 1]);
    expect(make).toHaveBeenCalledTimes(4);
  });
});

describe("firstOf", () => {
  const list = Array.from({ length: 200 }, (_, i) => ({ i, v: (i * 37) % 23 }));
  const byValue = (a: { v: number }, b: { v: number }) => a.v - b.v;

  it("donne les mêmes premiers éléments qu'un tri complet, égalités comprises", () => {
    for (const n of [1, 4, 23, 199, 200, 500]) expect(firstOf(list, n, byValue)).toEqual([...list].sort(byValue).slice(0, n));
  });

  it("ne donne rien pour zéro élément demandé ni pour une liste vide", () => {
    expect(firstOf(list, 0, byValue)).toEqual([]);
    expect(firstOf([], 3, byValue)).toEqual([]);
  });

  it("laisse la liste de départ intacte", () => {
    const copy = [...list];
    firstOf(list, 5, byValue);
    expect(list).toEqual(copy);
  });
});
