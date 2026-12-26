import { afterEach, describe, expect, it, vi } from "vitest";
import { setLang } from "./i18n";
import {
  countFilters,
  countGames,
  achievementPercent,
  filterCount,
  hasFacets,
  libraryGenres,
  libraryMoods,
  libraryTags,
  tagsBesidesGenres,
  matchesFacets,
  matchesFilter,
  matchesStatus,
  NO_FACETS,
  recentGames,
  remember,
  remembered,
  rememberedFacets,
  rememberFacets,
  rememberedStatuses,
  rememberNotStatuses,
  rememberStatuses,
  rememberedNotStatuses,
  matchesStatuses,
  isAscending,
  sortLabel,
  sortWay,
  rememberedText,
  selectGames,
  sortMeta,
  SORTS,
  SORT_LABEL,
  STATUS_FILTER_LABEL,
  type Facets,
  type Sort,
} from "./library";
import { fiche, jeu, jeuAmbiance } from "../test/jeu";

const titres = (games: { title: string }[]) => games.map((g) => g.title);

describe("filterCount", () => {
  it("compte chaque filtre actif, statut compris", () => {
    expect(filterCount([], NO_FACETS)).toBe(0);
    expect(filterCount(["none"], NO_FACETS)).toBe(1);
    expect(filterCount(["done"], { ...NO_FACETS, tags: ["Solo"], genres: ["RPG"] })).toBe(3);
  });
});

describe("matchesFilter", () => {
  const steam = jeu({ platform: "steam" });
  const epic = jeu({ platform: "epic", favorite: true });
  const masque = jeu({ platform: "steam", hidden: true, favorite: true });

  it("tous : jeux non masqués", () => {
    expect([steam, epic, masque].filter((g) => matchesFilter(g, "all"))).toEqual([steam, epic]);
  });
  it("masqués : seulement eux", () => {
    expect([steam, epic, masque].filter((g) => matchesFilter(g, "hidden"))).toEqual([masque]);
  });
  it("favoris : un favori masqué reste caché", () => {
    expect([steam, epic, masque].filter((g) => matchesFilter(g, "favorites"))).toEqual([epic]);
  });
  it("par launcher", () => {
    expect([steam, epic, masque].filter((g) => matchesFilter(g, "steam"))).toEqual([steam]);
    expect([steam, epic, masque].filter((g) => matchesFilter(g, "gog"))).toEqual([]);
  });
});

describe("matchesStatus", () => {
  const afaire = jeu({ status: "todo" });
  const aucun = jeu();
  it("tous, sans statut, un statut précis", () => {
    expect(matchesStatus(afaire, "any")).toBe(true);
    expect(matchesStatus(aucun, "any")).toBe(true);
    expect(matchesStatus(aucun, "none")).toBe(true);
    expect(matchesStatus(afaire, "none")).toBe(false);
    expect(matchesStatus(afaire, "todo")).toBe(true);
    expect(matchesStatus(afaire, "done")).toBe(false);
  });
  it("plusieurs statuts : un seul suffit, aucun choisi laisse tout passer", () => {
    expect([afaire, aucun].filter((g) => matchesStatuses(g, ["none", "done"]))).toEqual([aucun]);
    expect([afaire, aucun].filter((g) => matchesStatuses(g, ["none", "todo"]))).toEqual([afaire, aucun]);
    expect([afaire, aucun].filter((g) => matchesStatuses(g, []))).toEqual([afaire, aucun]);
  });
  it("statut exclu : tout sauf lui, jeux sans statut compris", () => {
    expect([afaire, aucun].filter((g) => matchesStatuses(g, [], ["done"]))).toEqual([afaire, aucun]);
    expect([afaire, aucun].filter((g) => matchesStatuses(g, [], ["todo"]))).toEqual([aucun]);
    expect([afaire, aucun].filter((g) => matchesStatuses(g, [], ["none"]))).toEqual([afaire]);
    expect([afaire, aucun].filter((g) => matchesStatuses(g, ["todo", "none"], ["todo"]))).toEqual([aucun]);
  });
});

