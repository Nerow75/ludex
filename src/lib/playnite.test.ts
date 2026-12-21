import { afterEach, describe, expect, it } from "vitest";
import type { PlayniteSummary } from "./api";
import { setLang } from "./i18n";
import { addedText, detailLines, hasNew } from "./playnite";

const vide: PlayniteSummary = { total: 0, favorites: 0, statuses: 0, playtimes: 0, later: 0, missing: 0, missingTitles: [], unknownStatuses: [] };

afterEach(() => setLang("fr"));

describe("hasNew", () => {
  it("vrai dès qu'un seul élément serait ajouté", () => {
    expect(hasNew(vide)).toBe(false);
    expect(hasNew({ ...vide, total: 200, missing: 4 })).toBe(false);
    expect(hasNew({ ...vide, statuses: 1 })).toBe(true);
  });
});

describe("addedText", () => {
  it("ne garde que ce qui n'est pas vide", () => {
    expect(addedText(vide)).toBe("");
    expect(addedText({ ...vide, favorites: 1 })).toBe("1 favori");
    expect(addedText({ ...vide, playtimes: 41, favorites: 2 })).toBe("41 temps de jeu et 2 favoris");
    expect(addedText({ ...vide, playtimes: 41, statuses: 12, favorites: 1 })).toBe("41 temps de jeu, 12 statuts et 1 favori");
  });

  it("en anglais", () => {
    setLang("en");
    expect(addedText({ ...vide, playtimes: 1, statuses: 2 })).toBe("1 playtime and 2 statuses");
  });
});

describe("detailLines", () => {
  it("rien à préciser", () => {
    expect(detailLines({ ...vide, total: 12, playtimes: 12 })).toEqual([]);
  });

  it("jeux pas installés, introuvables et statuts sans équivalent", () => {
    const lines = detailLines({ ...vide, later: 1, missing: 2, missingTitles: ["Doom", "Hollow Knight"], unknownStatuses: ["Speedrun"] });
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("1 jeu pas installé");
    expect(lines[1]).toBe("2 jeux introuvables dans Ludex : Doom, Hollow Knight.");
    expect(lines[2]).toContain("Speedrun");
  });

  it("dit que la liste des introuvables continue", () => {
    const [line] = detailLines({ ...vide, missing: 9, missingTitles: ["A", "B"] });
    expect(line).toBe("9 jeux introuvables dans Ludex : A, B…");
  });
});
