// Petits outils des dictionnaires (`<langue>/*.ts`) : nombres et accords dans la langue du fichier.
// Les dictionnaires n'importent jamais `src/lib/i18n.ts` (qui les importe : boucle au chargement).
const cache = new Map<string, Intl.NumberFormat>();

function format(locale: string, n: number, options: Intl.NumberFormatOptions = {}): string {
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, options);
    cache.set(key, f);
  }
  return f.format(n);
}

/** « 1 240 », « 2,5 » : nombre en français. */
export const frNum = (n: number, options?: Intl.NumberFormatOptions) => format("fr-FR", n, options);
/** "1,240", "2.5": number in English. */
export const enNum = (n: number, options?: Intl.NumberFormatOptions) => format("en-US", n, options);

export type Forms = Partial<Record<Intl.LDMLPluralRule, string>>;

export function speak(locale: string) {
  const rules = new Intl.PluralRules(locale);
  const lists = new Intl.ListFormat(locale);
  return {
    num: (n: number, options?: Intl.NumberFormatOptions) => format(locale, n, options),
    pl: (n: number, forms: Forms) => forms[rules.select(n)] ?? forms.other ?? forms.many ?? "",
    list: (items: string[]) => lists.format(items),
  };
}

const join = (items: string[], and: string) => (items.length < 2 ? items.join() : `${items.slice(0, -1).join(", ")} ${and} ${items[items.length - 1]}`);
export const frList = (items: string[]) => join(items, "et");
export const enList = (items: string[]) => join(items, "and");
