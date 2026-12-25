import { describe, expect, it } from "vitest";
import { jeu } from "../test/jeu";
import type { Achievement, JournalDay, SessionEvent } from "./api";
import { ASK_AFTER_SECS, asksResume, lastUnlocks, latestEntry, showsResume } from "./resume";

const fin = (finishedSecs?: number): SessionEvent => ({ id: "steam:1", phase: "ended", playtimeMinutes: null, playtimeSource: null, finishedSecs });
const carnet = (quiet = false) => ({ entries: [{ at: 20, text: "au pont" }, { at: 10, text: "au camp" }], quiet });

const succes = (name: string, unlockedAt: number | null, unlocked = true): Achievement => ({
  store: "steam", apiName: name, name, description: null, icon: null, iconGray: null, hidden: false, unlocked, unlockedAt, globalPercent: null,
});
const jour = (date: string, gameId: string, achievements: Achievement[]): JournalDay => ({
  date, secs: 60, games: [{ gameId, title: "Jeu", secs: 60, sessions: [], unlocked: achievements.length, achievements, shots: [] }],
});

describe("asksResume : demander où on en était", () => {
  it("après une partie d'au moins dix minutes", () => {
    expect(asksResume(jeu(), fin(ASK_AFTER_SECS))).toBe(true);
    expect(asksResume(jeu(), fin(ASK_AFTER_SECS - 1))).toBe(false);
  });
  it("jamais pendant la partie, ni quand rien n'a été mesuré", () => {
    expect(asksResume(jeu(), { ...fin(ASK_AFTER_SECS), phase: "running" })).toBe(false);
    expect(asksResume(jeu(), fin())).toBe(false);
  });
  it("jamais pour un outil, un jeu masqué, terminé, abandonné ou absent", () => {
    const longue = fin(7200);
    expect(asksResume(jeu({ isTool: true }), longue)).toBe(false);
    expect(asksResume(jeu({ hidden: true }), longue)).toBe(false);
    expect(asksResume(jeu({ status: "done" }), longue)).toBe(false);
    expect(asksResume(jeu({ status: "dropped" }), longue)).toBe(false);
    expect(asksResume(undefined, longue)).toBe(false);
  });
  it("jamais pour un jeu réduit au silence", () => {
    expect(asksResume(jeu({ resume: carnet(true) }), fin(7200))).toBe(false);
    expect(asksResume(jeu({ resume: carnet() }), fin(7200))).toBe(true);
  });
});

describe("showsResume : bloc de la fiche", () => {
  it("montré pour un jeu déjà lancé, pas encore terminé", () => {
    expect(showsResume(jeu({ lastPlayed: 5 }))).toBe(true);
    expect(showsResume(jeu())).toBe(false);
    expect(showsResume(jeu({ lastPlayed: 5, status: "done" }))).toBe(false);
  });
  it("une note reste visible même une fois le jeu terminé", () => {
    expect(showsResume(jeu({ status: "done", resume: carnet() }))).toBe(true);
  });
});

describe("latestEntry", () => {
  it("la note la plus récente, ou rien", () => {
    expect(latestEntry(jeu({ resume: carnet() }))?.text).toBe("au pont");
    expect(latestEntry(jeu({ resume: { entries: [] } }))).toBeNull();
    expect(latestEntry(jeu())).toBeNull();
  });
});

describe("lastUnlocks : derniers succès", () => {
  it("les plus récents d'abord, trois au plus, ceux de ce jeu seulement", () => {
    const jours = [
      jour("2026-12-24", "a", [succes("Trois", 30), succes("Quatre", 40)]),
      jour("2026-12-23", "b", [succes("Ailleurs", 99)]),
      jour("2026-12-22", "a", [succes("Un", 10), succes("Deux", 20)]),
    ];
    expect(lastUnlocks(jours, "a").map((s) => s.name)).toEqual(["Quatre", "Trois", "Deux"]);
  });
  it("un succès sans nom ou pas débloqué est laissé de côté", () => {
    expect(lastUnlocks([jour("2026-12-24", "a", [succes("", 5), succes("Fermé", null, false)])], "a")).toEqual([]);
  });
});
