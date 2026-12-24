import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { EpicLibrary, GogAccount, GogLibrary, LocalOwnedLibrary, SteamOwnedLibrary } from "./api";
import { setLang } from "./i18n";
import {
  accountNote,
  activeStore,
  elsewhereNote,
  epicAccountText,
  epicDiagState,
  epicSummary,
  filterStores,
  installChoice,
  installHint,
  installLabel,
  inStore,
  localNote,
  localSummary,
  mergeOwned,
  noLauncherText,
  oldestCheck,
  openedText,
  readStoreFilter,
  saveStoreFilter,
  ownedMatch,
  searchOwned,
  steamKeyDiagState,
  steamKeyText,
  steamNote,
  steamSummary,
  storeCounts,
  storeName,
  storeReady,
  type OwnedLibraries,
} from "./notInstalled";
import { maintenant } from "../test/jeu";

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-22T12:00:00+01:00"));
});
afterAll(() => vi.useRealTimers());
afterEach(() => {
  setLang("fr");
  vi.unstubAllGlobals();
});

const compte = (champs: Partial<GogAccount> = {}): GogAccount => ({ state: "connected", username: "JoueurEssai", loginOpen: false, error: null, ...champs });
const liste = (champs: Partial<EpicLibrary> = {}): EpicLibrary => ({
  account: compte(),
  games: [
    { id: "Sugar", title: "Rocket League", imageUrl: null },
    { id: "Fortnite", title: "Fortnite", imageUrl: null },
  ],
  owned: 40,
  checked: maintenant() - 2 * 3600,
  error: null,
  launcher: true,
  ...champs,
});

describe("filtre par boutique", () => {
  const stockage = () => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    });
    return data;
  };

  it("sans stockage (Node), toutes les boutiques", () => {
    expect(readStoreFilter()).toBe("all");
    expect(() => saveStoreFilter("epic")).not.toThrow();
  });

  it("retenu, puis effacé pour « Toutes »", () => {
    const data = stockage();
    saveStoreFilter("epic");
    expect(data.get("ludex.notInstalledStore")).toBe("epic");
    expect(readStoreFilter()).toBe("epic");
    saveStoreFilter("all");
    expect(data.has("ludex.notInstalledStore")).toBe(false);
    expect(readStoreFilter()).toBe("all");
  });

  it("valeur inconnue = toutes", () => {
    const data = stockage();
    data.set("ludex.notInstalledStore", "steam-future");
    expect(readStoreFilter()).toBe("all");
  });

  it("nom affiché", () => {
    expect(storeName("ubisoft")).toBe("Ubisoft");
    expect(storeName("epic")).toBe("Epic Games");
  });
});

describe("accountNote", () => {
  it("rien si connecté, sinon la raison", () => {
    expect(accountNote("connected", "epic")).toBeNull();
    expect(accountNote("off", "epic")).toBe("Compte Epic Games non connecté.");
    expect(accountNote("expired", "gog")).toBe("GOG a refusé la connexion enregistrée.");
    setLang("en");
    expect(accountNote("off", "gog")).toBe("GOG account not signed in.");
  });
});

describe("epicSummary", () => {
  it("jeux à installer, éléments de la bibliothèque et date", () => {
    expect(epicSummary(liste())).toBe("2 jeux à installer sur 40 éléments de ta bibliothèque Epic. Liste relue il y a 2 h.");
    expect(epicSummary(liste({ games: [], owned: 1, checked: null }))).toBe("1 élément dans ta bibliothèque Epic, rien à installer.");
    setLang("en");
    expect(epicSummary(liste({ checked: null }))).toBe("2 games to install out of 40 items in your Epic library.");
  });
});

