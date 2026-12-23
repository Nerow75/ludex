export const MEMO_LIMIT = 50_000;
const FEW = 64;

export function memo<T>(make: (text: string) => T, limit = MEMO_LIMIT): (text: string) => T {
  const known = new Map<string, T>();
  return (text) => {
    const found = known.get(text);
    if (found !== undefined) return found;
    const made = make(text);
    if (known.size >= limit) known.clear();
    known.set(text, made);
    return made;
  };
}

export function firstOf<T>(list: readonly T[], n: number, compare: (a: T, b: T) => number): T[] {
  if (n >= Math.min(list.length, FEW)) return [...list].sort(compare).slice(0, n);
  const best: T[] = [];
  if (n <= 0) return best;
  for (const item of list) {
    if (best.length === n && compare(item, best[n - 1]) >= 0) continue;
    let at = best.length;
    while (at > 0 && compare(item, best[at - 1]) < 0) at--;
    best.splice(at, 0, item);
    if (best.length > n) best.pop();
  }
  return best;
}
