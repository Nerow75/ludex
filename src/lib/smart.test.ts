import { afterEach, describe, expect, it } from "vitest";
import type { SmartRules } from "./api";
import { MAX_COLLECTION_NAME } from "./api";
import { setLang } from "./i18n";
import { NO_FACETS } from "./library";
import { hasRules, inCollection, matchesRules, NO_RULES, parseHours, picked, rulesFromFilters, rulesSummary, suggestedName, toggled } from "./smart";
import { fiche, jeu, JOUR } from "../test/jeu";

const criteres = (r: Partial<SmartRules>): SmartRules => ({ ...NO_RULES, ...r });
const duree = (heures: number | null) => ({ name: "Jeu", main: heures === null ? null : heures * 60, plus: null, full: null });
const MAINTENANT = 1_800_000_000;

afterEach(() => setLang("fr"));

describe("matchesRules", () => {
  it("« RPG de 20 h au plus jamais lancés » : chaque critère compte", () => {
    const r = criteres({ genres: ["RPG"], storyMax: 20, played: "never" });
    const rpg = { details: fiche({ genres: ["Action", "RPG"] }), hltb: duree(12) };
    expect(matchesRules(jeu(rpg), r)).toBe(true);
    expect(matchesRules(jeu({ ...rpg, details: fiche({ genres: ["Action"] }) }), r)).toBe(false);
    expect(matchesRules(jeu({ ...rpg, hltb: duree(21) }), r)).toBe(false);
    expect(matchesRules(jeu({ ...rpg, lastPlayed: 1 }), r)).toBe(false);
    expect(matchesRules(jeu({ ...rpg, playtimeMinutes: 5 }), r)).toBe(false);
  });
  it("une seule valeur d'un critère suffit", () => {
    const r = criteres({ genres: ["RPG", "Course"], platforms: ["gog", "steam"] });
    expect(matchesRules(jeu({ details: fiche({ genres: ["Course"] }) }), r)).toBe(true);
    expect(matchesRules(jeu({ details: fiche({ genres: ["Course"] }), platform: "epic" }), r)).toBe(false);
  });
  it("donnée inconnue : le critère n'est pas rempli", () => {
    for (const r of [{ genres: ["RPG"] }, { tags: ["Coop"] }, { moods: ["chill" as const] }, { storyMax: 20 }, { storyMin: 1 }]) {
      expect(matchesRules(jeu(), criteres(r))).toBe(false);
    }
    expect(matchesRules(jeu({ hltb: duree(null) }), criteres({ storyMax: 20 }))).toBe(false);
  });
  it("tags et ambiances de la fiche", () => {
    const g = jeu({ details: fiche({ tags: ["Coop"], moods: ["friends"] }) });
    expect(matchesRules(g, criteres({ tags: ["Coop"], moods: ["chill", "friends"] }))).toBe(true);
    expect(matchesRules(g, criteres({ tags: ["Roguelike"] }))).toBe(false);
  });
  it("durée : bornes comprises", () => {
    const r = criteres({ storyMin: 10, storyMax: 20 });
    expect([9, 10, 20, 21].map((h) => matchesRules(jeu({ hltb: duree(h) }), r))).toEqual([false, true, true, false]);
  });
  it("statuts, « Sans statut » compris", () => {
    const r = criteres({ statuses: ["todo", "none"] });
    expect(matchesRules(jeu({ status: "todo" }), r)).toBe(true);
    expect(matchesRules(jeu(), r)).toBe(true);
    expect(matchesRules(jeu({ status: "done" }), r)).toBe(false);
  });
  it("parties : jamais, déjà, récemment, plus depuis 6 mois", () => {
    const jamais = jeu();
    const hier = jeu({ lastPlayed: MAINTENANT - JOUR });
    const vieux = jeu({ lastPlayed: MAINTENANT - 200 * JOUR });
    const sansDate = jeu({ playtimeMinutes: 90 });
    const ok = (played: SmartRules["played"]) => [jamais, hier, vieux, sansDate].map((g) => matchesRules(g, criteres({ played }), MAINTENANT));
    expect(ok("never")).toEqual([true, false, false, false]);
    expect(ok("ever")).toEqual([false, true, true, true]);
    expect(ok("recent")).toEqual([false, true, false, false]);
    expect(ok("dormant")).toEqual([false, false, true, false]);
  });
  it("sans critère : aucun jeu, pas toute la bibliothèque", () => {
    expect(hasRules(NO_RULES)).toBe(false);
    expect(matchesRules(jeu(), NO_RULES)).toBe(false);
    expect(hasRules(criteres({ storyMin: 5 }))).toBe(true);
  });
});

describe("inCollection", () => {
  it("liste de jeux ou critères", () => {
    const g = jeu({ platform: "gog" });
    expect(inCollection({ id: "c-1", name: "A", games: [g.id] }, g)).toBe(true);
    expect(inCollection({ id: "c-1", name: "A", games: [] }, g)).toBe(false);
    expect(inCollection({ id: "c-1", name: "A", games: [], rules: criteres({ platforms: ["gog"] }) }, g)).toBe(true);
  });
});

