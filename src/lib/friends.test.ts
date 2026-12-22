import { describe, expect, it } from "vitest";
import type { Friend, FriendGame } from "./api";
import { cardGameCount, commonPlatforms, compareGames, friendGameCount, longestPlay, samePlatforms, sharesPlaytime, theirDetail } from "./friends";
import { groupVersions } from "./versions";
import { jeu } from "../test/jeu";

const leur = (title: string, fields: Partial<FriendGame> = {}): FriendGame => ({
  title,
  platform: "steam",
  minutes: null,
  status: null,
  favorite: false,
  achievements: null,
  mine: [],
  ...fields,
});
const ami = (...games: FriendGame[]): Friend => ({ id: "a", name: "Sami", created: 1, games });
const options = { playtime: true, progress: true, achievements: true, unlisted: false };

describe("compareGames", () => {
  it("range chaque jeu : en commun, seulement l'ami, seulement moi", () => {
    const c = compareGames([jeu({ title: "Hades" }), jeu({ title: "Celeste" })], ami(leur("HADES™"), leur("Portal 2")));
    expect(c.common.map((s) => s.mine.title)).toEqual(["Hades"]);
    expect(c.onlyThem.map((s) => s.theirs.title)).toEqual(["Portal 2"]);
    expect(c.onlyMe.map((g) => g.title)).toEqual(["Celeste"]);
  });
  it("le même jeu Steam se retrouve même sous un autre titre", () => {
    const c = compareGames([jeu({ id: "steam:7", title: "Le Sorceleur" })], ami(leur("The Witcher", { mine: ["steam:7"] })));
    expect(c.common).toHaveLength(1);
    expect(c.onlyThem).toHaveLength(0);
  });
  it("une édition différente compte comme le même jeu", () => {
    const c = compareGames([jeu({ title: "Control Ultimate Edition" })], ami(leur("Control")));
    expect(c.common).toHaveLength(1);
  });
  it("les versions d'un même jeu ne font qu'une ligne, temps additionnés", () => {
    const cards = groupVersions([jeu({ id: "steam:1", title: "Hades" }), jeu({ id: "epic:a", platform: "epic", title: "Hades" })]);
    const c = compareGames(cards, ami(leur("Hades", { minutes: 60 }), leur("Hades", { platform: "gog", minutes: 30 })));
    expect(c.common).toHaveLength(1);
    expect(c.common[0].theirs).toMatchObject({ minutes: 90, platforms: ["steam", "gog"] });
    expect(c.onlyMe).toHaveLength(0);
  });
  it("un jeu masqué chez moi n'apparaît nulle part", () => {
    const c = compareGames([jeu({ title: "Secret", hidden: true })], ami(leur("Secret")));
    expect([c.common.length, c.onlyThem.length, c.onlyMe.length]).toEqual([0, 0, 0]);
  });
  it("les plus joués à deux d'abord, puis par titre", () => {
    const cards = [jeu({ title: "B" }), jeu({ title: "A" }), jeu({ title: "C", playtimeMinutes: 10 })];
    const c = compareGames(cards, ami(leur("A"), leur("B"), leur("C", { minutes: 5 })));
    expect(c.common.map((s) => s.mine.title)).toEqual(["C", "A", "B"]);
    expect(longestPlay(c.common)).toBe(10);
  });
  it("deux titres sans lettre latine restent deux jeux", () => {
    const c = compareGames([], ami(leur("原神"), leur("鸣潮")));
    expect(c.onlyThem).toHaveLength(2);
  });
});

describe("launchers", () => {
  it("dit si le jeu est chez le même launcher des deux côtés", () => {
    const [meme] = compareGames([jeu({ title: "Hades" })], ami(leur("Hades"))).common;
    const [autre] = compareGames([jeu({ title: "Hades" })], ami(leur("Hades", { platform: "epic" }))).common;
    expect([samePlatforms(meme), samePlatforms(autre)]).toEqual([true, false]);
    expect(commonPlatforms(meme)).toBe("Steam");
  });
  it("launcher inconnu de cette version : pas de différence signalée", () => {
    const [s] = compareGames([jeu({ title: "Hades" })], ami(leur("Hades", { platform: null }))).common;
    expect(samePlatforms(s)).toBe(true);
  });
});

describe("theirDetail", () => {
  it("statut, favori et succès partagés, rien sinon", () => {
    const [riche] = compareGames([], ami(leur("Hades", { status: "done", favorite: true, achievements: [3, 49] }))).onlyThem;
    const [nu] = compareGames([], ami(leur("Hades"))).onlyThem;
    expect(theirDetail(riche.theirs)).toBe("Terminé · Favori · Succès 3 / 49");
    expect(theirDetail(nu.theirs)).toBe("");
  });
});

describe("comptes", () => {
  it("ma carte : ni masqués, ni outils, ni jeux sans launcher sans accord", () => {
    const cards = [jeu(), jeu({ hidden: true }), jeu({ isTool: true }), jeu({ platform: "other" }), jeu({ platform: "emulation" })];
    expect(cardGameCount(cards, options)).toBe(1);
    expect(cardGameCount(cards, { ...options, unlisted: true })).toBe(3);
  });
  it("carte d'un ami : un jeu par titre, temps partagé ou non", () => {
    expect(friendGameCount(ami(leur("Hades"), leur("Hades", { platform: "epic" })))).toBe(1);
    expect(sharesPlaytime(ami(leur("Hades")))).toBe(false);
    expect(sharesPlaytime(ami(leur("Hades", { minutes: 0 })))).toBe(true);
  });
});
