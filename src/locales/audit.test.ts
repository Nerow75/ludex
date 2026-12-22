import { describe, expect, it } from "vitest";
import { auditPack, rustTexts } from "./audit";

describe("textes de Rust", () => {
  it("lit les deux textes de tr! et de tr_str!, échappements compris", () => {
    const source = `tr!("{n} jeux", "{n} games", n = 3);\n tr_str!(\n  "Fermer « {title} »",\n  "Close \\"{title}\\"",\n);\n tr!("{out}\\u{a0}Go", "{out}\\u{a0}GB")`;
    expect(rustTexts(source)).toEqual([
      { fr: "{n} jeux", en: "{n} games" },
      { fr: "Fermer « {title} »", en: 'Close "{title}"' },
      { fr: "{out}\u00a0Go", en: "{out}\u00a0GB" },
    ]);
  });

  it("ignore les tests Rust et les lignes coupées", () => {
    expect(rustTexts('tr!("Un \\\n     deux", "One \\\n     two")\n#[cfg(test)]\nmod tests {\n  tr!("Essai", "Trial");\n}\n')).toEqual([{ fr: "Un deux", en: "One two" }]);
  });
});

describe("relevé d'une langue", () => {
  const en = { a: "Play", b: { c: (n: number) => `${n} games`, d: (x: string, y: string) => `${x} of ${y}` } };

  it("rien à dire quand tout est traduit", () => {
    expect(auditPack(en, { a: "Spielen", b: { c: (n: number) => `${n} Spiele`, d: (x: string, y: string) => `${x} von ${y}` } })).toEqual({ missing: [], unknown: [], suspicious: [] });
  });

  it("textes absents, inconnus, et valeurs oubliées", () => {
    const report = auditPack(en, { b: { c: () => "Spiele", d: (x: string, _y: string) => `${x}` }, z: "Alt" });
    expect(report.missing).toEqual(["a", "b.c"]);
    expect(report.unknown).toEqual(["z"]);
    expect(report.suspicious).toEqual(["b.d : 21 of 32 / 21"]);
  });
});
