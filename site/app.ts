import { PLATFORM_LABEL, type Platform } from "../src/lib/api";
import { THEME_FAMILIES } from "../src/lib/themes";

export const LAUNCHERS = (Object.keys(PLATFORM_LABEL) as Platform[]).filter((p) => p !== "emulation" && p !== "other");
export const THEMES = THEME_FAMILIES.flatMap((family) => family.themes).filter((theme) => theme !== "system");
