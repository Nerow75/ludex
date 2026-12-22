import { describe, expect, it } from "vitest";
import type { HubPerson, HubStats } from "./api";
import { friendCodeText, groupPeople, personLine, statTiles } from "./hub";

const chiffres = (fields: Partial<HubStats> = {}): HubStats => ({ minutes: null, games: null, finished: null, perfect: null, top: [], syncedAt: null, ...fields });
const personne = (name: string, fields: Partial<HubPerson> = {}): HubPerson => ({ id: name, name, bio: null, relation: "friend", moderator: false, stats: null, ...fields });

describe("groupPeople", () => {
  it("sépare les demandes reçues, les amis et les demandes envoyées", () => {
    const g = groupPeople([personne("Zoé", { relation: "asked" }), personne("Ana", { relation: "asking" }), personne("Bob")]);
    expect([g.asking, g.friends, g.asked].map((l) => l.map((p) => p.name))).toEqual([["Ana"], ["Bob"], ["Zoé"]]);
  });
  it("met en tête l'ami qui a le plus joué, puis l'ordre des noms", () => {
    const g = groupPeople([personne("Zoé"), personne("Élie"), personne("Bob", { stats: chiffres({ minutes: 10 }) }), personne("Ana", { stats: chiffres({ minutes: 900 }) })]);
    expect(g.friends.map((p) => p.name)).toEqual(["Ana", "Bob", "Élie", "Zoé"]);
  });
});

describe("friendCodeText", () => {
  it("coupe le code en deux", () => expect(friendCodeText("ABCD2345")).toBe("ABCD-2345"));
  it("laisse un code court tel quel", () => expect(friendCodeText("ABC")).toBe("ABC"));
});

describe("personLine", () => {
  it("donne les heures puis le jeu le plus joué", () => expect(personLine(personne("Ana", { stats: chiffres({ minutes: 120, top: [{ title: "Hades", minutes: 60 }] }) }))).toBe("2 h · Hades"));
  it("garde le jeu seul quand les heures ne sont pas partagées", () => expect(personLine(personne("Ana", { stats: chiffres({ top: [{ title: "Hades", minutes: null }] }) }))).toBe("Hades"));
  it("montre la présentation à défaut de chiffres", () => expect(personLine(personne("Ana", { bio: "Bonjour" }))).toBe("Bonjour"));
  it("dit quand rien n'est partagé", () => expect(personLine(personne("Ana"))).toBe("Non partagé"));
});

describe("statTiles", () => {
  it("dit que les heures ne sont pas partagées, sans écrire zéro", () => {
    expect(statTiles(chiffres({ games: 12 })).map((s) => s.value)).toEqual(["Non partagé", "12", "0", "0"]);
  });
});
