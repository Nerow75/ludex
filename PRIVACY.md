# Confidentialité

**Français** · [English](PRIVACY.en.md)

Ludex est un lanceur de jeux local. Il n'a pas de télémétrie et ne demande aucun compte (l'espace en ligne, les comptes GOG et Epic Games, la clé Web API Steam, la clé SteamGridDB et la clé GG.deals sont facultatifs et coupés par défaut) : aucune statistique d'usage, aucun rapport de plantage, aucun identifiant de ton PC n'est envoyé. Ce document liste tout ce que Ludex contacte sur Internet et ce qu'il y envoie. Il est tenu à jour à partir du code (version 0.4).

## Ce que Ludex lit sur ton PC

Au premier lancement, Ludex demande ton accord avant de chercher tes jeux ; avant, il n'ouvre aucun fichier de launcher. Pour trouver tes jeux, Ludex lit en lecture seule les fichiers et les clés du registre des launchers installés (bibliothèques Steam, manifestes Epic, bases locales de GOG Galaxy, Amazon Games et itch.io, fichiers de Heroic, Minecraft, Wargaming, Humble, IndieGala, Game Jolt, Plarium Play, STOVE, DMM, Nexon, Viveport, CurseForge et Modrinth, registre d'Ubisoft, Rockstar, Xbox, HoYoPlay, WeGame, Moonlight…, liste des programmes installés, raccourcis de jeux de GeForce NOW et Google Play Jeux dans le menu Démarrer et sur le Bureau), les dossiers « Jeux » ou « Games » de tes disques, les réglages des émulateurs installés et des interfaces LaunchBox, RetroBat, EmuDeck et ES-DE (dossiers et liste de jeux seulement) et les dossiers de sauvegardes connus. Pour les jeux d'émulateur, Ludex lit les noms des fichiers et, pour reconnaître la console et le titre, quelques octets de l'en-tête d'un disque ou la petite fiche livrée avec le jeu ; jamais le reste d'une ROM, ni BIOS, firmware ou clés. Tant qu'il est ouvert, Ludex compare aussi la liste des programmes en cours aux dossiers de tes jeux, pour suivre tes parties ; il ne garde que les parties des jeux de ta bibliothèque. Rien de tout cela ne quitte ton PC. Pour cocher la carte interactive de certains jeux, il lit aussi leur sauvegarde quand tu ouvres leur fiche, en lecture seule : rien n'en est gardé ni envoyé, et un menu sur la carte permet de ne pas s'en servir.

Ce que Ludex écrit reste dans `%APPDATA%\com.ludex.app` (préférences, historique des parties, leurs 7 dernières copies quotidiennes, cartes de tes amis, dernier état de l'espace en ligne, ton pseudo et ton image de profil, caches, journal d'erreurs) et, pour les copies de sauvegardes, dans le dossier que tu choisis (`Documents\Ludex\Sauvegardes` par défaut).

## Services contactés

Toutes les requêtes partent directement de ton PC vers le service, en HTTPS, sans cookie ni identifiant. Chaque service voit ton adresse IP et l'en-tête `User-Agent` de Ludex (`Ludex (lanceur de jeux)`, avec le numéro de version pour HowLongToBeat, `Ludex` seul pour la base des sauvegardes), comme pour toute connexion. Les redirections sont refusées pour les images, HowLongToBeat, les actualités, la configuration requise, les succès, les mods, la liste de souhaits, les jeux offerts et GG.deals ; elles sont suivies pour les mises à jour (fichiers des releases GitHub), la base des sauvegardes, la recherche de jaquettes et les fiches Steam.

### Mises à jour de Ludex

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `github.com` (puis le serveur de fichiers de GitHub vers lequel il redirige) | 8 s après l'ouverture, puis toutes les 12 h tant qu'aucune version n'est trouvée ; téléchargement de l'installeur seulement après ton clic sur « Installer et relancer » | Rien : adresse fixe `releases/latest/download/latest.json` ; `User-Agent` de l'outil de mise à jour de Tauri |
| `api.github.com` | Seulement si tu reçois les versions bêta (choisi dans les Paramètres, ou version bêta installée) : aux mêmes moments, et quand tu changes ce réglage (sans redirection) | Rien : lecture de la liste des releases de Ludex, puis de `latest.json` de la plus récente sur `github.com` |

