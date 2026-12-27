import { t } from "./i18n";
import { titleWords } from "./search";
import type { Section } from "./sections";
import type { SettingsPage } from "./settingsPages";

export interface Place {
  id: string;
  label: string;
  parent: string | null;
  words: string;
  settings?: SettingsPage;
}

type Words = typeof t.app.places.words;

const spot = (key: keyof Words, settings: SettingsPage, label: string): Place => ({ id: `set:${key}`, label, parent: t.settings.title, words: t.app.places.words[key], settings });

function settingsPlaces(): Place[] {
  const s = t.settings;
  return [
    spot("theme", "look", s.look.theme),
    spot("accent", "look", s.look.accent),
    spot("language", "look", s.look.language),
    spot("launchScreen", "look", s.look.launchScreen),
    spot("videoClips", "look", s.look.videoClips),
    spot("couchBackdrop", "look", s.look.couchBackdrop),
    spot("textSize", "accessibility", s.accessibility.textSize),
    spot("motion", "accessibility", s.accessibility.motion),
    spot("keys", "accessibility", s.accessibility.keys),
    spot("quick", "general", s.quick.title),
    spot("startup", "general", s.startup.launchAtStartup),
    spot("tray", "general", s.startup.keepInTray),
    spot("sources", "library", s.sources.title),
    spot("folders", "library", s.gameFolders.title),
    spot("emulation", "library", s.emulation.title),
    spot("hidden", "library", s.library.hidden),
    spot("discord", "accounts", s.discord.title),
    spot("stores", "accounts", s.stores.title),
    spot("country", "accounts", s.stores.country),
    spot("accounts", "accounts", s.accounts.title),
    spot("notifications", "notifications", s.notifications.title),
    spot("copies", "data", s.saves.auto),
    spot("place", "data", s.storage.title),
    spot("export", "data", s.data.export),
    spot("import", "data", s.data.import),
    spot("beta", "about", s.about.beta),
    spot("about", "about", s.about.title),
  ];
}

export function allPlaces(sections: readonly Section[]): Place[] {
  const words = t.app.places.screens as Record<string, string | undefined>;
  const screens = sections.flatMap((s): Place[] =>
    s.screens
      ? s.screens.map((screen) => ({ id: screen.id, label: screen.label, parent: s.label, words: words[screen.id] ?? "" }))
      : [{ id: s.id, label: s.label, parent: null, words: words[s.id] ?? "" }],
  );
  return [...screens, ...settingsPlaces()];
}

const wordsOf = (text: string) => titleWords(text.replace(/['’]/g, " "));

const DENSE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

const starts = (words: readonly string[], token: string) => words.some((w) => w.startsWith(token));

export function findPlaces(query: string, places: readonly Place[], limit = 3): Place[] {
  const tokens = wordsOf(query);
  if (!tokens.some((w) => w.length >= (DENSE.test(w) ? 2 : 3))) return [];
  const ranked = places.flatMap((place, order) => {
    const label = wordsOf(place.label);
    if (tokens.every((w) => starts(label, w))) return [{ place, order, rank: label[0].startsWith(tokens[0]) ? 0 : 1 }];
    const all = [...label, ...wordsOf(place.words), ...wordsOf(place.parent ?? "")];
    const own = [...label, ...wordsOf(place.words)];
    return tokens.every((w) => starts(all, w)) && tokens.some((w) => starts(own, w)) ? [{ place, order, rank: 2 }] : [];
  });
  return ranked.sort((a, b) => a.rank - b.rank || a.order - b.order).slice(0, limit).map((r) => r.place);
}
