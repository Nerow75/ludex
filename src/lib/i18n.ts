// Langue de l'interface : français (langue de référence, par défaut), anglais, ou une langue traduite.
//
// Dictionnaires typés dans `src/locales/<langue>/<espace>.ts` : `t.<espace>.<clé>` donne une
// chaîne, ou une fonction pour un texte qui prend des valeurs (`t.common.gameCount(3)`). Le
// dictionnaire anglais a exactement les mêmes clés que le français (vérifié par TypeScript et par
// `i18n.test.ts`). Les autres langues se chargent à la demande (`loadLang`) et se posent sur
// l'anglais (`overlay`) : un texte absent ou dont la signature a changé s'affiche en anglais.
//
// `t` est une liaison vivante : `setLang` la remplace et les modules qui l'importent voient le
// nouveau dictionnaire. Lire `t` au moment du rendu ou de l'appel, jamais au chargement d'un module
// (une constante calculée au chargement resterait dans la langue du démarrage) : pour une table de
// libellés, `live(() => …)`. Les composants qui doivent se redessiner au changement de langue
// appellent `useLang()` (l'`App` et la recherche rapide le font : leurs enfants suivent, sauf ceux
// en `memo`, qui l'appellent aussi).
//
// Module pur (aucun appel à Rust) : le réglage est suivi par `language.ts`.
import { useSyncExternalStore } from "react";
import { en } from "../locales/en";
import { fr, type Messages } from "../locales/fr";
import { LANGUAGES, type Lang } from "../locales/languages";
import { overlay, type Pack } from "../locales/pack";

export { LANGUAGES };
export type { Lang, Messages };

const PACKS = import.meta.glob<{ default: Pack }>(["../locales/*/index.ts", "!../locales/fr/index.ts", "!../locales/en/index.ts"]);
const packPath = (value: string) => `../locales/${value}/index.ts`;

export const LANGS: readonly Lang[] = (Object.keys(LANGUAGES) as Lang[]).filter((l) => l === "fr" || l === "en" || packPath(l) in PACKS);

/** Réglage `language` (`system` : la langue d'affichage de Windows, résolue côté Rust). */
export type LanguageSetting = "system" | Lang;
export const LANGUAGE_SETTINGS: readonly LanguageSetting[] = ["system", ...LANGS];

/** Langue traduite par une machine, pas encore relue : ni le français, ni l'anglais. */
export const translated = (value: Lang): boolean => value !== "fr" && value !== "en";

const DICTS: Partial<Record<Lang, Messages>> = { fr, en };

export async function loadLang(value: Lang): Promise<void> {
  if (DICTS[value]) return;
  const pack = await PACKS[packPath(value)]?.().catch(() => null);
  if (pack) DICTS[value] = overlay(en, pack.default);
}

let current: Lang = "fr";

/** Dictionnaire de la langue actuelle (liaison vivante, voir l'en-tête). */
export let t: Messages = fr;

const listeners = new Set<() => void>();

/** Langue actuelle. */
export function lang(): Lang {
  return current;
}

/** Locale de `Intl` et `toLocale…` de la langue actuelle (« fr-FR », « en-US »). */
export function locale(): string {
  return LANGUAGES[current].locale;
}

/** Langue relue (localStorage, réponse de Rust, version future…) : une langue connue, sinon le français. */
export function knownLang(value: unknown): Lang {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(LANGUAGES, value) ? (value as Lang) : "fr";
}

/** Réglage relu : un réglage connu, sinon `system`. */
export function knownLanguageSetting(value: unknown): LanguageSetting {
  return typeof value === "string" && (LANGUAGE_SETTINGS as readonly string[]).includes(value) ? (value as LanguageSetting) : "system";
}

/** Langue d'un navigateur (`navigator.language`), à défaut de réponse de Rust : anglais si Ludex ne la parle pas. */
export function langOf(tag: string | undefined | null): Lang {
  const wanted = (tag ?? "").toLowerCase();
  const primary = wanted.split("-")[0];
  if (primary === "zh") return /-(tw|hk|mo|hant)\b/.test(wanted) ? "zh-TW" : "zh-CN";
  return (Object.keys(LANGUAGES) as Lang[]).find((l) => l.split("-")[0] === primary) ?? "en";
}

/** Change la langue de toute l'interface (sans effet si c'est déjà elle). Hors français et anglais, après `loadLang`. */
export function setLang(next: Lang) {
  if (next === current) return;
  current = next;
  t = DICTS[next] ?? en;
  if (typeof document !== "undefined") document.documentElement.lang = next;
  for (const listener of listeners) listener();
}

/** Abonnement aux changements de langue (hors React). Renvoie la fonction de désabonnement. */
export function onLangChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Langue actuelle, et nouveau rendu du composant quand elle change. */
export function useLang(): Lang {
  return useSyncExternalStore(onLangChange, lang, lang);
}

const numberFormats = new Map<string, Intl.NumberFormat>();

/** `Intl.NumberFormat` de la langue actuelle, gardé par locale et options. */
export function nf(options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const key = `${locale()}|${JSON.stringify(options)}`;
  let format = numberFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale(), options);
    numberFormats.set(key, format);
  }
  return format;
}

/** Nombre écrit dans la langue actuelle : « 1 240 » en français, « 1,240 » en anglais. */
export function formatNumber(n: number, options?: Intl.NumberFormatOptions): string {
  return nf(options).format(n);
}

/**
 * Accord simple selon la langue : `plural(n, "jeu", "jeux")`. Français : singulier pour 0 et 1 ;
 * anglais : singulier pour 1 seulement (`Intl.PluralRules`).
 */
export function plural(n: number, one: string, other: string): string {
  return new Intl.PluralRules(locale()).select(n) === "one" ? one : other;
}

/**
 * Table de libellés relue dans la langue actuelle à chaque accès : `live(() => t.common.status)`
 * s'utilise comme l'objet lui-même (`STATUS_LABEL[s]`, `Object.entries(…)`), sans figer la langue
 * du chargement.
 */
export function live<T extends object>(source: () => T): T {
  return new Proxy({} as T, {
    get: (_, key) => Reflect.get(source(), key),
    has: (_, key) => Reflect.has(source(), key),
    ownKeys: () => Reflect.ownKeys(source()),
    getOwnPropertyDescriptor: (_, key) => {
      const desc = Reflect.getOwnPropertyDescriptor(source(), key);
      return desc ? { ...desc, configurable: true } : undefined;
    },
  });
}
