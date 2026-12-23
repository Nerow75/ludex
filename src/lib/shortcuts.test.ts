import { describe, expect, it } from "vitest";
import { digitOf, textStep } from "./shortcuts";

const press = (key: string, code: string, altKey = false) => ({ key, code, altKey });

describe("digitOf", () => {
  it("lit la touche du clavier français, qui donne un signe sans Maj", () => {
    expect(digitOf(press("&", "Digit1"))).toBe(1);
    expect(digitOf(press("è", "Digit7"))).toBe(7);
  });

  it("lit le clavier américain et le pavé numérique", () => {
    expect(digitOf(press("3", "Digit3"))).toBe(3);
    expect(digitOf(press("4", "Numpad4"))).toBe(4);
  });

  it("se replie sur le caractère sans code de touche", () => {
    expect(digitOf(press("5", ""))).toBe(5);
  });

  it("laisse passer AltGr, qui écrit @, # ou [", () => {
    expect(digitOf(press("@", "Digit0", true))).toBeNull();
    expect(digitOf(press("#", "Digit3", true))).toBeNull();
  });

  it("ignore les autres touches", () => {
    expect(digitOf(press("k", "KeyK"))).toBeNull();
    expect(digitOf(press("F5", "F5"))).toBeNull();
  });
});

describe("textStep", () => {
  it("agrandit avec + ou =, au clavier comme au pavé numérique", () => {
    expect(textStep(press("=", "Equal"))).toBe("bigger");
    expect(textStep(press("+", "Equal"))).toBe("bigger");
    expect(textStep(press("+", "NumpadAdd"))).toBe("bigger");
  });

  it("réduit avec -", () => {
    expect(textStep(press("-", "Minus"))).toBe("smaller");
    expect(textStep(press("-", "NumpadSubtract"))).toBe("smaller");
  });

  it("revient à la taille normale avec 0", () => {
    expect(textStep(press("0", "Digit0"))).toBe("reset");
    expect(textStep(press("à", "Digit0"))).toBe("reset");
  });

  it("laisse le 6 du clavier français à la sixième section", () => {
    expect(textStep(press("-", "Digit6"))).toBeNull();
    expect(digitOf(press("-", "Digit6"))).toBe(6);
  });

  it("ne fait rien avec AltGr", () => {
    expect(textStep(press("}", "Equal", true))).toBeNull();
  });
});
