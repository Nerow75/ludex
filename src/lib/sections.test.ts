import { afterEach, describe, expect, it } from "vitest";
import { setLang } from "./i18n";
import {
  arrangeSections,
  collectionFaces,
  collectionSections,
  entryId,
  groupOpen,
  MINE_GROUP,
  OPEN_GROUPS_DEFAULT,
  hasOwnPage,
  screenOf,
  sectionOf,
  SECTIONS,
  sideGroups,
  STEAM_GROUP,
  worksWithoutGames,
} from "./sections";
import type { CollectionsInfo } from "./api";
import { NO_RULES } from "./smart";
import { jeu } from "../test/jeu";

describe("SECTIONS", () => {
  const section = (id: string) => SECTIONS.find((s) => s.id === id)!;

  it("ids uniques, « Pour toi » en premier", () => {
    const ids = SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe("for-you");
  });
  it("six entrées en haut, le stockage et les sauvegardes au pied", () => {
    expect(SECTIONS.filter((s) => !s.foot).map((s) => s.id)).toEqual(["for-you", "library", "finds", "activity", "trophies", "friends"]);
    expect(SECTIONS.filter((s) => s.foot).map((s) => s.id)).toEqual(["care"]);
    expect(sideGroups(SECTIONS)).toEqual([MINE_GROUP]);
  });
  it("chaque entrée a un écran ou des onglets, jamais les deux", () => {
    for (const s of SECTIONS) expect(!!s.render).toBe(!s.screens);
  });
  it("sans aucun jeu, seuls les écrans qui servent à en trouver restent ouverts", () => {
    const ecrans = SECTIONS.flatMap((s) => s.screens ?? [s]);
    expect(ecrans.filter((s) => worksWithoutGames(s)).map((s) => s.id)).toEqual(["gog", "wishlist", "offers"]);
  });
  it("un écran à lui ferme la recherche, la bibliothèque et les collections la gardent", () => {
    for (const id of ["for-you", "tags", "wishlist", "history", "storage", "saves", "friends"]) expect(hasOwnPage(SECTIONS, id)).toBe(true);
    for (const id of ["all", "favorites", "col:c-1", "inconnue"]) expect(hasOwnPage(SECTIONS, id)).toBe(false);
  });
  it("collections ouvertes par l'utilisateur ou parce qu'elles contiennent la section affichée", () => {
    const zen = collectionSections({ mine: [{ id: "c-1", name: "Zen", games: [] }], steam: [] }, []);
    expect(groupOpen(MINE_GROUP, new Set(), zen, "col:c-1")).toBe(true);
    expect(groupOpen(MINE_GROUP, new Set(), zen, "library")).toBe(false);
    expect(groupOpen(MINE_GROUP, new Set([MINE_GROUP]), zen, "library")).toBe(true);
    expect(OPEN_GROUPS_DEFAULT).toEqual([MINE_GROUP]);
  });
  it("« Favoris » : favoris seulement, sans filtres Favoris ni Masqués", () => {
    const fav = screenOf(section("library"), "favorites")!;
    expect(fav.scope!(jeu({ favorite: true }))).toBe(true);
    expect(fav.scope!(jeu())).toBe(false);
    expect(fav.filters!("favorites")).toBe(false);
    expect(fav.filters!("hidden")).toBe(false);
    expect(fav.filters!("steam")).toBe(true);
  });
  it("« Tous les jeux » : pas de filtre Favoris", () => {
    const all = screenOf(section("library"), "all")!;
    expect(all.scope).toBeUndefined();
    expect(all.filters!("favorites")).toBe(false);
    expect(all.filters!("hidden")).toBe(true);
  });
});

