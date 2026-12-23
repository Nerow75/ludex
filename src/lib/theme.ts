// Thème et couleur d'accent de l'interface (réglages `theme` et `accent` de `settings.rs`), pour la
// fenêtre principale et la recherche rapide. Les réglages vivent côté Rust ; une copie dans
// localStorage les applique dès le premier rendu, sans passer par le sombre turquoise le temps de
// la réponse.
import { ACCENTS, onSettingsChanged, OWN_ACCENT_THEMES, settings, THEMES, type Accent, type Theme } from "./api";
import { knownMotion, knownTextSize, motionReduced, reducedMotion, type Motion, type TextSize } from "./accessibility";
import { baseAttribute, deriveTheme, knownCustomTheme, setThemeVars, type CustomTheme, type ThemeStart } from "./customTheme";
import { asEdition, chosenTheme, EDITION_VARS, editionTheme, editionVars, type Edition, type ThemeChoice } from "./editions";

const KEY = "ludex.theme";
const ACCENT_KEY = "ludex.accent";
const CUSTOM_KEY = "ludex.customTheme";
const MOTION_KEY = "ludex.motion";
const LIGHT = "(prefers-color-scheme: light)";
const CALM = "(prefers-reduced-motion: reduce)";

let current: Theme = "dark";
let currentAccent: Accent = "turquoise";
let currentMotion: Motion = "system";
let currentTextSize: TextSize = "100";
/** Thème perso appliqué : il décide de `data-theme` (sa base) tant qu'il est là. */
let custom: CustomTheme | null = null;

/** Thème relu (localStorage, version future…) : un thème connu, sinon le sombre. */
export function knownTheme(value: unknown): Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value) ? (value as Theme) : "dark";
}

/** Accent relu (localStorage, version future…) : un accent connu, sinon le turquoise. */
export function knownAccent(value: unknown): Accent {
  return typeof value === "string" && (ACCENTS as readonly string[]).includes(value) ? (value as Accent) : "turquoise";
}

/**
 * Valeur de `data-theme` sur `<html>` : `null` pour le sombre (tokens par défaut), « Comme Windows »
 * selon la préférence que Windows donne à la WebView, les autres thèmes sous leur nom.
 */
export function themeAttribute(theme: Theme, prefersLight: boolean): string | null {
  if (theme === "system") return prefersLight ? "light" : null;
  return theme === "dark" ? null : theme;
}

export function accentAttribute(accent: Accent): string | null {
  return accent === "turquoise" ? null : accent;
}

export function hasOwnAccent(theme: Theme): boolean {
  return OWN_ACCENT_THEMES.includes(theme);
}

export function themeAccentAttribute(theme: Theme, accent: Accent): string | null {
  return hasOwnAccent(theme) ? null : accentAttribute(accent);
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // stockage indisponible : le réglage reste côté Rust
  }
}

function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setAttribute(name: "theme" | "accent", value: string | null) {
  if (value) document.documentElement.dataset[name] = value;
  else delete document.documentElement.dataset[name];
}

/** Pose `data-theme` sur `<html>` (aucun attribut : sombre, les tokens par défaut). */
export function applyTheme(theme: Theme) {
  current = theme;
  remember(KEY, theme);
  if (custom) return;
  setAttribute("theme", themeAttribute(theme, window.matchMedia?.(LIGHT).matches ?? false));
  setAttribute("accent", themeAccentAttribute(theme, currentAccent));
}

/**
 * Pose un thème perso sur `<html>` (variables CSS calculées, `data-theme` de sa base) ; `null` le
 * retire et rend le thème de base retenu.
 */
