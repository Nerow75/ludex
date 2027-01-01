# Privacy

[Français](PRIVACY.md) · **English**

Ludex is a local game launcher. It has no telemetry and asks for no account (the online space, the GOG and Epic Games accounts, the Steam Web API key, the SteamGridDB key and the GG.deals key are optional and off by default): no usage statistics, no crash report and no identifier of your PC is ever sent. This document lists everything Ludex contacts on the Internet and what it sends there. It is kept up to date from the code (version 0.4).

## What Ludex reads on your PC

On first launch, Ludex asks before looking for your games; until you agree, it opens no launcher file. To find your games, Ludex reads, read only, the files and registry keys of the installed launchers (Steam libraries, Epic manifests, the local databases of GOG Galaxy, Amazon Games and itch.io, files of Heroic, Minecraft, Wargaming, Humble, IndieGala, Game Jolt, Plarium Play, STOVE, DMM, Nexon, Viveport, CurseForge and Modrinth, Ubisoft, Rockstar, Xbox, HoYoPlay, WeGame and Moonlight registry entries…, the list of installed programs, GeForce NOW and Google Play Games shortcuts in the Start menu and on the desktop), the "Jeux" or "Games" folders on your drives, the settings of installed emulators and of LaunchBox, RetroBat, EmuDeck and ES-DE (game folders and game list only) and known save folders. For emulated games, Ludex reads file names and, to recognize the console and the title, a few header bytes of a disc or the small info file shipped with the game; never the rest of a ROM, nor BIOS, firmware or keys. While it is open, Ludex also compares the list of running programs with your game folders, to track your sessions; it only keeps sessions of games in your library. None of this leaves your PC. To tick the interactive map of some games, it also reads their save when you open their page, read only: nothing from it is kept or sent, and a menu on the map lets you leave it out.

