<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo/ludex-lockup.svg">
    <img src="assets/logo/ludex-lockup-light.svg" alt="Ludex" height="64">
  </picture>
</h1>

**Français** · [English](README.en.md)

Ludex réunit dans une seule bibliothèque les jeux installés sur ton PC Windows, quel que soit leur launcher, et les lance d'un clic ou d'un bouton de manette. Il lit ce que les launchers enregistrent déjà sur le disque : pas de compte à relier, pas de mot de passe, rien à configurer.

![Accueil « Pour toi » de Ludex : bannière « Ce soir » avec Terraria, parties à reprendre et idées par ambiance](docs/captures/fr/pour-toi.png)

## Principes

- **Lecture locale** : Ludex lit les fichiers et le registre des launchers installés, en lecture seule. Le jeu est toujours lancé par son launcher d'origine (ou par son exécutable quand il n'en a pas).
- **Aucun compte obligatoire** : la bibliothèque se lit sans connexion à Steam, Epic, GOG ou autre. Seuls la section « Pas installés » et les succès GOG et Epic peuvent utiliser, si tu le choisis, ton compte GOG ou Epic Games (coupés par défaut, connexion sur la page de la boutique : Ludex ne voit jamais ton mot de passe) ou ta clé Web API Steam. L'espace en ligne (profil, amis, guides, avis) est facultatif lui aussi.
- **Aucune télémétrie** : ni statistiques d'usage, ni rapport de plantage envoyé. Les quelques services publics contactés (images, fiches, durées de vie, mises à jour) sont listés plus bas, avec ce qui leur est envoyé.
- **Tes données restent chez toi** : favoris, collections, notes, temps de jeu mesuré et réglages sont dans `%APPDATA%\com.ludex.app`. Ludex en garde une copie par jour (les 7 dernières), et tu peux les exporter dans une archive pour changer de PC. Tu viens de Playnite ? Ludex reprend ton temps de jeu, tes statuts et tes favoris.

## Launchers reconnus

