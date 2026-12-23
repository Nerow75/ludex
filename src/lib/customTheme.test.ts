import { describe, expect, it } from "vitest";
import {
  BASE_COLORS,
  CUSTOM_VARS,
  THEME_BASES,
  BASE_STYLE,
  CORNER_RADII,
  baseAttribute,
  cleanHex,
  cleanThemeName,
  colorsFromHue,
  contrast,
  deriveTheme,
  ensureContrast,
  isDark,
  knownCustomTheme,
  minContrast,
  mix,
  parseHsl,
  parseShareCode,
  shareCode,
  surpriseColors,
  textTarget,
} from "./customTheme";

/** Les seuils du design system, vérifiés sur des tokens calculés. */
function expectReadable(base: (typeof THEME_BASES)[number], vars: Record<string, string>) {
  const backs = [vars["--lx-bg"], vars["--lx-surface"], vars["--lx-surface-2"]];
  const T = textTarget(base);
  for (const name of ["--lx-text", "--lx-text-2", "--lx-text-3", "--lx-accent-text", "--lx-success", "--lx-warning", "--lx-danger"]) {
    expect(minContrast(vars[name], backs), name).toBeGreaterThanOrEqual(T);
  }
  expect(minContrast(vars["--lx-accent"], backs)).toBeGreaterThanOrEqual(3);
  expect(minContrast(vars["--lx-focus"], backs)).toBeGreaterThanOrEqual(3);
  expect(contrast(vars["--lx-on-accent"], vars["--lx-accent"])).toBeGreaterThanOrEqual(T);
  expect(contrast(vars["--lx-text"], vars["--lx-accent-soft"])).toBeGreaterThanOrEqual(T);
}

describe("couleurs", () => {
  it("n'accepte que #RRGGBB", () => {
    expect(cleanHex("#0b0b0b")).toBe("#0B0B0B");
    expect(cleanHex(" 14b8a6 ")).toBe("#14B8A6");
    for (const bad of ["", "#FFF", "red", "#12345G", "#1234567", "var(--x)", "#000000;color:red", "##000000"]) expect(cleanHex(bad), bad).toBeNull();
  });

  it("calcule les rapports WCAG", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrast("#FFFFFF", "#FFFFFF")).toBe(1);
    // Valeurs notées dans tokens.css : turquoise du sombre sur #242424, 6,2:1 ; texte discret du clair 4,8:1.
    expect(contrast("#14B8A6", "#242424")).toBeCloseTo(6.2, 1);
    expect(contrast("#666666", "#EBEBEB")).toBeCloseTo(4.8, 1);
    expect(isDark("#0B0B0B") && isDark("#6B6B6B") && !isDark("#A0A0A0") && !isDark("#F5F0E6")).toBe(true);
    expect(mix("#000000", "#FFFFFF", 0.5)).toBe("#808080");
  });

  it("corrige une couleur au plus près, sinon le signale", () => {
    const same = ensureContrast("#FFFFFF", ["#0B0B0B"], 4.5);
    expect(same).toMatchObject({ hex: "#FFFFFF", ok: true, changed: false });
    // Accent trop sombre sur un fond sombre : éclairci, même teinte.
    const fixed = ensureContrast("#1E3A8A", ["#0B0B0B", "#1A1A1A", "#242424"], 3);
    expect(fixed.ok && fixed.changed).toBe(true);
    expect(minContrast(fixed.hex, ["#0B0B0B", "#1A1A1A", "#242424"])).toBeGreaterThanOrEqual(3);
    expect(fixed.ratio).toBeLessThan(3.3); // pas plus loin que nécessaire
    // Fond noir et surface blanche : au mieux un gris à 4,58:1 sur les deux, jamais 7:1.
    expect(ensureContrast("#808080", ["#000000", "#FFFFFF"], 4.5).ok).toBe(true);
    expect(ensureContrast("#808080", ["#000000", "#FFFFFF"], 7).ok).toBe(false);
  });
});

