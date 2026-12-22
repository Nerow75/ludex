export interface RustText {
  en: string;
  fr: string;
}

const SAMPLES = [21, 32, 43, 54, 65, 76];
const CALL = /\btr(?:_str)?!\(\s*"((?:[^"\\]|\\[^])*)"\s*,\s*"((?:[^"\\]|\\[^])*)"/g;
const TESTS = /\n#\[cfg\(test\)\]\s*(?:pub(?:\([^)]*\))? )?mod \w+ \{[^]*$/;

const unescape = (source: string): string =>
  source.replace(/\\(?:u\{([\da-fA-F_]+)\}|x([\da-fA-F]{2})|\n\s*|([^]))/g, (_, long?: string, short?: string, one?: string) => {
    const code = long ?? short;
    if (code) return String.fromCodePoint(parseInt(code.replace(/_/g, ""), 16));
    return one ? ({ n: "\n", r: "\r", t: "\t", "0": "\0" }[one] ?? one) : "";
  });

export function rustTexts(source: string): RustText[] {
  return [...source.replace(TESTS, "").matchAll(CALL)].map(([, fr, en]) => ({ fr: unescape(fr), en: unescape(en) }));
}

export function leaves(value: unknown, path = ""): Map<string, unknown> {
  if (typeof value !== "object" || value === null) return new Map([[path, value]]);
  return new Map(Object.entries(value).flatMap(([key, child]) => [...leaves(child, path ? `${path}.${key}` : key)]));
}

const numbers = (text: string) => [...new Set(text.match(/\d+/g) ?? [])].sort().join(" ");

function called(value: unknown): string | null {
  if (typeof value !== "function") return null;
  try {
    return String(value(...SAMPLES.slice(0, value.length)));
  } catch {
    return null;
  }
}

export interface PackReport {
  missing: string[];
  unknown: string[];
  suspicious: string[];
}

export function auditPack(en: unknown, pack: unknown): PackReport {
  const wanted = leaves(en);
  const given = leaves(pack);
  const report: PackReport = { missing: [], unknown: [], suspicious: [] };
  for (const [path, base] of wanted) {
    const value = given.get(path);
    if (value === undefined || typeof value !== typeof base) report.missing.push(path);
    else if (typeof base === "function" && base.length !== (value as { length: number }).length) report.missing.push(path);
    else {
      const [expected, found] = [called(base), called(value)];
      if (expected !== null && (found === null || numbers(expected) !== numbers(found))) report.suspicious.push(`${path} : ${expected} / ${found}`);
    }
  }
  for (const path of given.keys()) if (!wanted.has(path)) report.unknown.push(path);
  return report;
}
