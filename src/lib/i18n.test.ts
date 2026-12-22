import { afterEach, describe, expect, it } from "vitest";
import { en } from "../locales/en";
import { fr } from "../locales/fr";
import { speak } from "../locales/fmt";
import { LANGUAGES } from "../locales/languages";
import { overlay } from "../locales/pack";
import { formatNumber, knownLang, knownLanguageSetting, lang, langOf, LANGS, live, loadLang, locale, plural, setLang, t } from "./i18n";

/** Chemins de toutes les clés d'un dictionnaire, avec le type de chaque valeur (et l'arité des fonctions). */
function shape(value: unknown, path = ""): string[] {
  if (typeof value === "function") return [`${path}()${value.length}`];
  if (typeof value === "string") return [path];
  if (Array.isArray(value)) return [`${path}[${value.length}]`, ...value.flatMap((v, i) => shape(v, `${path}[${i}]`))];
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .flatMap((k) => shape((value as Record<string, unknown>)[k], `${path}.${k}`));
  }
  return [`${path}:${typeof value}`];
}

/** Toutes les chaînes et le source de toutes les fonctions d'un dictionnaire. */
function texts(value: unknown): string[] {
  if (typeof value === "function") return [value.toString()];
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(texts);
  return [];
}

afterEach(() => setLang("fr"));

describe("dictionnaires", () => {
  it("le français et l'anglais ont les mêmes clés, les mêmes types et les mêmes signatures", () => {
    expect(shape(en)).toEqual(shape(fr));
  });

  it("aucun tiret cadratin, ni en français ni en anglais", () => {
    for (const dict of [fr, en]) {
      expect(texts(dict).filter((s) => s.includes("—"))).toEqual([]);
    }
  });

  it("les langues traduites : ni tiret cadratin, ni texte vide, chacune chargeable", async () => {
    for (const code of LANGS) {
      await loadLang(code);
      setLang(code);
      expect(lang()).toBe(code);
      expect(shape(t), code).toEqual(shape(en));
      expect(texts(t).filter((s) => s.includes("—") || s.trim() === ""), code).toEqual([]);
    }
  }, 30_000);

  it("un texte absent, vide ou de signature différente garde l'anglais", () => {
    const base = { a: "Play", b: { c: (n: number) => `${n} games`, d: (x: string) => x }, list: ["one", "two"], e: "Stop" };
    const mixed = overlay(base, { a: "Spielen", b: { c: (n: number, m: number) => `${n} ${m}`, d: (x: string) => `(${x})` }, list: ["eins"], e: " ", z: "?" });
    expect(mixed.a).toBe("Spielen");
    expect(mixed.b.c(3)).toBe("3 games");
    expect(mixed.b.d("x")).toBe("(x)");
    expect(mixed.list).toEqual(["one", "two"]);
    expect(mixed.e).toBe("Stop");
    expect(Object.keys(mixed)).toEqual(["a", "b", "list", "e"]);
    expect(overlay(base, undefined)).toEqual(base);
  });

  it("les accords suivent les règles de chaque langue", () => {
    const ru = speak("ru");
    const games = (n: number) => `${ru.num(n)} ${ru.pl(n, { one: "игра", few: "игры", many: "игр" })}`;
    expect([1, 3, 5, 11, 21, 104].map(games)).toEqual(["1 игра", "3 игры", "5 игр", "11 игр", "21 игра", "104 игры"]);
    expect(speak("ja").pl(1, { other: "本" })).toBe("本");
    expect(speak("de").num(1240.5)).toBe("1.240,5");
  });

  it("chaque langue a une locale connue d'Intl", () => {
    for (const { locale: code } of Object.values(LANGUAGES)) expect(Intl.DateTimeFormat.supportedLocalesOf(code), code).toHaveLength(1);
  });

  it("aucune chaîne anglaise vide", () => {
    expect(texts(en).filter((s) => s.trim() === "")).toEqual([]);
  });
});

describe("langue", () => {
  it("français par défaut, anglais à la demande", () => {
    expect(lang()).toBe("fr");
    expect(locale()).toBe("fr-FR");
    expect(t.common.status.todo).toBe("À faire");
    setLang("en");
    expect(lang()).toBe("en");
    expect(locale()).toBe("en-US");
    expect(t.common.status.todo).toBe("Backlog");
  });

  it("valeurs relues", () => {
    expect(knownLang("en")).toBe("en");
    expect(knownLang("de")).toBe("de");
    expect(knownLang("klingon")).toBe("fr");
    expect(knownLang("toString")).toBe("fr");
    expect(knownLang(null)).toBe("fr");
    expect(knownLanguageSetting("en")).toBe("en");
    expect(knownLanguageSetting("klingon")).toBe("system");
    expect(langOf("fr-CA")).toBe("fr");
    expect(langOf("en-GB")).toBe("en");
    expect(langOf("de-AT")).toBe("de");
    expect(langOf("pt-PT")).toBe("pt-BR");
    expect(langOf("zh-HK")).toBe("zh-TW");
    expect(langOf("zh-Hant-TW")).toBe("zh-TW");
    expect(langOf("zh-SG")).toBe("zh-CN");
    expect(langOf("eo")).toBe("en");
    expect(langOf(undefined)).toBe("en");
  });

  it("nombres et accords dans la langue actuelle", () => {
    expect(formatNumber(1240)).toBe("1 240");
    expect(plural(0, "jeu", "jeux")).toBe("jeu");
    expect(plural(2, "jeu", "jeux")).toBe("jeux");
    setLang("en");
    expect(formatNumber(1240)).toBe("1,240");
    expect(plural(0, "game", "games")).toBe("games");
    expect(plural(1, "game", "games")).toBe("game");
  });

  it("une table vivante suit la langue", () => {
    const labels = live(() => t.common.status);
    expect(labels.done).toBe("Terminé");
    setLang("en");
    expect(labels.done).toBe("Finished");
    expect(Object.keys(labels)).toEqual(["todo", "playing", "done", "dropped"]);
    expect(Object.entries(labels)[0]).toEqual(["todo", "Backlog"]);
  });
});
