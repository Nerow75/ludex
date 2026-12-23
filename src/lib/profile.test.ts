import { describe, expect, it } from "vitest";
import { MAX_CARD_NAME, type Profile } from "./api";
import { CATS, cleanName, hasProfile, isCat, NO_PROFILE, PHOTO, sameProfile, shownCat, shownPhoto } from "./profile";

const profil = (fields: Partial<Profile> = {}): Profile => ({ ...NO_PROFILE, ...fields });

describe("shownCat", () => {
  it("le chat choisi, le premier pour une photo ou une valeur inconnue", () => {
    expect(shownCat("violet")).toBe("violet");
    expect(shownCat(PHOTO)).toBe(CATS[0]);
    expect(shownCat("licorne")).toBe(CATS[0]);
    expect(isCat(PHOTO)).toBe(false);
  });
});

describe("shownPhoto", () => {
  it("la photo seulement si elle est choisie", () => {
    expect(shownPhoto(profil({ avatar: PHOTO, photo: "ludex://photo" }))).toBe("ludex://photo");
    expect(shownPhoto(profil({ avatar: "rose", photo: "ludex://photo" }))).toBeNull();
    expect(shownPhoto(profil({ avatar: PHOTO }))).toBeNull();
  });
});

describe("cleanName", () => {
  it("retire les espaces en trop et coupe à la longueur permise, sans casser un emoji", () => {
    expect(cleanName("  Ana   la\tGrande ")).toBe("Ana la Grande");
    expect(cleanName("   ")).toBe("");
    expect([...cleanName("🦊".repeat(MAX_CARD_NAME + 5))]).toHaveLength(MAX_CARD_NAME);
  });
});

describe("sameProfile", () => {
  it("compare le pseudo nettoyé et l'image", () => {
    expect(sameProfile(profil({ name: "Ana" }), profil({ name: " Ana " }))).toBe(true);
    expect(sameProfile(profil({ name: "Ana" }), profil({ name: "Bob" }))).toBe(false);
    expect(sameProfile(profil(), profil({ avatar: "gold" }))).toBe(false);
  });
});

describe("hasProfile", () => {
  it("vrai dès qu'un pseudo ou une image est choisi", () => {
    expect(hasProfile(profil())).toBe(false);
    expect(hasProfile(profil({ name: "Ana" }))).toBe(true);
    expect(hasProfile(profil({ avatar: "night" }))).toBe(true);
  });
});
