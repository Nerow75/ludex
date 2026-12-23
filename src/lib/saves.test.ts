import { afterEach, describe, expect, it, vi } from "vitest";
import type { SavesSummary } from "./api";
import { knownSavesSort, rememberSavesSort, sortSaves } from "./saves";

const ligne = (title: string, champs: Partial<SavesSummary> = {}): SavesSummary => ({
  id: title,
  title,
  locations: 1,
  size: 0,
  copies: 0,
  lastCopy: null,
  registry: false,
  ...champs,
});
const titres = (list: SavesSummary[]) => list.map((g) => g.title);

const jeux = [
  ligne("Portal 2", { size: 30, copies: 2, lastCopy: 200 }),
  ligne("Celeste", { size: 10 }),
  ligne("Hades", { size: 50, copies: 1, lastCopy: 900 }),
  ligne("élan", { size: 10 }),
];

describe("sortSaves", () => {
  it("par titre, sans tenir compte des accents ni de la casse, sans toucher à la liste reçue", () => {
    expect(titres(sortSaves(jeux, "title"))).toEqual(["Celeste", "élan", "Hades", "Portal 2"]);
    expect(jeux[0].title).toBe("Portal 2");
  });
  it("dernière copie d'abord, les jeux jamais copiés à la fin par titre", () => {
    expect(titres(sortSaves(jeux, "copied"))).toEqual(["Hades", "Portal 2", "Celeste", "élan"]);
  });
  it("sans copie d'abord, puis la copie la plus ancienne", () => {
    expect(titres(sortSaves(jeux, "uncopied"))).toEqual(["Celeste", "élan", "Portal 2", "Hades"]);
  });
  it("les plus lourdes d'abord, à taille égale par titre", () => {
    expect(titres(sortSaves(jeux, "size"))).toEqual(["Hades", "Portal 2", "Celeste", "élan"]);
  });
});

describe("tri retenu", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("par titre au départ, puis le dernier choisi, une valeur inconnue est ignorée", () => {
    const garde = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => garde.get(k) ?? null,
      setItem: (k: string, v: string) => void garde.set(k, v),
    });
    expect(knownSavesSort()).toBe("title");
    rememberSavesSort("size");
    expect(knownSavesSort()).toBe("size");
    garde.set("ludex.savesSort", "couleur");
    expect(knownSavesSort()).toBe("title");
  });
});
