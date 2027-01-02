import { describe, expect, it } from "vitest";
import type { Achievement, AchievementTips } from "./api";
import { completionHours, isConsole, isSecret, progressOf, remaining, shown, tipSources, todoCount, withTips } from "./guide";

function ach(apiName: string, unlocked: boolean, globalPercent: number | null, hidden = false): Achievement {
  return {
    store: "steam",
    apiName,
    name: hidden && !unlocked ? "" : apiName,
    description: null,
    icon: null,
    iconGray: null,
    hidden,
    unlocked,
    unlockedAt: unlocked ? 100 : null,
    globalPercent,
  };
}

const LIST = [
  ach("RARE", false, 2.1),
  ach("FAIT", true, 90),
  ach("INCONNU", false, null),
  ach("COMMUN", false, 41),
  ach("SECRET", false, 12, true),
  ach("AUSSI_COMMUN", false, 41),
];

describe("guide 100 %", () => {
  it("garde les restants, du plus commun au plus rare, inconnus en dernier", () => {
    expect(remaining(LIST).map((a) => a.apiName)).toEqual(["COMMUN", "AUSSI_COMMUN", "SECRET", "RARE", "INCONNU"]);
  });

  it("filtre selon le mode", () => {
    const todo = new Set(["RARE", "FAIT", "ABSENT"]);
    expect(shown(LIST, "all", todo)).toHaveLength(LIST.length);
    expect(shown(LIST, "remaining", todo)).toHaveLength(5);
    expect(shown(LIST, "todo", todo).map((a) => a.apiName)).toEqual(["RARE"]);
    expect(todoCount(LIST, todo)).toBe(1);
  });

  it("calcule la progression sans arrondir à 100 % trop tôt", () => {
    expect(progressOf(LIST)).toEqual({ unlocked: 1, total: 6, left: 5, percent: 16 });
    const almost = [...Array.from({ length: 199 }, (_, i) => ach(`A${i}`, true, null)), ach("Z", false, null)];
    expect(progressOf(almost).percent).toBe(99);
    expect(progressOf([])).toEqual({ unlocked: 0, total: 0, left: 0, percent: 0 });
  });

  it("donne la durée complétionniste en heures", () => {
    expect(completionHours({ name: "Hades", main: 1400, plus: 3000, full: 5700 })).toBe(95);
    expect(completionHours({ name: "Court", main: 10, plus: null, full: 20 })).toBe(1);
    expect(completionHours({ name: "Inconnu", main: 10, plus: null, full: null })).toBeNull();
    expect(completionHours(null)).toBeNull();
  });

  it("reconnaît un succès caché pas encore débloqué", () => {
    expect(isSecret(ach("S", false, null, true))).toBe(true);
    expect(isSecret(ach("S", true, null, true))).toBe(false);
    expect(isSecret(ach("S", false, null))).toBe(false);
  });

  it("ajoute les succès ratables des astuces sans toucher aux marques du joueur", () => {
    const tips: AchievementTips = {
      checked: "2026-12-27",
      tips: {
        PERDU: { tip: "Attention", spoiler: null, missable: true, sources: ["A", "B"] },
        CACHE: { tip: null, spoiler: null, missable: true, sources: [] },
        SIMPLE: { tip: "Facile", spoiler: null, missable: false, sources: ["A", "B"] },
      },
    };
    const marks = { PERDU: { note: "à refaire" } };
    expect(withTips(marks, tips)).toEqual({ PERDU: { note: "à refaire", missable: true }, CACHE: { missable: true } });
    expect(marks).toEqual({ PERDU: { note: "à refaire" } });
    expect(withTips(marks, null)).toEqual(marks);
  });

  it("cite chaque source d'astuces une fois, la plus utilisée d'abord", () => {
    const tip = (...sources: string[]) => ({ tip: "Texte", spoiler: null, missable: false, sources });
    expect(tipSources({ checked: "2026-12-27", tips: { A: tip("Zed", "Alpha"), B: tip("Zed", "Beta") } })).toEqual(["Zed", "Alpha", "Beta"]);
    expect(tipSources({ checked: "2026-12-27", tips: { CACHE: { ...tip(), tip: null, missable: true } } })).toEqual([]);
    expect(tipSources(null)).toEqual([]);
  });
});

describe("isConsole", () => {
  it("reconnaît un trophée d'un jeu absent de Steam, pas un succès Steam ni un objectif", () => {
    expect(["GTAVI_01", "RARE", "ludex:0011"].map((name) => isConsole(ach(name, false, null)))).toEqual([true, false, false]);
  });
});
