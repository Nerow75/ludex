import { describe, expect, it } from "vitest";
import { covers, firstPage, listKey, nextRange, onScreen, plan, revealScroll, rowAt, rowEnd, rowsBetween, rowTop, totalHeight, type Rows, type Segment } from "./virtual";

// Grille : rangées de 250 px séparées de 24 px (pas de 274 px).
const grille: Rows = { count: 100, size: 250, gap: 24 };

/** Hauteur rendue d'un plan : rangées et cales, un écart entre deux éléments. */
function rendu(rows: Rows, segments: Segment[]): number {
  let h = 0;
  let items = 0;
  for (const s of segments) {
    if (s.kind === "space") {
      h += s.size;
      items += 1;
    } else {
      for (let i = s.first; i <= s.last; i++) {
        h += rows.size;
        items += 1;
      }
    }
  }
  return h + Math.max(0, items - 1) * rows.gap;
}

/** Haut réel de la rangée `row` dans le rendu d'un plan. */
function hautRendu(rows: Rows, segments: Segment[], row: number): number | null {
  let y = 0;
  for (const s of segments) {
    if (s.kind === "space") {
      y += s.size + rows.gap;
      continue;
    }
    for (let i = s.first; i <= s.last; i++) {
      if (i === row) return y;
      y += rows.size + rows.gap;
    }
  }
  return null;
}

describe("positions des rangées", () => {
  it("place les rangées au pas de la grille", () => {
    expect(rowTop(grille, 0)).toBe(0);
    expect(rowTop(grille, 3)).toBe(822);
    expect(rowEnd(grille, 3)).toBe(1072);
    expect(totalHeight(grille)).toBe(99 * 274 + 250);
    expect(totalHeight({ ...grille, count: 0 })).toBe(0);
  });

  it("retrouve la rangée sous une hauteur", () => {
    expect(rowAt(grille, 0)).toBe(0);
    expect(rowAt(grille, 249)).toBe(0);
    // L'écart compte pour la rangée qui le suit.
    expect(rowAt(grille, 251)).toBe(1);
    expect(rowAt(grille, 274)).toBe(1);
    expect(rowAt(grille, -500)).toBe(0);
    expect(rowAt(grille, 1e9)).toBe(99);
  });

  it("retrouve chaque rangée depuis son haut", () => {
    expect(rowAt(grille, rowTop(grille, 40) + 5)).toBe(40);
    for (let i = 0; i < 100; i++) expect(rowAt(grille, rowTop(grille, i))).toBe(i);
  });

  it("donne les rangées d'un intervalle", () => {
    expect(rowsBetween(grille, 0, 790)).toEqual([0, 2]);
    expect(rowsBetween(grille, 0, 800)).toEqual([0, 3]); // dans l'écart avant la rangée 3
    expect(rowsBetween(grille, 1000, 1500)).toEqual([3, 5]);
    expect(rowsBetween({ ...grille, count: 0 }, 0, 800)).toEqual([0, -1]);
  });
});

describe("plan", () => {
  it("rend tout sans cale quand l'intervalle couvre tout", () => {
    expect(plan(grille, [0, 99])).toEqual([{ kind: "rows", first: 0, last: 99 }]);
  });

  it("remplace les rangées absentes par des cales de la bonne hauteur", () => {
    const p = plan(grille, [20, 30]);
    expect(p).toEqual([
      { kind: "space", size: 20 * 250 + 19 * 24 },
      { kind: "rows", first: 20, last: 30 },
      { kind: "space", size: 69 * 250 + 68 * 24 },
    ]);
    expect(rendu(grille, p)).toBe(totalHeight(grille));
    expect(hautRendu(grille, p, 20)).toBe(rowTop(grille, 20));
    expect(hautRendu(grille, p, 30)).toBe(rowTop(grille, 30));
  });

  it("garde la rangée choisie, loin de l'écran", () => {
    const p = plan(grille, [60, 70], [10]);
    expect(p).toEqual([
      { kind: "space", size: 10 * 250 + 9 * 24 },
      { kind: "rows", first: 10, last: 10 },
      { kind: "space", size: 49 * 250 + 48 * 24 },
      { kind: "rows", first: 60, last: 70 },
      { kind: "space", size: 29 * 250 + 28 * 24 },
    ]);
    expect(rendu(grille, p)).toBe(totalHeight(grille));
    for (const r of [10, 60, 65, 70]) expect(hautRendu(grille, p, r)).toBe(rowTop(grille, r));
  });

  it("fond une rangée gardée voisine de l'intervalle", () => {
    expect(plan(grille, [5, 9], [10])).toEqual([
      { kind: "space", size: 5 * 250 + 4 * 24 },
      { kind: "rows", first: 5, last: 10 },
      { kind: "space", size: 89 * 250 + 88 * 24 },
    ]);
    expect(plan(grille, [0, 3], [3])[0]).toEqual({ kind: "rows", first: 0, last: 3 });
  });

  it("garde une rangée après l'intervalle", () => {
    const p = plan(grille, [0, 4], [10]);
    expect(p.map((s) => s.kind)).toEqual(["rows", "space", "rows", "space"]);
    expect(rendu(grille, p)).toBe(totalHeight(grille));
    expect(hautRendu(grille, p, 10)).toBe(rowTop(grille, 10));
  });

  it("ignore les rangées hors bornes et une liste vide", () => {
    expect(plan(grille, [-5, 2], [-1, 500])).toEqual([
      { kind: "rows", first: 0, last: 2 },
      { kind: "space", size: 97 * 250 + 96 * 24 },
    ]);
    expect(plan({ ...grille, count: 0 }, [0, -1])).toEqual([]);
  });

  it("tombe juste pour n'importe quel intervalle", () => {
    for (const [a, b, k] of [[0, 0, 99], [99, 99, 0], [40, 41, 42], [12, 80, 11], [50, 52, 10]] as const) {
      const p = plan(grille, [a, b], [k]);
      expect(rendu(grille, p)).toBe(totalHeight(grille));
      expect(hautRendu(grille, p, k)).toBe(rowTop(grille, k));
      expect(hautRendu(grille, p, a)).toBe(rowTop(grille, a));
    }
  });
});

