export type KeyPress = Pick<KeyboardEvent, "key" | "code" | "altKey">;

export function digitOf(e: KeyPress): number | null {
  if (e.altKey) return null;
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] ?? /^\d$/.exec(e.key)?.[0];
  return digit === undefined ? null : Number(digit);
}

export type TextStep = "bigger" | "smaller" | "reset";

export function textStep(e: KeyPress): TextStep | null {
  if (e.altKey) return null;
  const digit = digitOf(e);
  if (digit !== null) return digit === 0 ? "reset" : null;
  if (e.key === "+" || e.key === "=") return "bigger";
  return e.key === "-" || e.key === "_" ? "smaller" : null;
}