describe("facettes tag et ambiance", () => {
  const coop = jeuAmbiance(["friends"], {}, ["Coop", "Survie"]);
  const calme = jeuAmbiance(["chill"], {}, ["Gestion"]);
  const sansFiche = jeu();

  it("sans facette, tout passe", () => {
    expect(hasFacets(NO_FACETS)).toBe(false);
    expect([coop, calme, sansFiche].filter((g) => matchesFacets(g, { ...NO_FACETS, tags: ["Coop", "Inconnu"] }))).toEqual([coop]);
    expect([coop, calme, sansFiche].filter((g) => matchesFacets(g, { ...NO_FACETS, tags: ["Coop"], moods: ["chill"] }))).toEqual([]);
    expect([coop, calme, sansFiche].every((g) => matchesFacets(g, NO_FACETS))).toBe(true);
  });
  it("tag et ambiance se cumulent ; un jeu sans fiche ne passe pas", () => {
    expect(matchesFacets(coop, { ...NO_FACETS, tags: ["Coop"] })).toBe(true);
    expect(matchesFacets(coop, { ...NO_FACETS, tags: ["Coop"], moods: ["chill"] })).toBe(false);
    expect(matchesFacets(calme, { ...NO_FACETS, moods: ["chill"] })).toBe(true);
    expect(matchesFacets(sansFiche, { ...NO_FACETS, tags: ["Coop"] })).toBe(false);
    expect(hasFacets({ ...NO_FACETS, moods: ["story"] })).toBe(true);
  });
  it("genre : seulement les genres de la fiche, pas les tags", () => {
    const rpg = jeu({ details: fiche({ genres: ["RPG", "Action"], tags: ["Monde ouvert"] }) });
    const tagRpg = jeu({ details: fiche({ genres: ["Action"], tags: ["RPG"] }) });
    const genre = { ...NO_FACETS, genres: ["RPG"] };
    expect(hasFacets(genre)).toBe(true);
    expect([rpg, tagRpg, sansFiche].filter((g) => matchesFacets(g, genre))).toEqual([rpg]);
    expect(matchesFacets(rpg, { ...NO_FACETS, tags: ["Monde ouvert"], genres: ["Action"] })).toBe(true);
    expect(matchesFacets(rpg, { ...NO_FACETS, tags: ["Coop"], genres: ["RPG"] })).toBe(false);
  });
});

describe("facettes exclues", () => {
  const rpg = jeu({ details: fiche({ genres: ["RPG", "Action"], tags: ["Horreur"], moods: ["story"] }) });
  const course = jeu({ details: fiche({ genres: ["Course"], tags: ["Coop"], moods: ["friends"] }) });
  const sansFiche = jeu();
  const restent = (f: Partial<Facets>) => [rpg, course, sansFiche].filter((g) => matchesFacets(g, { ...NO_FACETS, ...f }));

  it("une seule valeur exclue suffit à écarter le jeu, un jeu sans fiche reste", () => {
    expect(restent({ notGenres: ["RPG"] })).toEqual([course, sansFiche]);
    expect(restent({ notTags: ["Horreur", "Coop"] })).toEqual([sansFiche]);
    expect(restent({ notMoods: ["friends"] })).toEqual([rpg, sansFiche]);
  });
  it("se combine avec les choix voulus : l'exclusion gagne", () => {
    expect(restent({ genres: ["Action", "Course"], notTags: ["Horreur"] })).toEqual([course]);
    expect(restent({ genres: ["RPG"], notGenres: ["Action"] })).toEqual([]);
  });
  it("compte comme un filtre actif et change les nombres de la barre", () => {
    expect(filterCount(["done"], { ...NO_FACETS, notGenres: ["RPG"], notTags: ["Coop"] })).toBe(3);
    expect(hasFacets({ ...NO_FACETS, notMoods: ["chill"] })).toBe(true);
    expect(countGames([rpg, course, sansFiche], "all", { ...NO_FACETS, notGenres: ["RPG"] })).toBe(2);
  });
});

