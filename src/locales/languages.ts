export const LANGUAGES = {
  fr: { name: "Français", locale: "fr-FR" },
  en: { name: "English", locale: "en-US" },
  "zh-CN": { name: "简体中文", locale: "zh-CN" },
  ru: { name: "Русский", locale: "ru-RU" },
  es: { name: "Español", locale: "es-ES" },
  "pt-BR": { name: "Português (Brasil)", locale: "pt-BR" },
  de: { name: "Deutsch", locale: "de-DE" },
  ja: { name: "日本語", locale: "ja-JP" },
  ko: { name: "한국어", locale: "ko-KR" },
  pl: { name: "Polski", locale: "pl-PL" },
  tr: { name: "Türkçe", locale: "tr-TR" },
  "zh-TW": { name: "繁體中文", locale: "zh-TW" },
  it: { name: "Italiano", locale: "it-IT" },
  uk: { name: "Українська", locale: "uk-UA" },
  th: { name: "ไทย", locale: "th-TH-u-ca-gregory" },
  cs: { name: "Čeština", locale: "cs-CZ" },
  hu: { name: "Magyar", locale: "hu-HU" },
  nl: { name: "Nederlands", locale: "nl-NL" },
  sv: { name: "Svenska", locale: "sv-SE" },
  vi: { name: "Tiếng Việt", locale: "vi-VN" },
} as const;

export type Lang = keyof typeof LANGUAGES;