describe("compte Epic", () => {
  it("état dans les Paramètres", () => {
    expect(epicAccountText(compte())).toBe("Connecté en tant que JoueurEssai");
    expect(epicAccountText(compte({ username: null }))).toBe("Connecté");
    expect(epicAccountText(compte({ state: "off", loginOpen: true }))).toBe("Connexion en cours dans la fenêtre d'Epic…");
    expect(epicAccountText(compte({ state: "expired" }))).toBe("À reconnecter : Epic a refusé la connexion enregistrée");
  });

  it("Diagnostic : jamais d'identifiant, seulement l'état", () => {
    expect(epicDiagState("connected")).toEqual({ text: "Connecté", tone: "ok" });
    expect(epicDiagState("off")).toEqual({ text: "Non connecté", tone: "off" });
    expect(epicDiagState("expired").tone).toBe("warn");
  });
});

const steam = (champs: Partial<SteamOwnedLibrary> = {}): SteamOwnedLibrary => ({
  key: { state: "off", error: null },
  source: "local",
  games: [
    { id: 1145360, title: "Hades", imageUrl: "https://example.test/h.jpg" },
    { id: 620, title: "Portal 2", imageUrl: "https://example.test/p.jpg" },
  ],
  owned: 30,
  checked: null,
  error: null,
  steam: true,
  ...champs,
});

describe("groupe Steam", () => {
  it("liste locale : jeux déjà lancés sur ce compte", () => {
    expect(steamSummary(steam())).toBe("2 jeux à installer sur 30 déjà lancés sur ce compte.");
    expect(steamSummary(steam({ games: [], owned: 1 }))).toBe("1 jeu déjà lancé sur ce compte, tous installés.");
    expect(steamNote(steam())).toBe("local");
    setLang("en");
    expect(steamSummary(steam())).toBe("2 games to install out of 30 already launched on this account.");
  });

  it("liste complète avec la clé : possédés et date", () => {
    const complete = steam({ source: "key", key: { state: "connected", error: null }, owned: 120, checked: maintenant() - 2 * 3600 });
    expect(steamSummary(complete)).toBe("2 jeux à installer sur 120 possédés. Liste relue il y a 2 h.");
    expect(steamSummary({ ...complete, games: [], checked: null })).toBe("120 jeux possédés, tous installés.");
    expect(steamNote(complete)).toBeNull();
  });

  it("clé refusée : liste locale et avertissement", () => {
    expect(steamNote(steam({ key: { state: "expired", error: null } }))).toBe("refused");
  });

  it("état de la clé, jamais la clé", () => {
    expect(steamKeyText("off")).toBe("Aucune clé : liste locale");
    expect(steamKeyText("connected")).toBe("Clé enregistrée : liste complète");
    expect(steamKeyText("expired")).toBe("Steam refuse la clé enregistrée");
    expect(steamKeyDiagState("connected")).toEqual({ text: "Enregistrée", tone: "ok" });
    expect(steamKeyDiagState("off")).toEqual({ text: "Absente (liste locale)", tone: "off" });
    expect(steamKeyDiagState("expired").tone).toBe("warn");
    setLang("en");
    expect(steamKeyText("off")).toBe("No key: local list");
  });
});

const locale = (champs: Partial<LocalOwnedLibrary> = {}): LocalOwnedLibrary => ({
  store: "ubisoft",
  state: "ready",
  games: [
    { id: "1843", title: "Anno 1800", imageUrl: null },
    { id: "5595", title: "Trackmania", imageUrl: null },
  ],
  owned: 9,
  elsewhere: 0,
  updated: null,
  launcher: true,
  ...champs,
});

