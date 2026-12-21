import { describe, expect, it } from "vitest";
import css from "../styles/tokens.css?raw";
import { BASE_COLORS, contrast, deriveTheme, minContrast, THEME_PRESETS, themeStart } from "./customTheme";

function block(theme: string): Record<string, string> {
  const match = css.match(new RegExp(`\\[data-theme="${theme}"\\] \\{([^}]*)\\}`));
  if (!match) throw new Error(`bloc ${theme} absent`);
  const vars: Record<string, string> = {};
  for (const [, name, value] of match[1].matchAll(/--lx-([\w-]+):\s*([^;]+);/g)) vars[name] = value.trim();
  return vars;
}

describe("thèmes à identité propre de tokens.css", () => {
  for (const theme of ["dusk", "phosphor", "mist"]) {
    const v = block(theme);
    const fonds = [v.bg, v.surface, v["surface-2"]];

    it(`${theme} : textes et états à 4,5:1 au moins sur les trois fonds`, () => {
      for (const key of ["text", "text-2", "text-3", "accent-text", "success", "warning", "danger"]) {
        expect(minContrast(v[key], fonds), key).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`${theme} : accent et focus à 3:1, texte posé sur l'accent et sur la pastille à 4,5:1`, () => {
      expect(minContrast(v.accent, fonds)).toBeGreaterThanOrEqual(3);
      expect(contrast(v["on-accent"], v.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v.text, v["accent-soft"])).toBeGreaterThanOrEqual(4.5);
    });

    it(`${theme} : définit tout ce que l'accent choisi définirait`, () => {
      for (const key of ["accent", "on-accent", "accent-text", "accent-soft", "focus", "radius-m", "elev-2"]) expect(v[key], key).toBeTruthy();
    });

    it(`${theme} : le thème perso de départ reprend ses couleurs et tient les contrastes`, () => {
      const start = THEME_PRESETS[theme];
      expect([start.bg, start.surface, start.text, start.accent]).toEqual([v.bg, v.surface, v.text, v.accent]);
      expect(deriveTheme(start.base, start).checks.some((c) => c.status === "fail")).toBe(false);
    });
  }
});

describe("themeStart", () => {
  it("part des couleurs du thème à identité propre et de sa base", () => {
    expect(themeStart("mist").base).toBe("light");
    expect(themeStart("dusk").base).toBe("dark");
    expect(themeStart("phosphor").accent).toBe("#3DF58A");
  });

  it("part de la base pour les thèmes de base, du sombre sinon", () => {
    expect(themeStart("oled")).toEqual({ base: "oled", ...BASE_COLORS.oled });
    expect(themeStart("system")).toEqual({ base: "dark", ...BASE_COLORS.dark });
    expect(themeStart("inconnu")).toEqual({ base: "dark", ...BASE_COLORS.dark });
  });
});