export function applyCustomTheme(theme: CustomTheme | null) {
  custom = theme;
  const edition = asEdition(theme);
  applyEdition(edition);
  try {
    if (theme) localStorage.setItem(CUSTOM_KEY, JSON.stringify(theme));
    else localStorage.removeItem(CUSTOM_KEY);
  } catch {
    // stockage indisponible : le réglage reste côté Rust
  }
  const root = document.documentElement;
  if (!theme) {
    setThemeVars(root, null);
    applyTheme(current);
    return;
  }
  setThemeVars(root, edition ? editionTheme(edition) : deriveTheme(theme.base, theme));
  setAttribute("theme", baseAttribute(theme.base));
}

function applyEdition(edition: Edition | null) {
  const root = document.documentElement;
  if (!edition) {
    delete root.dataset.edition;
    EDITION_VARS.forEach((name) => root.style.removeProperty(name));
    return;
  }
  root.dataset.edition = edition.motion;
  Object.entries(editionVars(edition)).forEach(([name, value]) => root.style.setProperty(name, value));
}

function applyPlatinumFrame(on: boolean) {
  document.documentElement.toggleAttribute("data-platinum", on);
}

export function showThemeDraft(theme: ThemeStart | null) {
  const root = document.documentElement;
  if (!theme) {
    applyCustomTheme(custom);
    return;
  }
  applyEdition(null);
  setThemeVars(root, deriveTheme(theme.base, theme));
  setAttribute("theme", baseAttribute(theme.base));
}

export function withThemeFade(change: () => void) {
  if (reducedMotion() || typeof document.startViewTransition !== "function") change();
  else document.startViewTransition(change);
}

function recallCustom(): CustomTheme | null {
  try {
    return knownCustomTheme(JSON.parse(recall(CUSTOM_KEY) ?? "null"));
  } catch {
    return null;
  }
}

/** Thème perso ou édition des réglages (id connu), sinon `null`. */
export const activeCustomTheme: (s: ThemeChoice) => CustomTheme | null = chosenTheme;

export function applyAccent(accent: Accent) {
  currentAccent = accent;
  remember(ACCENT_KEY, accent);
  setAttribute("accent", themeAccentAttribute(current, accent));
}

export function applyMotion(motion: Motion) {
  currentMotion = motion;
  remember(MOTION_KEY, motion);
  const reduced = motionReduced(motion, window.matchMedia?.(CALM).matches ?? false);
  if (reduced) document.documentElement.dataset.motion = "reduced";
  else delete document.documentElement.dataset.motion;
}

export const textSize = () => currentTextSize;
export const noteTextSize = (size: TextSize) => {
  currentTextSize = size;
};

/** À appeler avant le premier rendu : thème et accent retenus, puis ceux des réglages et leurs changements. */
export function startTheme() {
  applyTheme(knownTheme(recall(KEY)));
  applyAccent(knownAccent(recall(ACCENT_KEY)));
  applyMotion(knownMotion(recall(MOTION_KEY)));
  const kept = recallCustom();
  if (kept) applyCustomTheme(kept);
  const apply = (s: ThemeChoice & { theme: Theme; accent: Accent; motion: Motion; textSize: TextSize }) => {
    applyPlatinumFrame(s.editions?.platinumFrame ?? false);
    applyTheme(s.theme);
    applyAccent(knownAccent(s.accent));
    applyMotion(knownMotion(s.motion));
    noteTextSize(knownTextSize(s.textSize));
    const next = activeCustomTheme(s);
    if (JSON.stringify(next) !== JSON.stringify(custom)) applyCustomTheme(next);
  };
  settings()
    .then(apply)
    .catch(() => {}); // sans réponse, le thème retenu reste
  onSettingsChanged(apply).catch(() => {});
  // Windows passe du clair au sombre (ou l'inverse) : suivi seulement en « Comme Windows ».
  const away = () => document.documentElement.toggleAttribute("data-away", !document.hasFocus());
  window.addEventListener("blur", away);
  window.addEventListener("focus", away);
  window.matchMedia?.(CALM).addEventListener("change", () => applyMotion(currentMotion));
  window.matchMedia?.(LIGHT).addEventListener("change", () => current === "system" && !custom && applyTheme("system"));
}
