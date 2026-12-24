import { describe, expect, it } from "vitest";
import { t } from "./i18n";
import { SECTIONS } from "./sections";
import { dueTour, FICHE_TOUR, freshTour, parseTour, TOURS, withSeen } from "./tour";

describe("parseTour", () => {
  it("coupé quand rien n'est gardé : un habitué ne voit aucune astuce", () => {
    expect(parseTour(null)).toEqual({ on: false, seen: [] });
    expect(parseTour("pas du json")).toEqual({ on: false, seen: [] });
    expect(parseTour("null")).toEqual({ on: false, seen: [] });
    expect(parseTour('{"on":"oui","seen":"all"}')).toEqual({ on: false, seen: [] });
  });
  it("garde les sections déjà vues", () => {
    expect(parseTour('{"on":true,"seen":["all",3,"gog"]}')).toEqual({ on: true, seen: ["all", "gog"] });
  });
});

describe("dueTour", () => {
  it("une fois par section, jamais quand les astuces sont coupées", () => {
    const etat = freshTour(true);
    expect(dueTour(etat, "all", false)).toBe("all");
    expect(dueTour(withSeen(etat, "all"), "all", false)).toBeNull();
    expect(dueTour(withSeen(etat, "all"), "gog", false)).toBe("gog");
    expect(dueTour(freshTour(false), "all", false)).toBeNull();
  });
  it("la fiche d'un jeu passe avant la section derrière elle", () => {
    const etat = freshTour(true);
    expect(dueTour(etat, "all", true)).toBe(FICHE_TOUR);
    expect(dueTour(withSeen(etat, FICHE_TOUR), "all", true)).toBeNull();
  });
  it("rien pour une section sans astuce, comme une collection", () => {
    expect(dueTour(freshTour(true), "c:canape", false)).toBeNull();
  });
});

describe("withSeen", () => {
  it("ne note pas deux fois la même section", () => {
    const etat = withSeen(freshTour(true), "all");
    expect(withSeen(etat, "all")).toBe(etat);
  });
});

describe("TOURS", () => {
  it("chaque astuce vise une vraie section et a ses textes", () => {
    const connues = new Set([...SECTIONS.flatMap((s) => (s.screens ?? [s]).map((e) => e.id)), "settings", FICHE_TOUR]);
    Object.entries(TOURS).forEach(([id, points]) => {
      expect(connues, id).toContain(id);
      points.forEach((p) => {
        const texte = t.welcome.tour.points[p.id];
        expect(texte.title.length * texte.body.length, p.id).toBeGreaterThan(0);
      });
    });
  });
});
