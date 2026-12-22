import { describe, expect, it } from "vitest";
import { minContrast, type CustomTheme } from "./customTheme";
import { asEdition, chosenTheme, editionTheme, editionVars, type Edition, type Editions } from "./editions";

const perso: CustomTheme = { id: "t-1", name: "Nuit", base: "dark", bg: "#101418", surface: "#1B2128", text: "#F2F2F2", accent: "#E0A030", corners: "standard", font: "geist" };
const aube: Edition = { ...perso, id: "e-aube", name: "Aube", image: "ludex://localhost/edition/e-aube", veil: 60, anchor: "center", motion: "drift" };
const pack: Editions = { installed: true, list: [aube], platinumFrame: true, cardFinishes: [] };

describe("chosenTheme", () => {
  it("trouve un thème perso ou une édition par son id", () => {
    expect(chosenTheme({ customTheme: "t-1", customThemes: [perso], editions: pack })).toBe(perso);
    expect(chosenTheme({ customTheme: "e-aube", customThemes: [perso], editions: pack })).toBe(aube);
  });

  it("ne rend rien sans choix, sans pack ou pour un id inconnu", () => {
    expect(chosenTheme({ customTheme: null, customThemes: [perso], editions: pack })).toBeNull();
    expect(chosenTheme({ customTheme: "e-aube", customThemes: [perso], editions: null })).toBeNull();
    expect(chosenTheme({ customTheme: "e-autre", customThemes: [perso], editions: pack })).toBeNull();
  });
});

describe("asEdition", () => {
  it("distingue une édition d'un thème perso", () => {
    expect(asEdition(aube)).toBe(aube);
    expect(asEdition(perso)).toBeNull();
    expect(asEdition(null)).toBeNull();
  });
});

describe("editionVars", () => {
  it("donne l'image entre guillemets, le voile et l'ancrage", () => {
    expect(editionVars(aube)).toEqual({
      "--lx-edition-image": 'url("ludex://localhost/edition/e-aube")',
      "--lx-edition-veil": "60%",
      "--lx-edition-anchor": "center",
    });
  });

  it("borne le voile entre 0 et 100", () => {
    expect(editionVars({ ...aube, veil: 140 })["--lx-edition-veil"]).toBe("100%");
    expect(editionVars({ ...aube, veil: -5 })["--lx-edition-veil"]).toBe("0%");
  });
});

describe("editionTheme", () => {
  it("renforce le texte discret et le texte d'accent, posés sur le décor", () => {
    const { vars, ok } = editionTheme(aube);
    const backs = [vars["--lx-bg"], vars["--lx-surface"], vars["--lx-surface-2"]];
    expect(ok).toBe(true);
    expect(vars["--lx-text-3"]).toBe(vars["--lx-text-2"]);
    expect(minContrast(vars["--lx-accent-text"], backs)).toBeGreaterThanOrEqual(7);
  });
});
