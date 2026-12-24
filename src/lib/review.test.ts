import { afterEach, describe, expect, it } from "vitest";
import { jeu } from "../test/jeu";
import type { Review } from "./api";
import { setLang } from "./i18n";
import { selectGames, sortMeta } from "./library";
import {
  averageScore,
  cleanReviewText,
  CRITERIA,
  CRITERION_LABEL,
  draftOf,
  formatScore,
  matchesScore,
  MAX_REVIEW_TEXT,
  overallScore,
  ratedCriteria,
  reviewOf,
  sameReview,
  scoreChoices,
  scoreFilterLabel,
  verdictOf,
  withScore,
} from "./review";

const avis = (patch: Partial<Review> = {}): Review => ({ scores: { story: 90, gameplay: 80 }, updated: 1, ...patch });

afterEach(() => setLang("fr"));

describe("note globale", () => {
  it("fait la moyenne des seuls critères notés", () => {
    expect(averageScore({})).toBeNull();
    expect(averageScore({ story: 0 })).toBe(0);
    expect(averageScore({ story: 90, gameplay: 80, sound: 90 })).toBe(87);
  });
  it("laisse passer d'abord la note choisie à la main", () => {
    expect(overallScore(avis())).toBe(85);
    expect(overallScore(avis({ overall: 95 }))).toBe(95);
    expect(overallScore(avis({ overall: 0 }))).toBe(0);
    expect(overallScore(null)).toBeNull();
  });
  it("s'écrit dans la langue de l'interface", () => {
    expect([87, 90, 100, 0].map(formatScore)).toEqual(["8,7", "9", "10", "0"]);
    setLang("en");
    expect(formatScore(87)).toBe("8.7");
  });
  it("donne un mot à chaque note", () => {
    expect([100, 95, 94, 85, 84, 60, 59, 0].map(verdictOf)).toEqual(["Chef-d'œuvre", "Chef-d'œuvre", "Excellent", "Excellent", "Très bon", "Bon", "Moyen", "À éviter"]);
  });
});

describe("critères", () => {
  it("garde l'ordre fixe et saute ceux qui n'ont pas de note", () => {
    expect(ratedCriteria({ content: 50, story: 0 })).toEqual([{ criterion: "story", score: 0 }, { criterion: "content", score: 50 }]);
    expect(CRITERIA.map((c) => CRITERION_LABEL[c])).toEqual(["Histoire", "Gameplay", "Graphismes", "Bande-son", "Ambiance", "Contenu"]);
  });
});

describe("saisie d'un avis", () => {
  it("ajoute puis retire une note sans toucher au brouillon d'avant", () => {
    const vide = draftOf(null);
    const note = withScore(vide, "sound", 75);
    expect(note.scores).toEqual({ sound: 75 });
    expect(vide.scores).toEqual({});
    expect(withScore(note, "sound", null).scores).toEqual({});
  });
  it("un texte sans aucune note n'est pas un avis", () => {
    expect(reviewOf({ scores: {}, overall: null, text: "Super", spoiler: "" })).toBeNull();
    expect(reviewOf({ scores: {}, overall: 60, text: "  ", spoiler: " Le  boss final\n" })).toEqual({ scores: {}, overall: 60, text: null, spoiler: "Le boss final", updated: 0 });
  });
  it("met le texte sur une ligne et le coupe à la longueur permise", () => {
    expect(cleanReviewText("  Un\n grand   jeu ")).toBe("Un grand jeu");
    expect(cleanReviewText("é".repeat(400))).toHaveLength(MAX_REVIEW_TEXT);
  });
  it("reconnaît un avis inchangé, champs absents compris", () => {
    expect(sameReview(avis(), reviewOf(draftOf(avis())))).toBe(true);
    expect(sameReview(avis(), avis({ text: "Bien" }))).toBe(false);
    expect(sameReview(avis(), avis({ spoiler: "La fin" }))).toBe(false);
    expect(sameReview(avis(), avis({ scores: { story: 90 } }))).toBe(false);
    expect(sameReview(avis(), null)).toBe(false);
    expect(sameReview(null, null)).toBe(true);
  });
});

describe("tri et filtre par note", () => {
  const bien = jeu({ title: "Bien", review: avis() });
  const moyen = jeu({ title: "Moyen", review: avis({ overall: 50 }) });
  const sans = jeu({ title: "Sans" });
  const masque = jeu({ title: "Masqué", hidden: true, review: avis({ overall: 100 }) });
  const tous = [sans, moyen, bien, masque];

  it("filtre par note minimale ou sans note", () => {
    expect(tous.filter((g) => matchesScore(g, "80"))).toEqual([bien, masque]);
    expect(tous.filter((g) => matchesScore(g, "none"))).toEqual([sans]);
    expect(selectGames(tous, "all", "title", "", { tag: null, mood: null, genre: null, score: "50" })).toEqual([bien, moyen]);
  });
  it("range le mieux noté d'abord, les jeux sans note à la fin", () => {
    expect(selectGames(tous, "all", "rating", "")).toEqual([bien, moyen, sans]);
    expect([bien, sans].map((g) => sortMeta(g, "rating"))).toEqual(["Noté 8,5 / 10", "Pas encore noté"]);
  });
  it("ne propose les choix que si un jeu est noté, sans choix vide sauf celui retenu", () => {
    expect(scoreChoices([sans, masque], null)).toEqual([]);
    expect(scoreChoices(tous, null)).toEqual([{ filter: "80", count: 1 }, { filter: "70", count: 1 }, { filter: "50", count: 2 }, { filter: "none", count: 1 }]);
    expect(scoreChoices([sans], "90")).toEqual([{ filter: "90", count: 0 }, { filter: "none", count: 1 }]);
  });
  it("nomme les filtres", () => {
    expect(scoreFilterLabel("80")).toBe("8 et plus");
    expect(scoreFilterLabel("none")).toBe("Pas noté");
  });
});
