import { afterEach, describe, expect, it } from "vitest";
import { espaces, jeu } from "../test/jeu";
import type { Recap, RareUnlock, Retro, RetroMonth } from "./api";
import { setLang } from "./i18n";
import { amountText, bestMonth, coverageOf, dayLevel, gamesById, genreShares, hasRetro, mergeVersions, retroPages, retroSeason, spokenPage, yearDays, type RetroContext, type RetroSheet } from "./retro";

const H = 3600;
const instant = (m: number, d: number, h: number, min = 0) => new Date(2026, m - 1, d, h, min).getTime() / 1000;
const mois = (fields: Partial<RetroMonth> = {}): RetroMonth => ({ secs: 0, days: 0, achievements: 0, top: null, ...fields });

function retro(fields: Partial<Omit<Retro, "recap">> = {}, recap: Partial<Recap> = {}): Retro {
  return {
    countedFrom: null,
    months: Array.from({ length: 12 }, () => mois()),
    hourSecs: Array(24).fill(0),
    playedDays: 0,
    perfect: [],
    rarest: null,
    gone: [],
    leftOut: false,
    ...fields,
    recap: {
      period: "year",
      back: 0,
      start: "2026-01-01",
      end: "2026-12-31",
      elapsedDays: 357,
      totalSecs: 0,
      previousSecs: 0,
      previousToDateSecs: 0,
      sessions: 0,
      games: 0,
      top: [],
      longest: null,
      bestStreak: 0,
      currentStreak: 0,
      weekdaySecs: Array(7).fill(0),
      favoriteWeekday: null,
      momentSecs: Array(4).fill(0),
      favoriteMoment: null,
      days: Array(365).fill(0),
      newGames: [],
      achievements: 0,
      achievementGames: [],
      historySessions: 0,
      historySince: null,
      ...recap,
    },
  };
}

const titres: Record<string, string> = { a: "Hades", b: "Celeste", c: "Terraria" };
const genres: Record<string, string[]> = { a: ["Action", "RPG"], b: ["Action"], c: ["Aventure"] };
const ctx: RetroContext = { title: (id) => titres[id] ?? "Jeu retiré", known: (id) => id in titres, genres: (id) => genres[id] ?? [] };
const rare: RareUnlock = { store: "steam", gameId: "a", name: "Sans une égratignure", description: null, icon: null, percent: 1.2, unlockedAt: 0 };

const heures = Array(24).fill(0).map((_, h) => (h === 21 ? 40 * H : h === 20 ? 20 * H : 0));
const jours = Array(365).fill(0).map((_, i) => (i < 60 && i % 2 === 0 ? 2 * H : 0));
const pleine = retro(
  {
    countedFrom: "2026-01-01",
    months: Array.from({ length: 12 }, (_, i) =>
      i < 3 ? mois({ secs: (10 + i * 10) * H, days: 10, achievements: i, top: { gameId: "abc"[i], secs: 8 * H, sessions: 3 } }) : mois({ achievements: i === 5 ? 4 : 0 }),
    ),
    hourSecs: heures,
    playedDays: 30,
    perfect: [{ gameId: "b", completedAt: 1 }],
    rarest: rare,
  },
  {
    totalSecs: 60 * H,
    sessions: 20,
    games: 3,
    top: [
      { gameId: "a", secs: 30 * H, sessions: 10 },
      { gameId: "b", secs: 20 * H, sessions: 6 },
      { gameId: "c", secs: 10 * H, sessions: 4 },
    ],
    longest: { gameId: "b", start: instant(3, 1, 20, 30), secs: 5.5 * H },
    bestStreak: 6,
    favoriteWeekday: 5,
    days: jours,
    achievements: 7,
    historySince: new Date(2025, 9, 1).getTime() / 1000,
  },
);
const tardive = retro(
  { ...pleine, countedFrom: "2026-11-18", months: pleine.months.map((m, i) => (i === 11 ? mois({ secs: 60 * H, top: { gameId: "a", secs: H, sessions: 1 } }) : mois({ achievements: m.achievements }))) },
  { ...pleine.recap, newGames: Array.from({ length: 30 }, () => ({ gameId: "a", firstPlayed: 1 })), historySince: instant(11, 18, 20) },
);
const page = <K extends RetroSheet["kind"]>(pages: RetroSheet[], kind: K) => pages.find((p) => p.kind === kind) as Extract<RetroSheet, { kind: K }>;

