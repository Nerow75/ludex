const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const OPENING = /^[\p{Ps}\p{Pi}]+$/u;

export interface Piece {
  text: string;
  spaced: boolean;
}

export function piecesOf(text: string, locale: string): Piece[] {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((word) => {
      if (!UNSPACED.test(word)) return [{ text: word, spaced: true }];
      const parts: string[] = [];
      let glued = false;
      for (const { segment, isWordLike } of new Intl.Segmenter(locale, { granularity: "word" }).segment(word)) {
        const opening = OPENING.test(segment);
        if (parts.length > 0 && (glued || (!isWordLike && !opening))) parts[parts.length - 1] += segment;
        else parts.push(segment);
        glued = opening;
      }
      return parts.map((part, i) => ({ text: part, spaced: i === 0 }));
    });
}

export function ellipsize(text: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text;
  let t = text;
  while (t.length > 1 && measure(`${t}…`) > width) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

export function wrapLines(text: string, width: number, max: number, measure: (text: string) => number, locale: string): string[] {
  const lines: Piece[] = [];
  let line: Piece | null = null;
  for (const piece of piecesOf(text, locale)) {
    if (!line) {
      line = piece;
      continue;
    }
    const longer: string = `${line.text}${piece.spaced ? " " : ""}${piece.text}`;
    if (measure(longer) <= width) line = { text: longer, spaced: line.spaced };
    else {
      lines.push(line);
      line = piece;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= max) return lines.map((l) => ellipsize(l.text, width, measure));
  const kept = lines.slice(0, max).map((l) => l.text);
  const rest = lines.slice(max).map((l) => `${l.spaced ? " " : ""}${l.text}`).join("");
  kept[max - 1] = ellipsize(`${kept[max - 1]}${rest}`, width, measure);
  return kept;
}