describe("thème calculé", () => {
  it("garde les valeurs des thèmes d'origine pour leurs couleurs de base", () => {
    const dark = deriveTheme("dark", BASE_COLORS.dark);
    expect(dark.ok).toBe(true);
    expect(dark.scheme).toBe("dark");
    expect(dark.vars["--lx-accent"]).toBe("#14B8A6");
    expect(dark.vars["--lx-text"]).toBe("#FFFFFF");
    expect(dark.checks.every((c) => c.status === "ok")).toBe(true);
    expect(deriveTheme("light", BASE_COLORS.light).scheme).toBe("light");
  });

  it("tient tous les seuils, quelle que soit la base", () => {
    for (const base of THEME_BASES) {
      const d = deriveTheme(base, BASE_COLORS[base]);
      expect(d.ok, base).toBe(true);
      expectReadable(base, d.vars);
      expect(Object.keys(d.vars).sort()).toEqual([...CUSTOM_VARS].sort());
    }
  });

  it("corrige des couleurs mal choisies et le dit", () => {
    // Texte gris sur fond sombre, accent bleu nuit : texte et accent corrigés.
    const d = deriveTheme("dark", { bg: "#101418", surface: "#1B2128", text: "#555555", accent: "#1E3A8A" });
    expect(d.ok).toBe(true);
    expectReadable("dark", d.vars);
    const text = d.checks.find((c) => c.key === "text")!;
    expect(text).toMatchObject({ status: "fixed", from: "#555555" });
    // Hiérarchie gardée : secondaire et discret jamais plus marqués que le texte.
    const backs = [d.vars["--lx-bg"], d.vars["--lx-surface"], d.vars["--lx-surface-2"]];
    for (const v of ["--lx-text-2", "--lx-text-3"]) expect(minContrast(d.vars[v], backs)).toBeLessThanOrEqual(minContrast(d.vars["--lx-text"], backs));
    expect(d.checks.find((c) => c.key === "accent")!.status).toBe("fixed");
    // Papier clair, accent jaune pâle.
    const paper = deriveTheme("light", { bg: "#F5F0E6", surface: "#EAE3D6", text: "#3A3A3A", accent: "#F5D76E" });
    expect(paper.ok && paper.scheme === "light").toBe(true);
    expectReadable("light", paper.vars);
  });

  it("contraste élevé : 7:1 pour les textes", () => {
    const d = deriveTheme("contrast", { bg: "#000000", surface: "#101010", text: "#C0C0C0", accent: "#8B5CF6" });
    expect(d.ok).toBe(true);
    expectReadable("contrast", d.vars);
    expect(d.vars["--lx-border"]).not.toBe(d.vars["--lx-surface"]);
    expect(minContrast(d.vars["--lx-border"], [d.vars["--lx-bg"], d.vars["--lx-surface"]])).toBeGreaterThanOrEqual(3);
  });

  it("refuse un fond et des surfaces que rien ne rend lisibles", () => {
    const d = deriveTheme("dark", { bg: "#000000", surface: "#FFFFFF", text: "#888888", accent: "#14B8A6" });
    expect(d.ok).toBe(false);
    expect(d.checks.some((c) => c.status === "fail")).toBe(true);
  });

  it("donne data-theme de la base", () => {
    expect(baseAttribute("dark")).toBeNull();
    expect(baseAttribute("contrast")).toBe("contrast");
  });
});