describe("critères exclus", () => {
  it("une exclusion seule fait une collection : tout le reste, jeux sans fiche compris", () => {
    const r = criteres({ notStatuses: ["done"], notGenres: ["RPG"] });
    expect(hasRules(r)).toBe(true);
    expect(matchesRules(jeu(), r)).toBe(true);
    expect(matchesRules(jeu({ status: "done" }), r)).toBe(false);
    expect(matchesRules(jeu({ details: fiche({ genres: ["RPG"] }) }), r)).toBe(false);
  });
  it("se lisent « Sauf … » dans le résumé et le nom proposé", () => {
    const r = criteres({ genres: ["Course"], notStatuses: ["done"] });
    expect(rulesSummary(r)).toEqual(["Course", "Sauf Terminé"]);
    expect(suggestedName(r)).toBe("Course, sauf Terminé");
  });
});

describe("rulesSummary et suggestedName", () => {
  const r = criteres({ genres: ["RPG"], storyMax: 20, played: "never" });
  it("un texte par critère, dans la langue de l'interface", () => {
    expect(rulesSummary(r)).toEqual(["RPG", "20 h au plus", "Jamais lancé"]);
    expect(rulesSummary(criteres({ genres: ["Course", "Sport"], storyMin: 5, storyMax: 10 }))).toEqual(["Course ou Sport", "5 à 10 h"]);
    expect(rulesSummary(criteres({ statuses: ["none"], platforms: ["gog"], storyMin: 40 }))).toEqual(["40 h au moins", "Sans statut", "GOG"]);
    setLang("en");
    expect(rulesSummary(criteres({ genres: ["Course"], storyMax: 20 }))).toEqual(["Racing", "20 h or less"]);
  });
  it("nom proposé, jamais plus long qu'un nom de collection", () => {
    expect(suggestedName(r)).toBe("RPG, 20 h au plus, jamais lancé");
    expect(suggestedName(NO_RULES)).toBe("");
    const long = suggestedName(criteres({ genres: ["RPG"], tags: ["x".repeat(60)], played: "never" }));
    expect(long).toBe("RPG, jamais lancé");
    expect(long.length).toBeLessThanOrEqual(MAX_COLLECTION_NAME);
  });
});

describe("note minimale", () => {
  const noté = (overall: number) => jeu({ title: "A", review: { scores: {}, overall, updated: 0 } });
  it("garde les jeux notés au moins autant, jamais un jeu sans note", () => {
    expect(hasRules(criteres({ scoreMin: 80 }))).toBe(true);
    expect(matchesRules(noté(80), criteres({ scoreMin: 80 }))).toBe(true);
    expect(matchesRules(noté(75), criteres({ scoreMin: 80 }))).toBe(false);
    expect(matchesRules(jeu({ title: "B" }), criteres({ scoreMin: 80 }))).toBe(false);
  });
  it("se lit dans le résumé, et une collection d'avant n'en a pas", () => {
    expect(rulesSummary(criteres({ scoreMin: 85 }))).toEqual(["noté 8,5 ou plus"]);
    expect(hasRules({ ...NO_RULES, scoreMin: undefined })).toBe(false);
  });
});

describe("rulesFromFilters", () => {
  it("reprend launcher, statut, genre, tag et ambiance", () => {
    expect(rulesFromFilters("gog", ["todo"], [], { ...NO_FACETS, tags: ["Coop"], moods: ["chill"], genres: ["RPG"], score: "80" })).toEqual(
      criteres({ platforms: ["gog"], statuses: ["todo"], tags: ["Coop"], moods: ["chill"], genres: ["RPG"], scoreMin: 80 }),
    );
    expect(rulesFromFilters("all", [], [], { ...NO_FACETS, score: "none" })).toEqual(NO_RULES);
  });
  it("garde tous les choix d'un même critère, et trouve les mêmes jeux que les filtres", () => {
    const facets = { ...NO_FACETS, genres: ["RPG", "Course"] };
    expect(rulesFromFilters("all", ["todo", "none"], [], facets)).toEqual(criteres({ statuses: ["todo", "none"], genres: ["RPG", "Course"] }));
  });
  it("garde les exclusions, statut compris", () => {
    const facets = { ...NO_FACETS, notGenres: ["RPG"], notTags: ["Horreur"], notMoods: ["friends" as const] };
    expect(rulesFromFilters("all", [], ["done"], facets)).toEqual(
      criteres({ notGenres: ["RPG"], notTags: ["Horreur"], notMoods: ["friends"], notStatuses: ["done"] }),
    );
  });
  it("« Tous », « Favoris » et « Masqués » ne sont pas des critères", () => {
    for (const f of ["all", "favorites", "hidden"] as const) expect(rulesFromFilters(f, [], [], NO_FACETS)).toEqual(NO_RULES);
  });
});

describe("saisie", () => {
  it("picked : garder ou exclure, jamais les deux", () => {
    expect(picked([], [], "a", "exclude")).toEqual([[], ["a"]]);
    expect(picked([], ["a"], "a", "exclude")).toEqual([[], []]);
    expect(picked(["a", "b"], [], "a", "exclude")).toEqual([["b"], ["a"]]);
    expect(picked(["a"], ["b"], "a", "keep")).toEqual([[], ["b"]]);
    expect(picked(["b"], ["a"], "a", "keep")).toEqual([["b"], []]);
  });
  it("toggled ajoute puis retire", () => {
    expect(toggled(["a"], "b")).toEqual(["a", "b"]);
    expect(toggled(["a", "b"], "a")).toEqual(["b"]);
  });
  it("parseHours : entier de 1 à 999", () => {
    expect(["20", " 5 ", "", "0", "-3", "1.5", "1000", "abc"].map(parseHours)).toEqual([20, 5, null, null, null, null, null, null]);
  });
});
