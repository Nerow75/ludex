import { afterEach, describe, expect, it } from "vitest";
import type { DiscoverFind, WishPrice } from "./api";
import { filterLabel, filtersFor, findLabel, heroOf, keeps, likesOf, rankFinds, reasonText, reviewsText, rowsOf, sharedTags, withoutOwned } from "./discover";
import { setLang } from "./i18n";
import type { OwnedGame } from "./notInstalled";
import { readTaste } from "./taste";
import { espaces, fiche, jeu, JOUR } from "../test/jeu";

const NOW = 1_798_000_000;
let suivant = 0;
const prix = (final: number, initial = final): WishPrice => ({ currency: "EUR", initial, final, discount: Math.round(100 - (final / initial) * 100) });
const idee = (title: string, tags: string[], more: Partial<DiscoverFind> = {}): DiscoverFind => {
  suivant += 1;
  return { appid: suivant, title, details: fiche({ tags }), reviews: { count: 5000, positive: 90 }, price: prix(1999), imageUrl: "", heroUrl: "", wished: false, ...more };
};
const hades = jeu({ title: "Hades", favorite: true, playtimeMinutes: 6000, lastPlayed: NOW - JOUR, details: fiche({ tags: ["Roguelike", "Action", "Mythologie"] }) });
const ferme = jeu({ title: "Stardew Valley", playtimeMinutes: 3000, lastPlayed: NOW - JOUR, details: fiche({ tags: ["Ferme", "Détente"] }) });
const lache = jeu({ title: "Lâché", status: "dropped", details: fiche({ tags: ["Course"] }) });
const taste = readTaste([hades, ferme, lache], NOW);

afterEach(() => setLang("fr"));

describe("choix des idées", () => {
  it("demande d'après les jeux aimés qui ont une fiche, jamais d'après un jeu abandonné", () => {
    const sans = jeu({ title: "Sans fiche", favorite: true });
    expect(likesOf(readTaste([hades, ferme, lache, sans], NOW))).toEqual([hades.id, ferme.id]);
  });
  it("met devant ce qui ressemble aux jeux aimés et dit auquel", () => {
    const proche = idee("Proche", ["Roguelike", "Action"]);
    const rural = idee("Rural", ["Ferme"]);
    const course = idee("Course", ["Course"]);
    const picks = rankFinds([course, rural, proche], taste);
    expect(picks.map((p) => [p.find.title, p.because?.title])).toEqual([["Proche", "Hades"], ["Rural", "Stardew Valley"]]);
  });
  it("à goût égal, le mieux noté passe devant", () => {
    const bon = idee("Bon", ["Roguelike"], { reviews: { count: 5000, positive: 97 } });
    const moyen = idee("Moyen", ["Roguelike"], { reviews: { count: 5000, positive: 76 } });
    expect(rankFinds([moyen, bon], taste).map((p) => p.find.title)).toEqual(["Bon", "Moyen"]);
  });
  it("retire les jeux possédés ailleurs, par numéro Steam ou par titre", () => {
    const parNumero = idee("Un", ["Roguelike"]);
    const parTitre = idee("Dead Cells", ["Roguelike"]);
    const libre = idee("Libre", ["Roguelike"]);
    const copie = (title: string, store: "steam" | "gog", id: string): OwnedGame => ({ key: title, title, copies: [{ store, id, imageUrl: null, launcher: true }] });
    const owned = [copie("Autre nom", "steam", String(parNumero.appid)), copie("Dead Cells: Deluxe Edition", "gog", String(libre.appid))];
    expect(withoutOwned([parNumero, parTitre, libre], owned)).toEqual([libre]);
  });
});

