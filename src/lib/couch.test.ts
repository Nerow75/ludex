import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { achievementsOwner, cardAt, couchKey, dustParticles, couchKeyAction, couchPadAction, couchRows, initialFocus, letterStep, localDate, nameFrom, neighbour, shelfPlan, stepRow, TIME_ROW, timeTitle, todaySecs, withPhrase, withTimeRow } from "./couch";
import { jeu, jeuAmbiance, JOUR, maintenant } from "../test/jeu";
import type { Collection } from "./api";
import { setLang } from "./i18n";
import { NO_RULES } from "./smart";
import { groupVersions } from "./versions";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-19T20:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  setLang("fr");
});

const titres = (games: { title: string }[]) => games.map((g) => g.title);
const aucun: ReadonlySet<string> = new Set();
const ilYa = (jours: number) => maintenant() - jours * JOUR;
const rangee = (rows: ReturnType<typeof couchRows>, id: string) => rows.find((r) => r.id === id);

describe("withTimeRow : rangée « J'ai 45 min »", () => {
  const rows = couchRows([jeu({ title: "En cours", status: "playing", lastPlayed: ilYa(1) }), jeu({ title: "B", favorite: true })], aucun);
  const court = jeu({ title: "Court" });

  it("juste après la première rangée, avec la durée dans le titre", () => {
    const avec = withTimeRow(rows, "45", [court]);
    expect(avec.map((r) => r.id)).toEqual(["resume", TIME_ROW, "favorites", "all"]);
    expect(avec[1].title).toBe("J'ai 45 min");
    expect(titres(avec[1].games)).toEqual(["Court"]);
  });

  it("absente sans idée ou sans durée possible", () => {
    expect(withTimeRow(rows, "45", [])).toBe(rows);
    expect(withTimeRow(rows, null, [court])).toBe(rows);
  });

  it("limitée comme les autres rangées", () => {
    expect(withTimeRow(rows, "30", [court, jeu(), jeu()], 2)[1].games).toHaveLength(2);
  });

  it("la soirée a son propre titre, dans les deux langues", () => {
    expect(timeTitle("240")).toBe("J'ai la soirée");
    setLang("en");
    expect(timeTitle("240")).toBe("I have all evening");
  });
});

describe("withPhrase : phrase toute faite dans une note", () => {
  it("seule dans une note vide, prête pour la suite", () => {
    expect(withPhrase("  ", "Juste avant un boss")).toBe("Juste avant un boss ");
  });

  it("ajoutée après le texte tapé, avec un point au besoin", () => {
    expect(withPhrase("Chapitre 3", "Juste avant un boss")).toBe("Chapitre 3. Juste avant un boss ");
    expect(withPhrase("Chapitre 3 !", "Juste avant un boss")).toBe("Chapitre 3 ! Juste avant un boss ");
  });

  it("jamais deux fois la même", () => {
    expect(withPhrase("Juste avant un boss", "Juste avant un boss")).toBe("Juste avant un boss");
  });
});