describe("selectGames : tri", () => {
  const a = jeu({ title: "Alan Wake", lastPlayed: 100, playtimeMinutes: 0, sizeOnDisk: 50 });
  const b = jeu({ title: "Baldur's Gate 3", lastPlayed: 300, playtimeMinutes: 6000, sizeOnDisk: 150e9 });
  const c = jeu({ title: "Celeste", lastPlayed: null, playtimeMinutes: null, sizeOnDisk: null });
  const d = jeu({ title: "Ćamelot", lastPlayed: 300, playtimeMinutes: 30, sizeOnDisk: 2e9 });
  const tous = [c, a, d, b];

  it("Récents : le plus récent d'abord, titre à égalité, jamais joué en dernier", () => {
    expect(titres(selectGames(tous, "all", "recent", ""))).toEqual(["Baldur's Gate 3", "Ćamelot", "Alan Wake", "Celeste"]);
  });
  it("Plus joués : jamais joué (0) avant inconnu (null)", () => {
    expect(titres(selectGames(tous, "all", "playtime", ""))).toEqual(["Baldur's Gate 3", "Ćamelot", "Alan Wake", "Celeste"]);
  });
  it("A → Z : accents ignorés", () => {
    expect(titres(selectGames(tous, "all", "title", ""))).toEqual(["Alan Wake", "Baldur's Gate 3", "Ćamelot", "Celeste"]);
  });
  it("A → Z : ® et ™ ignorés", () => {
    const x = jeu({ title: "®Zed" });
    const y = jeu({ title: "Ymir" });
    expect(titres(selectGames([x, y], "all", "title", ""))).toEqual(["Ymir", "®Zed"]);
  });
  it("Taille : le plus gros d'abord, inconnue en dernier", () => {
    expect(titres(selectGames(tous, "all", "size", ""))).toEqual(["Baldur's Gate 3", "Ćamelot", "Alan Wake", "Celeste"]);
  });
  it("Année de sortie : la plus récente d'abord, inconnue en dernier", () => {
    const ancien = jeu({ title: "Ancien", details: fiche({ releaseDate: 1e9 }) });
    const recent = jeu({ title: "Récent", details: fiche({ releaseDate: 1.7e9 }) });
    const sansDate = jeu({ title: "A sans date", details: fiche() });
    const sansFiche = jeu({ title: "B sans fiche" });
    expect(titres(selectGames([sansFiche, ancien, sansDate, recent], "all", "year", ""))).toEqual(["Récent", "Ancien", "A sans date", "B sans fiche"]);
  });
  it("Avancement des succès : le plus avancé d'abord, plus de succès à égalité, sans succès en dernier", () => {
    const moitie = jeu({ title: "Moitié", achievements: { store: "steam", unlocked: 5, total: 10, lastUnlocked: null } });
    const moitieGrand = jeu({ title: "Moitié grand", achievements: { store: "steam", unlocked: 50, total: 100, lastUnlocked: null } });
    const fini = jeu({ title: "Fini", achievements: { store: "steam", unlocked: 12, total: 12, lastUnlocked: null } });
    const zero = jeu({ title: "Zéro", achievements: { store: "steam", unlocked: 0, total: 30, lastUnlocked: null } });
    const vide = jeu({ title: "A total nul", achievements: { store: "steam", unlocked: 0, total: 0, lastUnlocked: null } });
    const aucun = jeu({ title: "B aucun" });
    expect(titres(selectGames([aucun, zero, moitie, vide, fini, moitieGrand], "all", "achievements", ""))).toEqual([
      "Fini",
      "Moitié grand",
      "Moitié",
      "Zéro",
      "A total nul",
      "B aucun",
    ]);
  });
  it("Durée de vie : l'histoire la plus courte d'abord, inconnue en dernier", () => {
    const hltb = (main: number | null) => ({ name: "x", main, plus: null, full: 900 });
    const court = jeu({ title: "Court", hltb: hltb(120) });
    const long = jeu({ title: "Long", hltb: hltb(3000) });
    const sansHistoire = jeu({ title: "A sans histoire", hltb: hltb(null) });
    const inconnu = jeu({ title: "B inconnu" });
    expect(titres(selectGames([inconnu, long, sansHistoire, court], "all", "lifespan", ""))).toEqual(["Court", "Long", "A sans histoire", "B inconnu"]);
  });
  it("sens inversé : le contraire, mais une donnée inconnue reste en dernier", () => {
    const inverse = (sort: Sort) => titres(selectGames(tous, "all", sort, "", NO_FACETS, true));
    expect(inverse("recent")).toEqual(["Alan Wake", "Baldur's Gate 3", "Ćamelot", "Celeste"]);
    expect(inverse("playtime")).toEqual(["Alan Wake", "Ćamelot", "Baldur's Gate 3", "Celeste"]);
    expect(inverse("size")).toEqual(["Alan Wake", "Ćamelot", "Baldur's Gate 3", "Celeste"]);
    expect(inverse("title")).toEqual(["Celeste", "Ćamelot", "Baldur's Gate 3", "Alan Wake"]);
  });
  it("sens d'un tri : flèche et texte suivent l'inversion", () => {
    expect([isAscending("title", false), isAscending("title", true), isAscending("size", false), isAscending("size", true)]).toEqual([true, false, false, true]);
    expect(sortLabel("title", true)).toBe("Z → A");
    expect(sortLabel("size", true)).toBe(SORT_LABEL.size);
    for (const sort of SORTS) expect(sortWay(sort, true)).not.toBe(sortWay(sort, false));
  });
  it("chaque tri a son libellé et finit par le titre à égalité", () => {
    const x = jeu({ title: "Xénon" });
    const y = jeu({ title: "Alpha" });
    for (const sort of SORTS) expect(titres(selectGames([x, y], "all", sort, ""))).toEqual(["Alpha", "Xénon"]);
  });
  it("ne modifie pas la liste reçue", () => {
    const copie = [...tous];
    selectGames(tous, "all", "title", "");
    expect(tous).toEqual(copie);
  });
});

