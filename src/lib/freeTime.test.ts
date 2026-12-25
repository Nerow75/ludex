import { describe, expect, it } from "vitest";
import type { Habit } from "./api";
import { finishOf, finishText, fitOf, fitText, habitOf, nearestTime, pageOf, timedIdeas, timesWithIdeas, whyText } from "./freeTime";
import { readTaste } from "./taste";
import { espaces, fiche, jeu, JOUR } from "../test/jeu";

const NOW = Math.floor(Date.UTC(2026, 11, 25, 12) / 1000);
const HEURE = 3600;
const habitude = (fields: Partial<Habit> = {}): Habit => ({ sessions: 6, typicalSecs: 40 * 60, recentSecs: 0, firstStart: NOW - 90 * JOUR, ...fields });
const RIEN = habitude({ sessions: 0, typicalSecs: 0 });
const duree = (main: number | null) => ({ name: "Jeu", main, plus: null, full: null });
const commence = (played: number, main: number, more = {}) => jeu({ playtimeMinutes: played, lastPlayed: NOW - JOUR, hltb: duree(main), ...more });

describe("un jeu tient-il dans le temps libre", () => {
  it("l'histoire à finir passe avant la durée habituelle", () => {
    expect(fitOf(commence(560, 600), habitude({ typicalSecs: 2 * HEURE }), 45)).toEqual({ kind: "finish", minutes: 40 });
  });
  it("une histoire entière, seulement si le jeu n'a jamais été lancé", () => {
    expect(fitOf(jeu({ hltb: duree(110) }), RIEN, 120)).toEqual({ kind: "whole", minutes: 110 });
    expect(fitOf(jeu({ hltb: duree(110), lastPlayed: NOW }), RIEN, 60)).toBeNull();
  });
  it("suit la durée habituelle des parties, avec un peu de marge", () => {
    const joue = jeu({ lastPlayed: NOW, playtimeMinutes: 900 });
    expect(fitOf(joue, habitude(), 45)).toEqual({ kind: "usual", minutes: 40 });
    expect(fitOf(joue, habitude({ typicalSecs: 50 * 60 }), 45)?.kind).toBe("usual");
    expect(fitOf(joue, habitude({ typicalSecs: 90 * 60 }), 45)).toBeNull();
  });
  it("deux parties ne suffisent pas à connaître une habitude", () => {
    expect(fitOf(jeu({ lastPlayed: NOW, playtimeMinutes: 80 }), habitude({ sessions: 2 }), 45)).toBeNull();
  });
  it("sans habitude, un genre qui se joue par petites parties convient à un temps court", () => {
    const rogue = jeu({ details: fiche({ genres: ["Action"], tags: ["Roguelite"] }) });
    expect(fitOf(rogue, RIEN, 30)).toEqual({ kind: "quick", minutes: null });
    expect(fitOf(rogue, RIEN, 240)).toBeNull();
    expect(fitOf(jeu({ details: fiche({ tags: ["Casse-tête"] }) }), RIEN, 15)?.kind).toBe("quick");
  });
  it("un jeu en cours sans habitude se propose dès 30 minutes, un nouveau jeu dès 2 heures", () => {
    const cours = commence(300, 1200, { status: "playing" });
    expect(fitOf(cours, RIEN, 15)).toBeNull();
    expect(fitOf(cours, RIEN, 45)).toEqual({ kind: "go", minutes: 900 });
    const neuf = jeu({ hltb: duree(1500) });
    expect(fitOf(neuf, RIEN, 60)).toBeNull();
    expect(fitOf(neuf, RIEN, 120)).toEqual({ kind: "start", minutes: 1500 });
  });
});

describe("habitude d'un jeu à plusieurs versions", () => {
  it("garde la durée de la version la plus jouée et additionne le temps récent", () => {
    const a = jeu();
    const b = jeu();
    const habits = { [a.id]: habitude({ sessions: 2, recentSecs: 600, firstStart: 50 }), [b.id]: habitude({ typicalSecs: 1200, recentSecs: 900, firstStart: 90 }) };
    expect(habitOf({ ...a, versions: [a, b] }, habits)).toEqual({ sessions: 6, typicalSecs: 1200, recentSecs: 1500, firstStart: 50 });
    expect(habitOf(jeu(), habits).sessions).toBe(0);
  });
});

