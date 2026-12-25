import { afterEach, describe, expect, it } from "vitest";
import { loadLang, setLang, t } from "./i18n";
import { allPlaces, findPlaces } from "./places";
import { arrangeSections, collectionSections } from "./sections";

afterEach(() => setLang("fr"));

const lieux = (recherche: string, limite?: number) =>
  findPlaces(recherche, allPlaces(arrangeSections(collectionSections({ mine: [{ id: "c-1", name: "Soirées canapé", games: [] }], steam: [] }, []))), limite).map((p) => p.label);

describe("findPlaces : écrans et réglages", () => {
  it("trouve un réglage par son nom, sans accents", () => {
    expect(lieux("theme")[0]).toBe("Thème");
    expect(lieux("couleur accent")).toEqual(["Couleur d'accent"]);
  });

  it("trouve un écran par son nom ou par ce qu'on y fait", () => {
    expect(lieux("stat")[0]).toBe("Statistiques");
    expect(lieux("désinstaller")).toEqual(["Stockage"]);
    expect(lieux("temps de jeu")).toEqual(["Statistiques"]);
  });

  it("trouve une collection", () => {
    expect(lieux("canapé")[0]).toBe("Soirées canapé");
  });

  it("met le nom avant les mots proches", () => {
    expect(lieux("sauvegarde")[0]).toBe("Sauvegardes");
    expect(lieux("notif")[0]).toBe("Notifications");
  });

  it("ne propose rien pour deux lettres ou pour un titre de jeu", () => {
    expect(lieux("th")).toEqual([]);
    expect(lieux("the witcher")).toEqual([]);
    expect(lieux("hades")).toEqual([]);
    expect(lieux("")).toEqual([]);
  });

  it("ne suffit pas du nom de la page des Paramètres", () => {
    expect(lieux("paramètres", 99)).toEqual([]);
    expect(lieux("paramètres langue")).toEqual(["Langue"]);
  });

  it("s'arrête à la limite", () => {
    expect(lieux("jeu", 2)).toHaveLength(2);
  });

  it("suit la langue de l'interface", () => {
    setLang("en");
    expect(lieux("theme")[0]).toBe(t.settings.look.theme);
    expect(lieux("uninstall")).toEqual([t.common.sections.storage]);
  });

  it("chaque lieu a un nom et une adresse à lui", () => {
    const tous = allPlaces(arrangeSections([]));
    expect(new Set(tous.map((p) => p.id)).size).toBe(tous.length);
    expect(tous.every((p) => p.label && p.words)).toBe(true);
  });

  it("deux signes suffisent en chinois et en japonais", async () => {
    await loadLang("ja");
    setLang("ja");
    expect(lieux("言語")).toContain(t.settings.look.language);
    setLang("fr");
    expect(lieux("la")).toEqual([]);
  });
});