describe("rangées et idée du jour", () => {
  const rogues = Array.from({ length: 5 }, (_, i) => idee(`R${i}`, ["Roguelike", "Action"]));
  const fermes = Array.from({ length: 2 }, (_, i) => idee(`F${i}`, ["Ferme"]));
  const picks = rankFinds([...rogues, ...fermes], taste);

  it("une rangée par jeu aimé, les trop courtes réunies dans « Dans tes goûts »", () => {
    const rows = rowsOf(picks, taste);
    expect(rows.map((r) => [r.because?.title ?? null, r.picks.length])).toEqual([["Hades", 5], [null, 2]]);
  });
  it("l'idée change chaque jour et saute les souhaits", () => {
    expect(heroOf(picks, 0)).toBe(picks[0]);
    expect(heroOf(picks, 1)).toBe(picks[1]);
    expect(heroOf(picks, 6)).toBe(picks[0]);
    const [premier, ...reste] = picks;
    expect(heroOf([{ ...premier, find: { ...premier.find, wished: true } }, ...reste], 0)).toBe(reste[0]);
    expect(heroOf([], 3)).toBeNull();
  });
});

describe("filtres", () => {
  const promo = idee("Promo", ["Roguelike"], { price: prix(799, 1999) });
  const gratuit = idee("Gratuit", ["Roguelike"], { price: null });
  const recent = idee("Récent", ["Roguelike"], { details: fiche({ tags: ["Roguelike"], releaseDate: NOW - 30 * JOUR }) });

  it("promo, moins de 10 €, gratuit, sorti depuis un an", () => {
    const titres = (f: Parameters<typeof keeps>[0]) => [promo, gratuit, recent].filter((x) => keeps(f, x, NOW)).map((x) => x.title);
    expect(titres("all")).toHaveLength(3);
    expect(titres("sale")).toEqual(["Promo"]);
    expect(titres("cheap")).toEqual(["Promo"]);
    expect(titres("free")).toEqual(["Gratuit"]);
    expect(titres("recent")).toEqual(["Récent"]);
  });
  it("le petit prix suit la monnaie du pays", () => {
    const yens = (final: number) => idee("Yens", ["Roguelike"], { price: { ...prix(final), currency: "JPY" } });
    expect([keeps("cheap", yens(150_000), NOW), keeps("cheap", yens(150_100), NOW)]).toEqual([true, false]);
    expect(espaces(filterLabel("cheap", rankFinds([promo], taste)))).toBe("Moins de 10 €");
    expect(espaces(filterLabel("cheap", rankFinds([yens(86_000)], taste)))).toBe("Moins de 1 500 JPY");
    expect(filterLabel("sale", [])).toBe("En promo");
  });
  it("un filtre sans jeu n'est pas proposé", () => {
    expect(filtersFor(rankFinds([promo], taste), NOW)).toEqual([{ filter: "all", count: 1 }, { filter: "sale", count: 1 }, { filter: "cheap", count: 1 }]);
    expect(filtersFor([], NOW)).toEqual([{ filter: "all", count: 0 }]);
  });
});

describe("textes", () => {
  const [pick] = rankFinds([idee("Dead Cells", ["Metroidvania", "Action", "Roguelike"], { price: prix(1249, 2499), reviews: { count: 158232, positive: 97 } })], taste);

  it("raison, points communs, avis et prix, dans les deux langues", () => {
    expect(reasonText(pick)).toBe("Parce que tu aimes Hades");
    expect([...sharedTags(pick, taste)].sort()).toEqual(["Action", "Roguelike"]);
    expect(espaces(reviewsText(pick.find))).toBe("97 % d'avis positifs sur 158 232");
    expect(espaces(findLabel(pick))).toBe("Dead Cells. Parce que tu aimes Hades. 97 % d'avis positifs sur 158 232. 12,49 € -50 %");
    setLang("en");
    expect(reasonText(pick)).toBe("Because you like Hades");
    expect(reviewsText(pick.find)).toBe("97% positive out of 158,232 reviews");
    expect(reasonText({ ...pick, because: null })).toBe("To your taste");
  });
  it("sans prix, le jeu est gratuit", () => {
    expect(findLabel({ ...pick, find: { ...pick.find, price: null } })).toMatch(/Gratuit$/);
  });
});
