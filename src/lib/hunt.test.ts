import { describe, expect, it } from "vitest";
import { jeu } from "../test/jeu";
import type { Achievement, Achievements, Game } from "./api";
import { huntedCard, huntedVersion, justUnlocked, nearGames, nextGoals } from "./hunt";
import { groupVersions } from "./versions";

const NOW = 1_800_000_000;
const DAY = 86400;

const succes = (unlocked: number, total: number, store: Achievements["store"] = "steam"): Achievements => ({ store, unlocked, total, lastUnlocked: null });
const avec = (title: string, unlocked: number, total: number, plus: Partial<Game> = {}) => jeu({ id: `steam:${title}`, title, achievements: succes(unlocked, total), ...plus });

function ach(apiName: string, plus: Partial<Achievement> = {}): Achievement {
  return { store: "steam", apiName, name: apiName, description: null, icon: null, iconGray: null, hidden: false, unlocked: false, unlockedAt: null, globalPercent: null, ...plus };
}
const noms = (list: readonly Achievement[]) => list.map((a) => a.apiName);

describe("jeu à platiner", () => {
  it("retrouve la version choisie derrière une carte, et la lance elle", () => {
    const steam = avec("Hades", 3, 49, { hunted: true });
    const epic = jeu({ id: "epic:1", title: "Hades", platform: "epic", lastPlayed: NOW });
    const cartes = groupVersions([steam, epic]);
    expect(cartes[0].id).toBe("epic:1");
    const carte = huntedCard(cartes)!;
    expect(carte.id).toBe(steam.id);
    expect(huntedVersion(carte).id).toBe(steam.id);
  });

  it("aucun quand rien n'est choisi ou que le jeu est masqué", () => {
    expect(huntedCard([avec("A", 1, 2)])).toBeNull();
    expect(huntedCard([avec("A", 1, 2, { hunted: true, hidden: true })])).toBeNull();
  });
});

describe("jeux les plus proches du platine", () => {
  it("à moitié faits d'abord, le moins de succès restants en tête, cinq au plus", () => {
    const jeux = [
      avec("Loin", 10, 100),
      avec("Petit", 1, 5),
      avec("Proche", 48, 50),
      avec("Moyen", 40, 50),
      avec("Aussi", 9, 10),
      avec("Encore", 60, 80),
      avec("Dernier", 50, 80),
    ];
    expect(nearGames(jeux).map((n) => [n.game.title, n.left])).toEqual([["Aussi", 1], ["Proche", 2], ["Moyen", 10], ["Encore", 20], ["Dernier", 30]]);
  });

  it("ni fini, ni jamais commencé, ni masqué, ni abandonné, ni déjà choisi", () => {
    const jeux = [
      avec("Fini", 5, 5),
      avec("Neuf", 0, 5),
      jeu({ title: "Sans succès", achievements: null }),
      avec("Masqué", 4, 5, { hidden: true }),
      avec("Abandonné", 4, 5, { status: "dropped" }),
      avec("Choisi", 4, 5, { hunted: true }),
    ];
    expect(nearGames(jeux)).toEqual([]);
  });

  it("propose la version qui porte les succès", () => {
    const epic = jeu({ id: "epic:1", title: "Hades", platform: "epic", lastPlayed: NOW });
    expect(nearGames(groupVersions([avec("Hades", 30, 49), epic]))[0].game.id).toBe("steam:Hades");
  });
});

describe("succès à viser", () => {
  const liste = [
    ach("Caché", { name: "", hidden: true, globalPercent: 90 }),
    ach("Rare", { globalPercent: 2 }),
    ach("Fait", { unlocked: true, globalPercent: 95 }),
    ach("Courant", { globalPercent: 60 }),
    ach("Moyen", { globalPercent: 30 }),
  ];

  it("les plus courants, un succès caché seulement s'il ne reste que lui", () => {
    expect(noms(nextGoals(liste, new Set()))).toEqual(["Courant", "Moyen", "Rare"]);
    expect(noms(nextGoals([liste[0], liste[1]], new Set()))).toEqual(["Rare", "Caché"]);
  });

  it("ceux marqués « À faire » passent devant", () => {
    expect(noms(nextGoals(liste, new Set(["Rare", "Fait"])))).toEqual(["Rare", "Courant", "Moyen"]);
  });

  it("hors ligne, sans pourcentages : l'ordre de la liste", () => {
    expect(noms(nextGoals([ach("B"), ach("A"), ach("C"), ach("D")], new Set()))).toEqual(["B", "A", "C"]);
  });
});

describe("succès de la dernière partie", () => {
  const liste = [
    ach("Avant", { unlocked: true, unlockedAt: NOW - 3 * DAY }),
    ach("Premier", { unlocked: true, unlockedAt: NOW - 3000 }),
    ach("Second", { unlocked: true, unlockedAt: NOW - 1000 }),
    ach("À la main", { unlocked: true }),
    ach("Reste"),
  ];

  it("depuis le début de la partie, le plus récent d'abord", () => {
    expect(noms(justUnlocked(liste, NOW - 3600, NOW))).toEqual(["Second", "Premier"]);
  });

  it("rien sans partie connue, ni après une semaine", () => {
    expect(justUnlocked(liste, null, NOW)).toEqual([]);
    expect(justUnlocked(liste, NOW - 3600, NOW + 8 * DAY)).toEqual([]);
  });
});