| Source | Ce que Ludex lit |
| --- | --- |
| Steam | Bibliothèques Steam, temps de jeu, succès, captures, collections, mods Workshop |
| Epic Games | Manifestes des jeux installés |
| GOG | Registre, temps de jeu de GOG Galaxy |
| Ubisoft Connect | Registre |
| EA app | Dossiers de jeux (manifestes d'installation) |
| Battle.net | Dossiers de jeux |
| Rockstar Games Launcher | Registre |
| Xbox et Microsoft Store | Paquets de jeux installés |
| Riot Games | Fichiers du client Riot |
| Amazon Games | Base locale de l'appli (lecture seule) |
| itch.io | Base locale de l'appli (lecture seule) |
| Heroic Games Launcher | Fichiers de l'appli (jeux Epic, GOG, Amazon et ajoutés à la main), temps de jeu |
| Minecraft | Minecraft Launcher, instances de Prism Launcher et Modrinth (avec leur temps de jeu), de CurseForge et d'ATLauncher |
| HoYoPlay | Registre (Genshin Impact, Honkai: Star Rail, Zenless Zone Zero…) |
| Wargaming Game Center | Fiches des jeux installés |
| Humble App, IndieGala, Game Jolt, Plarium Play, DMM Game Player, Nexon Launcher, Viveport | Fichier des jeux installés de l'appli |
| STOVE | Fiches des jeux installés, programmes installés |
| Gameforge | Programmes installés (Ludex ouvre la page du jeu dans le client) |
| Google Play Jeux | Raccourcis créés par l'appli |
| Legacy Games, Big Fish Games, Arc, WeGame | Registre |
| Meta Quest Link (Oculus) | Manifestes des bibliothèques |
| GeForce NOW | Raccourcis de jeux créés par l'appli |
| Moonlight | Jeux des PC associés à l'appli |
| Émulation | Plus de 80 émulateurs (RetroArch, Dolphin, PCSX2, Ryujinx, MAME, Xenia, shadPS4, Vita3K, ScummVM, DOSBox…) et plus de 80 consoles et ordinateurs, dossiers de ROMs de leurs réglages, de LaunchBox, RetroBat, EmuDeck et ES-DE, ou choisis dans les Paramètres |
| Autres | Dossiers « Jeux » ou « Games » de tes disques, dossiers choisis dans les Paramètres (versions d'un même jeu regroupées), fichiers, raccourcis et dossiers glissés dans la fenêtre, FiveM, RedM, Roblox, jeux Ankama, jeux en ligne sans boutique (Guild Wars 2, Path of Exile, Escape from Tarkov, Final Fantasy XIV, Star Citizen, War Thunder, Warframe, osu!…) |

## Fonctions principales

- Bibliothèque en grille ou en liste, tris, filtres par launcher, genre, tag et ambiance, recherche tolérante aux fautes (« gta5 », « fm20 », « rocet ») et qui comprend une phrase (« rpg court jamais lancé », « comme Hades »).
- Un jeu présent sur plusieurs launchers ou consoles n'a qu'une carte : tu choisis la version à lancer, et tu peux séparer ou regrouper à la main.
- Collections à la main ou automatiques : des critères (genre, durée de vie, parties, statut, launcher, tag…) et la collection reste à jour toute seule, par exemple « RPG de 20 h au plus jamais lancés ».
- Accueil « Pour toi » : jeu du soir, parties à reprendre, idées par ambiance, pile de jeux pas encore lancés.
- Fiche de chaque jeu : temps de jeu, sessions, succès Steam, GOG et Epic (à cocher toi-même pour les autres boutiques), conseils pour le 100 %, captures, sauvegardes, configuration requise comparée à ton PC, actualités, mods, performances.
- Tes propres images sur chaque jeu (jaquette, fond, logo) : fichier, copier-coller, glisser-déposer, recadrage, captures ou images proposées par Steam et, avec ta clé gratuite, SteamGridDB.
- Temps de jeu mesuré par Ludex pour les launchers qui n'en gardent pas (Epic, Ubisoft, Riot, Xbox…), même pour un jeu lancé hors de Ludex tant que Ludex est ouvert, modifiable à la main, historique, journal, récap de la semaine, du mois et de l'année, statistiques.
- Copie automatique des sauvegardes en fin de partie (emplacements de la base communautaire Ludusavi, et dossiers des émulateurs), copies à garder avec un nom, et restauration.
- Mode canapé pour la TV, entièrement à la manette, recherche et filtres compris.
- Avis par jeu : une note par critère, un texte court, et une image à partager (story ou publication), faite sur ton PC.
- Statut Discord facultatif : le jeu en cours, sa jaquette et le temps écoulé, désactivé par défaut.
- Recherche rapide de n'importe où (Alt+Espace par défaut), zone de notification, Jump List et raccourcis sur le Bureau.
- Stockage : place des jeux par disque et jeux à désinstaller.
- Liste de souhaits Steam avec alertes de promo et date de fin, sans compte ; avec ta clé gratuite GG.deals, le meilleur prix des autres boutiques officielles et, à part, celui des revendeurs de clés, pour tes souhaits comme pour un jeu que tu cherches.
- Découvrir : des jeux que tu n'as pas, choisis selon tes goûts, avec la raison (« Parce que tu aimes Hades »), les avis, le prix et l'ajout aux souhaits. Rien n'est demandé à Steam avant ton accord.
- Jeux payants offerts en ce moment sur Steam, GOG, Ubisoft, EA, Battle.net et itch.io, sans lien d'affiliation ajouté.
- « Amis » : compare ta bibliothèque avec un ami par un fichier que vous vous envoyez (jeux en commun, temps de jeu, succès), sans compte ni serveur, ou crée un profil facultatif, sur invitation, pour vous retrouver en ligne et partager vos guides et vos avis, spoilers cachés.
- Jeux gratuits de la semaine sur l'Epic Games Store (en cours et à venir), avec une notification à chaque nouvelle fournée ; Ludex ne récupère jamais le jeu à ta place.
- « Pas installés » : jeux possédés qui ne sont pas sur ce PC. Steam sans compte (jeux déjà lancés sur ton compte, ou tous avec une clé Web API facultative), GOG et Epic Games par des comptes facultatifs, Ubisoft, Amazon Games et itch.io d'après la liste que leur appli garde sur ce PC ; installation par l'appli de la boutique qu'ouvre Ludex, ou par l'installeur officiel de GOG. EA, Battle.net et Xbox ne sont pas couverts.
- Dix-sept thèmes, du sombre de Ludex aux plus colorés (Abysse, Arcade, Sorbet, Agrume…), cinq couleurs d'accent, thèmes perso tirés d'un jeu si tu veux, interface en français, en anglais et dans dix-huit langues traduites par une IA ([corriger un texte](docs/TRANSLATING.md)).

<table>
  <tr>
    <td width="50%"><img src="docs/captures/fr/bibliotheque.png" alt="Tous les jeux en grille : jaquettes, avancement des succès et filtres par launcher"><br><sub>Bibliothèque en grille, filtres par launcher, genre, tag et ambiance</sub></td>
    <td width="50%"><img src="docs/captures/fr/fiche.png" alt="Fiche de Hades, onglet Aperçu : temps de jeu, succès, durée de vie, taille et tags"><br><sub>Fiche d'un jeu (onglet Aperçu)</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/fr/mode-canape.png" alt="Mode canapé : grandes jaquettes en rangées sur l'image du jeu choisi"><br><sub>Mode canapé pour la TV, à la manette</sub></td>
    <td width="50%"><img src="docs/captures/fr/statistiques.png" alt="Statistiques : heures et succès par mois, jeux les plus joués, temps par launcher"><br><sub>Statistiques de jeu</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/fr/vitrine.png" alt="Vitrine des succès Steam et GOG : succès les plus rares, jeux à 100 % et derniers déblocages"><br><sub>Vitrine des succès Steam et GOG</sub></td>
    <td width="50%"><img src="docs/captures/fr/theme-clair.png" alt="Fiche de Terraria dans le thème clair"><br><sub>Thème clair</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/fr/recherche-rapide.png" alt="Recherche rapide : fenêtre flottante qui propose Stardew Valley et Stray en tapant « st »"><br><sub>Recherche rapide (Alt+Espace)</sub></td>
  </tr>
</table>

<sub>Bibliothèque d'exemple : temps de jeu et succès inventés. Les images des jeux appartiennent à leurs éditeurs.</sub>

## Installation

1. Télécharge `Ludex_<version>_x64-setup.exe` depuis la [dernière release](https://github.com/Nerow75/ludex/releases/latest).
2. Lance-le. L'installation se fait pour ton seul compte Windows (dans `%LOCALAPPDATA%\Ludex`), sans droits administrateur.
3. **SmartScreen** : l'installeur n'est pas encore signé, Windows peut afficher « Windows a protégé votre ordinateur ». Clique sur **Informations complémentaires**, puis sur **Exécuter quand même**. L'avertissement s'estompe à mesure que le fichier est téléchargé.

Configuration requise : Windows 10 ou 11, 64 bits, avec WebView2 (présent sur Windows 11, téléchargé depuis Microsoft par l'installeur s'il manque).

### Mises à jour

Ludex vérifie les nouvelles versions 8 secondes après son ouverture, puis toutes les 12 heures. Quand une version est disponible, un message propose « Installer et relancer » : l'installeur est téléchargé depuis les releases GitHub, sa signature est vérifiée, puis Ludex redémarre. Rien n'est installé sans ton clic.

Pour essayer les nouveautés plus tôt, active « Recevoir les versions bêta » dans Paramètres > À propos. Sans ce choix, une version stable ne propose que des versions stables, et une version bêta propose les bêtas suivantes.

## Raccourcis

### Clavier

| Touche | Action |
| --- | --- |
| Taper n'importe où, Ctrl+K | Rechercher |
| Flèches | Se déplacer |
| Entrée | Jouer |
| Espace | Ouvrir ou fermer la fiche |
| Échap | Fermer, effacer la recherche |
| Ctrl+D | Favori |
| Ctrl+N | Ajouter des jeux |
| Touche Menu, Maj+F10 | Menu du jeu |
| Ctrl+1 à Ctrl+9 | Changer de section |
| Ctrl et +, Ctrl et -, Ctrl et 0 | Agrandir, réduire ou rétablir le texte |
| Ctrl+, | Paramètres |
| F5 | Relire les launchers |
| F11 | Mode canapé |
| Alt+Espace | Recherche rapide, même Ludex en arrière-plan (modifiable) |

### Manette

| Bouton | Action |
| --- | --- |
| Croix, stick gauche | Se déplacer |
| A | Jouer |
| X | Fiche |
| Y | Favori |
| B | Retour |
| LB, RB | Section précédente ou suivante |
| LT, RT | Filtre précédent ou suivant |
| Vue | Tri suivant |
| Menu | Menu du jeu |
| Vue + Menu | Mode canapé |
| Vue, dans le mode canapé | Recherche et filtres |

## Confidentialité

Ludex n'envoie aucune télémétrie et ne crée un profil en ligne que si tu le demandes. Il contacte seulement les services ci-dessous, sans identifiant (sauf l'espace en ligne, les comptes GOG et Epic Games, la clé Web API Steam, la clé SteamGridDB et la clé GG.deals, facultatifs et coupés par défaut), et toujours depuis ton PC (aucun serveur de Ludex au milieu, sauf l'espace en ligne si tu t'en sers). Chaque service voit ton adresse IP, comme pour toute connexion. Le détail, requête par requête, est dans [PRIVACY.md](PRIVACY.md).

| Service | Pourquoi | Ce qui est envoyé |
| --- | --- | --- |
| `github.com`, `api.github.com` (versions bêta seulement) | Mises à jour de Ludex | Rien (lecture de la dernière version, puis téléchargement de l'installeur) |
| `raw.githubusercontent.com` | Base des sauvegardes Ludusavi | Rien (téléchargement de la liste, une fois par semaine au plus) |
| `api.github.com`, `raw.githubusercontent.com` | Jaquettes des jeux d'émulateur ([libretro-thumbnails](https://github.com/libretro-thumbnails)) | Nom de la console, puis adresse de la jaquette retenue |
| `raw.githubusercontent.com` | Images des cartes interactives, à la première ouverture d'une carte | Numéro Steam du jeu et nom du niveau, dans l'adresse de l'image |
| `raw.githubusercontent.com` | Genre, année et studio des jeux d'émulateur ([libretro-database](https://github.com/libretro/libretro-database)) | Nom de la console |
| `www.wikidata.org`, `fr.wikipedia.org`, `en.wikipedia.org` | Description des jeux d'émulateur | Titres et consoles de ces jeux |
| `store.steampowered.com` | Jaquettes, configuration requise | Titres des jeux à habiller, numéros Steam (appids) |
| `api.steampowered.com` | Fiches, images proposées, tags, actualités, listes et rareté des succès, mods, liste de souhaits et ses prix, jeux offerts sur Steam, idées de Découvrir (après ton accord) | Numéros Steam des jeux et des mods, titre ou texte cherché, langue et pays ; pour Découvrir, les genres que tu aimes |
| `displaycatalog.mp.microsoft.com` | Jaquettes des jeux absents de Steam | Titres de ces jeux |
| `howlongtobeat.com` | Durée de vie | Titres des jeux |
| `store-site-backend-static.ak.epicgames.com` | Jeux gratuits d'Epic | Langue et pays seulement |
| [GamerPower](https://www.gamerpower.com) (`www.gamerpower.com`) | Jeux offerts par GOG, Ubisoft, EA, Battle.net, itch.io | Rien (la même liste pour tout le monde) |
| CDN de Steam, du Microsoft Store et d'Epic | Jaquettes, images, vignettes, extraits vidéo de Steam | Adresse de chaque image ou extrait |
| GOG (`auth.gog.com`, `embed.gog.com`, `api.gog.com`, `gameplay.gog.com`), seulement compte connecté | Jeux GOG pas installés, installeur, succès GOG | Jetons de GOG (chiffrés sur ton PC), numéros GOG des jeux |
| Epic Games (`*.epicgames.com`), seulement compte connecté | Jeux Epic pas installés, succès Epic | Jetons d'Epic (chiffrés sur ton PC), numéro de compte et numéros des jeux |
| API Web de Steam (`api.steampowered.com`), seulement clé enregistrée | Liste complète des jeux Steam possédés, guides des succès de la communauté | Ta clé Web API (chiffrée sur ton PC), identifiant Steam du compte, numéros Steam des jeux |
| [SteamGridDB](https://www.steamgriddb.com) (`www.steamgriddb.com`, `cdn2.steamgriddb.com`), seulement clé enregistrée | Images proposées pour un jeu | Ta clé (chiffrée sur ton PC), titre du jeu ou texte cherché |
| [GG.deals](https://gg.deals) (`api.gg.deals`), seulement clé enregistrée | Prix des souhaits et des jeux cherchés, boutiques officielles et revendeurs de clés | Ta clé (chiffrée sur ton PC), numéros Steam de ces jeux |
| [Espace en ligne de Ludex](https://ludex.a-nerow.fr) (`ludex.a-nerow.fr`), seulement si tu t'en sers | Profil, amis, guides et avis des joueurs | Pseudo, chiffres que tu partages, guides, avis que tu publies, titre du jeu dont tu ouvres la fiche ou les guides |

Jamais envoyés : nom d'utilisateur Windows, chemins de dossiers, identifiant de compte Steam (sauf avec la clé Web API facultative), temps de jeu (sauf ce que tu partages dans l'espace en ligne), favoris, notes, collections, contenu de tes fichiers. Le journal d'erreurs et le rapport de diagnostic restent sur ton PC (le rapport n'est copié que si tu cliques sur « Copier le rapport » ou « Copier le message », et il est anonymisé). « Signaler un problème » ouvre une page GitHub remplie d'un résumé sans dossier ni titre de jeu, montré avant l'ouverture.

## Développement

Prérequis : Node.js (version LTS), Rust stable (édition 2024), et les [prérequis Tauri pour Windows](https://tauri.app/start/prerequisites/).

```powershell
npm install
npm run tauri dev
```

Vérifications (les mêmes que la CI) :

```powershell
npx tsc --noEmit
npm test
npm run build
cd src-tauri
cargo clippy --all-targets -- -D warnings
cargo test
```

Architecture et conventions : voir [CLAUDE.md](CLAUDE.md) (en français). Pile : Tauri 2 (Rust) dans `src-tauri/`, React 19 et TypeScript dans `src/`.

## Soutenir Ludex

Ludex est gratuit. Si tu veux aider son développement, tu peux faire un don libre sur [Ko-fi](https://ko-fi.com/nerow). Un don ne débloque rien : toutes les fonctions restent les mêmes pour tout le monde.

## Licence

Copyright © 2026 NRW.

Ludex est un logiciel libre distribué sous la licence publique générale GNU (GPL), version 3 ou (à ton choix) toute version ultérieure. Texte complet dans [LICENSE](LICENSE).

## Mentions

Ludex est un projet indépendant. Il n'est affilié à aucun des launchers ni des services cités (Valve, Epic Games, GOG, Ubisoft, Electronic Arts, Blizzard, Rockstar Games, Microsoft, Riot Games, Amazon, itch.io, Heroic, Mojang, HoYoverse, Wargaming, Humble Bundle, IndieGala, Legacy Games, Game Jolt, Meta, Big Fish Games, Arc Games, Plarium, Smilegate, DMM, Nexon, Gameforge, HTC, Google, Tencent, NVIDIA, Moonlight, CurseForge, Modrinth, HowLongToBeat, SteamGridDB, GamerPower, GG.deals, Discord…). Leurs noms, logos et marques appartiennent à leurs propriétaires respectifs et ne sont utilisés que pour indiquer d'où vient chaque jeu.

Logos des launchers tirés de [Simple Icons](https://simpleicons.org) (CC0) quand ils y figurent. Emplacements des sauvegardes : [Ludusavi Manifest](https://github.com/mtkennerly/ludusavi-manifest). Durées de vie : [HowLongToBeat](https://howlongtobeat.com). Jaquettes des jeux d'émulateur : [libretro-thumbnails](https://github.com/libretro-thumbnails). Fiches des jeux d'émulateur : [libretro-database](https://github.com/libretro/libretro-database) (CC BY-SA 4.0), [Wikidata](https://www.wikidata.org) (CC0) et [Wikipédia](https://fr.wikipedia.org) (CC BY-SA 4.0). Noms des jeux d'arcade : [ES-DE](https://es-de.org) (MIT), d'après [MAME](https://www.mamedev.org) et [FinalBurn Neo](https://github.com/finalburnneo/FBNeo). Cartes interactives : images et noms © leurs éditeurs, hors licence GPL, détail dans [src/maps](src/maps/README.md) et [game_maps](src-tauri/src/game_maps/LICENCES.md).
