import type { Theme } from "./api";

export type ThemeFamily = "classic" | "dark" | "light";

export const THEME_FAMILIES: readonly { id: ThemeFamily; themes: readonly Theme[] }[] = [
  { id: "classic", themes: ["dark", "light", "system", "oled", "contrast"] },
  { id: "dark", themes: ["dusk", "abyss", "grove", "ember", "velvet", "arcade", "phosphor"] },
  { id: "light", themes: ["mist", "lagoon", "sorbet", "citrus", "cartridge"] },
];

export function previewCovers(games: readonly { coverUrl: string | null; hidden: boolean; playtimeMinutes: number | null }[], count: number): string[] {
  return games
    .filter((g) => g.coverUrl && !g.hidden)
    .sort((a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0))
    .slice(0, count)
    .map((g) => g.coverUrl as string);
}