describe("idées selon le temps libre", () => {
  const presque = commence(560, 600, { title: "Presque fini", status: "playing" });
  const court = jeu({ title: "Parties courtes", lastPlayed: NOW, playtimeMinutes: 900 });
  const long = jeu({ title: "Parties longues", lastPlayed: NOW, playtimeMinutes: 900 });
  const habits = { [court.id]: habitude(), [long.id]: habitude({ typicalSecs: 3 * HEURE }) };
  const titres = (games: ReturnType<typeof jeu>[], minutes: number, playing = new Set<string>()) =>
    timedIdeas(games, habits, readTaste(games, NOW), minutes, playing).map((i) => i.game.title);

  it("propose d'abord l'histoire qui se finit, jamais un jeu trop long", () => {
    expect(titres([long, court, presque], 45)).toEqual(["Presque fini", "Parties courtes"]);
  });
  it("une longue soirée préfère les longues parties", () => {
    expect(titres([court, long], 240)).toEqual(["Parties longues", "Parties courtes"]);
    const bientot = commence(560, 600, { title: "Presque fini" });
    expect(titres([bientot, long], 240)).toEqual(["Parties longues", "Presque fini"]);
  });
  it("écarte jeux masqués, outils, finis, abandonnés, à mettre à jour ou déjà ouverts", () => {
    const base = { playtimeMinutes: 560, lastPlayed: NOW, hltb: duree(600) };
    const non = [
      jeu({ ...base, hidden: true }),
      jeu({ ...base, isTool: true }),
      jeu({ ...base, status: "done" }),
      jeu({ ...base, status: "dropped" }),
      jeu({ ...base, installState: { kind: "update_required" } }),
    ];
    expect(titres(non, 45)).toEqual([]);
    expect(titres([court], 45, new Set([court.id]))).toEqual([]);
  });
  it("les durées qui ont au moins une idée", () => {
    expect(timesWithIdeas([court, long], habits)).toEqual(["45", "60", "120", "240"]);
    expect(timesWithIdeas([long], habits)).toEqual(["240"]);
    expect(timesWithIdeas([court], habits, new Set([court.id]))).toEqual([]);
  });
  it("sans idée pour la durée voulue, la plus proche au-dessus, sinon la plus longue", () => {
    expect(nearestTime(["30", "45", "120"], "45")).toBe("45");
    expect(nearestTime(["30", "120"], "45")).toBe("120");
    expect(nearestTime(["15", "30"], "60")).toBe("30");
    expect(nearestTime([], "45")).toBeNull();
  });
  it("les autres idées tournent sans jamais laisser de trou", () => {
    expect(pageOf([1, 2, 3, 4, 5], 0, 3)).toEqual([1, 2, 3]);
    expect(pageOf([1, 2, 3, 4, 5], 1, 3)).toEqual([4, 5, 1]);
    expect(pageOf([1, 2], 4, 3)).toEqual([1, 2]);
    expect(pageOf([], 2, 3)).toEqual([]);
  });
});

describe("fin estimée de l'histoire", () => {
  it("divise le temps restant par le rythme des quatre dernières semaines", () => {
    const fin = finishOf(commence(600, 1200), habitude({ typicalSecs: HEURE, recentSecs: 20 * HEURE }), NOW)!;
    expect((fin.at - NOW) / JOUR).toBeCloseTo(14, 3);
    expect(fin.weeklySecs).toBeCloseTo(5 * HEURE);
    expect(fin.parts).toBe(10);
    expect(finishText(fin, NOW)).toBe("Histoire finie vers le 8 janvier");
  });
  it("un jeu commencé hier compte sur une semaine, pas sur un jour", () => {
    const fin = finishOf(commence(120, 540), habitude({ sessions: 1, recentSecs: 2 * HEURE, firstStart: NOW - JOUR }), NOW)!;
    expect((fin.at - NOW) / JOUR).toBeCloseTo(24.5, 3);
    expect(fin.parts).toBeNull();
  });
  it("au-delà de deux mois, le mois suffit ; la dernière partie se dit", () => {
    expect(finishText({ at: NOW + 80 * JOUR, weeklySecs: 1, parts: 9 }, NOW)).toBe("Histoire finie vers mars 2027");
    expect(finishText({ at: NOW + 3 * JOUR, weeklySecs: 1, parts: 1 }, NOW)).toBe("Histoire finie à la prochaine partie");
  });
  it("rien sans rythme, sans durée connue, une fois l'histoire faite ou à plus d'un an", () => {
    const rythme = habitude({ recentSecs: 10 * HEURE });
    expect(finishOf(commence(600, 1200), habitude(), NOW)).toBeNull();
    expect(finishOf(jeu({ playtimeMinutes: 600 }), rythme, NOW)).toBeNull();
    expect(finishOf(commence(1300, 1200), rythme, NOW)).toBeNull();
    expect(finishOf(commence(600, 1200, { status: "done" }), rythme, NOW)).toBeNull();
    expect(finishOf(commence(60, 12_000), habitude({ recentSecs: HEURE }), NOW)).toBeNull();
  });
});

describe("textes", () => {
  it("dit pourquoi le jeu convient", () => {
    expect(espaces(fitText({ kind: "finish", minutes: 40 }))).toBe("Il reste environ 40 min d'histoire");
    expect(espaces(fitText({ kind: "usual", minutes: 82 }))).toBe("Tes parties durent environ 1 h 22");
    expect(espaces(fitText({ kind: "go", minutes: 900 }))).toBe("En cours, encore 15 h d'histoire");
    expect(fitText({ kind: "quick", minutes: null })).toBe("Se joue par petites parties");
  });
  it("la seconde ligne donne la dernière partie, ou le goût pour un jeu jamais lancé", () => {
    const fit = { kind: "quick", minutes: null } as const;
    const aime = jeu({ title: "Hades™" });
    expect(whyText({ game: jeu({ lastPlayed: NOW }), fit, reason: { kind: "loved" } }, "hier")).toBe("hier");
    expect(whyText({ game: jeu(), fit, reason: { kind: "like", game: aime } }, "")).toBe("Parce que tu aimes Hades");
    expect(whyText({ game: jeu(), fit, reason: { kind: "new" } }, "")).toBe("Jamais lancé");
  });
});
