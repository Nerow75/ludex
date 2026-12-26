import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Game, Review } from "./api";
import { loadLang, setLang, t, type Lang } from "./i18n";
import { PHRASE_IDS } from "./lexicon";
import { completions, findGames, mindOf, refinements, rulesOf, searchIdeas, understand, withoutPart } from "./understand";
import { NO_RULES } from "./smart";
import { fiche, jeu, JOUR } from "../test/jeu";

const NOW = Date.UTC(2026, 11, 24) / 1000;
const annee = (y: number) => Date.UTC(y, 5, 1) / 1000;
const duree = (hours: number) => ({ name: "x", main: hours * 60, plus: null, full: null });
const note = (overall: number): Review => ({ scores: {}, overall, text: null, updated: 0 });
const titres = (games: Game[]) => games.map((g) => g.title).sort();

const hades = jeu({ title: "Hades", favorite: true, playtimeMinutes: 6000, lastPlayed: NOW - 30 * JOUR, hltb: duree(23), sizeOnDisk: 15 * 1024 ** 3, details: fiche({ genres: ["Action", "RPG"], tags: ["Roguelike", "Hack 'n' Slash", "Indé"], moods: ["intense"], developers: ["Supergiant Games"], releaseDate: annee(2020), controller: "full" }) });
const deadCells = jeu({ title: "Dead Cells", hltb: duree(14), details: fiche({ genres: ["Action"], tags: ["Roguelike", "Indé", "Plateforme"], moods: ["intense"], releaseDate: annee(2018), controller: "full" }) });
const stardew = jeu({ title: "Stardew Valley", status: "done", playtimeMinutes: 9000, lastPlayed: NOW - 400 * JOUR, hltb: duree(53), review: note(90), details: fiche({ genres: ["RPG", "Simulation"], tags: ["Simulation de ferme", "Coop", "Indé"], moods: ["chill", "friends"], releaseDate: annee(2016) }) });
const firewatch = jeu({ title: "Firewatch", platform: "gog", hltb: duree(4), sizeOnDisk: 4 * 1024 ** 3, details: fiche({ genres: ["Aventure"], tags: ["Narratif", "Marche"], moods: ["story"], developers: ["Campo Santo"], releaseDate: annee(2016) }) });
const witcher = jeu({ title: "The Witcher 3: Wild Hunt", platform: "gog", hltb: duree(52), playtimeMinutes: 300, lastPlayed: NOW - 10 * JOUR, details: fiche({ genres: ["RPG"], tags: ["Monde ouvert", "Fantasy"], moods: ["story"], releaseDate: annee(2015) }) });
const pentiment = jeu({ title: "Pentiment", hltb: duree(9), details: fiche({ genres: ["RPG", "Aventure"], tags: ["Narratif", "Médiéval"], moods: ["story"], developers: ["Obsidian"], releaseDate: annee(2022) }) });
const forza = jeu({ title: "Forza Horizon 5", platform: "xbox", sizeOnDisk: 110 * 1024 ** 3, details: fiche({ genres: ["Course"], tags: ["Monde ouvert", "Multijoueur"], moods: ["friends"], releaseDate: annee(2021), controller: "full" }) });
const inconnu = jeu({ title: "Vieux Truc" });
const outil = jeu({ title: "Wallpaper Engine", isTool: true, hidden: true, hltb: duree(1) });
const jeux = [hades, deadCells, stardew, firewatch, witcher, pentiment, forza, inconnu, outil];

const trouve = (q: string, list = jeux) => titres(findGames(list, "all", "recent", q).games);
const compris = (q: string) => (understand(q, mindOf(jeux))?.parts ?? []).map((p) => p.label);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW * 1000);
});
afterEach(() => {
  setLang("fr");
  vi.useRealTimers();
});

