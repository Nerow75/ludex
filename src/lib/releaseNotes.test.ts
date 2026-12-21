import { describe, expect, it } from "vitest";
import { noteSpans, releaseNotes, type NoteBlock } from "./releaseNotes";

const files = import.meta.glob<string>("../../docs/releases/*.md", { query: "?raw", import: "default", eager: true });

const NOTES = `## Français

Télécharge l'installeur ci-dessous.

- **Accueil** : jeu du soir.
- Copie dans \`Documents\\Ludex\`,
  à la fin de chaque partie.

La liste est dans la [politique](https://exemple.fr/p).

## English

Download the installer.

### New
- **Home**: tonight's pick.
`;

describe("noteSpans", () => {
  it("sépare le gras, le code et le texte simple", () => {
    expect(noteSpans("**Stockage** : dans `D:\\Ludex`.")).toEqual([
      { text: "Stockage", style: "strong" },
      { text: " : dans " },
      { text: "D:\\Ludex", style: "code" },
      { text: "." },
    ]);
  });
  it("ne garde que le texte d'un lien", () => {
    expect(noteSpans("Voir [la page](https://exemple.fr).")).toEqual([{ text: "Voir la page." }]);
  });
  it("laisse tel quel un balisage incomplet ou du HTML", () => {
    expect(noteSpans("2 ** 3 <b>x</b> `")).toEqual([{ text: "2 ** 3 <b>x</b> `" }]);
  });
});

describe("releaseNotes", () => {
  it("garde la langue demandée, sans les consignes d'installation", () => {
    expect(releaseNotes(NOTES, "fr")).toEqual([
      {
        kind: "list",
        items: [
          [{ text: "Accueil", style: "strong" }, { text: " : jeu du soir." }],
          [{ text: "Copie dans " }, { text: "Documents\\Ludex", style: "code" }, { text: ", à la fin de chaque partie." }],
        ],
      },
      { kind: "text", spans: [{ text: "La liste est dans la politique." }] },
    ]);
  });
  it("lit les sous-titres", () => {
    expect(releaseNotes(NOTES, "en")).toEqual([
      { kind: "title", spans: [{ text: "New" }] },
      { kind: "list", items: [[{ text: "Home", style: "strong" }, { text: ": tonight's pick." }]] },
    ]);
  });
  it("lit de la même façon les fins de ligne de Windows", () => {
    expect(releaseNotes(NOTES.replace(/\n/g, "\r\n"), "fr")).toEqual(releaseNotes(NOTES, "fr"));
  });
  it("montre tout le texte sans langue ni puce", () => {
    expect(releaseNotes("Corrections.\n", "en")).toEqual([{ kind: "text", spans: [{ text: "Corrections." }] }]);
    expect(releaseNotes("", "fr")).toEqual([]);
  });
});

describe("fichiers de docs/releases", () => {
  const items = (blocks: NoteBlock[]) => blocks.flatMap((b) => (b.kind === "list" ? b.items : []));
  it.each(Object.entries(files))("%s a autant de puces en français qu'en anglais, sans balisage restant", (_, text) => {
    const fr = items(releaseNotes(text, "fr"));
    const en = items(releaseNotes(text, "en"));
    expect(fr.length).toBeGreaterThan(0);
    expect(en.length).toBe(fr.length);
    for (const span of [...fr, ...en].flat()) if (span.style !== "code") expect(span.text).not.toMatch(/\*\*|`|\]\(/);
  });
});
