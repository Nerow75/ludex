import { describe, expect, it } from "vitest";
import { fiche, jeu } from "../test/jeu";
import type { Collection, EmuInfo, Game } from "./api";
import { countGames, selectGames } from "./library";
import { inCollection, matchesRules, NO_RULES } from "./smart";
import {
  baseKey,
  cardKey,
  collectionTargets,
  faceFor,
  favoriteChanges,
  ficheOf,
  groupVersions,
  hasVersion,
  hiddenChanges,
  inverse,
  linkCandidates,
  linkChanges,
  platformsLabel,
  playingCards,
  preferChanges,
  separateChanges,
  reviewChanges,
  statusChanges,
  titleKey,
  versionLabel,
  versionsOf,
  withFace,
  type Change,
} from "./versions";

const steam = (fields: Partial<Game> = {}) => jeu({ id: "steam:1", title: "Hades", ...fields });
const epic = (fields: Partial<Game> = {}) => jeu({ id: "epic:Min", title: "Hades", platform: "epic", ...fields });
const gog = (fields: Partial<Game> = {}) => jeu({ id: "gog:7", title: "Hades", platform: "gog", ...fields });
const emu = (system: string, fields: Partial<Game> = {}, emulator = "RetroArch"): Game =>
  jeu({ id: `emu:${system}`, platform: "emulation", emulation: { system, systemName: system.toUpperCase(), emulator, emulatorKey: emulator } satisfies EmuInfo, ...fields });
const ids = (cards: Game[]) => cards.map((c) => versionsOf(c).map((v) => v.id));
const apply = <T extends object>(games: Game[], changes: Change<T>[]) =>
  games.map((g) => ({ ...g, ...changes.find((c) => c.id === g.id)?.value }));

describe("clés de titre", () => {
  it("ignore casse, accents, marques, ponctuation et article de tête", () => {
    expect(titleKey("The Witcher® 3: Wild Hunt")).toBe(titleKey("WITCHER 3 - Wild Hunt"));
    expect(titleKey("Pokémon Émeraude")).toBe(titleKey("pokemon emeraude"));
  });
  it("lit les chiffres romains, sauf X qui est souvent un nom", () => {
    expect(titleKey("Final Fantasy VII")).toBe(titleKey("Final Fantasy 7"));
    expect(titleKey("Mega Man X")).not.toBe(titleKey("Mega Man 10"));
  });
  it("retire une édition qui contient le même jeu, jamais un remaster", () => {
    expect(baseKey("Fallout 3 - Game of the Year Edition")).toBe(baseKey("Fallout 3"));
    expect(baseKey("Skyrim Special Edition")).not.toBe(baseKey("Skyrim"));
    expect(baseKey("Dark Souls: Remastered")).not.toBe(baseKey("Dark Souls"));
  });
});

describe("regroupement", () => {
  it("fait une carte par jeu, à la place de sa première version", () => {
    const cards = groupVersions([jeu({ id: "a", title: "Celeste" }), epic(), jeu({ id: "b", title: "Portal" }), steam(), emu("switch", { title: "Hades" })]);
    expect(ids(cards)).toEqual([["a"], ["steam:1", "epic:Min", "emu:switch"], ["b"]]);
  });
  it("rend la liste telle quelle sans doublon", () => {
    const games = [steam(), jeu({ title: "Portal" })];
    expect(groupVersions(games)).toBe(games);
  });
  it("ne regroupe pas deux jeux du même launcher, ni un outil, ni un titre vide", () => {
    expect(groupVersions([steam(), steam({ id: "steam:2" })])).toHaveLength(2);
    expect(groupVersions([steam(), epic({ isTool: true })])).toHaveLength(2);
    expect(groupVersions([steam({ title: "™" }), epic({ title: "™" })])).toHaveLength(2);
  });
  it("préfère le titre exact à l'édition voisine", () => {
    const cards = groupVersions([
      steam({ id: "steam:1", title: "Fallout 3" }),
      steam({ id: "steam:2", title: "Fallout 3 GOTY" }),
      gog({ title: "Fallout 3 GOTY" }),
    ]);
    expect(ids(cards)).toEqual([["steam:1"], ["steam:2", "gog:7"]]);
  });
  it("regroupe une édition et le jeu de base entre deux launchers", () => {
    expect(groupVersions([steam({ title: "Fallout 3" }), gog({ title: "Fallout 3: Game of the Year Edition" })])).toHaveLength(1);
  });
  it("sépare les versions masquées des versions visibles", () => {
    expect(ids(groupVersions([steam(), epic({ hidden: true }), gog({ hidden: true })]))).toEqual([["steam:1"], ["epic:Min", "gog:7"]]);
  });
  it("ne modifie aucune version", () => {
    const games = [steam({ favorite: true, note: "a" }), epic({ status: "done", playtimeMinutes: 60 })];
    const copy = structuredClone(games);
    const card = groupVersions(games)[0];
    expect(games).toEqual(copy);
    expect(card.versions![0]).toBe(games[0]);
    expect(card.versions![1]).toBe(games[1]);
  });
});