What Ludex writes stays in `%APPDATA%\com.ludex.app` (preferences, play history, their last 7 daily copies, your friends' cards, the last state of the online space, your nickname and profile picture, caches, error log) and, for save backups, in the folder you pick (`Documents\Ludex\Sauvegardes` by default).

## Services contacted

Every request goes straight from your PC to the service, over HTTPS, without cookies or identifiers. Each service sees your IP address and Ludex's `User-Agent` header (`Ludex (lanceur de jeux)`, with the version number for HowLongToBeat, plain `Ludex` for the save database), as with any connection. Redirects are refused for images, HowLongToBeat, news, system requirements, achievements, mods, the wishlist, game giveaways and GG.deals; they are followed for updates (GitHub release files), the save database, the cover search and Steam game details.

### Ludex updates

| Host | When | Sent |
| --- | --- | --- |
| `github.com` (then the GitHub file server it redirects to) | 8 s after opening, then every 12 h until a version is found; the installer is only downloaded after you click "Install and restart" | Nothing: fixed address `releases/latest/download/latest.json`; the Tauri updater's `User-Agent` |
| `api.github.com` | Only if you get beta versions (chosen in Settings, or a beta version is installed): at the same times, and when you change that setting (no redirects) | Nothing: reads the list of Ludex releases, then `latest.json` of the newest one on `github.com` |

### Save database

| Host | When | Sent |
| --- | --- | --- |
| `raw.githubusercontent.com` | At most once a week, after a scan | Nothing: downloads the [Ludusavi](https://github.com/mtkennerly/ludusavi-manifest) manifest; an unchanged manifest isn't downloaded again (`If-None-Match` with the tag GitHub gave) |

### Interactive maps

| Host | When | Sent |
| --- | --- | --- |
| `raw.githubusercontent.com` | When each map is first opened, then never again for that image (no redirects) | The address of the image in Ludex's repository: the game's Steam number and the level name. Neither the points nor what you ticked |

### Emulated game covers

| Host | When | Sent |
| --- | --- | --- |
| `api.github.com` | After a scan, for each console with emulated games, once a month at most (no redirects) | The console's repository name at [libretro-thumbnails](https://github.com/libretro-thumbnails) ("Nintendo_-_Game_Boy_Advance"): reads the list of covers |
| `raw.githubusercontent.com` | For a game whose name matches a cover in the list | The image address (console and cover name) |

### Emulated game details

| Host | When | Sent |
| --- | --- | --- |
| `raw.githubusercontent.com` | After a scan, for each console with emulated games, once a month at most (no redirects) | The name of the console's database at [libretro-database](https://github.com/libretro/libretro-database): the whole database is downloaded, then games are looked up on your PC |
| `www.wikidata.org` | After a scan, once per title (read again after six months if found, a month and a half otherwise), one request per second at most (no redirects) | The game title and its console's Wikidata number, then the numbers of the entries found |
| `fr.wikipedia.org`, `en.wikipedia.org` | When a game found on Wikidata has an article (no redirects) | The article title, to read its introduction |

### Steam (no account)

**Country for prices**: the country picked in Settings > Accounts and Discord, otherwise the one of the Windows region, read on your PC (two-letter code, for example `FR`). It goes with the price and giveaway requests to Steam, Epic Games and GG.deals. Other requests keep country `FR`.

| Host and address | When | Sent |
| --- | --- | --- |
| `store.steampowered.com/api/storesearch` | After a scan, for each non-Steam game without a cover | Game title, language, country `FR` |
| `store.steampowered.com/api/storesearch` | When "Not installed" opens, for each owned Ubisoft or Amazon Games title whose image isn't known (80 at most at a time, each title kept) | Game title, language, country `FR` |
| `api.steampowered.com/IStoreQueryService/SearchSuggestions` | When a game's "Images" window opens and at each search in it, to suggest images (every game, including emulated games and games added by hand) | Game title or the text you typed (100 characters at most), language, country for prices |
| `api.steampowered.com/IStoreQueryService/SearchSuggestions` | When you search for a game in the wishlist | The text you typed (one line, 100 characters at most), language, country for prices |
| `store.steampowered.com/api/appdetails` | When a game's Overview tab opens (system requirements, kept 30 days) | The game's Steam number (appid), language |
| `api.steampowered.com/IStoreBrowseService/GetItems` | Wishlist prices: once a day, and shortly after a known sale ends; never if you turn off "Track the prices of my wishlist" | Steam numbers of the wishlist games, language, country for prices |
| `api.steampowered.com/IStoreQueryService/Query` | "Discover" page, only after you agree on the page or in Settings: when it opens, once a day at most, six questions at most. When off, the saved ideas are erased from your PC | The numbers of the Steam genres of the games you like (for example "Roguelite", shown before you agree), language, country for prices. Never your games, your playtime or your account |
| `api.steampowered.com/IStoreBrowseService/GetItems` | When you stop on a game whose video clip isn't on this PC yet; never if you turn off "Video clips" | Steam number of the game, language `english`, country `FR` |
| `api.steampowered.com/IStoreBrowseService/GetItems` | After a scan (game details, image paths), kept 30 days; in a game's "Images" window, for the games found | Steam numbers of the games, language, country `FR` |
| `api.steampowered.com/IStoreService/GetTagList` | At most every 30 days | Language |
| `api.steampowered.com/ISteamNews/GetNewsForApp` | When a game page opens (if its news is over 6 h old), and once a day for "Playing" games | The game's Steam number |
| `api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp` | Showcase, achievement list and the game you're working to platinum, shown on Home, kept 7 days | The game's Steam number |
| `api.steampowered.com/IPlayerService/GetGameAchievements` | Achievements tab of a game whose store doesn't share your progress, Home if it's the game you want to platinum, or "Reveal" on a hidden achievement, kept 7 days; with the Epic account signed in: also after a scan, for your installed Epic games | The game's Steam number and language |
| `api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails` | Mods tab of a Steam game, kept 30 days | Numbers of the installed Workshop mods |

### Microsoft Store (no account)

| Host | When | Sent |
| --- | --- | --- |
| `displaycatalog.mp.microsoft.com` | After a scan or when "Not installed" opens, for a game without an image that isn't on Steam | Game title, then the number of the product found; market `FR`, language `fr-fr` |

### Epic free games (no account)

| Host | When | Sent |
| --- | --- | --- |
| `store-site-backend-static.ak.epicgames.com/freeGamesPromotions` | When the "Wishlist" section opens, and in the background (every 6 h at most, shortly after an offer starts or ends) if the "Free games on Epic" notification is on | Ludex language (`fr` or `en-US`) and country for prices; nothing else |

### Games given away by other stores (no account)

| Host | When | Sent |
| --- | --- | --- |
| `api.steampowered.com/IStoreQueryService/Query` | At the same moments as Epic free games (every 6 h at most) | Nothing about you: the question "which paid games are given away right now", language, country for prices |
| `www.gamerpower.com/api/giveaways` | At the same moments | Nothing: a fixed address, the same for everyone |

[GamerPower](https://www.gamerpower.com) is an independent site that keeps the list of games given away (GOG, Ubisoft, EA, Battle.net, itch.io, DRM-free games). Its page opens in your browser only if you click "View offer" or its name; it may earn a commission there on its own links, Ludex adds none and earns nothing. "Show games given away" (Settings, Accounts and Discord) turns off all these reads, Epic's included.

### HowLongToBeat

| Host | When | Sent |
| --- | --- | --- |
| `howlongtobeat.com` | After a scan, one request every 1.2 s, each title kept 30 days | A request for a search token (`init`), then the words of the game title (and, for an emulated game that isn't found, those of its English title); if the search address has changed, the home page and its scripts are read to find it again |

### Optional accounts: GOG and Epic Games (off by default)

Only if you connect these accounts in Settings > Accounts, for the "Not installed" section (games you own that aren't on this PC) and the achievements of your GOG and Epic games. You sign in on the store's own page, in a separate private window: Ludex never sees your login or password. From your sign-in, it keeps only the store's tokens, encrypted for your Windows account (DPAPI) in `comptes.bin`, never shown to the interface, the log, the Diagnostic or the export. "Sign out" erases the tokens and the list.

| Host | When | Sent |
| --- | --- | --- |
| `auth.gog.com`, `embed.gog.com`, `login.gog.com` | Sign-in (GOG's page), then token exchange and renewal | The sign-in code given by GOG, then the refresh token; public client id of GOG Galaxy |
| `embed.gog.com/user/data/games` | List of your games, read again after 6 h or with "Reload" | GOG's access token |
| `api.gog.com/products` | Public pages of owned games (kept 30 days), then a game's installer when you click "Install" | GOG game numbers; the access token only to ask for the download link |
| `*.gog.com` (GOG download servers) | Installer download, after your click on "Install" | Nothing but the address given by GOG |
| `gameplay.gog.com` | Achievements of installed GOG games: after a scan, once a day at most per game (sooner if you played it since), and when you open the Achievements tab, or Home for the game you want to platinum, if they're older than 10 min | Account token, your GOG account number, the game's GOG number, language |
| `images.gog-statics.com`, `images.gog.com` | Game thumbnails and achievement icons | The image address |
| `www.epicgames.com` | Sign-in (Epic's page, in its own window) | What you type on Epic's page, which Ludex doesn't read |
| `account-public-service-prod03.ol.epicgames.com` | Token exchange, renewal and revocation (on sign-out) | The sign-in code given by Epic, then the refresh token; public client id of the Epic launcher |
| `library-service.live.use1a.on.epicgames.com` | List of your games, read again after 6 h or with "Reload" | Epic's access token |
| `catalog-public-service-prod06.ol.epicgames.com` | Owned game details (title, type, platform, image), kept 30 days | Catalog numbers of the games; Epic's access token |
| `store.epicgames.com/graphql` (list) | Public achievement list of installed Epic games, kept 7 days (less if Steam didn't answer, see below): after a scan, on sign-in, and when you open the Achievements tab | The game's Epic identifier and the language, no token or account |
| `store.epicgames.com/graphql` (your achievements) | Only for a game that has achievements on Epic: once a day at most per game (sooner if you played it since), and when you open the Achievements tab, or Home for the game you want to platinum, if they're older than 10 min | Access token, your Epic account number, the game's Epic identifier |
| `shared-static-prod.epicgames.com` | Epic achievement icons | The image address |

To match an Epic achievement with the game's Steam version (tips, map), Ludex also asks for Steam's public list, with only the game's Steam number and the language. Your Epic account number and the achievements read are kept on your PC, in Ludex's data folder, unencrypted; signing out deletes them.

Ludex downloads nothing for Epic: "Install in Epic" opens the Epic launcher on your PC on the game.

### Ubisoft, Amazon Games and itch.io games that aren't installed (no account)

The "Not installed" section reads, read only, the list the app already keeps on your PC: the Ubisoft Connect cache (games and owned numbers only, never the activation keys that file may hold), the local databases of Amazon Games and itch.io. When Ubisoft Connect encrypts its cache for your Windows account, Ludex decrypts it in memory and keeps neither the key nor the content. Nothing is sent to these stores; only titles without an image are searched on Steam, then on the Microsoft Store (tables above), never those of itch.io.

### Optional Steam Web API key (none by default)

Without a key, the "Not installed" section shows Steam games already launched on your account, read on your PC (Steam's `localconfig.vdf` and `appinfo` files): nothing is sent. Only if you paste your personal Steam Web API key in Settings > Accounts does Ludex ask Steam for the full list of your games. The key is checked by that same request, then encrypted for your Windows account (DPAPI) in `comptes.bin`, never shown to the interface, the log, the Diagnostic or the export. "Remove key" erases it along with the list.

| Host | When | Sent |
| --- | --- | --- |
| `api.steampowered.com/IPlayerService/GetOwnedGames` | When the key is saved, then list read again after 6 h or with "Refresh" | Your Web API key and the Steam ID (SteamID64) of this PC's account |
| `api.steampowered.com/IPublishedFileService/QueryFiles` | "Remaining" or "To do" view of a game's Achievements tab, at most once a week per game | Your Web API key and the game's Steam number (no account identifier) |
| `api.steampowered.com/ISteamUser/GetPlayerSummaries` | Right after, for the guide authors' names | Your Web API key and the authors' public Steam IDs |

With the key, the Achievements tab also lists the game's six top rated "Achievements" guides from the Steam community: title, author name, votes and thumbnail, cached for a week in `achievement-guides.json`. Ludex never reads the text of a guide. With or without a key, "Guide", "Video", "All guides on Steam" and "100% videos" open in your browser an address built by Ludex: the game's guides on `steamcommunity.com` (filtered on "Achievements", searching the achievement's name) or a `youtube.com` search (game title and achievement name). For a hidden achievement not yet unlocked, only the game title is used. Achievements marked "To do" or ticked by hand, your notes and your goals stay in `user-data.json`. The "Trophy sites" buttons open in your browser a `duckduckgo.com` search limited to the chosen site (PSTHC, PSNProfiles, PowerPyx, TrueAchievements or RetroAchievements), with the game's title: Ludex contacts neither DuckDuckGo nor these sites. On a game's map, which ships with Ludex, "Photos" and "Videos" open in your browser a `duckduckgo.com` or `youtube.com` search with the game's title, the item and the area; ticked points stay in `user-data.json`. Achievement tips ship with Ludex and ask nothing of the Internet; clicking one of their sources opens that site's page in your browser.

"Get a key" opens `steamcommunity.com/dev/apikey` in your browser. "Install in Steam" opens Steam on the game (`steam://install/<number>`): Ludex downloads nothing for Steam.

### Optional SteamGridDB key (none by default)

Only if you paste your personal SteamGridDB key in a game's "Images" window does Ludex also suggest images from this community-run database. The key is checked by searching for the word "Portal", then encrypted for your Windows account (DPAPI) in `comptes.bin`, never shown to the interface, the log, the Diagnostic or the export. "Remove key" erases it.

| Host | When | Sent |
| --- | --- | --- |
| `www.steamgriddb.com/api/v2` | When the key is saved, when a game's "Images" window opens and at each search in it | Your key, the game title or the text you typed (100 characters at most), then the SteamGridDB number of the game found |
| `cdn2.steamgriddb.com` | Showing the suggested images, then downloading the one you pick | The image address, without the key |

"Get a key" opens `www.steamgriddb.com/profile/preferences/api` in your browser. Your own images, chosen, pasted or dropped, stay on your PC.

### Optional GG.deals key (none by default)

Only if you paste your personal GG.deals key in Settings > Accounts and Discord does Ludex show, for each wish and each game searched in the "Wishlist" section, the best price among official stores, the best among key resellers and the all-time lows, read from [GG.deals](https://gg.deals). The key is checked by asking for the price of Portal 2, then encrypted for your Windows account (DPAPI) in `comptes.bin`, never shown to the interface, the log, the Diagnostic or the export. "Remove key" erases it along with the stored prices. GG.deals can link this key to your account there, and so know which games you follow or search for. "Show key resellers too" (same Settings) hides their prices; the request stays the same.

| Host | When | Sent |
| --- | --- | --- |
| `api.gg.deals/v1/prices/by-steam-app-id` | When the key is saved, then at most once a day per game followed or found by a search, as long as price tracking is on | Your key, the Steam numbers of these games, region of the country for prices (no request if GG.deals doesn't cover it) |

"Get a key" opens `gg.deals/api` in your browser; clicking a compared price, or "Compare prices" (offered even without a key), opens the game's page on `gg.deals`. That site may earn a commission on its own links to the stores; Ludex adds none and earns nothing.

### Optional online space (no profile by default)

A profile to find your friends and share your guides and reviews. Until you create one, Ludex sends nothing about you to this server, and the rest of Ludex works the same. There is no email and no password: a random key, encrypted for your Windows account (DPAPI) in `comptes.bin`, never shown to the interface, in the log, the Diagnostics or the export. The server only keeps a fingerprint of it.

| Host | When | Sent |
| --- | --- | --- |
| `ludex.a-nerow.fr` | When you open the sign-up form | Nothing: Ludex asks whether an invitation is needed |
| `ludex.a-nerow.fr` | When you sign up and when you edit your profile | Nickname, introduction, sharing settings, invitation, "15 or older" (checked, not kept) |
| `ludex.a-nerow.fr` | With a profile: when "Friends" opens, 2 min after Ludex starts, then every 6 h | Number of games, finished games and games at 100%; total hours and your five most played games if you share them |
| `ludex.a-nerow.fr` | Search, friend request, block, report | What you type or pick |
| `ludex.a-nerow.fr` | With a profile: when a game's Achievements tab opens. Without a profile, or for an "Other" or emulated game: only after you click "See player guides" | The game's title and Steam number, not kept |
| `ludex.a-nerow.fr` | When you publish, edit or vote for a guide | The guide, the game and achievement it is about; your vote |
| `ludex.a-nerow.fr` | With a profile: when a game's page opens, then at most every 10 minutes for that game. Without a profile, or for an "Other" or emulated game: only after you click "See reviews" | The game's title and Steam number, not kept |
| `ludex.a-nerow.fr` | When you choose to show a review to your friends or to all players, then each time you save it; when you vote for a review or report it | The game, your scores, your texts, whether you finished it, your playtime on that game if your profile shows it; your vote or report |

Never sent: hidden games, the details of your sessions, your full game list. An "Other" or emulated game is never among your most played games.

The server is run by the author of Ludex, in France. Cloudflare carries the traffic and sees your IP address; an encrypted backup is kept there for 28 days at most. Your friends see your profile, or every member if you choose so; your guides can be read by everyone, and each review by your friends or by everyone, as you choose. A review you never publish stays on your PC. You can download or delete your profile in the "Friends" section. The full rules are at `https://ludex.a-nerow.fr`.

### Images

These addresses are built by Ludex from a Steam number or an image name; Ludex downloads some images to its cache, the interface shows others directly.

| Host | Content | Sent |
| --- | --- | --- |
| `cdn.cloudflare.steamstatic.com`, `shared.akamai.steamstatic.com` | Covers, background art, logos, achievement icons, wishlist images | The image address (with the game's Steam number in it) |
| `video.akamai.steamstatic.com` | Silent video clip of the game you stop on, downloaded once; never if you turn off "Video clips" | The clip address (with the game's Steam number in it) |
| `store-images.s-microsoft.com` | Covers and background art found in the Microsoft Store | The image address |
| `clan.akamai.steamstatic.com`, `clan.fastly.steamstatic.com` | Steam news images | The image address |
| `images.steamusercontent.com` | Workshop mod thumbnails | The thumbnail address |
| `cdn1.epicgames.com`, `cdn2.unrealengine.com` | Images of Epic free games, thumbnails of Epic games not installed (Epic account connected) | The image address (resized by the CDN) |
| `www.gamerpower.com` | Images of games given away by other stores | The image address |
| `shared.akamai.steamstatic.com` | Headers of Steam games not installed or given away | Image address (with the game's Steam number) |
| `images.gog-statics.com` | Thumbnails of GOG games not installed (GOG account connected) | The thumbnail address |
| `raw.githubusercontent.com` | Emulated game covers (libretro-thumbnails) | The image address |

## Never sent

- Your Windows user name, your folder paths, your PC's name.
- Your Steam account identifier (read from disk to find your playtime), except to `api.steampowered.com` if you save a Steam Web API key.
- Your history, favorites, statuses, notes, reviews, collections, launch options. Nor your playtime, except the total and the five games you choose to share in the online space.
- The contents of your files, saves or screenshots.

## Only sent if you do it

- **Titles**: the title sent to Steam, the Microsoft Store, HowLongToBeat, Wikidata and SteamGridDB is the one Ludex shows. For an "Other" game it comes from the executable or folder name; if you rename a game, the new title is used. Search aliases stay on your PC.
- **Links**: "Open the repository", "Read on Steam", "View in Steam", "View on Epic", "View offer" open your browser, Steam or the Epic launcher on an address set by Ludex.
- **Donation**: "Open Ko-fi" (Settings, About) opens `ko-fi.com/nerow` in your browser. Ludex passes nothing to it and can't tell whether you donated; the donation happens entirely on Ko-fi, under its own rules.
- **Diagnostics report**: copied to the clipboard only when you click "Copy report". It is anonymized (folder and user name replaced by `%USERPROFILE%` and `%USERNAME%`, Steam account hidden); you decide who to send it to.
- **Report a problem**: "Open GitHub" opens a `github.com/Nerow75/ludex/issues/new` page in your browser, already filled with the text shown in Ludex, so that text is passed to GitHub when the page opens and published only if you submit it there: Ludex, Windows and WebView2 versions, launchers found with their number of games, services with errors, module of the latest log errors. No folders, game titles or error texts. "Copy message" puts the full diagnostics report in the clipboard, to send privately: it mentions folders and game titles.
- **Data export**: a `.zip` archive written where you choose, never sent.
- **Player card** ("Friends" section): a `.json` file written where you choose, which you send to a friend yourself; Ludex never sends it. It holds the nickname you type, a random number used to recognize your next cards, the date and your installed games (title, launcher, Steam number) with, depending on your choices, playtime, statuses and favorites, achievement counts. Never hidden games, your folders or your personal notes; games without a launcher and emulated games only if you ask for it. Your friends' cards stay on your PC.
- **Discord status** (off by default): when on, Ludex talks to the Discord client on your PC through a local channel; Discord then shows your friends the game title, its launcher or console, the start time and its public cover (or just "In game" if you hide the name), whether the game was started from Ludex or elsewhere while Ludex is running. A game hidden in Ludex is never shown, and your own images are never passed on: Discord only gets the public address of an image (Steam, Microsoft Store or libretro-thumbnails, and the Ludex logo on GitHub) and loads it itself. Ludex doesn't contact Discord's servers.
- **Image of your review**: drawn on your PC, then copied or saved where you choose. "Open Instagram" only opens `www.instagram.com` in your browser: Ludex sends neither the image nor your review.

## Installer

The NSIS installer downloads WebView2 from Microsoft only if your PC lacks it (Windows 11 already has it). It sends nothing else.

## Contact

Questions or reports: [repository issues](https://github.com/Nerow75/ludex/issues).
