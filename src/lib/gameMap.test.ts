import { describe, expect, it } from "vitest";
import type { GameMap, MapSave } from "./api";
import { askedBy, bringIn, closeUp, countCategories, countPlans, crowded, fit, freshSave, isShown, keepInside, keptSlot, kindOf, midSentence, placeOf, saveSupport, splitOwned, startCategories, startPlan, withFound, ZOOM_MAX, zoomAt, zoomMin } from "./gameMap";

const world = { w: 4000, h: 2000 };
const box = { w: 800, h: 600 };
const point = (id: string, category: string, x: number, y: number) => ({ id, category, zone: "z", plan: "main", x, y, name: id });
const map: GameMap = {
  appid: 1,
  checked: "2027-01-01",
  credit: "© Studio",
  note: null,
  readsSave: true,
  saveLimit: null,
  plans: [
    { key: "main", name: "Surface", width: world.w, height: world.h, image: "" },
    { key: "low", name: "Sous-sol", width: 100, height: 100, image: "" },
  ],
  categories: [
    { key: "flea", name: "Puces" },
    { key: "relic", name: "Reliques" },
  ],
  links: [{ achievement: "FLEAS", category: "flea", zone: null }],
  zones: [{ key: "z", plan: "main", name: "Zone", at: null }],
  points: [point("a", "flea", 0.1, 0.1), point("b", "flea", 0.9, 0.9), point("c", "relic", 0.5, 0.5)],
  found: [],
};

describe("cadrage de la carte", () => {
  it("montre la carte entière, centrée", () => {
    const v = fit(box, world);
    expect(v.s).toBeCloseTo(0.2);
    expect(v.x).toBeCloseTo(0);
    expect(v.y).toBeCloseTo(100);
  });

  it("montre tous les points demandés", () => {
    const v = fit(box, world, map.points);
    expect(map.points.every((p) => isShown(p, v, box, world))).toBe(true);
  });

  it("un seul point : centré, sans zoom exagéré", () => {
    const v = fit(box, world, [map.points[2]]);
    expect(v.s).toBeLessThanOrEqual(1.1);
    expect(placeOf(map.points[2], v, world)).toEqual({ x: 400, y: 300 });
  });
});

describe("points trop nombreux", () => {
  it("les réduit quand ils cacheraient la carte, pas quand la place suffit", () => {
    const far = { x: 0, y: 100, s: 0.2 };
    expect(crowded(200, 30, far, box, world)).toBe(true);
    expect(crowded(40, 30, far, box, world)).toBe(false);
  });

  it("ne compte que la partie visible de la carte", () => {
    expect(crowded(20, 30, { x: 700, y: 0, s: 0.2 }, box, world)).toBe(true);
  });
});

describe("déplacement et zoom", () => {
  it("garde le même endroit sous le pointeur", () => {
    const v = { x: -400, y: -200, s: 0.5 };
    const at = { x: 300, y: 250 };
    const z = zoomAt(v, 1.5, at, box, world);
    expect(z.s).toBeCloseTo(0.75);
    expect((at.x - z.x) / z.s).toBeCloseTo((at.x - v.x) / v.s);
    expect((at.y - z.y) / z.s).toBeCloseTo((at.y - v.y) / v.s);
  });

  it("s'arrête aux deux bouts du zoom", () => {
    const v = fit(box, world);
    expect(zoomAt(v, 1000, { x: 0, y: 0 }, box, world).s).toBe(ZOOM_MAX);
    expect(zoomAt(v, 0.0001, { x: 0, y: 0 }, box, world).s).toBeCloseTo(zoomMin(box, world));
  });

  it("ne perd jamais la carte hors de l'écran", () => {
    const far = keepInside({ x: 99999, y: -99999, s: 0.5 }, box, world);
    expect(far.x).toBe(600);
    expect(far.y).toBe(150 - 1000);
  });

  it("ramène un point proche du bord et laisse les autres en place", () => {
    const v = { x: -400, y: -200, s: 0.5 };
    expect(bringIn(v, { x: 0.4, y: 0.5 }, box, world)).toBe(v);
    const moved = bringIn(v, { x: 0.595, y: 0.5 }, box, world);
    expect(placeOf({ x: 0.595, y: 0.5 }, moved, world)).toEqual({ x: 400, y: 300 });
  });
});

describe("coches et sortes d'objets", () => {
  it("compte par sorte, sans les coches inconnues", () => {
    expect(countCategories(map, new Set(["a", "x"])).map((c) => [c.key, c.found, c.total])).toEqual([["flea", 1, 2], ["relic", 0, 1]]);
  });

  it("tait la sorte quand le nom la dit déjà", () => {
    const fleas = { ...map, points: map.points.map((p) => (p.category === "flea" ? { ...p, name: "Puce" } : p)) };
    expect(kindOf(fleas, fleas.points[0])).toBeNull();
    expect(kindOf(map, map.points[0])).toBe("Puces");
    expect(kindOf(map, map.points[2])).toBe("Reliques");
  });

  it("coche et décoche sans toucher à l'ensemble d'origine", () => {
    const before = new Set(["a"]);
    expect([...withFound(before, ["b", "c"], true)]).toEqual(["a", "b", "c"]);
    expect([...withFound(before, ["a"], false)]).toEqual([]);
    expect([...before]).toEqual(["a"]);
  });

  it("ouvre sur les sortes d'un succès, ou sur le dernier choix", () => {
    expect([...startCategories(map, null)]).toEqual(["flea"]);
    expect([...startCategories(map, '["relic","inconnue"]')]).toEqual(["relic"]);
    expect([...startCategories(map, "[]")]).toEqual([]);
    expect([...startCategories(map, "{cassé")]).toEqual(["flea"]);
    expect([...startCategories({ ...map, links: [] }, null)]).toEqual(["flea", "relic"]);
    const chosen = map.categories.map((c) => ({ ...c, start: c.key === "relic" }));
    expect([...startCategories({ ...map, links: [], categories: chosen }, null)]).toEqual(["relic"]);
    expect([...startCategories({ ...map, categories: chosen }, null)]).toEqual(["relic"]);
  });
});

