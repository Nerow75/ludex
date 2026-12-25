import { afterEach, describe, expect, it } from "vitest";
import {
  COUCH_BATCH,
  COUCH_LETTER_COLUMNS,
  COUCH_LETTERS,
  COUCH_QUERY_MAX,
  couchChoices,
  couchSearch,
  couchSearchKey,
  couchTyped,
  cycleLauncher,
  eraseText,
  hasCouchFilters,
  NO_COUCH_FILTERS,
  resultLimit,
  typeText,
  withChoice,
} from "./couchSearch";
import { fiche, jeu, jeuAmbiance } from "../test/jeu";
import { setLang } from "./i18n";

afterEach(() => setLang("fr"));

const titres = (games: { title: string }[]) => games.map((g) => g.title);
const choix = (list: ReturnType<typeof couchChoices>) => list.map((c) => [c.value, c.label, c.count]);

const hades = jeu({ title: "Hades", platform: "epic", favorite: true, status: "done", details: fiche({ genres: ["Action", "RPG"], moods: ["intense"] }) });
const celeste = jeu({ title: "Celeste", platform: "steam", status: "todo", details: fiche({ genres: ["Action"], moods: ["intense"] }) });
const stardew = jeu({ title: "Stardew Valley", platform: "steam", details: fiche({ genres: ["Simulation", "RPG"], moods: ["chill"] }) });
const cache = jeu({ title: "Caché", platform: "gog", hidden: true, favorite: true });
const games = [stardew, hades, celeste, cache];

describe("texte tapé au clavier à l'écran", () => {
  it("clavier complet, lignes pleines", () => {
    expect(new Set(COUCH_LETTERS).size).toBe(36);
    expect(COUCH_LETTERS.length % COUCH_LETTER_COLUMNS).toBe(0);
  });
  it("ajoute, sans espace en tête ni en double", () => {
    expect(typeText("ha", "d")).toBe("had");
    expect(typeText("", " ")).toBe("");
    expect(typeText("rocket", " ")).toBe("rocket ");
    expect(typeText("rocket ", " ")).toBe("rocket ");
  });
  it("longueur bornée", () => {
    const plein = "a".repeat(COUCH_QUERY_MAX);
    expect(typeText(plein, "b")).toBe(plein);
    expect(typeText(plein, "b", plein.length + 1)).toBe(`${plein}b`);
  });
  it("efface un caractère entier, rien si vide", () => {
    expect(eraseText("cé")).toBe("c");
    expect(eraseText("a🎮")).toBe("a");
    expect(eraseText("")).toBe("");
  });
});

describe("couchSearch : jeux trouvés", () => {
  it("sans recherche ni filtre : de A à Z, jeux masqués écartés", () => {
    expect(titres(couchSearch(games, "", NO_COUCH_FILTERS))).toEqual(["Celeste", "Hades", "Stardew Valley"]);
  });
  it("recherche tolérante, espace final sans effet", () => {
    expect(titres(couchSearch(games, "stard ", NO_COUCH_FILTERS))).toEqual(["Stardew Valley"]);
    expect(titres(couchSearch(games, "celesre", NO_COUCH_FILTERS))).toEqual(["Celeste"]);
  });
  it("filtres cumulés", () => {
    expect(titres(couchSearch(games, "", { ...NO_COUCH_FILTERS, genre: "RPG" }))).toEqual(["Hades", "Stardew Valley"]);
    expect(titres(couchSearch(games, "", { ...NO_COUCH_FILTERS, genre: "RPG", launcher: "steam" }))).toEqual(["Stardew Valley"]);
    expect(titres(couchSearch(games, "", { ...NO_COUCH_FILTERS, mood: "intense", status: "done" }))).toEqual(["Hades"]);
    expect(titres(couchSearch(games, "", { ...NO_COUCH_FILTERS, status: "none" }))).toEqual(["Stardew Valley"]);
    expect(titres(couchSearch(games, "", { ...NO_COUCH_FILTERS, launcher: "favorites" }))).toEqual(["Hades"]);
  });
});

