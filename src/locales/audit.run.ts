import { it } from "vitest";
import { loadLang, setLang, t, type Lang } from "../lib/i18n";
import { PHRASE_IDS } from "../lib/lexicon";
import { mindOf, understand } from "../lib/understand";
import { fiche, jeu } from "../test/jeu";
import { auditPack, rustTexts } from "./audit";
import { en } from "./en";
import { LANGUAGES } from "./languages";
import type { Pack } from "./pack";

const packs = import.meta.glob<{ default: Pack }>("./*/index.ts");
const sources = import.meta.glob<string>(["../../src-tauri/src/**/*.rs", "!**/tests.rs"], { eager: true, query: "?raw", import: "default" });
const catalogs = import.meta.glob<Record<string, unknown>>("../../src-tauri/locales/*.json", { eager: true, import: "default" });

const texts = new Map(
  Object.entries(sources)
    .filter(([file]) => !file.endsWith("/i18n.rs"))
    .flatMap(([, source]) => rustTexts(source))
    .map((text) => [text.en, text.fr]),
);
const show = (label: string, list: string[]) => (list.length ? [`  ${label} (${list.length})`, ...list.map((line) => `    ${JSON.stringify(line)}`)] : []);

const HADES = jeu({ title: "Hades", details: fiche() });
const MEANT: Partial<Record<(typeof PHRASE_IDS)[number], string>> = { short: "length", long: "length", rated: "score" };
const PLAYED = ["never", "dormant", "recent"];
const STATUS = ["done", "playing", "todo", "dropped"];
const MOOD = ["chill", "intense", "story", "friends"];
const meant = (id: (typeof PHRASE_IDS)[number]) =>
  MEANT[id] ?? (PLAYED.includes(id) ? `played:${id}` : STATUS.includes(id) ? `status:${id}` : MOOD.includes(id) ? `mood:${id}` : id);

async function misread(lang: Lang): Promise<string[]> {
  await loadLang(lang);
  setLang(lang);
  const mind = mindOf([]);
  const read = (text: string) => {
    const intent = understand(text, mind);
    return { ids: intent?.parts.map((p) => p.id) ?? [], rest: intent?.text ?? text };
  };
  const said = (text: string) => {
    const { ids, rest } = read(text);
    return `« ${text} » : ${ids.join(", ") || "rien"}${rest ? `, reste « ${rest} »` : ""}`;
  };
  const lines = PHRASE_IDS.filter((id) => {
    const { ids, rest } = read(t.common.searchPhrase[id]);
    return ids.join() !== meant(id) || rest;
  }).map((id) => `searchPhrase.${id} ${said(t.common.searchPhrase[id])}`);
  const example = t.app.top.searchPlaceholder.match(/["“”„«»「」『』‘’‚](.+)["“”„«»「」『』‘’‚]/)?.[1].trim() ?? "";
  const { ids, rest } = read(example);
  if (ids.length < 3 || rest) lines.push(`searchPlaceholder ${said(example)}`);
  const like = t.common.understood.tryLike("Hades");
  const [part, ...others] = understand(like, mindOf([HADES]))?.parts ?? [];
  if (part?.id !== "like" || others.length) lines.push(`understood.tryLike « ${like} »`);
  setLang("fr");
  return lines;
}

it("relevé des traductions", async () => {
  const only = import.meta.env.VITE_LANG as string | undefined;
  const lines: string[] = [];
  for (const lang of Object.keys(LANGUAGES).filter((l) => l !== "fr" && l !== "en" && (!only || l === only))) {
    const front = auditPack(en, (await packs[`./${lang}/index.ts`]?.())?.default ?? {});
    const catalog = catalogs[`../../src-tauri/locales/${lang}.json`] ?? {};
    const missing = [...texts.keys()].filter((text) => !(text in catalog));
    const unused = Object.keys(catalog).filter((text) => !texts.has(text));
    lines.push(`${lang} : interface ${front.missing.length} manquants, Rust ${missing.length} manquants`);
    if (only) lines.push(...show("interface, manquants", front.missing), ...show("interface, inconnus", front.unknown), ...show("Rust, manquants", missing), ...show("Rust, inutilisés", unused));
    lines.push(...show("interface, valeurs différentes de l'anglais", front.suspicious));
    lines.push(...show("recherche, phrases mal comprises", await misread(lang as Lang)));
  }
  console.log(lines.join("\n"));
});

it.runIf(import.meta.env.VITE_RUST_TEXTS)("textes de Rust, anglais et français", () => {
  console.log(`@@${JSON.stringify(Object.fromEntries(texts))}@@`);
});
