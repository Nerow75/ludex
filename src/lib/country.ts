import { locale } from "./i18n";

export const SYSTEM_COUNTRY = "system";

export interface CountryOption {
  code: string;
  name: string;
}

function names(): Intl.DisplayNames {
  return new Intl.DisplayNames([locale()], { type: "region" });
}

/** « Allemagne », « Germany » : nom du pays dans la langue de l'interface. */
export const countryName = (code: string): string => names().of(code) ?? code;

export function countryOptions(codes: readonly string[]): CountryOption[] {
  const all = names();
  const order = new Intl.Collator(locale());
  return codes.map((code) => ({ code, name: all.of(code) ?? code })).sort((a, b) => order.compare(a.name, b.name));
}