describe("couchChoices : choix d'un filtre", () => {
  it("launchers présents seulement, favoris d'abord", () => {
    expect(choix(couchChoices(games, "", NO_COUCH_FILTERS, "launcher"))).toEqual([
      ["", "Tous", 3],
      ["favorites", "Favoris", 1],
      ["steam", "Steam", 2],
      ["epic", "Epic Games", 1],
    ]);
  });
  it("comptés avec la recherche et les autres filtres", () => {
    expect(choix(couchChoices(games, "", { ...NO_COUCH_FILTERS, launcher: "steam" }, "genre"))).toEqual([
      ["", "Tous", 2],
      ["Action", "Action", 1],
      ["RPG", "RPG", 1],
      ["Simulation", "Simulation", 1],
    ]);
    expect(choix(couchChoices(games, "hades", NO_COUCH_FILTERS, "mood"))).toEqual([
      ["", "Toutes", 1],
      ["intense", "Intense", 1],
    ]);
  });
  it("le filtre lui-même ne réduit pas ses propres choix", () => {
    expect(couchChoices(games, "", { ...NO_COUCH_FILTERS, mood: "chill" }, "mood").map((c) => c.value)).toEqual(["", "chill", "intense"]);
  });
  it("choix en cours gardé même sans aucun jeu", () => {
    expect(choix(couchChoices(games, "", { ...NO_COUCH_FILTERS, launcher: "gog" }, "launcher"))).toContainEqual(["gog", "GOG", 0]);
    expect(choix(couchChoices(games, "", { ...NO_COUCH_FILTERS, genre: "Sport" }, "genre"))).toContainEqual(["Sport", "Sport", 0]);
  });
  it("statuts et « Sans statut »", () => {
    expect(choix(couchChoices(games, "", NO_COUCH_FILTERS, "status"))).toEqual([
      ["", "Tous", 3],
      ["todo", "À faire", 1],
      ["done", "Terminé", 1],
      ["none", "Sans statut", 1],
    ]);
  });
  it("libellés en anglais", () => {
    setLang("en");
    const course = jeuAmbiance(["friends"], { details: fiche({ genres: ["Course"], moods: ["friends"] }) });
    expect(choix(couchChoices([course], "", NO_COUCH_FILTERS, "genre"))).toEqual([["", "All", 1], ["Course", "Racing", 1]]);
    expect(choix(couchChoices([course], "", NO_COUCH_FILTERS, "mood"))).toEqual([["", "All", 1], ["friends", "With friends", 1]]);
  });
});

describe("choisir et retirer un filtre", () => {
  it("valeur vide : filtre retiré", () => {
    const f = withChoice(NO_COUCH_FILTERS, "genre", "RPG");
    expect(f.genre).toBe("RPG");
    expect(hasCouchFilters(f)).toBe(true);
    expect(withChoice(f, "genre", "")).toEqual(NO_COUCH_FILTERS);
    expect(hasCouchFilters(NO_COUCH_FILTERS)).toBe(false);
  });
  it("LT et RT : launcher voisin, en boucle, sans passer par un launcher vide", () => {
    const tour = [];
    let f = NO_COUCH_FILTERS;
    for (let i = 0; i < 4; i++) {
      f = cycleLauncher(games, "", f, 1);
      tour.push(f.launcher);
    }
    expect(tour).toEqual(["favorites", "steam", "epic", "all"]);
    expect(cycleLauncher(games, "", NO_COUCH_FILTERS, -1).launcher).toBe("epic");
  });
  it("aucun jeu : reste sur « Tous »", () => {
    expect(cycleLauncher([], "", NO_COUCH_FILTERS, 1)).toEqual(NO_COUCH_FILTERS);
  });
});

describe("resultLimit : résultats posés par lots", () => {
  it("un lot au départ, un de plus à l'approche du bout", () => {
    expect(resultLimit(COUCH_BATCH, -1, 500)).toBe(COUCH_BATCH);
    expect(resultLimit(COUCH_BATCH, 10, 500)).toBe(COUCH_BATCH);
    expect(resultLimit(COUCH_BATCH, COUCH_BATCH - 1, 500)).toBe(2 * COUCH_BATCH);
  });
  it("le dernier jeu est toujours posé", () => {
    expect(resultLimit(COUCH_BATCH, 499, 500)).toBeGreaterThanOrEqual(500);
  });
});

describe("vrai clavier", () => {
  it("lettre ou chiffre depuis les rangées, pas les raccourcis", () => {
    expect(["h", "É", "7"].map((key) => couchTyped({ key }))).toEqual(["h", "É", "7"]);
    expect([" ", "Enter", "F5", "."].map((key) => couchTyped({ key }))).toEqual([null, null, null, null]);
    expect(couchTyped({ key: "h", ctrlKey: true })).toBeNull();
  });
  it("dans la recherche : écrit, efface, navigue", () => {
    expect(couchSearchKey({ key: "a" }, false)).toEqual({ text: "a" });
    expect(couchSearchKey({ key: "-" }, true)).toEqual({ text: "-" });
    expect(couchSearchKey({ key: "Backspace" }, true)).toEqual({ action: "erase" });
    expect(couchSearchKey({ key: "Escape" }, false)).toEqual({ action: "back" });
    expect(couchSearchKey({ key: "ArrowDown" }, false)).toEqual({ action: "down" });
    expect(couchSearchKey({ key: "Tab" }, false)).toBeNull();
  });
  it("Espace et Ctrl+D : le jeu choisi aux flèches, sinon une espace et rien", () => {
    expect(couchSearchKey({ key: " " }, false)).toEqual({ text: " " });
    expect(couchSearchKey({ key: " " }, true)).toEqual({ action: "fiche" });
    expect(couchSearchKey({ key: "d", ctrlKey: true }, true)).toEqual({ action: "favorite" });
    expect(couchSearchKey({ key: "d", ctrlKey: true }, false)).toBeNull();
  });
});
