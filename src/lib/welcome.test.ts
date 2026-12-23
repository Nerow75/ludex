import { afterEach, describe, expect, it } from "vitest";
import { fillWall, foundSoFar, keepPlaces, scanSettled, shownCovers, sourceList, STEPS, stepAfter, summarize, WALL_COLUMNS, WALL_ROWS, wallGames } from "./welcome";
import { setLang } from "./i18n";
import type { Platform, SourceReport } from "./api";
import { jeu } from "../test/jeu";

const source = (platform: Platform, installed: boolean, count: number, error: string | null = null): SourceReport => ({
  platform,
  installed,
  count,
  error,
  disabled: false,
});

describe("sourceList", () => {
  it("une, deux, trois sources, puis « et N autres »", () => {
    expect(sourceList([])).toBe("");
    expect(sourceList(["Steam"])).toBe("Steam");
    expect(sourceList(["Steam", "EA"])).toBe("Steam et EA");
    expect(sourceList(["Steam", "EA", "Riot"])).toBe("Steam, EA et Riot");
    expect(sourceList(["Steam", "EA", "Riot", "GOG", "Xbox"])).toBe("Steam, EA et 3 autres");
  });
});

describe("summarize", () => {
  it("phrase du titre, sources de la plus fournie à la moins fournie, dossiers de jeux nommés", () => {
    const games = [
      ...[1, 2, 3].map(() => jeu({ platform: "steam" })),
      ...[1, 2].map(() => jeu({ platform: "other" })),
      jeu({ platform: "riot" }),
      jeu({ platform: "ea" }),
      jeu({ platform: "steam", isTool: true, hidden: true }),
    ];
    const s = summarize({ games, sources: [source("steam", true, 4), source("riot", true, 1), source("ea", true, 1), source("other", true, 2)] });
    expect(s.total).toBe(7);
    expect(s.found).toEqual([
      { platform: "steam", label: "Steam", count: 3 },
      { platform: "other", label: "Dossiers de jeux", count: 2 },
      { platform: "ea", label: "EA", count: 1 },
      { platform: "riot", label: "Riot", count: 1 },
    ]);
    expect(s.where).toBe("trouvés dans Steam, tes dossiers de jeux et 2 autres");
    expect(s.tools).toBe(1);
  });
  it("singulier pour un seul jeu", () => {
    const s = summarize({ games: [jeu({ platform: "gog" })], sources: [source("gog", true, 1)] });
    expect(s.where).toBe("trouvé dans GOG");
  });
  it("sans jeu : phrase vide", () => {
    const s = summarize({ games: [], sources: [source("steam", false, 0)] });
    expect(s).toMatchObject({ total: 0, where: "", found: [] });
  });
  it("launchers sans jeu, absents, illisibles ; « Autres » jamais listé comme launcher", () => {
    const s = summarize({
      games: [jeu({ platform: "steam", isTool: true, hidden: true })],
      sources: [
        source("steam", true, 1),
        source("ubisoft", true, 0),
        source("epic", true, 0),
        source("gog", false, 0),
        source("xbox", true, 0, "Accès refusé"),
        source("other", true, 0),
      ],
    });
    // Steam n'a qu'un outil masqué : il n'est pas « sans jeu ».
    expect(s.empty).toEqual(["Epic Games", "Ubisoft"]);
    expect(s.failed).toEqual(["Xbox"]);
    expect(s.total).toBe(0);
    expect(s.where).toBe("");
  });
  it("jeu masqué par l'utilisateur (pas un outil) : ni compté ni dans les applis masquées", () => {
    const s = summarize({ games: [jeu({ hidden: true }), jeu()], sources: [source("steam", true, 2)] });
    expect(s.total).toBe(1);
    expect(s.tools).toBe(0);
  });
});

describe("stepAfter", () => {
  it("profil, thème, jeux, null aux bords", () => {
    expect(STEPS).toEqual(["profile", "theme", "games"]);
    expect(stepAfter("profile", 1)).toBe("theme");
    expect(stepAfter("games", -1)).toBe("theme");
    expect(stepAfter("profile", -1)).toBeNull();
    expect(stepAfter("games", 1)).toBeNull();
  });
});

describe("en anglais", () => {
  afterEach(() => setLang("fr"));

  it("listes de sources", () => {
    setLang("en");
    expect(sourceList(["Steam", "EA"])).toBe("Steam and EA");
    expect(sourceList(["Steam", "EA", "Riot"])).toBe("Steam, EA and Riot");
    expect(sourceList(["Steam", "EA", "Riot", "GOG", "Xbox"])).toBe("Steam, EA and 3 others");
  });

  it("phrase du titre et dossiers de jeux, dans la langue du moment", () => {
    const games = [...[1, 2, 3].map(() => jeu({ platform: "steam" })), jeu({ platform: "other" }), jeu({ platform: "other" }), jeu({ platform: "riot" }), jeu({ platform: "ea" })];
    const sources = [source("steam", true, 3), source("riot", true, 1), source("ea", true, 1), source("other", true, 2)];
    setLang("en");
    const s = summarize({ games, sources });
    expect(s.where).toBe("found in Steam, your game folders and 2 others");
    expect(s.found.map((f) => f.label)).toEqual(["Steam", "Game folders", "EA", "Riot"]);
    expect(summarize({ games: [jeu({ platform: "gog" })], sources: [source("gog", true, 1)] }).where).toBe("found in GOG");
    setLang("fr");
    expect(summarize({ games, sources }).where).toBe("trouvés dans Steam, tes dossiers de jeux et 2 autres");
  });
});

