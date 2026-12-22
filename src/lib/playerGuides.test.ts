import { describe, expect, it } from "vitest";
import type { Achievement, PlayerGuide } from "./api";
import { guideReady, guidesFor, guideTopics, isSpoiler, putGuide, sendsTitleOnOpen, sortGuides } from "./playerGuides";

const ach = (apiName: string, name: string, hidden = false): Achievement => ({ store: "steam", apiName, name, description: null, icon: null, iconGray: null, hidden, unlocked: false, unlockedAt: null, globalPercent: null });
const guide = (id: string, over: Partial<PlayerGuide> = {}): PlayerGuide => ({
  id, author: "Ana", mine: false, game: "Hades", achievement: null, achievementName: null, title: id, body: "…", lang: "fr", useful: 0, voted: false, hidden: false, removedReason: null, updatedAt: 0, ...over,
});

describe("guides des joueurs", () => {
  it("rattache un guide à son succès, même si l'autre boutique l'appelle autrement", () => {
    const list = [guide("a", { achievement: "AchFirst", achievementName: "Première fuite" }), guide("b", { achievement: "gog_12", achievementName: "première fuite " }), guide("c")];
    expect(guidesFor(list, ach("AchFirst", "Première fuite")).map((g) => g.id)).toEqual(["a", "b"]);
    expect(guidesFor(list, ach("Autre", "Autre"))).toEqual([]);
    expect(guidesFor([guide("a", { achievement: "ludex:1", achievementName: "x" })], ach("ludex:1", "x"))).toEqual([]);
  });

  it("met ma langue d'abord, puis les plus utiles, puis les plus récents", () => {
    const list = [guide("en", { lang: "en", useful: 90 }), guide("vieux", { useful: 2, updatedAt: 1 }), guide("neuf", { useful: 2, updatedAt: 5 }), guide("top", { useful: 7 })];
    expect(sortGuides(list, "fr").map((g) => g.id)).toEqual(["top", "neuf", "vieux", "en"]);
    expect(sortGuides([guide("fr"), guide("pt", { lang: "pt" })], "pt-BR")[0].id).toBe("pt");
  });

  it("remplace un guide modifié et ajoute un nouveau en tête", () => {
    const list = [guide("a"), guide("b")];
    expect(putGuide(list, guide("b", { useful: 3 })).map((g) => [g.id, g.useful])).toEqual([["a", 0], ["b", 3]]);
    expect(putGuide(list, guide("c")).map((g) => g.id)).toEqual(["c", "a", "b"]);
  });

  it("prévient quand un guide parle d'un succès encore caché", () => {
    const list = [ach("secret", "", true), ach("vu", "Vu")];
    expect(isSpoiler(guide("a", { achievement: "secret", achievementName: "La vraie fin" }), list)).toBe(true);
    expect(isSpoiler(guide("a", { achievement: "vu", achievementName: "Vu" }), list)).toBe(false);
    expect(isSpoiler(guide("a"), list)).toBe(false);
    expect(guideTopics([...list, ach("ludex:1", "Mon but")]).map((a) => a.apiName)).toEqual(["vu"]);
  });

  it("n'envoie pas tout seul le titre d'un jeu sans launcher ou d'émulateur", () => {
    expect(sendsTitleOnOpen({ platform: "steam" })).toBe(true);
    expect(sendsTitleOnOpen({ platform: "other" })).toBe(false);
    expect(sendsTitleOnOpen({ platform: "emulation" })).toBe(false);
  });

  it("attend un titre et un texte assez longs", () => {
    expect(guideReady("Boss", "a".repeat(20))).toBe(true);
    expect(guideReady("  B ", "a".repeat(20))).toBe(false);
    expect(guideReady("Boss", `  ${"a".repeat(19)}  `)).toBe(false);
    expect(guideReady("Boss", "a".repeat(4001))).toBe(false);
  });
});