describe("boutiques lues sur le PC", () => {
  it("résumé et date de la liste", () => {
    expect(localSummary(locale())).toBe("2 jeux à installer sur 9 possédés.");
    expect(localSummary(locale({ updated: maintenant() - 2 * 3600 }))).toBe("2 jeux à installer sur 9 possédés. Liste mise à jour par Ubisoft il y a 2 h.");
    expect(localSummary(locale({ games: [], owned: 1 }))).toBe("1 jeu possédé, rien à installer.");
    expect(localSummary(locale({ games: [], owned: 0 }))).toBe("Aucun jeu possédé dans cette liste.");
    setLang("en");
    expect(localSummary(locale({ store: "itch", updated: maintenant() - 2 * 3600 }))).toMatch(/^2 games to install out of 9 owned\. List updated by itch\.io /);
  });

  it("raison quand il n'y a pas de liste", () => {
    expect(localNote(locale())).toBeNull();
    expect(localNote(locale({ store: "amazon", state: "absent" }))).toBe("L'appli Amazon Games n'est pas sur ce PC.");
    expect(localNote(locale({ state: "empty" }))).toContain("ouvre son appli une fois");
    expect(localNote(locale({ store: "amazon", state: "unreadable" }))).toContain("Ludex ne sait pas lire la liste de l'appli Amazon Games");
  });

  it("jeux rattachés à une autre boutique", () => {
    expect(elsewhereNote(locale())).toBeNull();
    expect(elsewhereNote(locale({ elsewhere: 1 }))).toBe("1 jeu de plus vient d'une autre boutique, comme Steam, et n'est pas compté ici.");
    expect(elsewhereNote(locale({ elsewhere: 17 }))).toBe("17 jeux de plus viennent d'une autre boutique, comme Steam, et ne sont pas comptés ici.");
    expect(elsewhereNote(locale({ state: "unreadable", elsewhere: 3 }))).toBeNull();
    setLang("en");
    expect(elsewhereNote(locale({ elsewhere: 17 }))).toBe("17 more games come from another store, such as Steam, and aren't counted here.");
  });
});

const gog = (champs: Partial<GogLibrary> = {}): GogLibrary => ({
  account: compte(),
  games: [
    { id: 10, title: "Hades", imageUrl: "https://example.test/gog.jpg" },
    { id: 11, title: "The Witcher III: Wild Hunt", imageUrl: null },
  ],
  owned: 12,
  checked: maintenant() - 3600,
  error: null,
  job: null,
  ...champs,
});
const jeuxSteam = (...titres: string[]) => steam({ games: titres.map((title, i) => ({ id: i + 1, title, imageUrl: `https://example.test/${i + 1}.jpg` })) });
const resume = (libs: OwnedLibraries) => mergeOwned(libs).map((g) => `${g.title} : ${g.copies.map((c) => c.store).join(", ")}`);

describe("mergeOwned", () => {
  it("un jeu possédé dans deux boutiques n'apparaît qu'une fois, de A à Z", () => {
    expect(resume({ gog: gog(), steam: jeuxSteam("Witcher 3: Wild Hunt®", "Hades", "Écho", "Zen") })).toEqual(["Écho : steam", "Hades : steam, gog", "Witcher 3: Wild Hunt® : steam, gog", "Zen : steam"]);
  });

  it("garde l'id et l'image de chaque boutique", () => {
    const [hades] = mergeOwned({ steam: jeuxSteam("Hades"), gog: gog() });
    expect(hades.key).toBe("steam:1");
    expect(hades.copies).toEqual([
      { store: "steam", id: "1", imageUrl: "https://example.test/1.jpg", launcher: true },
      { store: "gog", id: "10", imageUrl: "https://example.test/gog.jpg", launcher: true },
    ]);
  });

  it("deux jeux du même nom dans une boutique restent séparés", () => {
    expect(resume({ steam: jeuxSteam("Prey", "Prey"), gog: gog({ games: [{ id: 5, title: "Prey", imageUrl: null }] }) })).toEqual(["Prey : steam, gog", "Prey : steam"]);
  });

  it("une édition différente reste à part", () => {
    expect(resume({ steam: jeuxSteam("Alan Wake", "Alan Wake Remastered") })).toHaveLength(2);
  });

  it("un titre sans lettre ni chiffre n'absorbe pas les autres", () => {
    expect(resume({ steam: jeuxSteam("???"), gog: gog({ games: [{ id: 5, title: "!!!", imageUrl: null }] }) })).toHaveLength(2);
  });

  it("boutique non connectée, illisible ou absente : ses jeux ne sont pas montrés", () => {
    expect(mergeOwned({})).toEqual([]);
    expect(mergeOwned({ steam: steam({ steam: false }), gog: gog({ account: compte({ state: "expired" }) }), ubisoft: locale({ state: "unreadable" }) })).toEqual([]);
    expect(storeReady({ epic: liste() }, "epic")).toBe(true);
    expect(storeReady({ ubisoft: locale({ state: "empty" }) }, "ubisoft")).toBe(false);
  });

  it("retient quand le launcher manque sur ce PC", () => {
    expect(mergeOwned({ epic: liste({ launcher: false }) }).every((g) => !g.copies[0].launcher)).toBe(true);
  });
});

