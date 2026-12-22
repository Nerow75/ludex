# Ouvrir l'espace en ligne (brouillon)

Rien ici n'est en vigueur. À lire le jour où Nerow décide d'ouvrir le serveur à Internet. Les textes ci-dessous se posent dans le même commit que l'adresse, dans une version qui la contient, jamais avant : tant que le serveur est fermé, les promesses actuelles sont vraies. Remplacer partout `ADRESSE` par l'hôte choisi (`ludex.<domaine>`).

## Avant d'ouvrir

1. **Accord de Nerow** pour l'ouverture, puis pour la version qui contient l'adresse.
2. **Domaine** géré par Cloudflare. Un sous-domaine d'un domaine existant suffit, à deux conditions, à vérifier dans le tableau de bord :
   - « Bot Fight Mode » coupé sur ce domaine (Security Settings, filtre « Bot traffic »). Il vaut pour tout le domaine, peut bloquer une application comme Ludex, et ni une règle WAF ni une Page Rule ne l'évite ([documentation](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/)). S'il protège déjà un autre site de ce domaine, prendre un autre domaine plutôt que de le couper.
   - La règle de limite de débit de l'offre gratuite n'est pas déjà prise. Sinon, s'en passer : la base a ses propres limites par profil.
3. **Page des règles** : nom et contact à la place de `A_REMPLIR_EDITEUR` et `A_REMPLIR_CONTACT`, écrits sur le NAS, jamais dans le dépôt ni une conversation.
4. **Tunnel** : étapes « Ouvrir à Internet » de `server/README.md`. Le jeton se colle dans `.env` sur le NAS. Les étapes du tableau de bord ont été relues dans la [documentation](https://developers.cloudflare.com/tunnel/get-started/) le 22/12/2026, jamais essayées.
5. **Contrôle** depuis un autre réseau (téléphone en 4G) : la page des règles s'affiche, puis `sh check.sh` sur le NAS finit par « CONTROLE BON ».
6. **Essai de l'app Windows** contre `https://ADRESSE`, avec un seul profil, avant toute invitation.
7. **Premier profil** : `ludex.first_invite(1)` puis `ludex.make_admin('Pseudo')`.

Refermer à tout moment : `docker compose stop tunnel`.

## Confidentialité

### `PRIVACY.md`

Première phrase, remplacer « Il n'a ni serveur ni télémétrie et ne demande aucun compte (les comptes GOG et Epic Games, la clé Web API Steam et la clé SteamGridDB sont facultatifs et coupés par défaut) » par :

> Il n'a pas de télémétrie et ne demande aucun compte (l'espace en ligne, les comptes GOG et Epic Games, la clé Web API Steam et la clé SteamGridDB sont facultatifs et coupés par défaut)

Nouvelle rubrique, après « Clé SteamGridDB facultative » :

> ### Espace en ligne facultatif (aucun profil par défaut)
>
> Un profil pour retrouver tes amis et partager tes guides. Tant que tu n'en crées pas, Ludex n'envoie rien de toi à ce serveur, et tout le reste de Ludex marche pareil. Il n'y a ni e-mail ni mot de passe : une clé tirée au hasard, chiffrée pour ton compte Windows (DPAPI) dans `comptes.bin`, jamais montrée à l'interface, dans le journal, le Diagnostic ni l'export. Le serveur n'en garde qu'une empreinte.
>
> | Hôte | Quand | Envoyé |
> | --- | --- | --- |
> | `ADRESSE` | Quand tu ouvres le formulaire d'inscription | Rien : Ludex demande si une invitation est nécessaire |
> | `ADRESSE` | À l'inscription et quand tu modifies ton profil | Pseudo, présentation, réglages de partage, invitation, « 15 ans ou plus » (vérifié, pas gardé) |
> | `ADRESSE` | Avec un profil : à l'ouverture de « Amis », 2 min après le lancement de Ludex, puis toutes les 6 h | Nombre de jeux, de jeux terminés et de jeux à 100 % ; total d'heures et cinq jeux les plus joués si tu les partages |
> | `ADRESSE` | Recherche, demande d'ami, blocage, signalement | Ce que tu tapes ou choisis |
> | `ADRESSE` | Avec un profil : à l'ouverture de l'onglet Succès d'un jeu. Sans profil, ou pour un jeu « Autres » ou d'émulateur : seulement après ton clic sur « Voir les guides des joueurs » | Titre et numéro Steam du jeu, pas gardés |
> | `ADRESSE` | Quand tu publies, modifies ou votes pour un guide | Le guide, le jeu et le succès dont il parle ; ton vote |
>
> Jamais envoyés : les jeux masqués, le détail de tes parties, ta liste de jeux complète. Un jeu « Autres » ou d'émulateur n'est jamais dans tes jeux les plus joués.
>
> Le serveur est tenu par l'auteur de Ludex, en France. Cloudflare transmet les échanges et voit ton adresse IP ; une copie de secours chiffrée y est gardée 28 jours au plus. Tes amis voient ton profil, ou tous les inscrits si tu le choisis ; tes guides sont lisibles par tous. Tu peux télécharger ou supprimer ton profil dans la section « Amis ». Les règles complètes sont sur `https://ADRESSE`.

