import { describe, expect, it } from "vitest";
import type { Review } from "./api";
import { affinity, likeness, likingOf, readTaste, suggestGames, tasteOf } from "./taste";
import { fiche, jeu, JOUR } from "../test/jeu";

const NOW = 1_798_000_000;
const note = (overall: number): Review => ({ scores: {}, overall, text: null, updated: 0 });
const rogue = (title: string, more = {}) => jeu({ title, details: fiche({ genres: ["Action"], tags: ["Roguelike"] }), ...more });
const ferme = (title: string, more = {}) => jeu({ title, details: fiche({ genres: ["Simulation"], tags: ["Ferme"] }), ...more });

describe("goût pour un jeu", () => {
  it("monte avec la note, le favori et le temps joué, baisse avec l'abandon", () => {
    expect(likingOf(jeu(), NOW)).toBe(0);
    expect(likingOf(jeu({ review: note(90) }), NOW)).toBeGreaterThan(1);
    expect(likingOf(jeu({ review: note(20) }), NOW)).toBeLessThan(0);
    expect(likingOf(jeu({ favorite: true }), NOW)).toBe(1);
    expect(likingOf(jeu({ status: "dropped", playtimeMinutes: 6000 }), NOW)).toBe(-1);
  });
  it("une vieille partie compte moins qu'une partie récente", () => {
    const joue = (days: number) => likingOf(jeu({ playtimeMinutes: 3000, lastPlayed: NOW - days * JOUR }), NOW);
    expect(joue(5)).toBeGreaterThan(joue(900));
  });
});

describe("conseils", () => {
  const aime = rogue("Aimé", { favorite: true, playtimeMinutes: 5000, lastPlayed: NOW - 3 * JOUR });
  const lache = ferme("Lâché", { status: "dropped" });
  const proche = rogue("Proche");
  const loin = ferme("Loin");
  const fini = rogue("Fini", { status: "done" });
  const jeux = [loin, lache, fini, proche, aime];

  it("préfère ce qui ressemble aux jeux aimés et dit pourquoi", () => {
    const taste = readTaste(jeux, NOW);
    expect(affinity(proche, taste)).toBeGreaterThan(affinity(loin, taste));
    expect(suggestGames(jeux, taste, 3, NOW)).toEqual([{ game: proche, reason: { kind: "like", game: aime } }]);
  });
  it("sans rien de connu, propose des jeux jamais lancés sans inventer de raison", () => {
    const neufs = [rogue("B"), ferme("A")];
    const taste = readTaste(neufs, NOW);
    expect(taste.known).toBe(false);
    const found = suggestGames(neufs, taste, 2, NOW);
    expect(found.map((s) => s.game.title).sort()).toEqual(["A", "B"]);
    expect(found.every((s) => s.reason.kind === "new")).toBe(true);
  });
  it("écarte masqués, outils, finis, abandonnés et joués cette semaine", () => {
    const list = [aime, rogue("Masqué", { hidden: true }), rogue("Outil", { isTool: true }), rogue("Abandonné", { status: "dropped" }), fini];
    expect(suggestGames(list, readTaste(list, NOW), 5, NOW)).toEqual([]);
  });
  it("varie les conseils", () => {
    const amis = ferme("Aimé aussi", { favorite: true, lastPlayed: NOW - JOUR, playtimeMinutes: 600 });
    const list = [aime, amis, rogue("R1"), rogue("R2"), rogue("R3"), ferme("F1")];
    const picked = suggestGames(list, readTaste(list, NOW), 2, NOW).map((s) => s.game.title);
    expect(picked).toContain("F1");
  });
  it("ressemblance : 1 pour les mêmes traits, 0 sans rien en commun ou sans fiche", () => {
    const { rarity } = readTaste(jeux, NOW);
    expect(likeness(aime, proche, rarity)).toBeCloseTo(1);
    expect(likeness(aime, loin, rarity)).toBe(0);
    expect(likeness(aime, jeu(), rarity)).toBe(0);
  });
});

describe("goûts gardés", () => {
  it("rend les mêmes goûts pour la même liste, et les relit pour une nouvelle", () => {
    const jeux = [rogue("Hades", { favorite: true }), ferme("Stardew Valley")];
    expect(tasteOf(jeux)).toBe(tasteOf(jeux));
    expect(tasteOf([...jeux])).not.toBe(tasteOf(jeux));
  });
  it("donne une ressemblance de 1 à deux jeux aux mêmes traits, de 0 sans trait commun", () => {
    const { rarity } = readTaste([rogue("Hades"), ferme("Stardew Valley")], NOW);
    expect(likeness(rogue("Hades"), rogue("Dead Cells"), rarity)).toBeCloseTo(1);
    expect(likeness(rogue("Hades"), ferme("Stardew Valley"), rarity)).toBe(0);
  });
});
