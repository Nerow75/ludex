import { afterEach, describe, expect, it } from "vitest";
import type { Gift } from "./api";
import { fromElsewhere, giftLabel, giftMeta, giftToast, shopLabel } from "./giveaways";
import { setLang } from "./i18n";

afterEach(() => setLang("fr"));

const offert = (champs: Partial<Gift> = {}): Gift => ({
  id: "steam:1",
  title: "Lone Ruin",
  shop: "steam",
  end: Date.parse("2027-01-04T18:00:00Z") / 1000,
  imageUrl: null,
  owned: null,
  ...champs,
});

describe("jeux offerts", () => {
  it("nomme chaque boutique", () => {
    expect(shopLabel("gog")).toBe("GOG");
    expect(shopLabel("drmfree")).toBe("Sans DRM");
    setLang("en");
    expect(shopLabel("drmfree")).toBe("DRM-free");
  });

  it("dit jusqu'à quand le jeu est offert, ou que la date est inconnue", () => {
    expect(giftMeta(offert())).toBe("Gratuit jusqu'au 4 janvier");
    expect(giftMeta(offert({ end: null }))).toBe("Date de fin inconnue");
  });

  it("nomme la carte en entier", () => {
    expect(giftLabel(offert({ shop: "itch", owned: "itch:x" }))).toBe("Lone Ruin, itch.io, Gratuit jusqu'au 4 janvier, déjà à toi");
  });

  it("cite GamerPower seulement hors de Steam", () => {
    expect(fromElsewhere([])).toBe(false);
    expect(fromElsewhere([offert()])).toBe(false);
    expect(fromElsewhere([offert(), offert({ shop: "gog" })])).toBe(true);
  });

  it("annonce un jeu, puis plusieurs", () => {
    expect(giftToast([])).toBeNull();
    expect(giftToast([offert({ shop: "gog" })])).toEqual({ title: "Offert sur GOG : Lone Ruin", detail: "À récupérer dans Découvrir, Jeux offerts." });
    expect(giftToast(["A", "B", "C", "D"].map((title) => offert({ title })))).toEqual({ title: "4 jeux offerts", detail: "A, B, C et 1 autre. À récupérer dans Découvrir, Jeux offerts." });
  });
});