const PLACES = WALL_COLUMNS * WALL_ROWS;

describe("wallGames", () => {
  it("les jeux avec jaquette d'abord, du plus récent au plus ancien", () => {
    const jeux = [jeu({ title: "Sans", lastPlayed: 9 }), jeu({ title: "Vieux", coverUrl: "a", lastPlayed: 1 }), jeu({ title: "Récent", coverUrl: "b", lastPlayed: 5 })];
    expect(wallGames(jeux).map((g) => g.title)).toEqual(["Récent", "Vieux", "Sans"]);
  });

  it("écarte les jeux masqués et les outils, s'arrête au nombre de places", () => {
    expect(wallGames([jeu({ hidden: true }), jeu({ isTool: true })])).toEqual([]);
    expect(wallGames(Array.from({ length: 60 }, () => jeu()))).toHaveLength(PLACES);
  });
});

describe("keepPlaces", () => {
  it("un jeu déjà montré garde sa place quand la jaquette d'un autre arrive", () => {
    const [a, b, c] = [jeu({ id: "a" }), jeu({ id: "b" }), jeu({ id: "c", coverUrl: "c.jpg" })];
    expect(keepPlaces(["a", "b"], [a, b, c], wallGames([a, b, c])).map((g) => g.id)).toEqual(["a", "b", "c"]);
  });

  it("reprend la fiche à jour, oublie un jeu disparu, s'arrête au nombre de places", () => {
    const vieux = jeu({ id: "a" });
    const neuf = { ...vieux, coverUrl: "a.jpg" };
    expect(keepPlaces(["a", "parti"], [neuf], [neuf])).toEqual([neuf]);
    const beaucoup = Array.from({ length: 60 }, () => jeu());
    expect(keepPlaces([beaucoup[59].id], beaucoup, beaucoup)).toHaveLength(PLACES);
  });
});

describe("fillWall", () => {
  it("chaque jeu a sa place, les autres restent vides", () => {
    const mur = fillWall(["a", "b", "c"]);
    expect(mur).toHaveLength(PLACES);
    expect(mur.filter(Boolean).sort()).toEqual(["a", "b", "c"]);
  });

  it("un jeu déjà posé ne bouge plus quand d'autres arrivent", () => {
    const debut = fillWall(["a", "b", "c"]);
    const suite = fillWall(["a", "b", "c", "d", "e"]);
    debut.forEach((g, i) => g && expect(suite[i]).toBe(g));
  });

  it("se remplit en entier, sans doublon", () => {
    const tous = Array.from({ length: PLACES + 5 }, (_, i) => i);
    expect(new Set(fillWall(tous)).size).toBe(PLACES);
    expect(fillWall(tous)).not.toContain(null);
  });
});

describe("avancée de la recherche", () => {
  it("les jaquettes arrivent au fil du temps, jamais plus que de jeux", () => {
    expect(shownCovers({ ticks: 0, covers: 10 })).toBe(0);
    expect(shownCovers({ ticks: 2, covers: 10 })).toBe(4);
    expect(shownCovers({ ticks: 50, covers: 10 })).toBe(10);
  });

  it("finie seulement quand tout est lu et que tout a été montré", () => {
    const fini = { ticks: 30, complete: true, installed: 6, covers: 20 };
    expect(scanSettled(fini)).toBe(true);
    expect(scanSettled({ ...fini, complete: false })).toBe(false);
    expect(scanSettled({ ...fini, ticks: 2 })).toBe(false);
    expect(scanSettled({ ...fini, installed: 40 })).toBe(false);
    expect(scanSettled({ ticks: 9, complete: true, installed: 0, covers: 0 })).toBe(true);
  });
});

describe("foundSoFar", () => {
  it("les launchers lus qui ont des jeux, dans l'ordre de lecture", () => {
    const jeux = [jeu({ platform: "gog" }), jeu({ platform: "steam" }), jeu({ platform: "steam" }), jeu({ platform: "ea" }), jeu({ platform: "riot", hidden: true })];
    expect(foundSoFar(jeux, ["steam", "epic", "gog", "riot"])).toEqual([
      { platform: "steam", label: "Steam", count: 2 },
      { platform: "gog", label: "GOG", count: 1 },
    ]);
  });
});