describe("écrans réunis dans une section", () => {
  const rien = () => null;

  it("les anciens ids mènent toujours à leur écran", () => {
    for (const [ecran, section] of [["all", "library"], ["favorites", "library"], ["tags", "library"], ["gog", "library"], ["discover", "finds"], ["wishlist", "finds"], ["progress", "activity"], ["history", "activity"], ["journal", "activity"], ["stats", "activity"], ["recap", "activity"], ["showcase", "trophies"], ["screenshots", "trophies"], ["saves", "care"], ["storage", "care"]]) {
      expect(entryId(SECTIONS, ecran, rien)).toBe(ecran);
      expect(sectionOf(SECTIONS, ecran)!.id).toBe(section);
      expect(screenOf(sectionOf(SECTIONS, ecran)!, ecran)!.id).toBe(ecran);
    }
  });
  it("la barre latérale rouvre le dernier écran vu, le premier sinon", () => {
    expect(entryId(SECTIONS, "activity", rien)).toBe("progress");
    expect(entryId(SECTIONS, "activity", (s) => (s === "activity" ? "journal" : null))).toBe("journal");
    expect(entryId(SECTIONS, "activity", () => "favorites")).toBe("progress");
  });
  it("section sans écrans ou inconnue : l'id reste tel quel", () => {
    expect(entryId(SECTIONS, "friends", () => "journal")).toBe("friends");
    expect(entryId(SECTIONS, "col:c-1", rien)).toBe("col:c-1");
    expect(sectionOf(SECTIONS, "col:c-1")).toBeUndefined();
    expect(screenOf(sectionOf(SECTIONS, "friends")!, "friends")).toBeUndefined();
  });
  it("aucun id partagé entre une section et un écran", () => {
    const ids = SECTIONS.flatMap((s) => [s.id, ...(s.screens ?? []).map((e) => e.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("collectionSections", () => {
  const a = jeu({ id: "steam:10" });
  const b = jeu({ id: "steam:20" });
  const masque = jeu({ id: "steam:30", hidden: true });
  const jeux = [a, b, masque];

  it("aucune info : aucune section", () => {
    expect(collectionSections(null, jeux)).toEqual([]);
  });
  it("collection automatique : les jeux qui remplissent ses critères, à jour avec la bibliothèque", () => {
    const info: CollectionsInfo = { mine: [{ id: "c-1", name: "Finis", games: [], rules: { ...NO_RULES, statuses: ["done"] } }], steam: [] };
    const [auto] = collectionSections(info, jeux);
    expect([auto.id, auto.group, auto.collection]).toEqual(["col:c-1", MINE_GROUP, { id: "c-1", kind: "mine", drop: false }]);
    expect(auto.scope!(a)).toBe(false);
    expect(auto.scope!({ ...a, status: "done" })).toBe(true);
  });
  it("collections perso dans l'ordre de création, même vides", () => {
    const info: CollectionsInfo = {
      mine: [
        { id: "c-2", name: "Zen", games: [a.id] },
        { id: "c-1", name: "Apéro", games: [] },
      ],
      steam: [],
    };
    const sections = collectionSections(info, jeux);
    expect(sections.map((s) => [s.id, s.label, s.group])).toEqual([
      ["col:c-2", "Zen", MINE_GROUP],
      ["col:c-1", "Apéro", MINE_GROUP],
    ]);
    expect(sections[0].collection).toEqual({ id: "c-2", kind: "mine", drop: true });
    expect(sections[0].scope!(a)).toBe(true);
    expect(sections[0].scope!(b)).toBe(false);
    expect(sections[0].filters!("favorites")).toBe(false);
  });
  it("collections Steam par nom, seulement si un jeu non masqué est dans la bibliothèque, après les perso", () => {
    const info: CollectionsInfo = {
      mine: [{ id: "c-1", name: "Perso", games: [] }],
      steam: [
        { id: "uc-3", name: "zombies", games: [b.id] },
        { id: "uc-1", name: "Favoris", games: [a.id, "steam:999"] },
        { id: "uc-2", name: "Vide", games: [] },
        { id: "uc-4", name: "Masqués seulement", games: [masque.id] },
        { id: "uc-5", name: "Absents", games: ["steam:999"] },
      ],
    };
    const sections = collectionSections(info, jeux);
    expect(sections.map((s) => s.id)).toEqual(["col:c-1", "steam-col:uc-1", "steam-col:uc-3"]);
    expect(sections[1]).toMatchObject({ group: STEAM_GROUP, collection: { id: "uc-1", kind: "steam" } });
    expect(sideGroups([...SECTIONS, ...sections])).toEqual([MINE_GROUP, STEAM_GROUP]);
    const ordre = arrangeSections(sections).map((s) => s.id);
    expect(ordre.slice(5)).toEqual(["friends", "col:c-1", "steam-col:uc-1", "steam-col:uc-3", "care"]);
  });
  it("aperçu : nombre de jeux visibles et quatre jaquettes au plus", () => {
    const beaucoup = Array.from({ length: 6 }, (_, i) => jeu({ id: `steam:${i}`, hidden: i === 0 }));
    const sections = collectionSections({ mine: [{ id: "c-1", name: "Zen", games: beaucoup.map((g) => g.id) }, { id: "c-2", name: "Vide", games: [] }], steam: [] }, beaucoup);
    const faces = collectionFaces([...SECTIONS, ...sections], beaucoup);
    expect([...faces.keys()]).toEqual(["col:c-1", "col:c-2"]);
    expect(faces.get("col:c-1")).toMatchObject({ count: 5, covers: beaucoup.slice(1, 5) });
    expect(faces.get("col:c-2")).toEqual({ count: 0, covers: [] });
  });
});

describe("en anglais", () => {
  afterEach(() => setLang("fr"));
  const section = (id: string) => SECTIONS.find((s) => s.id === id)!;

  it("libellés relus dans la langue actuelle, ids et catégories inchangés", () => {
    expect(section("for-you").label).toBe("Accueil");
    setLang("en");
    expect(SECTIONS.map((s) => s.label)).toEqual(["Home", "Library", "Discover", "Activity", "Achievements", "Friends", "Storage and saves"]);
    expect(screenOf(section("library"), "favorites")!.empty).toContain("Ctrl+D");
    expect(section("library").screens!.map((s) => s.label)).toEqual(["All games", "Favorites", "Explore", "Not installed"]);
    expect(section("finds").screens!.map((s) => s.label)).toEqual(["Ideas", "Wishlist", "Free games"]);
    expect(section("activity").screens!.map((s) => s.label)).toEqual(["Progress", "History", "Journal", "Stats", "Recap"]);
  });
  it("textes des collections vides", () => {
    const info: CollectionsInfo = { mine: [{ id: "c-1", name: "Zen", games: [] }], steam: [] };
    const [mine] = collectionSections(info, []);
    expect(mine.empty).toContain("Collections");
    setLang("en");
    expect(mine.empty).toBe('Open a game\'s details and pick "Collections" to add it here');
    expect(mine.label).toBe("Zen");
  });
});
