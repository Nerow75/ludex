import { describe, expect, it } from "vitest";
import type { Achievement } from "./api";
import { difficultyOf, hoursLeft, outlookOf, planOf, stepOf, traitsOf, trophySites } from "./advice";

function ach(name: string, description: string | null = null, globalPercent: number | null = 50, unlocked = false): Achievement {
  return { store: "manual", apiName: name, name, description, icon: null, iconGray: null, hidden: false, unlocked, unlockedAt: null, globalPercent };
}

describe("traits d'un succès", () => {
  it("repère ce qui peut se rater, en français et en anglais", () => {
    for (const text of [
      "Terminer le jeu sans mourir",
      "Finir l'aventure en moins de 5 heures",
      "Épargner le gardien",
      "Voir la fin secrète",
      "Complete the game without dying",
      "Finish in a single playthrough",
      "Spare the guardian",
    ])
      expect(traitsOf(ach("X", text)), text).toContain("missable");
  });

  it("ne prend pas la fin du jeu pour un choix", () => {
    expect(traitsOf(ach("X", "Atteindre la fin du chapitre 3"))).toEqual([]);
    expect(traitsOf(ach("X", "Defeat the final boss"))).toEqual([]);
  });

  it("repère collections, parties en ligne et difficulté imposée", () => {
    expect(traitsOf(ach("X", "Trouver toutes les plumes"))).toEqual(["collect"]);
    expect(traitsOf(ach("X", "Collect 100 feathers"))).toEqual(["collect"]);
    expect(traitsOf(ach("X", "Gagner une partie en ligne"))).toEqual(["online"]);
    expect(traitsOf(ach("X", "Win a multiplayer game"))).toEqual(["online"]);
    expect(traitsOf(ach("X", "Finir le jeu en mode cauchemar"))).toEqual(["hard"]);
    expect(traitsOf(ach("X", "Beat the game on hard"))).toEqual(["hard"]);
  });

  it("suit la marque du joueur même sans mot clé", () => {
    expect(traitsOf(ach("X", "Parler au marchand"), true)).toEqual(["missable"]);
  });
});

describe("difficulté", () => {
  it("vient de la part des joueurs qui ont le succès", () => {
    expect([80, 40, 20, 8, 1].map(difficultyOf)).toEqual(["easy", "easy", "medium", "hard", "extreme"]);
    expect(difficultyOf(null)).toBeNull();
  });
});

describe("ordre conseillé", () => {
  const list = [
    ach("HISTOIRE", "Finir le chapitre 1", 70),
    ach("PLUMES", "Trouver toutes les plumes", 9),
    ach("LIGNE", "Gagner 10 parties en ligne sans perdre", 4),
    ach("RARE", "Battre le champion", 3),
    ach("MARQUE", "Parler au marchand", 30),
    ach("INCONNU", null, null),
  ];

  it("range les succès par étape et met les ratables marqués en tête", () => {
    const plan = planOf(list, { MARQUE: { missable: true } });
    expect(plan.map((s) => [s.id, s.list.map((a) => a.apiName)])).toEqual([
      ["start", ["MARQUE", "PLUMES"]],
      ["story", ["HISTOIRE", "INCONNU"]],
      ["online", ["LIGNE"]],
      ["finish", ["RARE"]],
    ]);
  });

  it("laisse de côté les étapes vides", () => {
    expect(planOf([list[0]], {}).map((s) => s.id)).toEqual(["story"]);
    expect(stepOf(list[3])).toBe("finish");
  });
});

describe("aperçu du 100 %", () => {
  it("se fie au succès le plus rare et compte ce qui reste à surveiller", () => {
    const list = [ach("A", "Finir sans mourir", 2.5), ach("B", "Jouer en ligne", 40), ach("C", "Finir sans mourir", 60, true)];
    expect(outlookOf(list, {})).toEqual({ level: "hard", rarest: 2.5, missable: 1, online: 1 });
  });

  it("ne juge pas sans pourcentage", () => {
    expect(outlookOf([ach("A", null, null)], {})).toEqual({ level: null, rarest: null, missable: 0, online: 0 });
  });
});

describe("temps restant", () => {
  const hltb = { name: "Hades", main: 1200, plus: 2400, full: 5700 };
  it("retire le temps déjà joué", () => {
    expect(hoursLeft(hltb, 2700)).toBe(50);
    expect(hoursLeft(hltb, null)).toBe(95);
  });
  it("se tait quand le temps moyen est dépassé ou inconnu", () => {
    expect(hoursLeft(hltb, 6000)).toBeNull();
    expect(hoursLeft(null, 10)).toBeNull();
    expect(hoursLeft({ ...hltb, full: null }, 10)).toBeNull();
  });
});

describe("sites de trophées", () => {
  it("propose RetroAchievements aux jeux d'émulateur seulement", () => {
    expect(trophySites(true)).toEqual(["retroAchievements"]);
    expect(trophySites(false)).not.toContain("retroAchievements");
  });
});