describe("selectGames : filtre, facettes et recherche", () => {
  const rocket = jeu({ title: "Rocket League", platform: "epic", lastPlayed: 10, details: fiche({ tags: ["Sport"] }) });
  const rocketMasque = jeu({ title: "Rocket Racing", hidden: true });
  const league = jeu({ title: "League of Legends", platform: "riot", lastPlayed: 500 });
  const fifa = jeu({ title: "EA SPORTS FC 24", platform: "ea", details: fiche({ tags: ["Sport", "Football"] }) });
  const tous = [fifa, league, rocketMasque, rocket];

  it("classe par rang de recherche avant le tri", () => {
    // « league » : début de mot pour Rocket League (2), préfixe pour League of Legends (0).
    expect(titres(selectGames(tous, "all", "title", "league"))).toEqual(["League of Legends", "Rocket League"]);
  });
  it("à rang égal, le plus récemment joué d'abord", () => {
    const vieux = jeu({ title: "Rocket Arena", lastPlayed: 1 });
    expect(titres(selectGames([vieux, rocket], "all", "title", "rocket"))).toEqual(["Rocket League", "Rocket Arena"]);
  });
  it("le titre passe avant le tag", () => {
    const sportTitre = jeu({ title: "Sports Story", lastPlayed: null });
    expect(titres(selectGames([fifa, sportTitre, rocket], "all", "title", "sport"))).toEqual(["Sports Story", "EA SPORTS FC 24", "Rocket League"]);
  });
  it("respecte le filtre : jeux masqués exclus, launcher choisi", () => {
    expect(titres(selectGames(tous, "all", "title", "rocket"))).toEqual(["Rocket League"]);
    expect(titres(selectGames(tous, "hidden", "title", "rocket"))).toEqual(["Rocket Racing"]);
    expect(titres(selectGames(tous, "riot", "title", ""))).toEqual(["League of Legends"]);
  });
  it("recherche et facettes se cumulent", () => {
    expect(titres(selectGames(tous, "all", "title", "", { ...NO_FACETS, tags: ["Sport"] }))).toEqual(["EA SPORTS FC 24", "Rocket League"]);
    expect(titres(selectGames(tous, "all", "title", "rocket", { ...NO_FACETS, tags: ["Football"] }))).toEqual([]);
  });
  it("recherche faite d'espaces : pas de recherche", () => {
    expect(selectGames(tous, "all", "title", "   ")).toHaveLength(3);
  });
  it("countFilters donne en une fois les mêmes comptes que countGames", () => {
    const tous = [
      jeu({ id: "1", platform: "steam", favorite: true }),
      jeu({ id: "2", platform: "gog", hidden: true, favorite: true }),
      jeu({ id: "3", platform: "epic", versions: [jeu({ id: "3", platform: "epic" }), jeu({ id: "4", platform: "steam" }), jeu({ id: "5", platform: "steam" })] }),
    ];
    const comptes = countFilters(tous);
    for (const f of ["all", "favorites", "hidden", "steam", "epic", "gog", "ubisoft"] as const) expect(comptes.get(f) ?? 0).toBe(countGames(tous, f));
  });
  it("countGames compte les mêmes jeux que selectGames sans recherche", () => {
    const facettes = [NO_FACETS, { ...NO_FACETS, tags: ["Sport"] }, { ...NO_FACETS, tags: ["Football"] }];
    for (const f of ["all", "favorites", "hidden", "riot", "ea", "steam"] as const)
      for (const fa of facettes) expect(countGames(tous, f, fa)).toBe(selectGames(tous, f, "recent", "", fa).length);
  });
});

