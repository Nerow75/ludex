export type PackValue = string | ((...args: never[]) => string) | readonly PackValue[] | Pack;
export interface Pack {
  readonly [key: string]: PackValue;
}

const isTable = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export function overlay<T>(base: T, pack: unknown): T {
  if (typeof base === "string") return typeof pack === "string" && pack.trim() ? (pack as T) : base;
  if (typeof base === "function") return typeof pack === "function" && pack.length === base.length ? (pack as T) : base;
  if (Array.isArray(base)) return Array.isArray(pack) && pack.length === base.length ? (base.map((value, i) => overlay(value, pack[i])) as T) : base;
  if (!isTable(base) || !isTable(pack)) return base;
  const translated = new Map(Object.entries(pack));
  return Object.fromEntries(Object.entries(base).map(([key, value]) => [key, overlay(value, translated.get(key))])) as T;
}
