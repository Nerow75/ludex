// Notes de version (`docs/releases/<x.y.z>.md`) découpées pour le panneau « Quoi de neuf » :
// fonctions pures. Seules les formes utilisées dans ces fichiers sont lues : titres `###`, puces,
// paragraphes, **gras**, `code` et [liens](…), dont seul le texte est gardé.
import type { Lang } from "./i18n";

export interface NoteSpan {
  text: string;
  style?: "strong" | "code";
}
export type NoteBlock =
  | { kind: "title"; spans: NoteSpan[] }
  | { kind: "text"; spans: NoteSpan[] }
  | { kind: "list"; items: NoteSpan[][] };

const heading = (lang: Lang) => (lang === "fr" ? "## Français" : "## English");

/** Texte d'une ligne, découpé en morceaux simples, en gras ou en code. */
export function noteSpans(line: string): NoteSpan[] {
  const plain = line.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  return plain
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
    .filter(Boolean)
    .map((part): NoteSpan => {
      if (/^\*\*[^*]+\*\*$/.test(part)) return { text: part.slice(2, -2), style: "strong" };
      if (/^`[^`]+`$/.test(part)) return { text: part.slice(1, -1), style: "code" };
      return { text: part };
    });
}

/** Lignes de la partie écrite dans `lang` (tout le texte si le fichier n'est pas partagé en langues). */
function section(markdown: string, lang: Lang): string[] {
  const lines = markdown.split(/\r?\n/).map((l) => l.trimEnd());
  const start = lines.indexOf(heading(lang));
  if (start < 0) return lines.filter((l) => !l.startsWith("## "));
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return end < 0 ? rest : rest.slice(0, end);
}

/**
 * Nouveautés à afficher dans `lang`. Ce qui précède la première puce ou le premier `###` est écarté :
 * ce sont les consignes d'installation de la page GitHub, inutiles une fois Ludex à jour.
 */
export function releaseNotes(markdown: string, lang: Lang): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  // Dernier texte ouvert : une ligne qui suit sans ligne vide le continue.
  let open: string[] | null = null;
  const texts: { block: NoteBlock; lines: string[] }[] = [];
  const start = (block: NoteBlock, text: string) => {
    open = [text];
    texts.push({ block, lines: open });
  };
  for (const line of section(markdown, lang)) {
    const last = blocks[blocks.length - 1];
    if (!line.trim()) {
      open = null;
    } else if (line.startsWith("### ")) {
      const block: NoteBlock = { kind: "title", spans: [] };
      blocks.push(block);
      start(block, line.slice(4));
      open = null;
    } else if (/^[-*] /.test(line)) {
      const list = last?.kind === "list" ? last : { kind: "list" as const, items: [] };
      if (list !== last) blocks.push(list);
      start(list, line.slice(2));
    } else if (open) {
      (open as string[]).push(line.trim());
    } else {
      const block: NoteBlock = { kind: "text", spans: [] };
      blocks.push(block);
      start(block, line.trim());
    }
  }
  for (const { block, lines } of texts) {
    const spans = noteSpans(lines.join(" "));
    if (block.kind === "list") block.items.push(spans);
    else block.spans = spans;
  }
  const first = blocks.findIndex((b) => b.kind !== "text");
  return first < 0 ? blocks : blocks.slice(first);
}