describe("achievementPercent et sortMeta", () => {
  const succes = (unlocked: number, total: number) => ({ store: "steam" as const, unlocked, total, lastUnlocked: null });

  it("pourcentage entier arrondi vers le bas, 100 seulement si tout est débloqué", () => {
    expect(achievementPercent(jeu({ achievements: succes(1, 3) }))).toBe(33);
    expect(achievementPercent(jeu({ achievements: succes(999, 1000) }))).toBe(99);
    expect(achievementPercent(jeu({ achievements: succes(12, 12) }))).toBe(100);
    expect(achievementPercent(jeu({ achievements: succes(0, 40) }))).toBe(0);
  });
  it("sans succès connus : null", () => {
    expect(achievementPercent(jeu())).toBeNull();
    expect(achievementPercent(jeu({ achievements: succes(0, 0) }))).toBeNull();
  });
  it("information sous la jaquette selon le tri", () => {
    const g = jeu({
      sizeOnDisk: 2.5e9,
      playtimeMinutes: 90,
      achievements: succes(3, 10),
      hltb: { name: "x", main: 600, plus: null, full: null },
      details: fiche({ releaseDate: Date.UTC(2020, 5, 1) / 1000 }),
    });
    expect(sortMeta(g, "size")).toBe("2,5 Go");
    expect(sortMeta(g, "playtime")).toBe("1,5 h");
    expect(sortMeta(g, "year")).toBe("2020");
    expect(sortMeta(g, "achievements")).toBe("3 / 10 succès");
    expect(sortMeta(g, "lifespan")).toBe("Histoire : 10 h");
    expect(sortMeta(g, "recent")).toBe("Jamais lancé");
    const vide = jeu();
    expect(sortMeta(vide, "year")).toBe("Année inconnue");
    expect(sortMeta(vide, "achievements")).toBe("Sans succès");
    expect(sortMeta(vide, "lifespan")).toBe("Durée inconnue");
  });
});

describe("recentGames", () => {
  it("jeux joués non masqués, du plus récent au plus ancien, n au plus", () => {
    const a = jeu({ title: "A", lastPlayed: 10 });
    const b = jeu({ title: "B", lastPlayed: 30 });
    const c = jeu({ title: "C", lastPlayed: 20 });
    const masque = jeu({ title: "M", lastPlayed: 99, hidden: true });
    const jamais = jeu({ title: "J" });
    expect(titres(recentGames([a, b, c, masque, jamais], 2))).toEqual(["B", "C"]);
    expect(titres(recentGames([a, b, c, masque, jamais], 10))).toEqual(["B", "C", "A"]);
  });
});