### Base des sauvegardes

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `raw.githubusercontent.com` | Au plus une fois par semaine, après un scan | Rien : téléchargement du manifeste de [Ludusavi](https://github.com/mtkennerly/ludusavi-manifest) ; un manifeste inchangé n'est pas retéléchargé (`If-None-Match` avec l'étiquette donnée par GitHub) |

### Cartes interactives

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `raw.githubusercontent.com` | À la première ouverture de chaque carte, puis plus jamais pour cette image (sans redirection) | Adresse de l'image dans le dépôt de Ludex : numéro Steam du jeu et nom du niveau. Ni les points, ni ce que tu as coché |

### Jaquettes des jeux d'émulateur

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `api.github.com` | Après un scan, pour chaque console qui a des jeux d'émulateur, au plus une fois par mois (sans redirection) | Nom du dépôt de la console chez [libretro-thumbnails](https://github.com/libretro-thumbnails) (« Nintendo_-_Game_Boy_Advance ») : lecture de la liste des jaquettes |
| `raw.githubusercontent.com` | Pour un jeu dont le nom correspond à une jaquette de la liste | Adresse de l'image (nom de la console et de la jaquette) |

### Fiches des jeux d'émulateur

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `raw.githubusercontent.com` | Après un scan, pour chaque console qui a des jeux d'émulateur, au plus une fois par mois (sans redirection) | Nom de la base de la console chez [libretro-database](https://github.com/libretro/libretro-database) : la base entière est téléchargée, puis les jeux y sont cherchés sur ton PC |
| `www.wikidata.org` | Après un scan, une fois par titre (relu au bout de six mois s'il est trouvé, d'un mois et demi sinon), une requête par seconde au plus (sans redirection) | Titre du jeu et numéro Wikidata de sa console, puis numéros des fiches trouvées |
| `fr.wikipedia.org`, `en.wikipedia.org` | Quand un jeu trouvé sur Wikidata a un article (sans redirection) | Titre de l'article, pour lire son introduction |

### Steam (sans compte)

**Pays des prix** : le pays choisi dans Paramètres > Comptes et Discord, sinon celui de la région de Windows, lu sur ton PC (code de deux lettres, par exemple `FR`). Il accompagne les demandes de prix et de jeux offerts à Steam, Epic Games et GG.deals. Les autres demandes gardent le pays `FR`.

| Hôte et adresse | Quand | Envoyé |
| --- | --- | --- |
| `store.steampowered.com/api/storesearch` | Après un scan, pour chaque jeu hors Steam sans jaquette | Titre du jeu, langue, pays `FR` |
| `store.steampowered.com/api/storesearch` | À l'ouverture de « Pas installés », pour chaque jeu Ubisoft ou Amazon Games possédé dont l'image n'est pas connue (80 au plus à la fois, chaque titre gardé) | Titre du jeu, langue, pays `FR` |
| `api.steampowered.com/IStoreQueryService/SearchSuggestions` | À l'ouverture de la fenêtre « Images » d'un jeu et à chaque recherche dedans, pour proposer des images (tous les jeux, ceux d'émulateur et ceux ajoutés à la main compris) | Titre du jeu ou texte tapé (100 caractères au plus), langue, pays des prix |
| `api.steampowered.com/IStoreQueryService/SearchSuggestions` | Quand tu cherches un jeu dans la liste de souhaits | Le texte tapé (une ligne, 100 caractères au plus), langue, pays des prix |
| `store.steampowered.com/api/appdetails` | À l'ouverture de l'onglet Aperçu d'un jeu (configuration requise, gardée 30 jours) | Numéro Steam du jeu (appid), langue |
| `api.steampowered.com/IStoreBrowseService/GetItems` | Prix de la liste de souhaits : une fois par jour, et peu après la fin d'une promo connue ; jamais si tu coupes « Suivre les prix de mes souhaits » | Numéros Steam des jeux de la liste, langue, pays des prix |
| `api.steampowered.com/IStoreQueryService/Query` | Page « Découvrir », seulement après ton accord sur la page ou dans les Paramètres : à son ouverture, une fois par jour au plus, six questions au plus. Coupé, les idées gardées sont effacées de ton PC | Les numéros des genres Steam des jeux que tu aimes (par exemple « Roguelite », affichés avant ton accord), langue, pays des prix. Jamais tes jeux, ton temps de jeu ni ton compte |
| `api.steampowered.com/IStoreBrowseService/GetItems` | Quand tu t'arrêtes sur un jeu dont l'extrait vidéo n'est pas encore sur ce PC ; jamais si tu coupes « Extraits vidéo » | Numéro Steam du jeu, langue `english`, pays `FR` |
| `api.steampowered.com/IStoreBrowseService/GetItems` | Après un scan (fiches des jeux, chemins des images), gardé 30 jours ; dans la fenêtre « Images » d'un jeu, pour les jeux trouvés | Numéros Steam des jeux, langue, pays `FR` |
| `api.steampowered.com/IStoreService/GetTagList` | Tous les 30 jours au plus | Langue |
| `api.steampowered.com/ISteamNews/GetNewsForApp` | À l'ouverture d'une fiche (si les annonces ont plus de 6 h), et une fois par jour pour les jeux « En cours » | Numéro Steam du jeu |
| `api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp` | Vitrine, liste des succès et jeu à platiner montré sur l'Accueil, gardé 7 jours | Numéro Steam du jeu |
| `api.steampowered.com/IPlayerService/GetGameAchievements` | Onglet Succès d'un jeu dont la boutique ne donne pas ta progression, Accueil si c'est le jeu que tu veux platiner, ou « Révéler » sur un succès caché, gardé 7 jours ; compte Epic connecté : aussi après un scan, pour tes jeux Epic installés | Numéro Steam du jeu et langue |
| `api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails` | Onglet Mods d'un jeu Steam, gardé 30 jours | Numéros des mods Workshop installés |

### Microsoft Store (sans compte)

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `displaycatalog.mp.microsoft.com` | Après un scan ou à l'ouverture de « Pas installés », pour un jeu sans image introuvable sur Steam | Titre du jeu, puis numéro du produit trouvé ; marché `FR`, langue `fr-fr` |

### Jeux gratuits d'Epic (sans compte)

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `store-site-backend-static.ak.epicgames.com/freeGamesPromotions` | À l'ouverture de la section « Souhaits », et en fond (toutes les 6 h au plus, peu après le début ou la fin d'une offre) si la notification « Jeux gratuits sur Epic » est activée | Langue de Ludex (`fr` ou `en-US`) et pays des prix ; rien d'autre |

### Jeux offerts par les autres boutiques (sans compte)

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `api.steampowered.com/IStoreQueryService/Query` | Aux mêmes moments que les jeux gratuits d'Epic (toutes les 6 h au plus) | Rien sur toi : la question « quels jeux payants sont offerts en ce moment », langue, pays des prix |
| `www.gamerpower.com/api/giveaways` | Aux mêmes moments | Rien : adresse fixe, la même pour tout le monde |

[GamerPower](https://www.gamerpower.com) est un site indépendant qui tient la liste des jeux offerts (GOG, Ubisoft, EA, Battle.net, itch.io, jeux sans DRM). Sa page s'ouvre dans ton navigateur seulement si tu cliques sur « Voir l'offre » ou sur son nom ; il peut y toucher une commission sur ses propres liens, Ludex n'en ajoute aucun et ne touche rien. « Montrer les jeux offerts » (Paramètres, Comptes et Discord) coupe toutes ces lectures, celle d'Epic comprise.

### HowLongToBeat

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `howlongtobeat.com` | Après un scan, une requête toutes les 1,2 s, chaque titre gardé 30 jours | Une demande de jeton de recherche (`init`), puis les mots du titre du jeu (et, pour un jeu d'émulateur introuvable, ceux de son titre anglais) ; si l'adresse de recherche a changé, lecture de la page d'accueil et de ses scripts pour la retrouver |

### Comptes facultatifs : GOG et Epic Games (désactivés par défaut)

Seulement si tu connectes ces comptes dans Paramètres > Comptes, pour la section « Pas installés » (jeux possédés qui ne sont pas sur ce PC) et les succès de tes jeux GOG et Epic. La connexion se fait sur la page de la boutique, dans une fenêtre à part en navigation privée : Ludex ne voit jamais ton identifiant ni ton mot de passe. De ta connexion, il garde seulement les jetons de la boutique, chiffrés pour ton compte Windows (DPAPI) dans `comptes.bin`, jamais montrés à l'interface, dans le journal, le Diagnostic ni l'export. « Se déconnecter » efface les jetons et la liste.

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `auth.gog.com`, `embed.gog.com`, `login.gog.com` | Connexion (page de GOG), puis échange et renouvellement des jetons | Le code de connexion donné par GOG, puis le jeton de renouvellement ; identifiant public du client GOG Galaxy |
| `embed.gog.com/user/data/games` | Liste de tes jeux, relue après 6 h ou par « Relire » | Le jeton d'accès de GOG |
| `api.gog.com/products` | Fiches publiques des jeux possédés (gardées 30 jours), puis l'installeur d'un jeu quand tu cliques sur « Installer » | Numéros GOG des jeux ; le jeton d'accès seulement pour demander le lien de téléchargement |
| `*.gog.com` (serveurs de téléchargement de GOG) | Téléchargement de l'installeur, après ton clic sur « Installer » | Rien d'autre que l'adresse donnée par GOG |
| `gameplay.gog.com` | Succès des jeux GOG installés : après un scan, une fois par jour au plus par jeu (plus tôt si tu y as joué depuis), et à l'ouverture de l'onglet Succès, ou de l'Accueil pour le jeu que tu veux platiner, s'ils ont plus de 10 min | Jeton du compte, ton numéro de compte GOG, numéro GOG du jeu, langue |
| `images.gog-statics.com`, `images.gog.com` | Vignettes des jeux et icônes des succès | Adresse de l'image |
| `www.epicgames.com` | Connexion (page d'Epic, dans sa fenêtre) | Ce que tu saisis sur la page d'Epic, que Ludex ne lit pas |
| `account-public-service-prod03.ol.epicgames.com` | Échange, renouvellement et fin des jetons (à la déconnexion) | Le code de connexion donné par Epic, puis le jeton de renouvellement ; identifiant public du client du launcher Epic |
| `library-service.live.use1a.on.epicgames.com` | Liste de tes jeux, relue après 6 h ou par « Relire » | Le jeton d'accès d'Epic |
| `catalog-public-service-prod06.ol.epicgames.com` | Fiches des jeux possédés (titre, type, plateforme, image), gardées 30 jours | Numéros de catalogue des jeux ; le jeton d'accès d'Epic |
| `store.epicgames.com/graphql` (liste) | Liste publique des succès des jeux Epic installés, gardée 7 jours (moins si Steam n'a pas répondu, voir plus bas) : après un scan, à la connexion, et à l'ouverture de l'onglet Succès | Identifiant Epic du jeu et langue, sans jeton ni compte |
| `store.epicgames.com/graphql` (tes succès) | Seulement pour un jeu qui a des succès chez Epic : une fois par jour au plus par jeu (plus tôt si tu y as joué depuis), et à l'ouverture de l'onglet Succès, ou de l'Accueil pour le jeu que tu veux platiner, s'ils ont plus de 10 min | Jeton d'accès, ton numéro de compte Epic, identifiant Epic du jeu |
| `shared-static-prod.epicgames.com` | Icônes des succès Epic | Adresse de l'image |

Pour retrouver un succès Epic dans la version Steam du jeu (astuces, carte), Ludex demande aussi la liste publique de Steam, avec le numéro Steam du jeu et la langue seulement. Ton numéro de compte Epic et les succès lus sont gardés sur ton PC, dans le dossier de données de Ludex, sans chiffrement ; « Se déconnecter » les efface.

Ludex ne télécharge rien pour Epic : « Installer dans Epic » ouvre le launcher Epic de ton PC sur le jeu.

### Jeux Ubisoft, Amazon Games et itch.io pas installés (sans compte)

La section « Pas installés » lit en lecture seule la liste que l'appli garde déjà sur ton PC : cache d'Ubisoft Connect (jeux et numéros possédés seulement, jamais les clés d'activation que ce fichier peut contenir), bases locales d'Amazon Games et d'itch.io. Quand Ubisoft Connect chiffre son cache pour ton compte Windows, Ludex le déchiffre en mémoire et ne garde ni la clé ni le contenu. Rien n'est envoyé à ces boutiques ; seuls les titres sans image sont cherchés sur Steam puis sur le Microsoft Store (tableaux plus haut), jamais ceux d'itch.io.

### Clé Web API Steam facultative (absente par défaut)

Sans clé, la section « Pas installés » montre les jeux Steam déjà lancés sur ton compte, lus sur ton PC (`localconfig.vdf` et les fichiers `appinfo` de Steam) : rien n'est envoyé. Seulement si tu colles ta clé Web API Steam personnelle dans Paramètres > Comptes, Ludex demande la liste complète de tes jeux à Steam. La clé est vérifiée par cette même requête, puis chiffrée pour ton compte Windows (DPAPI) dans `comptes.bin`, jamais montrée à l'interface, dans le journal, le Diagnostic ni l'export. « Retirer la clé » l'efface avec la liste.

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `api.steampowered.com/IPlayerService/GetOwnedGames` | À l'enregistrement de la clé, puis liste relue après 6 h ou par « Relire » | Ta clé Web API et l'identifiant Steam (SteamID64) du compte de ce PC |
| `api.steampowered.com/IPublishedFileService/QueryFiles` | Mode « Restants » ou « À faire » de l'onglet Succès d'une fiche, au plus une fois par semaine et par jeu | Ta clé Web API et le numéro Steam du jeu (aucun identifiant de compte) |
| `api.steampowered.com/ISteamUser/GetPlayerSummaries` | Juste après, pour le pseudo des auteurs des guides | Ta clé Web API et les identifiants Steam publics des auteurs |

Avec la clé, l'onglet Succès liste aussi les six guides « Achievements » les mieux notés du jeu par la communauté Steam : titre, pseudo de l'auteur, votes et vignette, mis en cache une semaine dans `achievement-guides.json`. Ludex ne lit jamais le texte d'un guide. Avec ou sans clé, « Guide », « Vidéo », « Tous les guides sur Steam » et « Vidéos du 100 % » ouvrent dans ton navigateur une adresse construite par Ludex : les guides du jeu sur `steamcommunity.com` (filtrés « Achievements », avec le nom du succès cherché) ou une recherche `youtube.com` (titre du jeu et nom du succès). Pour un succès caché pas encore débloqué, seul le titre du jeu sert. Les succès marqués « À faire » ou cochés à la main, tes notes et tes objectifs restent dans `user-data.json`. Les boutons « Sites de trophées » ouvrent dans ton navigateur une recherche `duckduckgo.com` limitée au site choisi (PSTHC, PSNProfiles, PowerPyx, TrueAchievements ou RetroAchievements), avec le titre du jeu : Ludex ne contacte ni DuckDuckGo ni ces sites. Sur la carte d'un jeu, livrée avec Ludex, « Photos » et « Vidéos » ouvrent dans ton navigateur une recherche `duckduckgo.com` ou `youtube.com` avec le titre du jeu, l'objet et la zone ; les points cochés restent dans `user-data.json`. Les astuces de succès sont livrées avec Ludex, sans rien demander à Internet ; un clic sur une de leurs sources ouvre la page du site dans ton navigateur.

« Obtenir une clé » ouvre `steamcommunity.com/dev/apikey` dans ton navigateur. « Installer dans Steam » ouvre Steam sur le jeu (`steam://install/<numéro>`) : Ludex ne télécharge rien pour Steam.

### Clé SteamGridDB facultative (absente par défaut)

Seulement si tu colles ta clé SteamGridDB personnelle dans la fenêtre « Images » d'un jeu, Ludex y propose aussi des images de cette base tenue par des joueurs. La clé est vérifiée par une recherche du mot « Portal », puis chiffrée pour ton compte Windows (DPAPI) dans `comptes.bin`, jamais montrée à l'interface, dans le journal, le Diagnostic ni l'export. « Retirer la clé » l'efface.

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `www.steamgriddb.com/api/v2` | À l'enregistrement de la clé, à l'ouverture de la fenêtre « Images » d'un jeu et à chaque recherche dedans | Ta clé, le titre du jeu ou le texte tapé (100 caractères au plus), puis le numéro SteamGridDB du jeu trouvé |
| `cdn2.steamgriddb.com` | Affichage des images proposées, puis téléchargement de celle que tu choisis | Adresse de l'image, sans la clé |

« Obtenir une clé » ouvre `www.steamgriddb.com/profile/preferences/api` dans ton navigateur. Tes propres images, choisies, collées ou déposées, restent sur ton PC.

### Clé GG.deals facultative (absente par défaut)

Seulement si tu colles ta clé GG.deals personnelle dans Paramètres > Comptes et Discord, Ludex montre pour chaque souhait et chaque jeu cherché dans la section « Souhaits » le meilleur prix des boutiques officielles, celui des revendeurs de clés et les plus bas historiques, lus sur [GG.deals](https://gg.deals). La clé est vérifiée en demandant le prix de Portal 2, puis chiffrée pour ton compte Windows (DPAPI) dans `comptes.bin`, jamais montrée à l'interface, dans le journal, le Diagnostic ni l'export. « Retirer la clé » l'efface avec les prix gardés. GG.deals peut relier cette clé à ton compte chez lui, donc savoir quels jeux tu suis ou cherches. « Montrer aussi les revendeurs de clés » (mêmes Paramètres) cache leurs prix ; la requête reste la même.

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `api.gg.deals/v1/prices/by-steam-app-id` | À l'enregistrement de la clé, puis une fois par jour au plus et par jeu suivi ou trouvé par une recherche, tant que le suivi des prix est actif | Ta clé, les numéros Steam de ces jeux, région du pays des prix (aucune demande si GG.deals ne le couvre pas) |

« Obtenir une clé » ouvre `gg.deals/api` dans ton navigateur ; un clic sur un prix comparé, ou sur « Comparer les prix » (proposé même sans clé), ouvre la page du jeu sur `gg.deals`. Ce site peut toucher une commission sur ses propres liens vers les boutiques ; Ludex n'en ajoute aucun et ne touche rien.

### Espace en ligne facultatif (aucun profil par défaut)

Un profil pour retrouver tes amis et partager tes guides et tes avis. Tant que tu n'en crées pas, Ludex n'envoie rien de toi à ce serveur, et tout le reste de Ludex marche pareil. Il n'y a ni e-mail ni mot de passe : une clé tirée au hasard, chiffrée pour ton compte Windows (DPAPI) dans `comptes.bin`, jamais montrée à l'interface, dans le journal, le Diagnostic ni l'export. Le serveur n'en garde qu'une empreinte.

| Hôte | Quand | Envoyé |
| --- | --- | --- |
| `ludex.a-nerow.fr` | Quand tu ouvres le formulaire d'inscription | Rien : Ludex demande si une invitation est nécessaire |
| `ludex.a-nerow.fr` | À l'inscription et quand tu modifies ton profil | Pseudo, présentation, réglages de partage, invitation, « 15 ans ou plus » (vérifié, pas gardé) |
| `ludex.a-nerow.fr` | Avec un profil : à l'ouverture de « Amis », 2 min après le lancement de Ludex, puis toutes les 6 h | Nombre de jeux, de jeux terminés et de jeux à 100 % ; total d'heures et cinq jeux les plus joués si tu les partages |
| `ludex.a-nerow.fr` | Recherche, demande d'ami, blocage, signalement | Ce que tu tapes ou choisis |
| `ludex.a-nerow.fr` | Avec un profil : à l'ouverture de l'onglet Succès d'un jeu. Sans profil, ou pour un jeu « Autres » ou d'émulateur : seulement après ton clic sur « Voir les guides des joueurs » | Titre et numéro Steam du jeu, pas gardés |
| `ludex.a-nerow.fr` | Quand tu publies, modifies ou votes pour un guide | Le guide, le jeu et le succès dont il parle ; ton vote |
| `ludex.a-nerow.fr` | Avec un profil : à l'ouverture de la fiche d'un jeu, puis au plus toutes les 10 minutes pour ce jeu. Sans profil, ou pour un jeu « Autres » ou d'émulateur : seulement après ton clic sur « Voir les avis » | Titre et numéro Steam du jeu, pas gardés |
| `ludex.a-nerow.fr` | Quand tu choisis de montrer un avis à tes amis ou à tous les joueurs, puis à chaque enregistrement ; quand tu votes pour un avis ou le signales | Le jeu, tes notes, tes textes, si tu l'as terminé, tes heures sur ce jeu si ton profil les montre ; ton vote ou ton signalement |

Jamais envoyés : les jeux masqués, le détail de tes parties, ta liste de jeux complète. Un jeu « Autres » ou d'émulateur n'est jamais dans tes jeux les plus joués.

Le serveur est tenu par l'auteur de Ludex, en France. Cloudflare transmet les échanges et voit ton adresse IP ; une copie de secours chiffrée y est gardée 28 jours au plus. Tes amis voient ton profil, ou tous les inscrits si tu le choisis ; tes guides sont lisibles par tous, et chaque avis par tes amis ou par tous, comme tu le choisis. Un avis jamais publié reste sur ton PC. Tu peux télécharger ou supprimer ton profil dans la section « Amis ». Les règles complètes sont sur `https://ludex.a-nerow.fr`.

### Images

Ces adresses sont construites par Ludex à partir d'un numéro Steam ou d'un nom d'image ; Ludex télécharge certaines images dans son cache, l'interface en affiche d'autres directement.

| Hôte | Contenu | Envoyé |
| --- | --- | --- |
| `cdn.cloudflare.steamstatic.com`, `shared.akamai.steamstatic.com` | Jaquettes, images de fond, logos, icônes des succès, images de la liste de souhaits | Adresse de l'image (numéro Steam du jeu dedans) |
| `video.akamai.steamstatic.com` | Extrait vidéo sans son du jeu sur lequel tu t'arrêtes, téléchargé une fois ; jamais si tu coupes « Extraits vidéo » | Adresse de l'extrait (numéro Steam du jeu dedans) |
| `store-images.s-microsoft.com` | Jaquettes et images de fond trouvées dans le Microsoft Store | Adresse de l'image |
| `clan.akamai.steamstatic.com`, `clan.fastly.steamstatic.com` | Images des actualités Steam | Adresse de l'image |
| `images.steamusercontent.com` | Vignettes des mods Workshop | Adresse de la vignette |
| `cdn1.epicgames.com`, `cdn2.unrealengine.com` | Images des jeux gratuits d'Epic, vignettes des jeux Epic pas installés (compte Epic connecté) | Adresse de l'image (réduite par le CDN) |
| `www.gamerpower.com` | Images des jeux offerts par les autres boutiques | Adresse de l'image |
| `shared.akamai.steamstatic.com` | En-têtes des jeux Steam pas installés ou offerts | Adresse de l'image (numéro Steam du jeu dedans) |
| `images.gog-statics.com` | Vignettes des jeux GOG pas installés (compte GOG connecté) | Adresse de la vignette |
| `raw.githubusercontent.com` | Jaquettes des jeux d'émulateur (libretro-thumbnails) | Adresse de l'image |

## Ce qui n'est jamais envoyé

- Ton nom d'utilisateur Windows, tes chemins de dossiers, le nom de ton PC.
- Ton identifiant de compte Steam (lu sur le disque pour trouver ton temps de jeu), sauf à `api.steampowered.com` si tu enregistres une clé Web API Steam.
- Ton historique, tes favoris, statuts, notes, avis, collections, options de lancement. Ton temps de jeu non plus, sauf le total et les cinq jeux que tu choisis de partager dans l'espace en ligne.
- Le contenu de tes fichiers, de tes sauvegardes ou de tes captures.

## Ce qui part seulement si tu le fais

- **Titres** : le titre envoyé à Steam, au Microsoft Store, à HowLongToBeat, à Wikidata et à SteamGridDB est celui que Ludex affiche. Pour un jeu « Autres », il vient du nom de l'exécutable ou du dossier ; si tu renommes un jeu, c'est le nouveau titre qui est utilisé. Les alias de recherche, eux, restent sur ton PC.
- **Liens** : « Voir le dépôt », « Lire sur Steam », « Voir dans Steam », « Voir sur Epic », « Voir l'offre » ouvrent ton navigateur, Steam ou le launcher Epic sur une adresse fixée par Ludex.
- **Don** : « Ouvrir Ko-fi » (Paramètres, À propos) ouvre `ko-fi.com/nerow` dans ton navigateur. Ludex n'y transmet rien et ne sait pas si tu as donné ; le don se fait entièrement sur Ko-fi, selon ses propres règles.
- **Rapport de diagnostic** : copié dans le presse-papiers seulement quand tu cliques sur « Copier le rapport ». Il est anonymisé (dossier et nom d'utilisateur remplacés par `%USERPROFILE%` et `%USERNAME%`, compte Steam masqué) ; tu choisis à qui l'envoyer.
- **Signaler un problème** : « Ouvrir GitHub » ouvre dans ton navigateur une page `github.com/Nerow75/ludex/issues/new` déjà remplie avec le texte affiché dans Ludex, donc transmis à GitHub à l'ouverture et publié seulement si tu valides là-bas : versions de Ludex, de Windows et de WebView2, launchers présents avec leur nombre de jeux, services en erreur, module des dernières erreurs du journal. Aucun dossier, titre de jeu ni texte d'erreur. « Copier le message » met le rapport de diagnostic complet dans le presse-papiers, à envoyer en privé : il cite des dossiers et des titres de jeux.
- **Export des données** : une archive `.zip` écrite là où tu le choisis, jamais envoyée.
- **Carte joueur** (section « Amis ») : un fichier `.json` écrit là où tu le choisis, que tu envoies toi-même à un ami ; Ludex ne l'envoie jamais. Il contient le pseudo que tu tapes, un numéro tiré au hasard pour reconnaître tes cartes suivantes, la date et tes jeux installés (titre, launcher, numéro Steam) avec, selon tes choix, temps de jeu, statuts et favoris, nombre de succès. Jamais les jeux masqués, tes dossiers ni tes notes perso ; les jeux sans launcher et d'émulateur seulement si tu le demandes. Les cartes de tes amis restent sur ton PC.
- **Statut Discord** (désactivé par défaut) : s'il est activé, Ludex parle au client Discord de ton PC par un canal local ; c'est Discord qui affiche alors à tes amis le titre du jeu, son launcher ou sa console, l'heure de début et sa jaquette publique (ou seulement « En jeu » si tu masques le nom), que le jeu soit lancé depuis Ludex ou ailleurs pendant que Ludex tourne. Un jeu masqué dans Ludex n'est jamais montré, et tes images perso ne sont jamais transmises : Discord reçoit seulement l'adresse publique d'une image (Steam, Microsoft Store ou libretro-thumbnails, et le logo de Ludex sur GitHub) et la charge lui-même. Ludex ne contacte pas les serveurs de Discord.
- **Image de ton avis** : dessinée sur ton PC, puis copiée ou enregistrée là où tu le choisis. « Ouvrir Instagram » ouvre seulement `www.instagram.com` dans ton navigateur : Ludex n'envoie ni l'image ni ton avis.

## Installeur

L'installeur NSIS télécharge WebView2 depuis Microsoft seulement s'il manque sur ton PC (Windows 11 l'a déjà). Il n'envoie rien d'autre.

## Contact

Questions ou signalements : [issues du dépôt](https://github.com/Nerow75/ludex/issues).