« Ce que Ludex écrit » : ajouter « dernier état de l'espace en ligne » après « cartes de tes amis ».

« Ce qui n'est jamais envoyé », ligne du temps de jeu :

> - Ton historique, tes favoris, statuts, notes, avis, collections, options de lancement. Ton temps de jeu non plus, sauf le total et les cinq jeux que tu choisis de partager dans l'espace en ligne.

### `PRIVACY.en.md`

Première phrase, remplacer « It has no server and no telemetry and asks for no account (the GOG and Epic Games accounts, the Steam Web API key and the SteamGridDB key are optional and off by default) » par :

> It has no telemetry and asks for no account (the online space, the GOG and Epic Games accounts, the Steam Web API key and the SteamGridDB key are optional and off by default)

Nouvelle rubrique :

> ### Optional online space (no profile by default)
>
> A profile to find your friends and share your guides. Until you create one, Ludex sends nothing about you to this server, and the rest of Ludex works the same. There is no email and no password: a random key, encrypted for your Windows account (DPAPI) in `comptes.bin`, never shown to the interface, in the log, the Diagnostics or the export. The server only keeps a fingerprint of it.
>
> | Host | When | Sent |
> | --- | --- | --- |
> | `ADRESSE` | When you open the sign-up form | Nothing: Ludex asks whether an invitation is needed |
> | `ADRESSE` | When you sign up and when you edit your profile | Nickname, introduction, sharing settings, invitation, "15 or older" (checked, not kept) |
> | `ADRESSE` | With a profile: when "Friends" opens, 2 min after Ludex starts, then every 6 h | Number of games, finished games and games at 100%; total hours and your five most played games if you share them |
> | `ADRESSE` | Search, friend request, block, report | What you type or pick |
> | `ADRESSE` | With a profile: when a game's Achievements tab opens. Without a profile, or for an "Other" or emulated game: only after you click "See player guides" | The game's title and Steam number, not kept |
> | `ADRESSE` | When you publish, edit or vote for a guide | The guide, the game and achievement it is about; your vote |
>
> Never sent: hidden games, the details of your sessions, your full game list. An "Other" or emulated game is never among your most played games.
>
> The server is run by the author of Ludex, in France. Cloudflare carries the traffic and sees your IP address; an encrypted backup is kept there for 28 days at most. Your friends see your profile, or every member if you choose so; your guides can be read by everyone. You can download or delete your profile in the "Friends" section. The full rules are at `https://ADRESSE`.

« What Ludex writes » : ajouter « the last state of the online space » après « your friends' cards ».

« Never sent », ligne du temps de jeu :

> - Your history, favorites, statuses, notes, reviews, collections, launch options. Nor your playtime, except the total and the five games you choose to share in the online space.

## README

| Fichier | Où | Texte |
|---|---|---|
| `README.md` | « Aucun compte obligatoire », à la fin | L'espace en ligne (profil, amis, guides) est facultatif lui aussi. |
| `README.md` | Ligne « Amis » | « Amis » : compare ta bibliothèque avec un ami par un fichier que vous vous envoyez, sans compte ni serveur, ou crée un profil facultatif pour vous retrouver en ligne et partager vos guides. |
| `README.md` | Confidentialité, première phrase | Ludex n'envoie aucune télémétrie et ne crée un profil en ligne que si tu le demandes. |
| `README.md` | « (aucun serveur de Ludex au milieu) » | (aucun serveur de Ludex au milieu, sauf l'espace en ligne si tu t'en sers) |
| `README.md` | Tableau | `ADRESSE`, seulement si tu t'en sers : profil, amis et guides des joueurs. Envoyé : pseudo, chiffres que tu partages, guides, titre du jeu dont tu ouvres les guides |
| `README.md` | « Jamais envoyés » | temps de jeu (sauf ce que tu partages dans l'espace en ligne) |
| `README.en.md` | « No account required », à la fin | The online space (profile, friends, guides) is optional too. |
| `README.en.md` | Ligne « Friends » | "Friends": compare your library with a friend through a file you send each other, without an account or a server, or create an optional profile to meet online and share your guides. |
| `README.en.md` | Privacy, première phrase | Ludex sends no telemetry and only creates an online profile if you ask for one. |
| `README.en.md` | « (no Ludex server in between) » | (no Ludex server in between, except the online space if you use it) |
| `README.en.md` | Tableau | `ADRESSE`, only if you use it: profile, friends and player guides. Sent: nickname, the figures you share, guides, title of the game whose guides you open |
| `README.en.md` | « Never sent » | playtime (except what you share in the online space) |

## Dans Ludex

`settings.about.services`, une entrée `hub` (français et anglais seulement, les autres langues se replient sur l'anglais) :

- fr : « Espace en ligne de Ludex (facultatif, `ADRESSE`) », « Sans profil : seulement le titre du jeu dont tu demandes les guides. Avec un profil : pseudo, chiffres que tu partages, demandes d'amis et guides. »
- en : "Ludex online space (optional, `ADRESSE`)", "Without a profile: only the title of a game whose guides you ask for. With a profile: nickname, the figures you share, friend requests and guides."

`servicesNote` reste vrai. Ajouter l'espace en ligne aux services du Diagnostic s'il doit y figurer.