describe("tagsBesidesGenres", () => {
  it("retire les tags déjà proposés comme genres, dans les deux langues", () => {
    const tags = ["Action", "Racing", "Coop"].map((name) => ({ name, count: 2 }));
    const genres = ["Action", "Course automobile"].map((name) => ({ name, count: 1 }));
    expect(tagsBesidesGenres(tags, genres, (g) => (g === "Course automobile" ? "Racing" : g)).map((x) => x.name)).toEqual(["Coop"]);
  });
});

describe("libraryTags et libraryMoods", () => {
  const jeux = [
    jeuAmbiance(["friends", "intense"], {}, ["Coop", "Action"]),
    jeuAmbiance(["friends"], {}, ["Coop", "Coop"]),
    jeuAmbiance(["chill"], {}, ["Action", "Gestion"]),
    jeuAmbiance(["chill"], { hidden: true }, ["Gestion", "Zen"]),
    jeu(),
  ];

  it("tags comptés une fois par jeu, masqués exclus, du plus fréquent au moins fréquent puis par nom", () => {
    expect(libraryTags(jeux)).toEqual([
      { name: "Action", count: 2 },
      { name: "Coop", count: 2 },
      { name: "Gestion", count: 1 },
    ]);
  });
  it("genres comptés une fois par jeu, masqués exclus", () => {
    const g = (genres: string[], hidden = false) => jeu({ hidden, details: fiche({ genres }) });
    expect(libraryGenres([g(["RPG", "Action"]), g(["Action"]), g(["Course"], true), jeu()])).toEqual([
      { name: "Action", count: 2 },
      { name: "RPG", count: 1 },
    ]);
  });
  it("ambiances dans l'ordre fixe, zéro compris", () => {
    expect(libraryMoods(jeux)).toEqual([
      { mood: "chill", count: 1 },
      { mood: "intense", count: 1 },
      { mood: "story", count: 0 },
      { mood: "friends", count: 2 },
    ]);
  });
});