describe("comprendre une phrase", () => {
  it("croise genre, durée et parties", () => {
    expect(compris("un rpg court jamais lancé")).toEqual(["RPG", "10 h au plus", "Jamais lancé"]);
    expect(trouve("un rpg court jamais lancé")).toEqual(["Pentiment"]);
  });
  it("accepte accords, accents et fautes légères", () => {
    expect(compris("aventures terminées")).toEqual(["Aventure", "Terminé"]);
    expect(compris("jamais lancée")).toEqual(["Jamais lancé"]);
    expect(compris("jamais jouées")).toEqual(["Jamais lancé"]);
    expect(compris("stratégei")).toEqual(["Stratégie"]);
  });
  it("lit les durées", () => {
    expect(compris("moins de 10h")).toEqual(["10 h au plus"]);
    expect(compris("20 h max")).toEqual(["20 h au plus"]);
    expect(compris("plus de 50 heures")).toEqual(["50 h au moins"]);
    expect(compris("50h+")).toEqual(["50 h au moins"]);
    expect(compris("un jeu à finir en 5h")).toEqual(["5 h au plus"]);
    expect(trouve("moins de 5 h")).toEqual(["Firewatch"]);
  });
  it("distingue temps joué et durée de l'histoire", () => {
    expect(trouve("joué plus de 90 h")).toEqual(["Hades", "Stardew Valley"]);
  });
  it("lit les années, les notes et la taille", () => {
    expect(trouve("sorti en 2016")).toEqual(["Firewatch", "Stardew Valley"]);
    expect(trouve("avant 2016")).toEqual(["The Witcher 3: Wild Hunt"]);
    expect(trouve("après 2021")).toEqual(["Forza Horizon 5", "Pentiment"]);
    expect(compris("années 90")).toEqual(["Sorti de 1990 à 1999"]);
    expect(trouve("noté 8")).toEqual(["Stardew Valley"]);
    expect(trouve("9/10")).toEqual(["Stardew Valley"]);
    expect(trouve("moins de 10 go")).toEqual(["Firewatch"]);
  });
  it("comprend une exclusion sans garder les jeux sans fiche", () => {
    expect(trouve("rpg pas indé")).toEqual(["Pentiment", "The Witcher 3: Wild Hunt"]);
    expect(trouve("sans multijoueur")).not.toContain("Vieux Truc");
    expect(trouve("pas fini")).toEqual(["Hades", "The Witcher 3: Wild Hunt"]);
    expect(compris("sauf les jeux de course")).toEqual(["Sauf Course"]);
    expect(compris("multijoueur exclu")).toEqual(["Sauf Multijoueur"]);
  });
  it("une exclusion vaut pour toute l'énumération", () => {
    expect(compris("sauf la course et la simulation")).toEqual(["Sauf Course", "Sauf Simulation"]);
    expect(compris("sans course ni simulation")).toEqual(["Sauf Course", "Sauf Simulation"]);
    expect(compris("sauf course, simulation et aventure")).toEqual(["Sauf Course", "Sauf Simulation", "Sauf Aventure"]);
    expect(trouve("sauf course ou aventure")).toEqual(["Dead Cells", "Hades", "Stardew Valley", "The Witcher 3: Wild Hunt"]);
    expect(compris("sauf terminés et jamais lancés")).toEqual(["Sauf Terminé", "Sauf Jamais lancé"]);
  });
  it("elle s'arrête à une virgule seule, à « mais » et à un critère d'une autre sorte", () => {
    expect(compris("sans course, rpg")).toEqual(["Sauf Course", "RPG"]);
    expect(compris("sans course mais rpg")).toEqual(["Sauf Course", "RPG"]);
    expect(compris("sans course et court")).toEqual(["Sauf Course", "10 h au plus"]);
    expect(compris("rpg et sans course")).toEqual(["RPG", "Sauf Course"]);
  });
  it("un genre exclu que personne n'a dans sa bibliothèque ne retourne pas la phrase", () => {
    expect(compris("sauf les fps et la course")).toEqual(["Sauf Course"]);
    expect(compris("sauf la course et les fps")).toEqual(["Sauf Course"]);
  });
  it("« ou » élargit, le reste restreint", () => {
    expect(trouve("course ou simulation")).toEqual(["Forza Horizon 5", "Stardew Valley"]);
    expect(trouve("une course ou une simulation")).toEqual(["Forza Horizon 5", "Stardew Valley"]);
    expect(trouve("rpg simulation")).toEqual(["Stardew Valley"]);
  });
  it("cherche un studio ou un titre avec un critère", () => {
    expect(trouve("obsidian court")).toEqual(["Pentiment"]);
    expect(trouve("witcher rpg")).toEqual(["The Witcher 3: Wild Hunt"]);
  });
  it("comprend l'anglais dans une interface française et l'inverse", () => {
    expect(trouve("short rpg never played")).toEqual(["Pentiment"]);
    setLang("en");
    expect(trouve("rpg court jamais lancé")).toEqual(["Pentiment"]);
    expect(compris("short rpg")).toEqual(["10 h or less", "RPG"]);
  });
  it("un titre reste un titre", () => {
    expect(understand("rocket league", mindOf(jeux))).toBeNull();
    expect(understand("hades", mindOf(jeux))).toBeNull();
    expect(findGames(jeux, "all", "recent", "the long dark").games).toEqual([]);
    expect(findGames(jeux, "all", "recent", "forza horizon 5").intent).toBeNull();
  });
  it("un titre exact passe avant les critères", () => {
    const court = jeu({ title: "Court Circuit" });
    const list = [...jeux, court];
    expect(findGames(list, "all", "recent", "court").games[0]).toBe(court);
    expect(trouve("court", list)).toEqual(["Court Circuit", "Firewatch", "Pentiment"]);
  });
  it("signale les mots sans résultat au lieu de tout cacher", () => {
    const f = findGames(jeux, "all", "recent", "rpg zzkwx");
    expect(f.intent?.ignored).toBe("zzkwx");
    expect(f.games).toHaveLength(4);
    expect(findGames(jeux, "all", "recent", "rpg z").intent?.ignored).toBe("");
  });
  it("jamais d'outil ni de jeu masqué", () => {
    expect(trouve("moins de 2 h")).toEqual([]);
  });
});

