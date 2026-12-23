import { afterEach, describe, expect, it } from "vitest";
import { jeu } from "../test/jeu";
import { cardFacts, storyProgress } from "./card";
import { setLang } from "./i18n";

const duree = (main: number | null) => ({ name: "Hades", main, plus: null, full: null });

describe("storyProgress", () => {
  it("part de l'histoire déjà jouée et temps restant", () => {
    expect(storyProgress(jeu({ playtimeMinutes: 180, hltb: duree(540) }))).toEqual({ target: 540, ratio: 180 / 540, left: 360 });
  });
  it("histoire dépassée : barre pleine, rien ne reste", () => {
    expect(storyProgress(jeu({ playtimeMinutes: 900, hltb: duree(540) }))).toEqual({ target: 540, ratio: 1, left: 0 });
  });
  it("temps de jeu inconnu : compté comme zéro", () => {
    expect(storyProgress(jeu({ playtimeMinutes: null, hltb: duree(540) }))).toEqual({ target: 540, ratio: 0, left: 540 });
  });
  it("durée inconnue : rien", () => {
    expect(storyProgress(jeu({ playtimeMinutes: 180, hltb: null }))).toBeNull();
    expect(storyProgress(jeu({ playtimeMinutes: 180, hltb: duree(null) }))).toBeNull();
  });
});

describe("cardFacts", () => {
  afterEach(() => setLang("fr"));
  const plat = (list: string[]) => list.map((s) => s.replace(/\s/g, " "));

  it("jeu commencé : temps joué puis ce qui reste de l'histoire", () => {
    expect(plat(cardFacts(jeu({ playtimeMinutes: 180, hltb: duree(540) })))).toEqual(["3 h de jeu", "encore 6 h d'histoire"]);
  });
  it("histoire finie ou durée inconnue : temps joué seul", () => {
    expect(plat(cardFacts(jeu({ playtimeMinutes: 960, hltb: duree(540) })))).toEqual(["16 h de jeu"]);
    expect(plat(cardFacts(jeu({ playtimeMinutes: 960, hltb: null })))).toEqual(["16 h de jeu"]);
  });
  it("jamais joué : longueur de l'histoire, sinon rien", () => {
    expect(plat(cardFacts(jeu({ playtimeMinutes: 0, hltb: duree(540) })))).toEqual(["9 h d'histoire"]);
    expect(cardFacts(jeu({ playtimeMinutes: null, hltb: null }))).toEqual([]);
  });
  it("en anglais", () => {
    setLang("en");
    expect(plat(cardFacts(jeu({ playtimeMinutes: 180, hltb: duree(540) })))).toEqual(["3h played", "6h of story left"]);
  });
});