describe("revealScroll", () => {
  // Écran de 800 px, marges de défilement de 16 px en haut et 56 px en bas.
  const view = 800;
  it("ne bouge pas un bloc déjà entier à l'écran", () => {
    expect(revealScroll(1000, 1100, 1600, view, 16, 56)).toBe(1000);
  });
  it("aligne le haut d'un bloc situé au-dessus", () => {
    expect(revealScroll(5000, 1200, 1700, view, 16, 56)).toBe(1184);
  });
  it("aligne aussi en haut un bloc situé en dessous", () => {
    expect(revealScroll(0, 20000, 20500, view, 16, 56)).toBe(19984);
  });
  it("ne bouge plus une fois le haut aligné, même si le bloc grandit au-delà de l'écran", () => {
    expect(revealScroll(19984, 20000, 20500, view, 16, 56)).toBe(19984);
    expect(revealScroll(19984, 20000, 21500, view, 16, 56)).toBe(19984);
  });
  it("aligne le haut d'un bloc plus haut que l'écran, d'où qu'il vienne", () => {
    expect(revealScroll(0, 20000, 21200, view, 16, 56)).toBe(19984);
    expect(revealScroll(30000, 20000, 21200, view, 16, 56)).toBe(19984);
  });
  it("aligne le haut d'un bloc à moitié coupé en haut", () => {
    expect(revealScroll(1100, 1000, 1400, view, 16, 56)).toBe(984);
  });
  it("ne descend jamais sous zéro", () => {
    expect(revealScroll(400, 4, 300, view, 16, 56)).toBe(0);
  });
});

describe("nextRange", () => {
  const pas = 274;
  const vue = 840;

  it("ne change rien tant qu'il reste une demi-hauteur d'écran d'avance", () => {
    const depart = nextRange(grille, [0, 0], 20 * pas, vue);
    expect(nextRange(grille, depart, 20 * pas + 200, vue)).toBe(depart);
    expect(nextRange(grille, depart, 20 * pas - 200, vue)).toBe(depart);
  });

  it("couvre toujours l'écran, dans les deux sens et après un saut", () => {
    let rangees: [number, number] = [0, 0];
    let changements = 0;
    for (const y of [...Array.from({ length: 200 }, (_, i) => i * 90), ...Array.from({ length: 200 }, (_, i) => 18000 - i * 90), 25000, 0]) {
      const suivantes = nextRange(grille, rangees, y, vue);
      if (suivantes !== rangees) changements++;
      rangees = suivantes;
      const [premiere, derniere] = rowsBetween(grille, y, y + vue);
      expect(rangees[0]).toBeLessThanOrEqual(premiere);
      expect(rangees[1]).toBeGreaterThanOrEqual(derniere);
    }
    expect(changements).toBeLessThan(110);
  });

  it("rend moins de rangées quand trop sont affichées", () => {
    expect(nextRange(grille, [0, 99], 0, vue)).toEqual(rowsBetween(grille, -vue, 2 * vue));
  });
});

describe("onScreen et covers", () => {
  const grille: Rows = { count: 100, size: 200, gap: 20 };
  it("ne garde que les rangées à l'écran", () => {
    expect(onScreen(grille, 0, 800)).toEqual([0, 3]);
    expect(onScreen(grille, 2200, 800)).toEqual([10, 13]);
  });
  it("part de la première rangée quand la grille commence plus bas que l'écran", () => {
    expect(onScreen(grille, -300, 800)).toEqual([0, 2]);
    expect(onScreen(grille, -900, 800)).toEqual([0, 0]);
  });
  it("dit si des rangées rendues couvrent celles à l'écran", () => {
    expect(covers([8, 15], [10, 13])).toBe(true);
    expect(covers([11, 15], [10, 13])).toBe(false);
    expect(covers([0, -1], [0, 3])).toBe(false);
  });
});

describe("listKey", () => {
  it("change avec le nombre de jeux, leur ordre ou leurs extrémités", () => {
    const depart = listKey(["a", "b", "c", "d"]);
    expect(listKey(["a", "b", "c", "d"])).toBe(depart);
    expect(listKey(["a", "b", "c"])).not.toBe(depart);
    expect(listKey(["d", "c", "b", "a"])).not.toBe(depart);
  });
  it("accepte une liste vide", () => {
    expect(listKey([])).toBe(listKey([]));
  });
});

describe("firstPage", () => {
  it("remplit la fenêtre, sans dépasser une page entière", () => {
    expect(firstPage(1320, 840, { width: 340, height: 80 }, 120)).toBe(36);
    expect(firstPage(3840, 2160, { width: 340, height: 80 }, 120)).toBe(120);
  });
  it("compte une seule colonne quand la largeur ne joue pas", () => {
    expect(firstPage(1320, 840, { width: Infinity, height: 44 }, 60)).toBe(21);
  });
});