describe("jeux proches et conseils", () => {
  it("« comme Hades » trouve les jeux proches, sans Hades", () => {
    const f = findGames(jeux, "all", "recent", "comme hades");
    expect(f.games[0]).toBe(deadCells);
    expect(f.games).not.toContain(hades);
    expect(compris("comme hades mais court")).toEqual(["Proche de Hades", "10 h au plus"]);
  });
  it("« surprends-moi » écarte les jeux finis du haut de la liste", () => {
    const games = findGames(jeux, "all", "recent", "surprends-moi").games;
    expect(games[0].status).not.toBe("done");
    expect(games).toHaveLength(8);
  });
  it("propose des idées qui donnent toutes un résultat", () => {
    const ideas = searchIdeas(jeux, 3);
    expect(ideas.suggestions).toHaveLength(3);
    expect(ideas.phrases.length).toBeGreaterThan(2);
    for (const p of ideas.phrases) expect(trouve(p).length).toBeGreaterThan(0);
  });
});

describe("aides à la saisie", () => {
  it("complète le dernier mot", () => {
    expect(completions("jama", jeux, 4)).toEqual([{ text: "Jamais lancé", query: "jamais lancé", count: 5 }]);
    expect(completions("rpg jama", jeux, 4)[0]).toEqual({ text: "Jamais lancé", query: "rpg jamais lancé", count: 1 });
    expect(completions("rpg ", jeux, 4)).toEqual([]);
  });
  it("retire un critère de la phrase", () => {
    const q = "rpg court et jamais lancé";
    const parts = understand(q, mindOf(jeux))!.parts;
    expect(withoutPart(q, parts[1])).toBe("rpg et jamais lancé");
    expect(withoutPart(q, parts[2])).toBe("rpg court");
  });
  it("retirer un critère d'une énumération exclue garde les autres exclus", () => {
    const q = "sauf la course, la simulation et l'aventure";
    const parts = understand(q, mindOf(jeux))!.parts;
    const apres = parts.map((p) => compris(withoutPart(q, p)));
    expect(apres).toEqual([["Sauf Simulation", "Sauf Aventure"], ["Sauf Course", "Sauf Aventure"], ["Sauf Course", "Sauf Simulation"]]);
  });
  it("de même quand le mot d'exclusion vient après", async () => {
    await loadLang("ja");
    setLang("ja");
    const q = "RPGとレース以外";
    const parts = understand(q, mindOf(jeux))!.parts;
    expect(parts.map((p) => p.not)).toEqual([true, true]);
    expect(parts.map((p) => understand(withoutPart(q, p), mindOf(jeux))!.parts.map((x) => [x.id, x.not]))).toEqual([[["genre:Course", true]], [["genre:RPG", true]]]);
    expect(understand("レースとFPS以外", mindOf(jeux))!.parts.map((x) => [x.id, x.not])).toEqual([["genre:Course", true]]);
  });
  it("retire aussi le mot de liaison de la langue affichée", async () => {
    await loadLang("de");
    setLang("de");
    const q = "Rollenspiel und nie gespielt";
    expect(withoutPart(q, understand(q, mindOf(jeux))!.parts[1])).toBe("Rollenspiel");
  });
  it("sans résultat, dit quel critère retirer", () => {
    const f = findGames(jeux, "all", "recent", "course de moins de 5 h");
    expect(f.games).toEqual([]);
    expect(f.relaxed.map((r) => [r.part.label, r.count])).toEqual([["Course", 1], ["5 h au plus", 1]]);
  });
  it("affine une longue liste sans proposer un critère déjà là", () => {
    const list = [...jeux, ...Array.from({ length: 6 }, (_, i) => jeu({ hltb: duree(i + 1), details: fiche({ genres: ["RPG"] }) }))];
    const mind = mindOf(list);
    const f = findGames(list, "all", "recent", "rpg court");
    const offers = refinements("rpg court", f, 3, mind);
    expect(offers.some((o) => o.text === "Court")).toBe(false);
    for (const o of offers) expect(findGames(list, "all", "recent", o.query).games).toHaveLength(o.count);
  });
  it("devient une collection automatique quand tout s'y range", () => {
    const rules = (q: string) => rulesOf(understand(q, mindOf(jeux))!);
    expect(rules("rpg court jamais lancé")).toEqual({ ...NO_RULES, genres: ["RPG"], storyMax: 10, played: "never" });
    expect(rules("rpg ou aventure")).toEqual({ ...NO_RULES, genres: ["RPG", "Aventure"] });
    expect(rules("rpg aventure")).toBeNull();
    expect(rules("comme hades")).toBeNull();
    expect(rules("pas rpg")).toBeNull();
  });
});