afterEach(() => setLang("fr"));

describe("pages de la rétro", () => {
  it("rien à montrer sans temps de jeu ni succès", () => {
    expect(hasRetro(retro())).toBe(false);
    expect(retroPages(retro(), ctx)).toEqual([]);
  });

  it("une année pleine donne les dix pages dans l'ordre", () => {
    const pages = retroPages(pleine, ctx);
    expect(pages.map((p) => p.kind)).toEqual(["cover", "time", "game", "top", "months", "genres", "clock", "longest", "achievements", "summary"]);
    expect(pages[0]).toMatchObject({ title: "Rétro 2026", note: "Arrêtée au 23 décembre", covers: ["a", "b", "c"] });
    expect(page(pages, "time")).toMatchObject({ eyebrow: "Temps de jeu en 2026", detail: "30 jours joués, 3 jeux", note: null });
    expect(espaces(page(pages, "game").detail)).toBe("50 % du temps de jeu, 10 sessions");
    expect(espaces(page(pages, "months").detail!)).toBe("Mois record : mars, 30 h");
    expect(page(pages, "months").cells.map((c) => c.state)).toEqual([...Array(3).fill("counted"), ...Array(9).fill("empty")]);
    expect(page(pages, "months").cells[2]).toMatchObject({ label: "Mars", game: "Terraria", best: true });
    expect(page(pages, "genres").genres.map((g) => [g.label, g.share])).toEqual([["Action", 5 / 6], ["RPG", 0.5], ["Aventure", 1 / 6]]);
    expect(page(pages, "genres").covers).toEqual(["a", "b"]);
    expect(espaces(page(pages, "clock").value)).toBe("21 h");
    expect(page(pages, "clock").labels.map(espaces)).toEqual(["0 h", "6 h", "12 h", "18 h"]);
    expect(page(pages, "clock").facts).toEqual([{ label: "Jour préféré", value: "Samedi" }, { label: "Plus longue série", value: "6 jours" }]);
    expect(page(pages, "longest")).toMatchObject({ title: "Celeste", detail: "Dimanche 1er mars, de 20:30 à 02:00", from: 20.5, hours: 5.5 });
    expect(page(pages, "achievements")).toMatchObject({ detail: null, rarest: rare, perfect: "1 jeu terminé à 100 %", covers: ["b"] });
    expect(page(pages, "achievements").bars[5]).toBe(1);
    expect(page(pages, "summary").facts.map((f) => f.label)).toEqual(["Genre favori", "Mois record", "Plus longue session", "Succès", "Jours joués", "Plus longue série"]);
  });

  it("un historique commencé en novembre est annoncé sur chaque page de temps", () => {
    const pages = retroPages(tardive, ctx);
    expect(pages.map((p) => p.kind)).toEqual(["cover", "time", "game", "top", "genres", "clock", "longest", "achievements", "summary"]);
    expect(page(pages, "time").eyebrow).toBe("Temps de jeu depuis le 18 novembre");
    expect(page(pages, "game").eyebrow).toBe("Jeu le plus joué");
    expect(page(pages, "genres").title).toBe("Genres les plus joués");
    for (const kind of ["cover", "game", "top", "genres", "clock", "longest", "summary"] as const) {
      expect(page(pages, kind).note).toBe("Temps compté par Ludex depuis le 18 novembre");
    }
    expect(page(pages, "achievements")).toMatchObject({ detail: "Sur toute l'année, selon Steam, GOG et Epic", note: null });
    expect(page(pages, "summary").facts.map((f) => f.label)).not.toContain("Mois record");
    expect(page(pages, "summary").profile).not.toBe("L'explorateur");
  });

  it("sans partie comptée, seuls les succès sont racontés", () => {
    const pages = retroPages(retro({ months: pleine.months.map((m) => mois({ achievements: m.achievements })) }, { achievements: 7 }), ctx);
    expect(pages.map((p) => p.kind)).toEqual(["cover", "achievements"]);
    expect(pages[0].note).toBe("Temps de jeu pas encore compté par Ludex");
  });

  it("une année finie et comptée en entier n'a pas de note", () => {
    const pages = retroPages({ ...pleine, recap: { ...pleine.recap, back: 1, elapsedDays: 365 } }, ctx);
    expect(pages.every((p) => p.note === null)).toBe(true);
  });

  it("textes en anglais", () => {
    setLang("en");
    const pages = retroPages(tardive, ctx);
    expect(pages[0]).toMatchObject({ title: "2026 in review", note: "Playtime tracked by Ludex since November 18" });
    expect(espaces(page(pages, "clock").value)).toBe("9 PM");
  });

  it("texte lu à voix haute", () => {
    const pages = retroPages(pleine, ctx);
    expect(espaces(spokenPage(pages[3]))).toBe("Top 3, Hades 30 h, Celeste 20 h, Terraria 10 h");
    expect(pages.every((p) => spokenPage(p).length > 0)).toBe(true);
  });
});