describe("couchRows : rangées du mode canapé", () => {
  it("ordre des rangées, vides absentes", () => {
    const rows = couchRows([jeu({ title: "B", lastPlayed: ilYa(2) }), jeu({ title: "A" })], aucun);
    expect(rows.map((r) => r.id)).toEqual(["recent", "all"]);
    expect(titres(rangee(rows, "all")!.games)).toEqual(["A", "B"]);
  });

  it("Reprendre : partie en cours d'abord, puis « En cours » du plus récent au plus ancien", () => {
    const vieux = jeu({ title: "En cours ancien", status: "playing", lastPlayed: ilYa(40) });
    const recent = jeu({ title: "En cours récent", status: "playing", lastPlayed: ilYa(1) });
    const live = jeu({ title: "En jeu", lastPlayed: ilYa(60) });
    const rows = couchRows([vieux, recent, live], new Set([live.id]));
    expect(titres(rangee(rows, "resume")!.games)).toEqual(["En jeu", "En cours récent", "En cours ancien"]);
  });

  it("Récents sans les jeux de Reprendre", () => {
    const enCours = jeu({ title: "En cours", status: "playing", lastPlayed: ilYa(1) });
    const autre = jeu({ title: "Autre", lastPlayed: ilYa(3) });
    const rows = couchRows([enCours, autre], aucun);
    expect(titres(rangee(rows, "recent")!.games)).toEqual(["Autre"]);
  });

  it("jeux masqués et outils écartés partout", () => {
    const rows = couchRows(
      [
        jeu({ title: "Masqué", hidden: true, favorite: true, lastPlayed: ilYa(1) }),
        jeu({ title: "Outil", isTool: true, hidden: true, lastPlayed: ilYa(1) }),
        jeuAmbiance(["chill"], { title: "Masqué chill", hidden: true }),
        jeu({ title: "Visible" }),
      ],
      aucun,
    );
    expect(rows.flatMap((r) => titres(r.games))).toEqual(["Visible"]);
  });

  it("Favoris du plus récent au plus ancien", () => {
    const rows = couchRows([jeu({ title: "F1", favorite: true, lastPlayed: ilYa(9) }), jeu({ title: "F2", favorite: true, lastPlayed: ilYa(1) })], aucun);
    expect(titres(rangee(rows, "favorites")!.games)).toEqual(["F2", "F1"]);
  });

  it("une rangée par ambiance, avec son libellé", () => {
    const rows = couchRows([jeuAmbiance(["chill"], { title: "Calme" }), jeuAmbiance(["friends"], { title: "Coop" })], aucun);
    expect(rows.filter((r) => r.id.startsWith("mood:")).map((r) => [r.id, r.title, titres(r.games)])).toEqual([
      ["mood:chill", "Chill", ["Calme"]],
      ["mood:friends", "Entre amis", ["Coop"]],
    ]);
  });

  it("rangées limitées, sauf « Tous les jeux »", () => {
    const games = Array.from({ length: 30 }, (_, i) => jeu({ favorite: true, lastPlayed: ilYa(i + 1) }));
    const rows = couchRows(games, aucun, [], 5);
    expect(rangee(rows, "favorites")!.games).toHaveLength(5);
    expect(rangee(rows, "recent")!.games).toHaveLength(5);
    expect(rangee(rows, "all")!.games).toHaveLength(30);
  });

  it("collections après Récents, complètes et de A à Z, vides et jeux masqués absents", () => {
    const b = jeu({ title: "B", lastPlayed: ilYa(1) });
    const a = jeu({ title: "A" });
    const cache = jeu({ title: "C", hidden: true });
    const collection = (id: string, name: string, games: string[]): Collection => ({ id, name, games });
    const auto: Collection = { id: "auto", name: "Jamais lancés", games: [], rules: { ...NO_RULES, played: "never" } };
    const rows = couchRows([b, a, cache], aucun, [collection("1", "Soirées", [b.id, a.id, cache.id]), collection("2", "Vide", [cache.id]), auto], 1);
    expect(rows.map((r) => [r.id, r.title, titres(r.games), !!r.sorted])).toEqual([
      ["recent", "Récents", ["B"], false],
      ["col:1", "Soirées", ["A", "B"], true],
      ["col:auto", "Jamais lancés", ["A"], true],
      ["all", "Tous les jeux", ["A", "B"], true],
    ]);
  });
});

describe("initialFocus : jaquette choisie à l'ouverture", () => {
  it("jeu de « Ce soir », dans la première rangée qui le contient", () => {
    const enCours = jeu({ title: "En cours", status: "playing", lastPlayed: ilYa(2) });
    const games = [jeu({ lastPlayed: ilYa(1) }), enCours];
    const rows = couchRows(games, aucun);
    expect(initialFocus(rows, games, aucun)).toBe(couchKey("resume", enCours.id));
  });
  it("sinon le dernier lancé, dans Récents", () => {
    const dernier = jeu({ lastPlayed: ilYa(1) });
    const games = [jeu(), dernier];
    expect(initialFocus(couchRows(games, aucun), games, aucun)).toBe(couchKey("recent", dernier.id));
  });
  it("aucune rangée : rien", () => {
    expect(initialFocus([], [], aucun)).toBeNull();
  });
});

