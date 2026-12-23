import { describe, expect, it } from "vitest";
import css from "../styles/tokens.css?raw";
import { OWN_ACCENT_THEMES, THEMES } from "./api";
import { BASE_COLORS, START_STYLE, CORNER_RADII, fontVar, parseHex, contrast, deriveTheme, hexFromHsl, minContrast, mix, THEME_PRESETS, themeStart } from "./customTheme";
import { THEME_FAMILIES } from "./themes";

function block(theme: string): Record<string, string> {
  const match = css.match(new RegExp(`\\[data-theme="${theme}"\\] \\{([^}]*)\\}`));
  if (!match) throw new Error(`bloc ${theme} absent`);
  const vars: Record<string, string> = {};
  for (const [, name, value] of match[1].matchAll(/--lx-([\w-]+):\s*([^;]+);/g)) vars[name] = value.trim();
  return vars;
}

function oklab(hex: string): number[] {
  const { r, g, b } = parseHex(hex);
  const [R, G, B] = [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122 * R + 0.5363 * G + 0.0515 * B);
  const m = Math.cbrt(0.2119 * R + 0.6807 * G + 0.1074 * B);
  const s = Math.cbrt(0.0883 * R + 0.2817 * G + 0.63 * B);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}

const ecart = (a: string, b: string) => Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]));

describe("thèmes à identité propre de tokens.css", () => {
  for (const theme of OWN_ACCENT_THEMES) {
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

    it(`${theme} : le texte reste à 4,5:1 sur un bouton survolé et sur un choix coché`, () => {
      for (const step of [0.08, 0.14]) expect(contrast(v.text, mix(v["surface-2"], v.text, step)), String(step)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${theme} : l'accent et les trois états ne se confondent pas`, () => {
      const couleurs = [v.accent, v.success, v.warning, v.danger];
      couleurs.forEach((a, i) => couleurs.slice(i + 1).forEach((b) => expect(ecart(a, b), `${a} ${b}`).toBeGreaterThanOrEqual(0.08)));
    });

    it(`${theme} : le thème perso de départ reprend ses couleurs et tient les contrastes`, () => {
      const start = THEME_PRESETS[theme];
      expect([start.bg, start.surface, start.text, start.accent]).toEqual([v.bg, v.surface, v.text, v.accent]);
      expect(fontVar(start.font).replace("body", "geist")).toBe((v["font-title"] ?? "var(--lx-font-geist)").trim());
      expect([v["radius-xs"], v["radius-s"], v["radius-m"], v["radius-l"], v["radius-control"] ?? CORNER_RADII.round[4]]).toEqual(CORNER_RADII[start.corners]);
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
    expect(themeStart("oled")).toEqual({ base: "oled", ...BASE_COLORS.oled, ...START_STYLE });
    expect(themeStart("system")).toEqual({ base: "dark", ...BASE_COLORS.dark, ...START_STYLE });
    expect(themeStart("inconnu")).toEqual({ base: "dark", ...BASE_COLORS.dark, ...START_STYLE });
  });
});

describe("style de base", () => {
  it("les thèmes de base ont les coins « Ronds » d'un thème perso", () => {
    const racine = css.match(/:root, \[data-theme\] \{([\s\S]*?)\n\}/)?.[1] ?? "";
    const rayon = (nom: string) => racine.match(new RegExp(`--lx-radius-${nom}: (\\d+px);`))?.[1];
    expect(["xs", "s", "m", "l", "control"].map(rayon)).toEqual(CORNER_RADII.round);
  });
});

describe("contour de sélection dans la couleur du jeu", () => {
  for (const theme of ["light", ...OWN_ACCENT_THEMES]) {
    it(`${theme} : à 3:1 au moins sur le fond pour toutes les teintes de jeu`, () => {
      const v = block(theme);
      const encre = parseFloat(v["ambient-ink"] ?? "0") / 100;
      for (let teinte = 0; teinte < 360; teinte += 10) {
        for (const saturation of [0.5, 0.85]) {
          const contour = mix(hexFromHsl(teinte, saturation, 0.66), v.text, encre);
          expect(contrast(contour, v.bg), `${teinte} ${contour}`).toBeGreaterThanOrEqual(3);
        }
      }
    });
  }
});

describe("galerie", () => {
  it("range chaque thème dans une seule famille", () => {
    expect(THEME_FAMILIES.flatMap((f) => f.themes).sort()).toEqual([...THEMES].sort());
  });

  it("range les thèmes colorés selon leur fond", () => {
    for (const family of THEME_FAMILIES.filter((f) => f.id !== "classic")) {
      for (const theme of family.themes) expect(THEME_PRESETS[theme].base, theme).toBe(family.id);
    }
  });
});
