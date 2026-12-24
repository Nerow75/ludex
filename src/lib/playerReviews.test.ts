import { describe, expect, it } from "vitest";
import type { GameReviews, PlayerReview } from "./api";
import { bodyVeil, friendsAverage, isFinished, putReview, reportReasons, scoreGap, sortPlayerReviews } from "./playerReviews";

const avis = (id: string, over: Partial<PlayerReview> = {}): PlayerReview => ({
  id, author: "Ana", mine: false, friend: false, game: "Hades", gameId: null, audience: "everyone", overall: 80, scores: {}, body: "Bien", spoiler: null,
  bodySpoiler: false, hidden: false, removedReason: null, lang: "fr", minutes: null, finished: false, useful: 0, voted: false, updatedAt: 0, ...over,
});

describe("protection contre les spoilers", () => {
  it("cache un texte marqué spoiler, même quand le jeu est fini", () => {
    expect(bodyVeil(avis("a", { bodySpoiler: true }), "marked", true)).toBe("spoiler");
    expect(bodyVeil(avis("a"), "marked", false)).toBeNull();
  });
  it("cache tous les textes d'un jeu pas fini quand je le demande", () => {
    expect(bodyVeil(avis("a"), "all", false)).toBe("guard");
    expect(bodyVeil(avis("a"), "all", true)).toBeNull();
  });
  it("ne cache jamais mon propre avis", () => {
    expect(bodyVeil(avis("a", { mine: true, bodySpoiler: true }), "all", false)).toBeNull();
  });
  it("tient un jeu pour fini par son statut ou par tous ses succès", () => {
    const succes = (unlocked: number, total: number) => ({ status: null, achievements: { store: "steam" as const, unlocked, total, lastUnlocked: null } });
    expect([isFinished({ status: "done", achievements: null }), isFinished(succes(10, 10)), isFinished(succes(9, 10)), isFinished(succes(0, 0)), isFinished(null)]).toEqual([true, true, false, false, false]);
  });
});

describe("avis des joueurs", () => {
  it("met le mien d'abord, puis mes amis, puis ma langue et les plus utiles", () => {
    const list = [avis("en", { lang: "en", useful: 9 }), avis("note", { body: null, useful: 5 }), avis("utile", { useful: 3 }), avis("neuf", { updatedAt: 4 }), avis("ami", { friend: true, lang: "en" }), avis("moi", { mine: true })];
    expect(sortPlayerReviews(list, "fr").map((r) => r.id)).toEqual(["moi", "ami", "utile", "neuf", "note", "en"]);
  });
  it("garde le jeu de ma bibliothèque quand un avis change", () => {
    expect(putReview([avis("a", { gameId: "steam:1" }), avis("b")], avis("a", { useful: 2 }))[0]).toMatchObject({ useful: 2, gameId: "steam:1" });
  });
  it("calcule la moyenne de mes amis et l'écart avec la mienne", () => {
    const found = (reviews: PlayerReview[]): GameReviews => ({ count: reviews.length, average: 70, scores: {}, reviews });
    expect(friendsAverage(found([avis("a", { friend: true, overall: 90 }), avis("b", { friend: true, overall: 75 }), avis("c", { overall: 10 })]))).toEqual({ score: 83, count: 2 });
    expect(friendsAverage(found([avis("c")]))).toBeNull();
    expect([scoreGap(85, 70), scoreGap(null, 70), scoreGap(85, null)]).toEqual([15, null, null]);
  });
  it("propose les motifs de signalement selon ce qui est affiché", () => {
    const seul = avis("a", { body: null });
    expect(reportReasons(avis("a"), false)).toContain("spoiler");
    expect(reportReasons(avis("a", { body: null, spoiler: "fin" }), false)).toContain("spoiler");
    expect(reportReasons(avis("a", { mine: true }), true)).toEqual([]);
    expect(reportReasons(seul, false)).toEqual([]);
    expect(reportReasons(seul, true)).toContain("insult");
    expect(reportReasons(seul, true)).not.toContain("spoiler");
  });
});