describe("recherche et filtre de la grille", () => {
  const jeux = mergeOwned({ steam: jeuxSteam("Hades", "Dead Cells", "Death's Door", "Undead Horde"), gog: gog() });

  it("recherche tolérante, le meilleur résultat d'abord", () => {
    expect(searchOwned(jeux, "dea").map((g) => g.title)).toEqual(["Dead Cells", "Death's Door", "Undead Horde"]);
    expect(searchOwned(jeux, "witcher").map((g) => g.title)).toEqual(["The Witcher III: Wild Hunt"]);
    expect(searchOwned(jeux, "zzzz")).toEqual([]);
    expect(searchOwned(jeux, "  ")).toEqual(jeux);
  });
  it("retrouve un jeu possédé quand la bibliothèque ne donne rien, sans deviner sur deux lettres", () => {
    expect(ownedMatch(jeux, "witcher")?.title).toBe("The Witcher III: Wild Hunt");
    expect(ownedMatch(jeux, "wi")).toBeNull();
    expect(ownedMatch(jeux, "zzzz")).toBeNull();
  });

  it("compte par boutique : un jeu en double compte dans les deux", () => {
    const compteurs = storeCounts(jeux);
    expect(compteurs).toMatchObject({ steam: 4, gog: 2, epic: 0 });
    expect(filterStores("all", compteurs)).toEqual(["steam", "gog"]);
    expect(filterStores("epic", compteurs)).toEqual(["steam", "gog", "epic"]);
    expect(jeux.filter((g) => inStore(g, "gog"))).toHaveLength(2);
    expect(jeux.every((g) => inStore(g, "all"))).toBe(true);
  });

  it("filtre retenu : gardé pendant la lecture, abandonné si la boutique n'a rien", () => {
    expect(activeStore("gog", jeux, () => false)).toBe("gog");
    expect(activeStore("epic", jeux, () => true)).toBe("epic");
    expect(activeStore("epic", jeux, () => false)).toBe("all");
    expect(activeStore("all", [], () => false)).toBe("all");
  });

  it("date de la liste la plus ancienne, sans les listes locales", () => {
    expect(oldestCheck({ gog: gog(), epic: liste(), steam: steam() })).toBe(maintenant() - 2 * 3600);
    expect(oldestCheck({ gog: gog({ account: compte({ state: "off" }) }), ubisoft: locale({ updated: 1 }) })).toBeNull();
  });
});

describe("textes d'installation", () => {
  it("nomment le launcher qui s'ouvre", () => {
    expect(installLabel("gog", "Hades")).toBe("Installer Hades");
    expect(installLabel("steam", "Hades")).toBe("Installer Hades dans Steam");
    expect(installLabel("epic", "Hades")).toBe("Installer Hades dans le launcher Epic");
    expect(installLabel("itch", "Minit")).toBe("Installer Minit dans itch.io");
    expect(installChoice("gog")).toBe("Installer dans GOG");
    expect(openedText("steam", "Hades")).toBe("Steam ouvert pour Hades");
    expect(openedText("epic", "Hades")).toBe("Launcher Epic ouvert pour Hades");
    expect(openedText("ubisoft", "Steep")).toBe("Ubisoft ouvert pour Steep");
    expect(installHint("amazon")).toContain("depuis son appli");
    expect(installHint("gog")).toContain("installeur officiel de GOG");
    expect(noLauncherText("epic")).toContain("launcher Epic Games");
    expect(noLauncherText("ubisoft")).toContain("Ubisoft");
  });
});