describe("carte", () => {
  const a = steam({ lastPlayed: 100, playtimeMinutes: 60, sizeOnDisk: 10, aliases: ["hd"], coverUrl: null, details: fiche({ genres: ["Action"] }) });
  const b = epic({ lastPlayed: 200, playtimeMinutes: 30, favorite: true, status: "playing", coverUrl: "c.jpg" });
  it("montre la version jouée en dernier, avec les totaux du jeu", () => {
    const card = groupVersions([a, b])[0];
    expect(card).toMatchObject({ id: "epic:Min", favorite: true, status: "playing", lastPlayed: 200, playtimeMinutes: 90, sizeOnDisk: 10, coverUrl: "c.jpg", aliases: ["hd"] });
    expect(card.details?.genres).toEqual(["Action"]);
  });
  it("la version choisie passe avant la dernière jouée", () => {
    expect(groupVersions([{ ...a, preferred: true }, b])[0].id).toBe("steam:1");
  });
  it("sans partie ni choix, suit l'ordre des launchers", () => {
    expect(groupVersions([emu("switch", { title: "Hades" }), gog(), steam()])[0].id).toBe("steam:1");
  });
  it("garde un temps inconnu quand aucune version n'en a", () => {
    expect(groupVersions([steam(), epic()])[0].playtimeMinutes).toBeNull();
  });
  it("change de face sans changer de clé", () => {
    const card = groupVersions([a, b])[0];
    const other = withFace(card, "steam:1");
    expect(other.id).toBe("steam:1");
    expect(cardKey(other)).toBe(cardKey(card));
    expect(faceFor(card, "steam").id).toBe("steam:1");
    expect(faceFor(card, "gog")).toBe(card);
    expect(withFace(card, "inconnu")).toBe(card);
  });
  it("la fiche garde le temps, la note et les succès de la version montrée", () => {
    const own = ficheOf(withFace(groupVersions([{ ...a, note: "mod" }, b])[0], "steam:1"));
    expect(own).toMatchObject({ id: "steam:1", playtimeMinutes: 60, lastPlayed: 100, note: "mod", favorite: true, status: "playing", coverUrl: "c.jpg" });
  });
  it("est en jeu quand une de ses versions l'est", () => {
    expect([...playingCards(groupVersions([a, b]), new Set(["steam:1"]))].sort()).toEqual(["epic:Min", "steam:1"]);
  });
  it("nomme ses versions et ses launchers", () => {
    const twins = [emu("ps2", {}, "PCSX2"), emu("ps2", { id: "emu:x", title: "B" }, "Play!"), steam()];
    expect(twins.map((v) => versionLabel(v, twins))).toEqual(["PS2, PCSX2", "PS2, Play!", "Steam"]);
    expect(platformsLabel(groupVersions([a, b])[0])).toBe("Epic Games, Steam");
  });
});

describe("bibliothèque avec des versions", () => {
  const cards = groupVersions([steam(), epic(), jeu({ title: "Portal" })]);
  it("compte et trouve la carte sous chacun de ses launchers", () => {
    expect([countGames(cards, "all"), countGames(cards, "steam"), countGames(cards, "epic")]).toEqual([2, 2, 1]);
    expect(selectGames(cards, "epic", "title", "")).toHaveLength(1);
    expect(matchesRules(cards[0], { ...NO_RULES, platforms: ["epic"] })).toBe(true);
  });
  it("trouve la carte par le titre d'une autre version", () => {
    const linked = groupVersions([steam({ title: "GTA V", link: "v-a" }), epic({ title: "Grand Theft Auto V", link: "v-a" })]);
    expect(selectGames(linked, "all", "title", "grand theft")).toHaveLength(1);
    expect(selectGames(linked, "all", "title", "gta v")).toHaveLength(1);
  });
  it("est dans une collection si une version y est, et en sort entièrement", () => {
    const c: Collection = { id: "c-1", name: "Coop", games: ["epic:Min"] };
    expect(inCollection(c, cards[0])).toBe(true);
    expect(collectionTargets(c, cards[0], true)).toEqual([]);
    expect(collectionTargets(c, cards[0], false)).toEqual(["epic:Min"]);
    expect(collectionTargets({ ...c, games: [] }, cards[0], true)).toEqual(["steam:1"]);
  });
});