describe("couchKeyAction : clavier", () => {
  it("touches reconnues", () => {
    const touches = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", " ", "PageUp", "PageDown", "Home", "End", "Escape", "Backspace", "F11", "F10", "ContextMenu"];
    expect(touches.map((key) => couchKeyAction({ key }))).toEqual([
      "up", "down", "left", "right", "confirm", "fiche", "prevRow", "nextRow", "first", "last", "back", "back", "fullscreen", "menu", "menu",
    ]);
  });
  it("Ctrl+D favori, Ctrl+F recherche, autres raccourcis ignorés", () => {
    expect(couchKeyAction({ key: "d", ctrlKey: true })).toBe("favorite");
    expect(couchKeyAction({ key: "D", ctrlKey: true })).toBe("favorite");
    expect(couchKeyAction({ key: "f", ctrlKey: true })).toBe("search");
    expect(couchKeyAction({ key: "ArrowLeft", ctrlKey: true })).toBe("prevFilter");
    expect(couchKeyAction({ key: "ArrowRight", ctrlKey: true })).toBe("nextFilter");
    expect(couchKeyAction({ key: "k", ctrlKey: true })).toBeNull();
    expect(couchKeyAction({ key: "Enter", altKey: true })).toBeNull();
    expect(couchKeyAction({ key: "a" })).toBeNull();
  });
});

describe("couchPadAction : manette", () => {
  it("A jouer, X fiche, Y favori, B retour, LB/RB rangée, Guide sortie", () => {
    expect(["confirm", "details", "favorite", "back", "prevSection", "nextSection", "couch", "left"].map((a) => couchPadAction(a as never))).toEqual([
      "confirm", "fiche", "favorite", "back", "prevRow", "nextRow", "exit", "left",
    ]);
  });
  it("Vue recherche, gâchettes lettre ou filtre voisin, Menu menu", () => {
    expect(["nextSort", "prevFilter", "nextFilter", "menu"].map((a) => couchPadAction(a as never))).toEqual(["search", "prevFilter", "nextFilter", "menu"]);
  });
});

describe("todaySecs : temps de jeu du jour", () => {
  const semaine = { start: "2026-11-16", days: [60, 0, 120, 3600, 0, 0, 0] };
  it("jour de la semaine en cours", () => {
    expect(todaySecs(semaine, new Date(2026, 10, 19, 23, 30))).toBe(3600);
    expect(todaySecs(semaine, new Date(2026, 10, 16, 0, 5))).toBe(60);
  });
  it("hors de la période : 0", () => {
    expect(todaySecs(semaine, new Date(2026, 10, 15))).toBe(0);
    expect(todaySecs(semaine, new Date(2026, 10, 30))).toBe(0);
  });
  it("passage à l'heure d'hiver sans décalage", () => {
    expect(todaySecs({ start: "2026-10-19", days: [0, 0, 0, 0, 0, 0, 900] }, new Date(2026, 9, 25, 12))).toBe(900);
  });
});

describe("letterStep : saut de lettre en lettre", () => {
  const liste = ["2048", "Abzu", "Aragami", "Éden", "Etherlords", "Zelda"].map((title) => ({ title }));
  it("vers la première jaquette de la lettre suivante, accents compris", () => {
    expect(letterStep(liste, 0, 1)).toBe(1);
    expect(letterStep(liste, 1, 1)).toBe(3);
    expect(letterStep(liste, 4, 1)).toBe(5);
  });
  it("en arrière : début de la lettre, puis lettre précédente", () => {
    expect(letterStep(liste, 4, -1)).toBe(3);
    expect(letterStep(liste, 3, -1)).toBe(1);
    expect(letterStep(liste, 1, -1)).toBe(0);
  });
  it("aux bouts : reste dans la liste", () => {
    expect(letterStep(liste, 5, 1)).toBe(5);
    expect(letterStep(liste, 0, -1)).toBe(0);
    expect(letterStep([{ title: "Abzu" }, { title: "Aragami" }], 0, 1)).toBe(1);
    expect(letterStep([], 0, 1)).toBe(-1);
  });
});

describe("achievementsOwner : version qui porte les succès", () => {
  it("la version Steam quand la carte montre celle d'Epic", () => {
    const steam = jeu({ title: "Hades", achievements: { store: "steam", total: 49, unlocked: 3, lastUnlocked: null } });
    const epic = jeu({ id: "epic:1", title: "Hades", platform: "epic", lastPlayed: ilYa(1) });
    const [carte] = groupVersions([steam, epic]);
    expect(carte.id).toBe("epic:1");
    expect(achievementsOwner(carte).id).toBe(steam.id);
  });
  it("le jeu lui-même sans succès ou sans autre version", () => {
    const seul = jeu();
    expect(achievementsOwner(seul)).toBe(seul);
  });
});

