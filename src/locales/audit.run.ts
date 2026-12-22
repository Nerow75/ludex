import { it } from "vitest";
import { auditPack, rustTexts } from "./audit";
import { en } from "./en";
import { LANGUAGES } from "./languages";
import type { Pack } from "./pack";

const packs = import.meta.glob<{ default: Pack }>("./*/index.ts", { eager: true });
const sources = import.meta.glob<string>(["../../src-tauri/src/**/*.rs", "!**/tests.rs"], { eager: true, query: "?raw", import: "default" });
const catalogs = import.meta.glob<Record<string, unknown>>("../../src-tauri/locales/*.json", { eager: true, import: "default" });

const texts = new Map(
  Object.entries(sources)
    .filter(([file]) => !file.endsWith("/i18n.rs"))
    .flatMap(([, source]) => rustTexts(source))
    .map((text) => [text.en, text.fr]),
);
const show = (label: string, list: string[]) => (list.length ? [`  ${label} (${list.length})`, ...list.map((line) => `    ${JSON.stringify(line)}`)] : []);

it("relevé des traductions", () => {
  const only = import.meta.env.VITE_LANG as string | undefined;
  const lines: string[] = [];
  for (const lang of Object.keys(LANGUAGES).filter((l) => l !== "fr" && l !== "en" && (!only || l === only))) {
    const front = auditPack(en, packs[`./${lang}/index.ts`]?.default ?? {});
    const catalog = catalogs[`../../src-tauri/locales/${lang}.json`] ?? {};
    const missing = [...texts.keys()].filter((text) => !(text in catalog));
    const unused = Object.keys(catalog).filter((text) => !texts.has(text));
    lines.push(`${lang} : interface ${front.missing.length} manquants, Rust ${missing.length} manquants`);
    if (only) lines.push(...show("interface, manquants", front.missing), ...show("interface, inconnus", front.unknown), ...show("Rust, manquants", missing), ...show("Rust, inutilisés", unused));
    lines.push(...show("interface, valeurs différentes de l'anglais", front.suspicious));
  }
  console.log(lines.join("\n"));
});