describe("séparer, regrouper, choisir", () => {
  it("séparer puis annuler rend le regroupement d'origine", () => {
    const games = [steam(), epic(), gog()];
    const changes = separateChanges(groupVersions(games)[0], "epic:Min");
    const apart = apply(games, changes);
    expect(ids(groupVersions(apart))).toEqual([["steam:1", "gog:7"], ["epic:Min"]]);
    expect(apply(apart, inverse(changes))).toEqual(games);
  });
  it("regroupe des titres différents, même deux jeux du même launcher", () => {
    const games = [steam({ title: "GTA V" }), epic({ title: "Grand Theft Auto V" }), steam({ id: "steam:9", title: "GTA V Enhanced" })];
    const first = apply(games, linkChanges(games[0], games[1], "v-a"));
    const second = apply(first, linkChanges(groupVersions(first)[0], first[2], "v-b"));
    expect(ids(groupVersions(second))).toEqual([["steam:1", "steam:9", "epic:Min"]]);
    expect(new Set(second.map((g) => g.link))).toEqual(new Set(["v-a"]));
  });
  it("regrouper de nouveau un jeu séparé lève la séparation", () => {
    const games = [steam(), epic({ separate: true })];
    expect(groupVersions(games)).toHaveLength(2);
    expect(groupVersions(apply(games, linkChanges(games[0], games[1], "v-a")))).toHaveLength(1);
  });
  it("séparer une version liée laisse les autres ensemble", () => {
    const games = [steam({ title: "A", link: "v-a" }), epic({ title: "B", link: "v-a" }), gog({ title: "C", link: "v-a" })];
    expect(ids(groupVersions(apply(games, separateChanges(groupVersions(games)[0], "steam:1"))))).toEqual([["steam:1"], ["epic:Min", "gog:7"]]);
  });
  it("une seule version choisie à la fois", () => {
    const games = [steam({ preferred: true }), epic()];
    const next = apply(games, preferChanges(groupVersions(games)[0], "epic:Min"));
    expect(next.map((g) => g.preferred)).toEqual([false, true]);
    expect(preferChanges(groupVersions(next)[0], "epic:Min")).toEqual([]);
  });
  it("propose les titres voisins, sans le jeu lui-même", () => {
    const cards = groupVersions([steam({ title: "Doom" }), epic({ title: "DOOM Eternal" }), gog({ title: "Portal" }), jeu({ id: "z", title: "Doom", separate: true })]);
    expect(linkCandidates(cards, cards[0], "").map((g) => g.title)).toEqual(["Doom", "DOOM Eternal"]);
    expect(linkCandidates(cards, cards[0], "port").map((g) => g.title)).toEqual(["Portal"]);
    expect(linkCandidates(cards, cards[0], "zzz")).toEqual([]);
    expect(hasVersion(cards[0], "steam:1")).toBe(true);
  });
});

describe("favori, statut, masqué", () => {
  it("ajoute le favori à la version montrée et le retire partout", () => {
    expect(favoriteChanges(groupVersions([steam(), epic()])[0], true)).toEqual([{ id: "steam:1", value: true, before: false }]);
    const both = favoriteChanges(groupVersions([steam({ favorite: true }), epic({ favorite: true })])[0], false);
    expect(both.map((c) => c.id)).toEqual(["steam:1", "epic:Min"]);
  });
  it("retirer un favori porté par une autre version la vise, et s'annule", () => {
    const changes = favoriteChanges(groupVersions([steam(), epic({ favorite: true })])[0], false);
    expect(changes).toEqual([{ id: "epic:Min", value: false, before: true }]);
    expect(inverse(changes)).toEqual([{ id: "epic:Min", value: true, before: false }]);
  });
  it("change le statut de la version montrée et de celles qui en ont un, chacune gardant le sien pour Annuler", () => {
    const card = groupVersions([steam({ status: "playing" }), epic({ status: "todo" }), gog()])[0];
    expect(statusChanges(card, "done")).toEqual([
      { id: "steam:1", value: "done", before: "playing" },
      { id: "epic:Min", value: "done", before: "todo" },
    ]);
    expect(statusChanges(groupVersions([steam(), epic({ status: "done" })])[0], null)).toEqual([{ id: "epic:Min", value: null, before: "done" }]);
  });
  it("enregistre l'avis sur la version affichée et sur celles qui en ont déjà un", () => {
    const avis = (overall: number) => ({ scores: {}, overall, updated: 0 });
    const [sansAvis] = groupVersions([steam(), epic()]);
    expect(reviewChanges(sansAvis, avis(80)).map((c) => c.id)).toEqual([sansAvis.id]);
    const [carte] = groupVersions([steam(), epic({ review: avis(60) })]);
    expect(carte.review).toEqual(avis(60));
    expect(ficheOf(carte).review).toEqual(avis(60));
    expect(reviewChanges(carte, null)).toEqual([{ id: "epic:Min", value: null, before: avis(60) }]);
    expect(reviewChanges(carte, avis(60)).map((c) => c.id)).toEqual(["steam:1"]);
  });
  it("masque toutes les versions de la carte", () => {
    expect(hiddenChanges(groupVersions([steam(), epic()])[0], true).map((c) => c.id)).toEqual(["steam:1", "epic:Min"]);
  });
  it("fonctionne pareil pour un jeu seul", () => {
    const seul = steam({ status: "todo" });
    expect(favoriteChanges(seul, true)).toEqual([{ id: "steam:1", value: true, before: false }]);
    expect(statusChanges(seul, "todo")).toEqual([]);
    expect(statusChanges(seul, null)).toEqual([{ id: "steam:1", value: null, before: "todo" }]);
  });
});