describe("jeux à plusieurs cartes", () => {
  const points = [...map.points, { ...point("d", "flea", 0.2, 0.2), plan: "low" }];

  it("compte ce qu'il reste sur chaque carte", () => {
    expect(countPlans(map, points, new Set(["a"])).map((p) => [p.key, p.left, p.total])).toEqual([["main", 2, 3], ["low", 1, 1]]);
  });

  it("s'ouvre sur la dernière carte choisie, sinon là où il reste quelque chose", () => {
    const plans = countPlans(map, points, new Set(["a", "b", "c"]));
    expect(startPlan(plans, "main")).toBe("main");
    expect(startPlan(plans, "disparue")).toBe("low");
    expect(startPlan(countPlans(map, points, new Set(["a", "b", "c", "d"])))).toBe("main");
    expect(startPlan([])).toBe("");
  });
});

describe("objets d'un succès", () => {
  it("prend toute la sorte, ou celle d'une seule zone", () => {
    const links = [...map.links, { achievement: "NORTH", category: "flea", zone: "nord" }];
    const two = { ...map, links, points: [...map.points, { ...point("d", "flea", 0.2, 0.2), zone: "nord" }] };
    const ids = (achievement: string) => askedBy(two, achievement).map((p) => p.id);
    expect(ids("FLEAS")).toEqual(["a", "b", "d"]);
    expect(ids("NORTH")).toEqual(["d"]);
  });

  it("ne demande qu'un objet quand le succès en nomme un, comme un boss", () => {
    const one = { ...map, links: [{ achievement: "BOSS", category: "flea", zone: null, point: "b" }] };
    expect(askedBy(one, "BOSS").map((p) => p.id)).toEqual(["b"]);
  });

  it("réunit les sortes d'un même succès, et rien pour un succès sans carte", () => {
    const all = { ...map, links: [...map.links, { achievement: "FLEAS", category: "relic", zone: null }] };
    expect(askedBy(all, "FLEAS").map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(askedBy(all, "AUTRE")).toEqual([]);
  });
});

describe("vue rapprochée d'un point", () => {
  const near = { w: 240, h: 136 };

  it("met le point au milieu", () => {
    expect(closeUp({ x: 0.5, y: 0.5 }, near, { w: 1000, h: 800 })).toEqual({ w: 1500, h: 1200, x: -630, y: -532, at: { x: 120, y: 68 } });
  });

  it("ne laisse pas de vide au bord de la carte", () => {
    const corner = closeUp({ x: 0, y: 1 }, near, { w: 1000, h: 800 });
    expect([corner.x, corner.y]).toEqual([0, 136 - 1200]);
    expect(corner.at).toEqual({ x: 0, y: 136 });
  });

  it("agrandit une petite carte jusqu'à remplir le cadre", () => {
    const small = closeUp({ x: 0.5, y: 0.5 }, near, { w: 60, h: 100 });
    expect([small.w, small.h]).toEqual([240, 400]);
  });
});

describe("carte cochée par la sauvegarde", () => {
  const slot = (key: string, readable = true) => ({ key, number: 1, name: null, modified: 1, minutes: null, percent: null, readable });
  const save: MapSave = { slots: [slot("abimee", false), slot("neuve"), slot("vieille")], slot: "neuve", found: ["a"] };

  it("choisir la partie la plus récente, c'est suivre aussi la prochaine", () => {
    expect(keptSlot(save, "neuve")).toBe("");
    expect(keptSlot(save, "vieille")).toBe("vieille");
    expect(keptSlot(save, "abimee")).toBe("abimee");
  });

  it("garde l'ancienne lecture quand rien n'a changé", () => {
    expect(freshSave(save, structuredClone(save))).toBe(save);
    const now = { ...save, found: ["a", "b"] };
    expect(freshSave(save, now)).toBe(now);
    expect(freshSave(save, null)).toBeNull();
  });
});

describe("prise en charge de la sauvegarde", () => {
  const save: MapSave = { slots: [], slot: "a", found: [] };

  it("dit si la carte se coche à la main, ou si une partie a été trouvée", () => {
    expect(saveSupport({ ...map, readsSave: false }, null)).toBe("hand");
    expect(saveSupport(map, null)).toBe("missing");
    expect(saveSupport(map, save)).toBe("found");
  });

  it("n'annonce pas de partie absente tant que Ludex cherche", () => {
    expect(saveSupport(map, undefined)).toBe("looking");
  });

  it("écrit une sorte au milieu d'une phrase sans toucher aux noms propres ni aux sigles", () => {
    expect(["Croix de Miquella", "Églises", "VHS"].map(midSentence)).toEqual(["croix de Miquella", "églises", "VHS"]);
  });

  it("met les jeux du joueur à part, sans changer l'ordre", () => {
    const games = [{ title: "A", owned: false }, { title: "B", owned: true }, { title: "C", owned: false }];
    expect(splitOwned(games)).toEqual({ mine: [games[1]], others: [games[0], games[2]] });
  });
});
