import { deriveTheme, ensureContrast, type CustomTheme, type DerivedTheme } from "./customTheme";

export type EditionMotion = "still" | "drift";
export type CardFinish = "platinum" | "holo";
export type EditionAnchor = "top" | "center";

export interface Edition extends CustomTheme {
  image: string;
  veil: number;
  anchor: EditionAnchor;
  motion: EditionMotion;
}

export interface Editions {
  installed: boolean;
  list: Edition[];
  platinumFrame: boolean;
  cardFinishes: CardFinish[];
}

export interface ThemeChoice {
  customTheme: string | null;
  customThemes: CustomTheme[];
  editions: Editions | null;
}

export const EDITION_VARS = ["--lx-edition-image", "--lx-edition-veil", "--lx-edition-anchor"] as const;

export function chosenTheme(s: ThemeChoice): CustomTheme | Edition | null {
  if (!s.customTheme) return null;
  return [...s.customThemes, ...(s.editions?.list ?? [])].find((th) => th.id === s.customTheme) ?? null;
}

export function asEdition(theme: CustomTheme | null): Edition | null {
  return theme && "image" in theme ? (theme as Edition) : null;
}

export function editionVars(edition: Edition): Record<(typeof EDITION_VARS)[number], string> {
  return {
    "--lx-edition-image": `url(${JSON.stringify(edition.image)})`,
    "--lx-edition-veil": `${Math.min(100, Math.max(0, edition.veil))}%`,
    "--lx-edition-anchor": edition.anchor === "center" ? "center" : "top",
  };
}

const BACKDROP_CONTRAST = 7;

export function editionTheme(edition: Edition): DerivedTheme {
  const derived = deriveTheme(edition.base, edition);
  const backs = [derived.vars["--lx-bg"], derived.vars["--lx-surface"], derived.vars["--lx-surface-2"]];
  return {
    ...derived,
    vars: {
      ...derived.vars,
      "--lx-text-3": derived.vars["--lx-text-2"],
      "--lx-accent-text": ensureContrast(derived.vars["--lx-accent-text"], backs, BACKDROP_CONTRAST).hex,
    },
  };
}
