import { MAX_CARD_NAME, type Profile } from "./api";

export const CATS = ["mint", "ginger", "night", "snow", "rose", "violet", "sky", "gold"] as const;
export type Cat = (typeof CATS)[number];
export const PHOTO = "photo";

export const NO_PROFILE: Profile = { name: "", avatar: CATS[0], photo: null };

export const isCat = (value: string): value is Cat => (CATS as readonly string[]).includes(value);

export const shownCat = (avatar: string): Cat => (isCat(avatar) ? avatar : CATS[0]);

export const shownPhoto = (profile: Profile): string | null => (profile.avatar === PHOTO ? profile.photo : null);

export const cleanName = (raw: string): string => [...raw.replace(/\s+/g, " ").trim()].slice(0, MAX_CARD_NAME).join("");

export const sameProfile = (a: Profile, b: Profile): boolean => cleanName(a.name) === cleanName(b.name) && a.avatar === b.avatar;

export const hasProfile = (profile: Profile): boolean => profile.name !== "" || profile.avatar !== CATS[0];
