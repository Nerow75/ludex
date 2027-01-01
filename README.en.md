<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo/ludex-lockup.svg">
    <img src="assets/logo/ludex-lockup-light.svg" alt="Ludex" height="64">
  </picture>
</h1>

[Français](README.md) · **English**

Ludex brings the games installed on your Windows PC into a single library, whatever their launcher, and starts them with one click or one controller button. It reads what the launchers already keep on disk: no account to link, no password, nothing to set up.

![Ludex "For you" home: "Tonight" banner with Terraria, games to jump back into and ideas by mood](docs/captures/en/pour-toi.png)

## Principles

- **Local reading**: Ludex reads the files and registry entries of the installed launchers, read only. A game is always started by its own launcher (or by its executable when it has none).
- **No account required**: the library is read without signing in to Steam, Epic, GOG or anything else. Only the "Not installed" section and GOG and Epic achievements can use, if you choose, your GOG or Epic Games account (off by default, sign-in on the store's own page: Ludex never sees your password) or your Steam Web API key. The online space (profile, friends, guides, reviews) is optional too.
- **No telemetry**: no usage statistics, no crash report sent. The few public services contacted (images, game details, time to beat, updates) are listed below, with what is sent to them.
- **Your data stays with you**: favorites, collections, notes, measured playtime and settings live in `%APPDATA%\com.ludex.app`. Ludex keeps one copy a day (the last 7), and you can export them to an archive to move to another PC. Coming from Playnite? Ludex brings over your playtime, statuses and favorites.

## Supported launchers

| Source | What Ludex reads |
| --- | --- |
| Steam | Steam libraries, playtime, achievements, screenshots, collections, Workshop mods |
| Epic Games | Manifests of installed games |
| GOG | Registry, GOG Galaxy playtime |
| Ubisoft Connect | Registry |
| EA app | Game folders (install manifests) |
| Battle.net | Game folders |
| Rockstar Games Launcher | Registry |
| Xbox and Microsoft Store | Installed game packages |
| Riot Games | Riot Client files |
| Amazon Games | The app's local database (read only) |
| itch.io | The app's local database (read only) |
| Heroic Games Launcher | The app's files (Epic, GOG, Amazon and manually added games), playtime |
| Minecraft | Minecraft Launcher, Prism Launcher and Modrinth instances (with their playtime), CurseForge and ATLauncher instances |
| HoYoPlay | Registry (Genshin Impact, Honkai: Star Rail, Zenless Zone Zero…) |
| Wargaming Game Center | Records of installed games |
| Humble App, IndieGala, Game Jolt, Plarium Play, DMM Game Player, Nexon Launcher, Viveport | The app's list of installed games |
| STOVE | Records of installed games, installed programs |
| Gameforge | Installed programs (Ludex opens the game's page in the client) |
| Google Play Games | Shortcuts made by the app |
| Legacy Games, Big Fish Games, Arc, WeGame | Registry |
| Meta Quest Link (Oculus) | Library manifests |
| GeForce NOW | Game shortcuts made by the app |
| Moonlight | Games of the PCs paired with the app |
| Emulation | Over 80 emulators (RetroArch, Dolphin, PCSX2, Ryujinx, MAME, Xenia, shadPS4, Vita3K, ScummVM, DOSBox…) and over 80 consoles and computers, ROM folders from their settings, from LaunchBox, RetroBat, EmuDeck and ES-DE, or chosen in Settings |
| Other | "Jeux" or "Games" folders on your drives, folders picked in Settings (versions of the same game grouped), files, shortcuts and folders dropped on the window, FiveM, RedM, Roblox, Ankama games, online games without a store (Guild Wars 2, Path of Exile, Escape from Tarkov, Final Fantasy XIV, Star Citizen, War Thunder, Warframe, osu!…) |

## Main features

- Library as a grid or a list, sorting, filters by launcher, genre, tag and mood, typo-tolerant search ("gta5", "fm20", "rocet") that also understands a phrase ("short rpg never played", "like Hades").
- A game found on several launchers or consoles gets a single card: you choose which version to launch, and you can separate or group by hand.
- Collections, by hand or automatic: pick criteria (genre, time to beat, play history, status, launcher, tag…) and the collection keeps itself up to date, for example "RPGs of 20 h or less, never launched".
- "For you" home: tonight's game, games to resume, ideas by mood, backlog of games never started.
- A page for every game: playtime, sessions, Steam, GOG and Epic achievements (ticked by hand for other stores), advice for reaching 100%, screenshots, saves, system requirements compared with your PC, news, mods, performance.
- Your own images on every game (cover, background, logo): file, paste, drag and drop, crop, screenshots, or images suggested by Steam and, with your free key, SteamGridDB.
- Playtime measured by Ludex for launchers that don't keep it (Epic, Ubisoft, Riot, Xbox…), even for games launched outside Ludex while Ludex is open, correctable by hand, history, journal, weekly, monthly and yearly recap, stats.
- Automatic save backups at the end of a session (locations from the community Ludusavi database, and emulator folders), backups you can name and keep, and restore.
- Couch mode for the TV, fully usable with a controller, search and filters included.
- Reviews: a score per category, a short text, and an image to share (story or post), made on your PC.
- Optional Discord status: the current game, its cover and the elapsed time, off by default.
- Quick search from anywhere (Alt+Space by default), tray icon, Jump List and desktop shortcuts.
- Storage: space used by games on each drive and games to uninstall.
- Steam wishlist with sale alerts and end dates, without an account; with your free GG.deals key, the best price among the other official stores and, shown apart, among key resellers, for your wishlist and for any game you search.
- Discover: games you don't own, picked for your taste, with the reason ("Because you like Hades"), reviews, price and one-click wishlisting. Nothing is asked of Steam until you agree.
- Paid games given away right now on Steam, GOG, Ubisoft, EA, Battle.net and itch.io, with no affiliate link added.
- "Friends": compare your library with a friend through a file you send each other (games in common, playtime, achievements), without an account or a server, or create an optional profile, by invitation, to meet online and share your guides and reviews, with spoilers hidden.
- This week's free games on the Epic Games Store (current and upcoming), with a notification for each new batch; Ludex never claims the game for you.
- "Not installed": games you own that aren't on this PC. Steam without an account (games already launched on your account, or all of them with an optional Web API key), GOG and Epic Games through optional accounts, Ubisoft, Amazon Games and itch.io from the list their app keeps on this PC; installed by the store's app that Ludex opens, or by GOG's official installer. EA, Battle.net and Xbox aren't covered.
- Seventeen themes, from the Ludex dark one to the most colorful (Abyss, Arcade, Sorbet, Citrus…), five accent colors, custom themes built from a game if you like, interface in English, French and eighteen AI-translated languages ([fix a text](docs/TRANSLATING.md)).

<table>
  <tr>
    <td width="50%"><img src="docs/captures/en/bibliotheque.png" alt="All games in a grid: covers, achievement progress and launcher filters"><br><sub>Library grid, filters by launcher, genre, tag and mood</sub></td>
    <td width="50%"><img src="docs/captures/en/fiche.png" alt="Hades game page, Overview tab: playtime, achievements, time to beat, size and tags"><br><sub>Game page (Overview tab)</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/en/mode-canape.png" alt="Couch mode: large covers in rows over the selected game's artwork"><br><sub>Couch mode for the TV, with a controller</sub></td>
    <td width="50%"><img src="docs/captures/en/statistiques.png" alt="Stats: hours and achievements per month, most played games, playtime by launcher"><br><sub>Play stats</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/en/vitrine.png" alt="Steam and GOG achievements showcase: rarest achievements, games at 100% and latest unlocks"><br><sub>Steam and GOG achievements showcase</sub></td>
    <td width="50%"><img src="docs/captures/en/theme-clair.png" alt="Terraria game page in the light theme"><br><sub>Light theme</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/en/recherche-rapide.png" alt="Quick search: floating window suggesting Stardew Valley and Stray after typing “st”"><br><sub>Quick search (Alt+Space)</sub></td>
  </tr>
</table>

<sub>Example library: playtime and achievements are made up. Game artwork belongs to its publishers.</sub>

## Installation

1. Download `Ludex_<version>_x64-setup.exe` from the [latest release](https://github.com/Nerow75/ludex/releases/latest).
2. Run it. Ludex installs for your Windows account only (in `%LOCALAPPDATA%\Ludex`), without administrator rights.
3. **SmartScreen**: the installer isn't signed yet, so Windows may show "Windows protected your PC". Click **More info**, then **Run anyway**. The warning fades as the file gets downloaded more.

Requirements: 64-bit Windows 10 or 11, with WebView2 (built into Windows 11, downloaded from Microsoft by the installer if missing).

### Updates

Ludex checks for new versions 8 seconds after it opens, then every 12 hours. When one is available, a message offers "Install and restart": the installer is downloaded from the GitHub releases, its signature is checked, then Ludex restarts. Nothing is installed until you click.

To try new features earlier, turn on "Get beta versions" in Settings > About. Without that choice, a stable version only offers stable versions, and a beta version offers the next betas.

## Shortcuts

### Keyboard

| Key | Action |
| --- | --- |
| Type anywhere, Ctrl+K | Search |
| Arrows | Move |
| Enter | Play |
| Space | Open or close the game page |
| Esc | Close, clear the search |
| Ctrl+D | Favorite |
| Ctrl+N | Add games |
| Menu key, Shift+F10 | Game menu |
| Ctrl+1 to Ctrl+9 | Switch section |
| Ctrl and +, Ctrl and -, Ctrl and 0 | Make the text bigger, smaller or normal |
| Ctrl+, | Settings |
| F5 | Rescan the launchers |
| F11 | Couch mode |
| Alt+Space | Quick search, even with Ludex in the background (can be changed) |

### Controller

| Button | Action |
| --- | --- |
| D-pad, left stick | Move |
| A | Play |
| X | Game page |
| Y | Favorite |
| B | Back |
| LB, RB | Previous or next section |
| LT, RT | Previous or next filter |
| View | Next sort |
| Menu | Game menu |
| View + Menu | Couch mode |
| View, in couch mode | Search and filters |

## Privacy

Ludex sends no telemetry and only creates an online profile if you ask for one. It only contacts the services below, without any identifier (except the online space, the GOG and Epic Games accounts, the Steam Web API key, the SteamGridDB key and the GG.deals key, optional and off by default), always straight from your PC (no Ludex server in between, except the online space if you use it). Each service sees your IP address, as with any connection. The request-by-request detail is in [PRIVACY.en.md](PRIVACY.en.md).

| Service | Why | What is sent |
| --- | --- | --- |
| `github.com`, `api.github.com` (beta versions only) | Ludex updates | Nothing (reads the latest version, then downloads the installer) |
| `raw.githubusercontent.com` | Ludusavi save database | Nothing (downloads the list, once a week at most) |
| `api.github.com`, `raw.githubusercontent.com` | Emulated game covers ([libretro-thumbnails](https://github.com/libretro-thumbnails)) | Console name, then the address of the matching cover |
| `raw.githubusercontent.com` | Images of the interactive maps, when a map is first opened | The game's Steam number and the level name, in the image address |
| `raw.githubusercontent.com` | Genre, year and studio of emulated games ([libretro-database](https://github.com/libretro/libretro-database)) | Console name |
| `www.wikidata.org`, `fr.wikipedia.org`, `en.wikipedia.org` | Description of emulated games | Titles and consoles of those games |
| `store.steampowered.com` | Covers, system requirements | Titles of games that need artwork, Steam numbers (appids) |
| `api.steampowered.com` | Game details, suggested images, tags, news, achievement lists and rarity, mods, wishlist and its prices, games given away on Steam, Discover ideas (after you agree) | Steam numbers of games and mods, title or searched text, language and country; for Discover, the genres you like |
| `displaycatalog.mp.microsoft.com` | Covers of games not on Steam | Titles of those games |
| `howlongtobeat.com` | Time to beat | Game titles |
| `store-site-backend-static.ak.epicgames.com` | Epic free games | Language and country only |
| [GamerPower](https://www.gamerpower.com) (`www.gamerpower.com`) | Games given away by GOG, Ubisoft, EA, Battle.net, itch.io | Nothing (the same list for everyone) |
| Steam, Microsoft Store and Epic CDNs | Covers, artwork, thumbnails, Steam video clips | The address of each image or clip |
| GOG (`auth.gog.com`, `embed.gog.com`, `api.gog.com`, `gameplay.gog.com`), only with the account connected | GOG games not installed, installer, GOG achievements | GOG's tokens (encrypted on your PC), GOG game numbers |
| Epic Games (`*.epicgames.com`), only with the account connected | Epic games not installed, Epic achievements | Epic's tokens (encrypted on your PC), account and game numbers |
| Steam Web API (`api.steampowered.com`), only with a key saved | Full list of owned Steam games, community achievement guides | Your Web API key (encrypted on your PC), the account's Steam ID, the games' Steam numbers |
| [SteamGridDB](https://www.steamgriddb.com) (`www.steamgriddb.com`, `cdn2.steamgriddb.com`), only with a key saved | Suggested images for a game | Your key (encrypted on your PC), game title or searched text |
| [GG.deals](https://gg.deals) (`api.gg.deals`), only with a key saved | Prices of wishlist and searched games, official stores and key resellers | Your key (encrypted on your PC), Steam numbers of these games |
| [Ludex online space](https://ludex.a-nerow.fr/en/) (`ludex.a-nerow.fr`), only if you use it | Profile, friends, player guides and reviews | Nickname, the figures you share, guides, reviews you publish, title of the game whose page or guides you open |

Never sent: Windows user name, folder paths, Steam account identifier (except with the optional Web API key), playtime (except what you share in the online space), favorites, notes, collections, contents of your files. The error log and the diagnostics report stay on your PC (the report is only copied when you click "Copy report" or "Copy message", and it is anonymized). "Report a problem" opens a GitHub page filled with a summary without folders or game titles, shown before it opens.

## Development

Requirements: Node.js (LTS), stable Rust (2024 edition), and the [Tauri prerequisites for Windows](https://tauri.app/start/prerequisites/).

```powershell
npm install
npm run tauri dev
```

Checks (the same as CI):

```powershell
npx tsc --noEmit
npm test
npm run build
cd src-tauri
cargo clippy --all-targets -- -D warnings
cargo test
```

Architecture and conventions: see [CLAUDE.md](CLAUDE.md) (in French). Stack: Tauri 2 (Rust) in `src-tauri/`, React 19 and TypeScript in `src/`.

## Support Ludex

Ludex is free. If you want to help its development, you can make an optional donation on [Ko-fi](https://ko-fi.com/nerow). A donation unlocks nothing: every feature stays the same for everyone.

## License

Copyright © 2026 NRW.

Ludex is free software released under the GNU General Public License (GPL), version 3 or (at your option) any later version. Full text in [LICENSE](LICENSE).

## Notices

Ludex is an independent project. It isn't affiliated with any of the launchers or services mentioned (Valve, Epic Games, GOG, Ubisoft, Electronic Arts, Blizzard, Rockstar Games, Microsoft, Riot Games, Amazon, itch.io, Heroic, Mojang, HoYoverse, Wargaming, Humble Bundle, IndieGala, Legacy Games, Game Jolt, Meta, Big Fish Games, Arc Games, Plarium, Smilegate, DMM, Nexon, Gameforge, HTC, Google, Tencent, NVIDIA, Moonlight, CurseForge, Modrinth, HowLongToBeat, SteamGridDB, GamerPower, GG.deals, Discord…). Their names, logos and trademarks belong to their respective owners and are only used to show where each game comes from.

Launcher logos from [Simple Icons](https://simpleicons.org) (CC0) when available there. Save locations: [Ludusavi Manifest](https://github.com/mtkennerly/ludusavi-manifest). Time to beat: [HowLongToBeat](https://howlongtobeat.com). Emulated game covers: [libretro-thumbnails](https://github.com/libretro-thumbnails). Emulated game details: [libretro-database](https://github.com/libretro/libretro-database) (CC BY-SA 4.0), [Wikidata](https://www.wikidata.org) (CC0) and [Wikipedia](https://en.wikipedia.org) (CC BY-SA 4.0). Arcade game names: [ES-DE](https://es-de.org) (MIT), from [MAME](https://www.mamedev.org) and [FinalBurn Neo](https://github.com/finalburnneo/FBNeo). Interactive maps: images and names © their publishers, not covered by the GPL, details in [src/maps](src/maps/README.md) and [game_maps](src-tauri/src/game_maps/LICENCES.md).
