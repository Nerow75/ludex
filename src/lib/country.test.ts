import { afterEach, describe, expect, it } from "vitest";
import { countryName, countryOptions } from "./country";
import { setLang } from "./i18n";

afterEach(() => setLang("fr"));

describe("pays des prix", () => {
  it("noms dans la langue de l'interface, triés sans se soucier des accents", () => {
    expect(countryOptions(["US", "FR", "EG", "DE", "ES"]).map((c) => c.name)).toEqual(["Allemagne", "Égypte", "Espagne", "États-Unis", "France"]);
    setLang("en");
    expect(countryOptions(["US", "FR", "DE"]).map((c) => c.code)).toEqual(["FR", "DE", "US"]);
    expect(countryName("BR")).toBe("Brazil");
  });
});
