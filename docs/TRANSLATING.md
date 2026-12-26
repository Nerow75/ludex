# Translating Ludex

French and English are written by hand. **Every other language was translated by an AI and has not been reviewed by a native speaker yet.** If something reads wrong in your language, please fix it: one line is already a real help.

## Fix a text

1. Open the folder of your language in [`src/locales`](../src/locales), for example `src/locales/de`. Each file is a part of the app:
   - `common.ts`: words used everywhere (platforms, durations, sorting)
   - `library.ts`: the library, search, collections
   - `app.ts`: menus, title bar, messages
   - `fiche.ts`: the page of a game
   - `settings.ts`: settings, first launch, about
   - `activity.ts`: history, recap, stats
   - `extras.ts`: news, wishlist, screenshots and the rest
   - `search.ts`: words the search understands, never displayed. Add the words you would type, separated by commas; `*` at the end of a word accepts any ending
2. Error messages, Windows notifications and the tray menu are in `src-tauri/locales/<language>.json`: the English text on the left, the translation on the right.
3. Click the pencil on GitHub, change the text, and propose the change. You don't need to install anything.

Not at ease with GitHub? [Open an issue](https://github.com/Nerow75/ludex/issues/new) with the wrong text and the right one.

## Rules

- Only change what is between quotes. Keep the names on the left of the `:` as they are.
- Keep `${title}`, `{title}` or `{0}`: Ludex puts a value there. You may move them in the sentence.
- Plurals: `pl(n, { one: "…", few: "…", many: "…", other: "…" })` in the `.ts` files, `{ "one": "…", "other": "…" }` in the `.json` file. Only write the forms your language has.
- Keep product names (Steam, GOG, Discord…) and paths as they are.
- Speak to the player the way games do in your language, simply and briefly. Buttons are short.
- Never use the em dash.
- A missing text shows up in English: better to leave it out than to guess.

## Add a language

1. Add it to `src/locales/languages.ts` and to the `languages!` list of `src-tauri/src/i18n.rs` (code, Steam name, Windows language number, plural rule).
2. Create `src/locales/<code>/` on the model of `src/locales/en/`, and `src-tauri/locales/<code>.json`.
3. `VITE_LANG=<code> npm run locales` lists what is missing, and the texts whose values differ from the English ones.
4. `npm test` and `cd src-tauri && cargo test i18n` must pass.

Right-to-left languages (Arabic, Hebrew) are not supported by the interface yet.

## En français

Le français et l'anglais sont écrits à la main, les autres langues par une IA, sans relecture par une personne dont c'est la langue. Pour corriger : le dossier de ta langue dans `src/locales`, et `src-tauri/locales/<langue>.json` pour les messages d'erreur et les notifications. Un texte absent s'affiche en anglais.