describe("relecture et partage", () => {
  const theme = { id: "t-1", name: "Nuit d'été", base: "oled" as const, bg: "#000000", surface: "#0A0A0A", text: "#FFFFFF", accent: "#FF8800", corners: "standard" as const, font: "geist" as const };

  it("relit un thème gardé, refuse le reste", () => {
    expect(knownCustomTheme(theme)).toEqual(theme);
    expect(knownCustomTheme({ ...theme, bg: "red" })).toBeNull();
    expect(knownCustomTheme({ ...theme, base: "sepia" })).toBeNull();
    expect(knownCustomTheme(null)).toBeNull();
    expect(knownCustomTheme("x")).toBeNull();
  });

  it("nettoie le nom comme Rust", () => {
    expect(cleanThemeName("  Mon ​thème\n nuit ")).toBe("Mon thème nuit");
    expect([...cleanThemeName("x".repeat(80))].length).toBe(40);
  });

  it("fait l'aller-retour en texte court", () => {
    const code = shareCode(theme);
    expect(code).toBe("LUDEX:1:oled:000000:0A0A0A:FFFFFF:FF8800:Nuit d'été");
    expect(parseShareCode(`  ${code}\n`)).toEqual({ name: "Nuit d'été", base: "oled", bg: "#000000", surface: "#0A0A0A", text: "#FFFFFF", accent: "#FF8800", corners: "standard", font: "geist" });
    // Deux-points dans le nom gardés.
    expect(parseShareCode("ludex:1:dark:0b0b0b:1a1a1a:ffffff:14b8a6:A: B")?.name).toBe("A: B");
  });

  it("partage les coins et la police quand ils changent", () => {
    const styled = { ...theme, corners: "round" as const, font: "fredoka" as const };
    const code = shareCode(styled);
    expect(code).toBe("LUDEX:2:oled:round:fredoka:000000:0A0A0A:FFFFFF:FF8800:Nuit d'été");
    expect(parseShareCode(code)).toMatchObject({ name: "Nuit d'été", corners: "round", font: "fredoka", bg: "#000000" });
    expect(parseShareCode("LUDEX:2:dark:wavy:comic:000000:0A0A0A:FFFFFF:FF8800:X")).toMatchObject(BASE_STYLE);
    expect(parseShareCode("LUDEX:2:dark:000000:0A0A0A:FFFFFF:FF8800:X")).toBeNull();
  });

  it("relit un thème d'avant les coins et la police", () => {
    const { corners: _c, font: _f, ...old } = theme;
    expect(knownCustomTheme(old)).toEqual(theme);
    expect(knownCustomTheme({ ...theme, corners: "wavy", font: 3 })).toEqual(theme);
  });

  it("refuse un texte de partage invalide", () => {
    for (const bad of [
      "",
      "Nuit",
      "LUDEX:2:dark:000000:0A0A0A:FFFFFF:FF8800:X",
      "LUDEX:1:sepia:000000:0A0A0A:FFFFFF:FF8800:X",
      "LUDEX:1:dark:000000:0A0A0A:FFFFFF:url(x):X",
      "LUDEX:1:dark:000000:0A0A0A:FFFFFF:FF8800",
      "LUDEX:1:dark:000000:0A0A0A:FFFFFF:FF8800:​",
      `LUDEX:1:dark:000000:0A0A0A:FFFFFF:FF8800:${"x".repeat(200)}`,
    ]) {
      expect(parseShareCode(bad), bad).toBeNull();
    }
  });
});

describe("couleurs proposées", () => {
  it("lit la teinte d'une jaquette", () => {
    expect(parseHsl("hsl(210 62% 66%)")).toEqual({ hue: 210, saturation: 0.62 });
    expect(parseHsl("hsl(360 50% 66%)")).toEqual({ hue: 0, saturation: 0.5 });
    for (const bad of ["", "#123456", "rgb(0 0 0)", "hsl(a b c)"]) expect(parseHsl(bad), bad).toBeNull();
  });

  it("reste lisible pour chaque teinte et chaque base", () => {
    for (const base of THEME_BASES) {
      for (let hue = 0; hue < 360; hue += 15) {
        for (const saturation of [0.5, 0.95]) {
          const d = deriveTheme(base, colorsFromHue(hue, saturation, base));
          expect(d.ok, `${base} ${hue}`).toBe(true);
          expectReadable(base, d.vars);
          expect(d.scheme).toBe(base === "light" ? "light" : "dark");
        }
      }
    }
  });

  it("tire une palette lisible au hasard", () => {
    for (const n of [0, 0.25, 0.5, 0.75, 0.999]) expect(deriveTheme("dark", surpriseColors("dark", () => n)).ok).toBe(true);
    expect(surpriseColors("dark", () => 0.1)).not.toEqual(surpriseColors("dark", () => 0.6));
  });

  it("applique les coins et la police des titres", () => {
    const d = deriveTheme("dark", { ...BASE_COLORS.dark, corners: "round", font: "bodoni" });
    expect(d.vars["--lx-radius-l"]).toBe(CORNER_RADII.round[3]);
    expect(d.vars["--lx-radius-control"]).toBe(CORNER_RADII.round[4]);
    expect(deriveTheme("dark", { ...BASE_COLORS.dark, corners: "standard" }).vars["--lx-radius-control"]).toBe("10px");
    expect(d.vars["--lx-font-title"]).toBe("var(--lx-font-bodoni)");
    expect(deriveTheme("dark", BASE_COLORS.dark).vars["--lx-font-title"]).toBe("var(--lx-font-body)");
  });

  it("garde le texte lisible sur un bouton survolé et sur un choix coché", () => {
    for (const base of THEME_BASES) {
      const d = deriveTheme(base, { ...BASE_COLORS[base], text: "#808080" });
      for (const name of ["--lx-control-hover", "--lx-control-on"]) expect(contrast(d.vars["--lx-text"], d.vars[name]), `${base} ${name}`).toBeGreaterThanOrEqual(textTarget(base) - 0.05);
    }
  });
});
