export function fittingItems(widths: readonly number[], gap: number, available: number, more: number, active: number): number[] {
  const all = widths.map((_, i) => i);
  const total = widths.reduce((sum, w) => sum + w, 0) + Math.max(0, widths.length - 1) * gap;
  if (total <= available) return all;
  const shown: number[] = [];
  let used = more;
  for (const i of all) {
    if (used + widths[i] + gap > available) break;
    shown.push(i);
    used += widths[i] + gap;
  }
  if (active < 0 || active >= widths.length || shown.includes(active)) return shown;
  while (shown.length > 1 && used + widths[active] + gap > available) used -= widths[shown.pop()!] + gap;
  return [...shown, active];
}

export const LETTERS_MIN = 60;
export const JUMP_LETTERS: readonly string[] = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

export function titleLetter(title: string): string {
  const first = title.replace(/[®™©]/g, "").trim().normalize("NFD").charAt(0).toUpperCase();
  return first >= "A" && first <= "Z" ? first : "#";
}

export function firstByLetter<T extends { title: string }>(games: readonly T[]): Map<string, T> {
  const found = new Map<string, T>();
  for (const g of games) {
    const letter = titleLetter(g.title);
    if (!found.has(letter)) found.set(letter, g);
  }
  return found;
}

export const zeros = (text: string): string => text.replace(/\d/g, "0");

export const widthKey = (count: string, label: string | null): string => `${label === null ? "" : `${label} `}${zeros(count)}`;
