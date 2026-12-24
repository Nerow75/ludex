import { afterEach, describe, expect, it } from "vitest";
import { setLang } from "./i18n";
import { awaitingGames, libraryToast, nextScan, splitSources, welcomeReady } from "./scan";
import type { ScanResult, SourceReport } from "./api";
import { jeu } from "../test/jeu";

const scan = (partial: boolean, games = [jeu()]): ScanResult => ({ games, sources: [], partial, remembered: false });
const changement = (added: string[], removed: string[], complement = false) => ({ added, removed, scan: scan(false), complement });

describe("nextScan", () => {
  it("prend le nouveau scan, sauf un partiel arrivé après le scan complet", () => {
    const partiel = scan(true);
    const complet = scan(false);
    expect(nextScan(null, partiel)).toBe(partiel);
    expect(nextScan(partiel, complet)).toBe(complet);
    expect(nextScan(complet, partiel)).toBe(complet);
    const autre = scan(false);
    expect(nextScan(complet, autre)).toBe(autre);
  });
  it("avant l'autorisation, le premier affichage remplace la bibliothèque vide", () => {
    const attente = { ...scan(false, []), waiting: true };
    const partiel = scan(true);
    expect(nextScan(attente, partiel)).toBe(partiel);
    expect(awaitingGames(attente)).toBe(false);
  });
});

describe("awaitingGames", () => {
  it("attend tant que rien n'est reçu ou que le premier affichage n'a aucun jeu", () => {
    expect(awaitingGames(null)).toBe(true);
    expect(awaitingGames(scan(true, []))).toBe(true);
    expect(awaitingGames(scan(true, [jeu({ isTool: true })]))).toBe(true);
    expect(awaitingGames(scan(true))).toBe(false);
    // Scan complet sans jeu : « Aucun jeu trouvé », plus de squelette.
    expect(awaitingGames(scan(false, []))).toBe(false);
  });
});

describe("welcomeReady", () => {
  it("écran dû montré après le scan complet seulement", () => {
    expect(welcomeReady(null, true)).toBe(false);
    expect(welcomeReady(scan(true), true)).toBe(false);
    expect(welcomeReady(scan(false), true)).toBe(true);
    expect(welcomeReady(scan(false, []), true)).toBe(true);
    expect(welcomeReady(scan(false), false)).toBe(false);
  });
});

describe("libraryToast", () => {
  it("nouveaux jeux et jeux retirés", () => {
    expect(libraryToast(changement(["Hades"], []))).toEqual({ title: "Nouveau jeu : Hades", detail: undefined });
    expect(libraryToast(changement(["Hades", "Celeste", "Portal"], []))).toEqual({ title: "3 nouveaux jeux", detail: "Hades, Celeste, Portal" });
    expect(libraryToast(changement(["Hades"], ["Portal"]))).toEqual({ title: "Nouveau jeu : Hades", detail: "Jeu retiré : Portal" });
    expect(libraryToast(changement([], ["Portal", "Celeste"]))).toEqual({ title: "2 jeux retirés", detail: "Portal, Celeste" });
    expect(libraryToast(changement([], []))).toBeNull();
  });

  it("aucun toast pour le complément du premier scan", () => {
    expect(libraryToast(changement(["Cyberpunk 2077", "Dofus 3", "FC 24"], [], true))).toBeNull();
    expect(libraryToast(changement([], ["GTA V"], true))).toBeNull();
  });
});

describe("libraryToast en anglais", () => {
  afterEach(() => setLang("fr"));

  it("nouveaux jeux et jeux retirés", () => {
    setLang("en");
    expect(libraryToast(changement(["Hades"], []))).toEqual({ title: "New game: Hades", detail: undefined });
    expect(libraryToast(changement(["Hades", "Celeste", "Portal"], []))).toEqual({ title: "3 new games", detail: "Hades, Celeste, Portal" });
    expect(libraryToast(changement(["Hades"], ["Portal"]))).toEqual({ title: "New game: Hades", detail: "Game removed: Portal" });
    expect(libraryToast(changement([], ["Portal", "Celeste"]))).toEqual({ title: "2 games removed", detail: "Portal, Celeste" });
  });
});

describe("splitSources", () => {
  it("met à part les launchers absents, sauf s'ils sont désactivés ou en erreur", () => {
    const source = (platform: SourceReport["platform"], champs: Partial<SourceReport> = {}): SourceReport => ({ platform, installed: false, count: 0, error: null, disabled: false, ...champs });
    const steam = source("steam", { installed: true, count: 3 });
    const heroic = source("heroic");
    const gog = source("gog", { disabled: true });
    const humble = source("humble", { error: "illisible" });
    const arc = source("arc");
    expect(splitSources([steam, heroic, gog, humble, arc])).toEqual({ here: [steam, gog, humble], absent: [heroic, arc] });
    expect(splitSources([])).toEqual({ here: [], absent: [] });
  });
});
