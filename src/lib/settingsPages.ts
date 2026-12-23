import { remember, remembered } from "./library";

export const SETTINGS_PAGE_IDS = ["look", "accessibility", "general", "library", "accounts", "notifications", "data", "about"] as const;
export type SettingsPage = (typeof SETTINGS_PAGE_IDS)[number];

const PAGE_KEY = "settingsPage";

export const knownSettingsPage = (): SettingsPage => remembered(PAGE_KEY, SETTINGS_PAGE_IDS, "look");
export const rememberSettingsPage = (page: SettingsPage) => remember(PAGE_KEY, page);
