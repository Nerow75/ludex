import { afterEach, describe, expect, it } from "vitest";
import type { Collection } from "./api";
import { setLang } from "./i18n";
import { isPicked, NO_PICKS, pickAll, pickedGames, pickRange, picksCollections, picksFavorite, picksHidden, picksMenu, picksStatus, picksStatuses, picksTargets, togglePick } from "./picks";
import { NO_RULES } from "./smart";
import { groupVersions } from "./versions";
import { jeu } from "../test/jeu";

afterEach(() => setLang("fr"));

const liste = ["a", "b", "c", "d", "e"].map((x) => jeu({ id: `steam:${x}`, title: x }));
const [a, b, c, d, e] = liste;
const deux = groupVersions([jeu({ id: "steam:1", title: "Hades" }), jeu({ id: "epic:1", title: "Hades", platform: "epic", lastPlayed: 5, favorite: true })])[0];

describe("choisir plusieurs jeux", () => {
  it("ajoute puis retire un jeu", () => {
    const un = togglePick(NO_PICKS, a);
    expect(pickedGames(liste, un)).toEqual([a]);
    expect(togglePick(un, a).size).toBe(0);
  });

  it("reconnaît un jeu choisi par une autre de ses versions", () => {
    const choix = new Set(["steam:1"]);
    expect(isPicked(choix, deux)).toBe(true);
    expect(togglePick(choix, deux).size).toBe(0);
  });

  it("choisit tout ce qui est entre deux jeux, dans les deux sens", () => {
    expect(pickedGames(liste, pickRange(liste, NO_PICKS, b.id, d))).toEqual([b, c, d]);
    expect(pickedGames(liste, pickRange(liste, NO_PICKS, d.id, b))).toEqual([b, c, d]);
  });

  it("garde les jeux déjà choisis hors de l'intervalle", () => {
    expect(pickedGames(liste, pickRange(liste, new Set([a.id]), c.id, d))).toEqual([a, c, d]);
  });

  it("sans point de départ connu, ne prend que le jeu cliqué", () => {
    expect(pickedGames(liste, pickRange(liste, NO_PICKS, null, c))).toEqual([c]);
    expect(pickedGames(liste, pickRange(liste, NO_PICKS, "steam:zzz", c))).toEqual([c]);
    expect(pickRange([a, b], NO_PICKS, a.id, e)).toBe(NO_PICKS);
  });

  it("ne rend que les jeux affichés", () => {
    const tous = pickAll(liste);
    expect(pickedGames(liste, tous)).toHaveLength(5);
    expect(pickedGames([a, b], tous)).toEqual([a, b]);
  });
});

describe("agir sur plusieurs jeux", () => {
  const favori = jeu({ id: "steam:f", favorite: true, status: "done" });
  const range: Collection = { id: "c-1", name: "RPG", games: [a.id] };

  it("ajoute aux favoris ceux qui n'y sont pas, retire quand tous y sont", () => {
    expect(picksMenu([a, favori], [])[0]).toMatchObject({ label: "Ajouter aux favoris", action: { value: true } });
    expect(picksMenu([favori], [])[0]).toMatchObject({ label: "Retirer des favoris", action: { value: false } });
    expect(picksFavorite([a, favori], true)).toEqual([{ id: a.id, value: true, before: false }]);
  });

  it("ne coche un statut que si tous l'ont", () => {
    const coche = (jeux: typeof liste) => picksStatuses(jeux).filter((x) => x.kind === "item" && x.checked).map((x) => x.key);
    expect(coche([favori])).toEqual(["status-done"]);
    expect(coche([a, favori])).toEqual([]);
    expect(coche([a, b])).toEqual(["status-none"]);
  });

  it("garde le statut d'avant de chaque jeu pour annuler", () => {
    expect(picksStatus([a, favori], "playing")).toEqual([
      { id: a.id, value: "playing", before: null },
      { id: favori.id, value: "playing", before: "done" },
    ]);
  });

  it("range dans une collection ceux qui n'y sont pas encore", () => {
    expect(picksCollections([a, b], [range])[0]).toMatchObject({ checked: false, action: { value: true } });
    expect(picksTargets(range, [a, b], true)).toEqual([b.id]);
    expect(picksCollections([a], [range])[0]).toMatchObject({ checked: true, action: { value: false } });
    expect(picksTargets(range, [a, b], false)).toEqual([a.id]);
  });

  it("ne propose pas les collections automatiques", () => {
    const auto: Collection = { id: "c-2", name: "Auto", games: [], rules: NO_RULES };
    expect(picksCollections([a], [auto]).map((x) => x.key)).toEqual(["col-new"]);
  });

  it("masque toutes les versions, et affiche quand tous sont masqués", () => {
    expect(picksHidden([deux], true).map((x) => x.id).sort()).toEqual(["epic:1", "steam:1"]);
    expect(picksMenu([jeu({ hidden: true })], []).find((x) => x.key === "hide")).toMatchObject({ label: "Afficher", action: { value: false } });
  });
});