describe("préférences retenues", () => {
  afterEach(() => vi.unstubAllGlobals());

  const stockage = () => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    });
    return data;
  };

  it("sans stockage (Node), la valeur par défaut", () => {
    expect(remembered("sort", ["recent", "title"], "recent")).toBe("recent");
    expect(rememberedText("section")).toBeNull();
    expect(rememberedFacets()).toEqual(NO_FACETS);
    expect(() => remember("sort", "title")).not.toThrow();
  });
  it("valeur gardée avec le préfixe ludex., valeur inconnue ignorée", () => {
    const data = stockage();
    remember("sort", "title");
    expect(data.get("ludex.sort")).toBe("title");
    expect(remembered("sort", ["recent", "title"], "recent")).toBe("title");
    data.set("ludex.sort", "inconnu");
    expect(remembered("sort", ["recent", "title"], "recent")).toBe("recent");
  });
  it("facettes : aller-retour, ambiance inconnue écartée, tag gardé tel quel", () => {
    const data = stockage();
    rememberFacets({ ...NO_FACETS, tags: ["Coop"], moods: ["chill"] });
    expect(rememberedFacets()).toEqual({ ...NO_FACETS, tags: ["Coop"], moods: ["chill"] });
    rememberFacets(NO_FACETS);
    expect(rememberedFacets()).toEqual(NO_FACETS);
    data.set("ludex.moods", '["joyeux","chill","chill"]');
    data.set("ludex.tags", '["Tag disparu"]');
    expect(rememberedFacets()).toEqual({ ...NO_FACETS, tags: ["Tag disparu"], moods: ["chill"] });
  });
  it("facettes : plusieurs choix par critère gardés dans l'ordre", () => {
    stockage();
    const choix = { ...NO_FACETS, tags: ["Coop", "Solo"], moods: ["chill" as const, "story" as const], genres: ["RPG", "Course"] };
    rememberFacets(choix);
    expect(rememberedFacets()).toEqual(choix);
  });
  it("valeurs exclues : gardées à part, valeur inconnue écartée", () => {
    const data = stockage();
    const choix = { ...NO_FACETS, notTags: ["Horreur"], notMoods: ["chill" as const], notGenres: ["RPG"] };
    rememberFacets(choix);
    rememberNotStatuses(["done"]);
    expect(rememberedFacets()).toEqual(choix);
    expect([rememberedStatuses(), rememberedNotStatuses()]).toEqual([[], ["done"]]);
    data.set("ludex.notStatuses", '["inconnu","dropped"]');
    data.set("ludex.notMoods", '["joyeux"]');
    expect(rememberedNotStatuses()).toEqual(["dropped"]);
    expect(rememberedFacets().notMoods).toEqual([]);
  });
  it("facettes et statut d'avant (un seul choix) : repris, puis oubliés au premier changement", () => {
    const data = stockage();
    data.set("ludex.genre", "RPG");
    data.set("ludex.mood", "joyeux");
    data.set("ludex.tag", "");
    data.set("ludex.status", "todo");
    expect(rememberedFacets()).toEqual({ ...NO_FACETS, genres: ["RPG"] });
    expect(rememberedStatuses()).toEqual(["todo"]);
    rememberFacets(NO_FACETS);
    rememberStatuses([]);
    expect(rememberedFacets()).toEqual(NO_FACETS);
    expect(rememberedStatuses()).toEqual([]);
    data.set("ludex.status", "any");
    data.delete("ludex.statuses");
    expect(rememberedStatuses()).toEqual([]);
  });
  it("facettes illisibles : aucun filtre", () => {
    const data = stockage();
    data.set("ludex.tags", "[cassé");
    data.set("ludex.genres", '{"a":1}');
    data.set("ludex.statuses", '["done",3,null,"inconnu"]');
    expect(rememberedFacets()).toEqual(NO_FACETS);
    expect(rememberedStatuses()).toEqual(["done"]);
  });
});

describe("en anglais", () => {
  afterEach(() => setLang("fr"));

  it("texte sous la jaquette selon le tri", () => {
    setLang("en");
    const g = jeu({
      sizeOnDisk: 2.5e9,
      playtimeMinutes: 90,
      achievements: { store: "steam", unlocked: 3, total: 10, lastUnlocked: null },
      hltb: { name: "x", main: 600, plus: null, full: null },
      details: fiche({ releaseDate: Date.UTC(2020, 5, 1) / 1000 }),
    });
    expect(sortMeta(g, "size")).toBe("2.5 GB");
    expect(sortMeta(g, "playtime")).toBe("1.5h");
    expect(sortMeta(g, "year")).toBe("2020");
    expect(sortMeta(g, "achievements")).toBe("3 / 10 achievements");
    expect(sortMeta(g, "lifespan")).toBe("Main story: 10h");
    expect(sortMeta(g, "recent")).toBe("Never launched");
    const vide = jeu();
    expect(sortMeta(vide, "year")).toBe("Unknown year");
    expect(sortMeta(vide, "achievements")).toBe("No achievements");
    expect(sortMeta(vide, "lifespan")).toBe("Unknown length");
  });
  it("libellés des tris et des statuts relus dans la langue actuelle", () => {
    expect(SORT_LABEL.recent).toBe("Récents");
    expect(STATUS_FILTER_LABEL.any).toBe("Tous les statuts");
    setLang("en");
    expect(SORTS.map((s) => SORT_LABEL[s])).toEqual(["Recent", "Most played", "A → Z", "Size", "Release year", "Achievement progress", "Time to beat", "Top rated"]);
    expect(STATUS_FILTER_LABEL.any).toBe("All statuses");
    expect(STATUS_FILTER_LABEL.none).toBe("No status");
    expect(STATUS_FILTER_LABEL.todo).toBe("Backlog");
  });
});
