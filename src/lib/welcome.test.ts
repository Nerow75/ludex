import { afterEach, describe, expect, it } from "vitest";
import { coverWall, sourceList, STEPS, stepAfter, summarize } from "./welcome";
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
    expect(s).toMatchObject({ total: 0, where: "", found: [], missing: ["Steam"] });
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
    expect(s.missing).toEqual(["GOG"]);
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
  it("avance et recule dans les quatre étapes, null aux bords", () => {
    expect(STEPS).toHaveLength(4);
    expect(stepAfter(0, 1)).toBe(1);
    expect(stepAfter(2, -1)).toBe(1);
    expect(stepAfter(0, -1)).toBeNull();
    expect(stepAfter(STEPS.length - 1, 1)).toBeNull();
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

  it("noms des étapes", () => {
    setLang("en");
    expect(STEPS).toHaveLength(4);
    expect(STEPS[0]).toBe("What Ludex found");
    setLang("fr");
    expect(STEPS[0]).toBe("Ce que Ludex a trouvé");
  });
});

describe("coverWall", () => {
  const avecJaquette = (n: number) => Array.from({ length: n }, (_, i) => jeu({ title: `J${i}`, coverUrl: `https://exemple/${i}.jpg`, lastPlayed: 1000 - i }));

  it("remplit quatre colonnes de même hauteur, les jeux récents en haut", () => {
    const mur = coverWall(avecJaquette(14));
    expect(mur.map((c) => c.map((g) => g.title))).toEqual([["J0", "J4", "J8"], ["J1", "J5", "J9"], ["J2", "J6", "J10"], ["J3", "J7", "J11"]]);
  });

  it("s'arrête à vingt-quatre jaquettes", () => {
    expect(coverWall(avecJaquette(60)).flat()).toHaveLength(24);
  });

  it("reste vide avec trop peu de jaquettes, sans compter les jeux masqués, les outils et les jeux sans image", () => {
    expect(coverWall(avecJaquette(11))).toEqual([]);
    const ecartes = [jeu({ coverUrl: "a", hidden: true }), jeu({ coverUrl: "b", isTool: true }), jeu()];
    expect(coverWall([...avecJaquette(11), ...ecartes])).toEqual([]);
  });
});