describe("ce que l'historique couvre", () => {
  it("année entière si l'historique commence avant", () => {
    expect(coverageOf(pleine)).toMatchObject({ partial: false, days: 357 });
  });
  it("année partielle, même depuis le 1er janvier", () => {
    expect(coverageOf(tardive)).toMatchObject({ partial: true, days: 36 });
    expect(coverageOf({ ...pleine, recap: { ...pleine.recap, historySince: instant(1, 1, 12) } }).partial).toBe(true);
    expect(coverageOf(retro())).toEqual({ from: null, partial: true, days: 0 });
  });
  it("jours pas comptés, joués, vides et à venir", () => {
    const days = yearDays({ ...tardive, recap: { ...tardive.recap, days: tardive.recap.days.map((_, i) => (i === 322 ? 3 * H : 0)) } });
    expect(days.map((m) => m.length)).toEqual([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
    expect(days[10].slice(15, 20)).toEqual(["before", "before", 0, 3, 0]);
    expect(days[11].slice(21, 24)).toEqual([0, 0, "future"]);
  });
  it("intensité d'une journée", () => {
    expect([0, 60, H, 2 * H, 4 * H, 12 * H].map(dayLevel)).toEqual([0, 1, 2, 3, 4, 4]);
  });
  it("mois record à partir de trois mois joués", () => {
    expect(bestMonth(pleine)).toBe(2);
    expect(bestMonth(tardive)).toBeNull();
  });
});

describe("jeux et genres", () => {
  it("les versions d'un même jeu comptent ensemble", () => {
    const steam = jeu({ id: "steam:1", title: "Hades" });
    const epic = jeu({ id: "epic:h", title: "Hades" });
    const byId = gamesById([{ ...steam, versions: [steam, epic] }]);
    const merged = mergeVersions([{ gameId: "x", secs: 50, sessions: 1 }, { gameId: "steam:1", secs: 40, sessions: 2 }, { gameId: "epic:h", secs: 30, sessions: 1 }], byId);
    expect(merged).toEqual([{ gameId: "steam:1", secs: 70, sessions: 3 }, { gameId: "x", secs: 50, sessions: 1 }]);
  });
  it("pas de genres si moins de la moitié du temps en a un", () => {
    const list = [{ gameId: "a", secs: 40, sessions: 1 }, { gameId: "z", secs: 60, sessions: 1 }];
    expect(genreShares(list, ctx.genres)).toEqual([]);
    expect(genreShares([{ ...list[0], secs: 60 }, list[1]], ctx.genres).map((g) => g.share)).toEqual([1, 1]);
  });
});

describe("chiffres et saison", () => {
  it("compteur qui monte jusqu'au vrai chiffre", () => {
    expect(espaces(amountText({ unit: "time", n: 427 * H }))).toBe("427 h");
    expect(espaces(amountText({ unit: "time", n: 427 * H }, 0.5))).toBe("214 h");
    expect(espaces(amountText({ unit: "time", n: 4.5 * H }))).toBe("4,5 h");
    expect(espaces(amountText({ unit: "count", n: 1200 }, 0))).toBe("0");
    expect(espaces(amountText({ unit: "duration", n: 5.7 * H }))).toBe("5 h 42");
  });
  it("proposée sur l'accueil en décembre et en janvier", () => {
    expect(retroSeason(new Date(2026, 11, 1))).toEqual({ back: 0, year: "2026" });
    expect(retroSeason(new Date(2027, 0, 31))).toEqual({ back: 1, year: "2026" });
    expect(retroSeason(new Date(2027, 1, 1))).toBeNull();
  });
});
