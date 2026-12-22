import { describe, expect, it } from "vitest";
import { piecesOf, wrapLines } from "./lines";

const measure = (text: string) => text.length;

describe("wrapLines", () => {
  it("coupe un texte aux espaces", () => {
    expect(wrapLines("un jeu vraiment très beau", 12, 5, measure, "fr-FR")).toEqual(["un jeu", "vraiment", "très beau"]);
  });

  it("finit la dernière ligne par des points de suspension quand le texte dépasse", () => {
    expect(wrapLines("un jeu vraiment très beau", 12, 2, measure, "fr-FR")).toEqual(["un jeu", "vraiment tr…"]);
  });

  it("coupe un texte japonais ou chinois, sans espace ajouté", () => {
    const text = "とても面白いゲームでした。音楽も素晴らしい";
    const lines = wrapLines(text, 8, 9, measure, "ja-JP");
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe(text);
    expect(lines.every((line) => line.length <= 8)).toBe(true);
  });

  it("coupe un texte thaï entre deux mots", () => {
    const text = "เกมนี้สนุกมากและเพลงก็ไพเราะ";
    const lines = wrapLines(text, 14, 9, measure, "th-TH");
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe(text);
  });

  it("garde le mot trop long sur sa ligne, raccourci", () => {
    expect(wrapLines("anticonstitutionnellement oui", 10, 3, measure, "fr-FR")).toEqual(["anticonst…", "oui"]);
  });

  it("ne rend aucune ligne pour un texte vide", () => {
    expect(wrapLines("  ", 10, 3, measure, "fr-FR")).toEqual([]);
  });
});

describe("piecesOf", () => {
  it("laisse la ponctuation avec son mot", () => {
    const texts = piecesOf("「面白い」。最高", "ja-JP").map((p) => p.text);
    expect(texts.some((t) => t.startsWith("」") || t.startsWith("。") || t.endsWith("「"))).toBe(false);
  });

  it("garde un titre coréen ou latin découpé aux espaces", () => {
    expect(piecesOf("정말 재미있는 게임", "ko-KR").map((p) => p.text)).toEqual(["정말", "재미있는", "게임"]);
  });
});
