import { PLATFORM_LABEL, type AchievementStore } from "./api";
import { t } from "./i18n";

/** Nom de la boutique d'un succès (« Steam », « GOG », « Epic Games »), dans la langue affichée. */
export const storeName = (store: AchievementStore) => (store === "manual" ? t.fiche.achievements.byHand : PLATFORM_LABEL[store]);

export const rarityStore = (store: AchievementStore) => PLATFORM_LABEL[store === "manual" ? "steam" : store];

/** Texte suivi de sa boutique : « Hades · GOG ». Sert dans la Vitrine, où les boutiques se mêlent. */
export const withStore = (text: string, store: AchievementStore) => `${text} · ${storeName(store)}`;
