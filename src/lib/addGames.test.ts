import { afterEach, describe, expect, it } from "vitest";
import { jeu } from "../test/jeu";
import { addToast, buildSummary, canChoose, folderOrigin, hasBuilds, toggled } from "./addGames";
import type { AddReport } from "./api";
import { setLang } from "./i18n";

afterEach(() => setLang("fr"));

const bilan = (champs: Partial<AddReport> = {}): AddReport => ({ added: [], folders: [], refused: [], scan: null, ...champs });

describe("ajout de jeux", () => {
  it("annonce un jeu, plusieurs jeux ou un dossier", () => {
    const un = { id: "other:a", title: "Hades" };
    expect(addToast(bilan({ added: [un] }))).toEqual({ title: "Hades ajouté", detail: "Rangé dans « Autres »" });
    expect(addToast(bilan({ added: [un, un, un], folders: ["Builds"] }))).toEqual({ title: "3 jeux ajoutés", detail: "Rangés dans « Autres »" });
    expect(addToast(bilan({ folders: ["Builds"] })).title).toBe("Dossier de jeux « Builds » ajouté");
    expect(addToast(bilan({ folders: ["A", "B"] })).title).toBe("2 dossiers de jeux ajoutés");
    setLang("en");
    expect(addToast(bilan({ added: [un, un] })).title).toBe("2 games added");
  });

  it("dit pourquoi un fichier est refusé, sans cacher ce qui a été ajouté", () => {
    const refus = { name: "note.txt", reason: "Choisis un fichier .exe." };
    expect(addToast(bilan({ refused: [refus] }))).toEqual({ title: "Rien n'a été ajouté", detail: "note.txt : Choisis un fichier .exe.", error: true });
    const mixte = addToast(bilan({ added: [{ id: "a", title: "Hades" }], refused: [refus, refus, refus] }));
    expect(mixte.error).toBeUndefined();
    expect(mixte.detail).toBe("note.txt : Choisis un fichier .exe. (et 2 autres)");
  });

  it("coche et décoche sans modifier la sélection d'origine", () => {
    const debut = new Set(["a"]);
    expect([...toggled(debut, "b")]).toEqual(["a", "b"]);
    expect([...toggled(debut, "a")]).toEqual([]);
    expect([...debut]).toEqual(["a"]);
  });
});

describe("dossiers de jeux", () => {
  it("distingue les dossiers choisis, lus d'office et absents", () => {
    expect(folderOrigin({ key: "a1", path: "D:\\Builds", chosen: true, found: true })).toBe("Ajouté par toi");
    expect(folderOrigin({ key: "a1", path: "E:\\Jeux", chosen: false, found: true })).toBe("Lu d'office");
    expect(folderOrigin({ key: "a1", path: "Z:\\Builds", chosen: true, found: false })).toBe("Ajouté par toi, introuvable");
  });
});

describe("versions d'un jeu", () => {
  it("ne concerne que les jeux sans launcher", () => {
    expect(hasBuilds(jeu({ platform: "other" }))).toBe(true);
    expect(hasBuilds(jeu({ platform: "other", launchArgsRefusal: "Lanceur tiers" }))).toBe(false);
    expect(hasBuilds(jeu({ platform: "other", builds: 2, launchArgsRefusal: "Script" }))).toBe(true);
    expect(hasBuilds(jeu({ platform: "steam" }))).toBe(false);
  });

  it("résume la version lancée, sinon l'exécutable", () => {
    expect(buildSummary(jeu({ version: "1.2.0", builds: 3, launchLabel: "Jeu.exe" }))).toBe("1.2.0 · 3 versions");
    expect(buildSummary(jeu({ version: "1.2.0", builds: 1, launchLabel: "Jeu.exe" }))).toBe("1.2.0");
    expect(buildSummary(jeu({ version: null, builds: 1, launchLabel: "Jeu.exe" }))).toBe("Jeu.exe");
  });

  it("propose un choix à partir de deux entrées", () => {
    const entree = { key: "a", label: "Jeu.exe", detail: "Jeu.exe", current: true, version: false };
    expect(canChoose({ automatic: true, list: [entree] })).toBe(false);
    expect(canChoose({ automatic: true, list: [entree, { ...entree, key: "b", current: false }] })).toBe(true);
  });
});
