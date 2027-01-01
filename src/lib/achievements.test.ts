import { afterEach, describe, expect, it } from "vitest";
import { rarityStore, storeName, withStore } from "./achievements";
import { setLang } from "./i18n";

describe("boutique des succès", () => {
  afterEach(() => setLang("fr"));

  it("nomme la boutique", () => {
    expect(storeName("steam")).toBe("Steam");
    expect(storeName("gog")).toBe("GOG");
    expect(storeName("epic")).toBe("Epic Games");
  });

  it("dit « coché à la main », mais garde Steam comme source de la rareté", () => {
    expect(storeName("manual")).toBe("coché à la main");
    expect(rarityStore("manual")).toBe("Steam");
    expect(rarityStore("gog")).toBe("GOG");
    expect(rarityStore("epic")).toBe("Epic Games");
  });

  it("ajoute la boutique après le texte", () => {
    expect(withStore("The Witcher", "gog")).toBe("The Witcher · GOG");
    setLang("en");
    expect(withStore("Portal 2", "steam")).toBe("Portal 2 · Steam");
  });
});
