import { describe, expect, it } from "vitest";
import { jeu } from "../test/jeu";
import { ludexCounts, onlyDigits, sessionSecs, stepTime, timeFields, totalMinutes, typedMinutes } from "./playtime";

describe("durée saisie", () => {
  it("heures et minutes, un champ vide vaut zéro", () => {
    expect(typedMinutes({ hours: "1", minutes: "20" })).toBe(80);
    expect(typedMinutes({ hours: "", minutes: "45" })).toBe(45);
    expect(typedMinutes({ hours: "2", minutes: "" })).toBe(120);
    expect(typedMinutes({ hours: "", minutes: "90" })).toBe(90);
  });
  it("rien de saisi ou autre chose que des chiffres : refusé", () => {
    expect(typedMinutes({ hours: "", minutes: "" })).toBeNull();
    expect(typedMinutes({ hours: "1,5", minutes: "" })).toBeNull();
    expect(typedMinutes({ hours: "-1", minutes: "5" })).toBeNull();
    expect(onlyDigits("1 h 30")).toBe("130");
  });
  it("champs remplis depuis une durée, et retour", () => {
    expect(timeFields(80)).toEqual({ hours: "1", minutes: "20" });
    expect(timeFields(0)).toEqual({ hours: "0", minutes: "0" });
    for (const n of [1, 59, 60, 1439, 60_001]) expect(typedMinutes(timeFields(n))).toBe(n);
  });
});

describe("sessionSecs", () => {
  it("entre une minute et 24 heures", () => {
    expect(sessionSecs({ hours: "0", minutes: "1" }, 600)).toBe(60);
    expect(sessionSecs({ hours: "24", minutes: "0" }, 600)).toBe(86_400);
    expect(sessionSecs({ hours: "0", minutes: "0" }, 600)).toBeNull();
    expect(sessionSecs({ hours: "24", minutes: "1" }, 600)).toBeNull();
  });
  it("sessions regroupées de plus de 24 heures : la durée mesurée reste permise", () => {
    expect(sessionSecs({ hours: "30", minutes: "0" }, 30 * 3600)).toBe(30 * 3600);
    expect(sessionSecs({ hours: "31", minutes: "0" }, 30 * 3600)).toBeNull();
  });
});

describe("durée changée sans clavier", () => {
  it("une heure ou cinq minutes à la fois, avec la retenue", () => {
    expect(stepTime({ hours: "1", minutes: "30" }, "hours", 1)).toEqual({ hours: "2", minutes: "30" });
    expect(stepTime({ hours: "1", minutes: "58" }, "minutes", 1)).toEqual({ hours: "2", minutes: "3" });
    expect(stepTime({ hours: "2", minutes: "0" }, "minutes", -1)).toEqual({ hours: "1", minutes: "55" });
  });
  it("jamais sous zéro, champ vide compté comme zéro", () => {
    expect(stepTime({ hours: "0", minutes: "3" }, "minutes", -1)).toEqual({ hours: "0", minutes: "0" });
    expect(stepTime({ hours: "", minutes: "" }, "hours", 1)).toEqual({ hours: "1", minutes: "0" });
  });
});

describe("temps total", () => {
  it("zéro permis, plafond de 100 000 heures", () => {
    expect(totalMinutes({ hours: "0", minutes: "" })).toBe(0);
    expect(totalMinutes({ hours: "100000", minutes: "0" })).toBe(6_000_000);
    expect(totalMinutes({ hours: "100000", minutes: "1" })).toBeNull();
    expect(totalMinutes({ hours: "", minutes: "" })).toBeNull();
  });
  it("modifiable seulement quand Ludex est seul à compter", () => {
    expect(ludexCounts(jeu({ platform: "epic", playtimeSource: "ludex" }))).toBe(true);
    expect(ludexCounts(jeu({ platform: "riot", playtimeSource: null }))).toBe(true);
    expect(ludexCounts(jeu({ playtimeSource: "launcher" }))).toBe(false);
    expect(ludexCounts(jeu({ playtimeSource: null, launcherTracksPlaytime: true }))).toBe(false);
    expect(ludexCounts(jeu({ platform: "epic", playtimeSource: null, isTool: true }))).toBe(false);
  });
});