describe("divers", () => {
  it("nameFrom : majuscule au début, espaces retirés", () => {
    expect(nameFrom("soirées ")).toBe("Soirées");
    expect(nameFrom("élite")).toBe("Élite");
    expect(nameFrom(" ")).toBe("");
  });
  it("neighbour : en boucle", () => {
    expect(neighbour(["a", "b", "c"], "c", 1)).toBe("a");
    expect(neighbour(["a", "b", "c"], "a", -1)).toBe("c");
  });
  it("localDate", () => {
    expect(localDate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
  it("stepRow : sans boucler", () => {
    expect(stepRow(3, 0, -1)).toBeNull();
    expect(stepRow(3, 0, 1)).toBe(1);
    expect(stepRow(3, 2, 1)).toBeNull();
  });
});

describe("mode canapé en anglais", () => {
  it("titres des rangées et des ambiances en anglais", () => {
    setLang("en");
    const enCours = jeu({ title: "En cours", status: "playing", lastPlayed: ilYa(1) });
    const rows = couchRows(
      [enCours, jeu({ title: "Fav", favorite: true, lastPlayed: ilYa(2) }), jeuAmbiance(["friends"], { title: "Coop" })],
      aucun,
    );
    expect(rows.map((r) => [r.id, r.title])).toEqual([
      ["resume", "Jump back in"],
      ["favorites", "Favorites"],
      ["recent", "Recent"],
      ["mood:friends", "With friends"],
      ["all", "All games"],
    ]);
  });
});

describe("particules du fond", () => {
  it("sont fixes d'un rendu à l'autre et restent discrètes", () => {
    const a = dustParticles(26);
    expect(a).toEqual(dustParticles(26));
    expect(a).toHaveLength(26);
    for (const p of a) {
      expect(p.left).toBeGreaterThanOrEqual(0);
      expect(p.left).toBeLessThan(100);
      expect(p.size).toBeGreaterThanOrEqual(2);
      expect(p.size).toBeLessThanOrEqual(5);
      expect(p.duration).toBeGreaterThanOrEqual(18);
      expect(p.duration).toBeLessThanOrEqual(34);
      expect(p.delay).toBeGreaterThanOrEqual(0);
      expect(p.delay).toBeLessThan(p.duration);
      expect(Math.abs(p.drift)).toBeLessThanOrEqual(6);
      expect(p.opacity).toBeGreaterThanOrEqual(0.3);
      expect(p.opacity).toBeLessThanOrEqual(0.6);
    }
    // Réparties sur la largeur : aucune moitié vide.
    expect(a.filter((p) => p.left < 50).length).toBeGreaterThan(5);
    expect(a.filter((p) => p.left >= 50).length).toBeGreaterThan(5);
    expect(dustParticles(0)).toEqual([]);
    expect(dustParticles(-3)).toEqual([]);
  });
});

describe("shelfPlan : jaquettes rendues d'une longue rangée", () => {
  const places = (count: number, at: number, focus: number) =>
    shelfPlan(count, at, focus).map((p) => (p.kind === "space" ? p.size : [p.first, p.last]));

  it("rend une rangée courte en entier", () => {
    expect(places(60, 0, 59)).toEqual([[0, 59]]);
    expect(places(0, 0, -1)).toEqual([]);
  });

  it("ne rend que les jaquettes proches de l'écran et du jeu choisi", () => {
    expect(places(5000, 0, 3000)).toEqual([[0, 24], 2951, [2976, 3024], 1975]);
    expect(places(5000, 100, -1)).toEqual([76, [76, 124], 4875]);
  });

  it("garde la place de toutes les jaquettes, où que l'on soit", () => {
    for (const [at, focus] of [[0, 0], [0, 4999], [4999, 4999], [2500, 2510], [30, 80]]) {
      const total = shelfPlan(5000, at, focus).reduce((n, p) => n + (p.kind === "space" ? p.size : p.last - p.first + 1), 0);
      expect(total).toBe(5000);
      expect(shelfPlan(5000, at, focus).some((p) => p.kind === "rows" && p.first <= focus && focus <= p.last)).toBe(true);
    }
  });
});

describe("cardAt : première jaquette qui convient", () => {
  const [a, b] = [jeu({ id: "a" }), jeu({ id: "b" })];
  const rows = [{ id: "recent", title: "", games: [a] }, { id: "all", title: "", games: [a, b] }];

  it("suit l'ordre des rangées", () => {
    expect(cardAt(rows, (g) => g.id === "a")).toEqual({ row: "recent", game: a });
    expect(cardAt(rows, (g, row) => row === "all" && g.id === "a")).toEqual({ row: "all", game: a });
    expect(cardAt(rows, (g) => g.id === "c")).toBeNull();
  });
});