describe("phrases proposées", () => {
  it.each(["fr", "en"] as const)("chaque phrase proposée est comprise en %s", (code) => {
    setLang(code);
    for (const id of PHRASE_IDS) {
      const intent = understand(t.common.searchPhrase[id], mindOf(jeux));
      expect(intent?.parts, id).toHaveLength(1);
      expect(intent?.text, id).toBe("");
    }
  });
});

describe("« comme un jeu » dans la langue de l'interface", () => {
  it.each([
    ["de", "wie hades"],
    ["de", "Wie Hades rpg"],
    ["ko", "hades 같은 게임"],
    ["ja", "Hades みたいなゲーム"],
    ["zh-CN", "类似《Hades》"],
    ["tr", "hades gibi"],
  ] as [Lang, string][])("en %s : %s", async (code, phrase) => {
    await loadLang(code);
    setLang(code);
    const intent = understand(phrase, mindOf(jeux));
    expect(intent?.like?.title).toBe("Hades");
    expect(intent?.text).toBe("");
  });

  it("reste compris en français et en anglais, et ne prend pas un titre seul", async () => {
    await loadLang("ko");
    setLang("ko");
    expect(understand("like hades", mindOf(jeux))?.like?.title).toBe("Hades");
    expect(understand("hades", mindOf(jeux))).toBeNull();
  });

  it("le turc se tape avec ou sans son i sans point", async () => {
    await loadLang("tr");
    setLang("tr");
    const kisa = t.common.searchPhrase.short;
    expect(kisa).toContain("ı");
    expect(understand(kisa.replace(/ı/g, "i"), mindOf(jeux))?.parts.map((p) => p.id)).toEqual(["length"]);
  });
});
