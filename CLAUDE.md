# Ludex

Launcher hub pour Windows : détecte les jeux installés de tous les launchers (Steam, Epic, GOG, Ubisoft, EA, Battle.net, Rockstar, Xbox, Riot, Amazon, itch.io, Heroic, Minecraft, HoYoPlay, Wargaming et dix-sept autres, émulateurs, « Autres ») et les lance depuis une seule interface. Objectif : plus moderne et plus beau que Playnite ou GOG Galaxy.

Dépôt public sous GPL-3.0 : tout ce qui est versionné ici est lisible par tous, cette documentation comprise.

## Stack

- Tauri 2 (Rust, edition 2024) dans `src-tauri/`
- React 19 + TypeScript + Vite dans `src/`
- Interface en français (langue de référence, par défaut), en anglais, et dans des langues traduites qui se replient sur l'anglais
- Polices embarquées via @fontsource-variable : SN Pro (interface et chiffres), Geist Mono (chemins, options, codes)

## Commandes

- `npm run tauri dev` : lance l'app
- `npx tsc --noEmit`, `npm test` puis `npm run build` : vérif front
- `cd src-tauri && cargo test` : tests Rust
- `cd src-tauri && cargo clippy --all-targets` : doit rester sans avertissement (la CI échoue au premier)
- `npm run site` puis `npm run site:preview` : site de présentation, construit dans `dist-site/`
- `npm run essai` : l'interface du dossier de travail dans un navigateur, jeux d'exemple et vraies cartes, sans Windows ni Rust
- `npx tauri build --no-bundle` : build de release sans installeur, seule façon de tester la CSP
- `cd src-tauri && cargo test <nom>_this_pc -- --ignored --nocapture` : relevés réels sur ce PC, un par domaine, liste dans `docs/claude/commandes.md`

### Quoi lancer, et quand

- Texte, style ou doc : rien, ou un coup d'œil au rendu.
- Front : `npm test` dure quelques secondes, il se lance en entier. `tsc` et `build` une fois en fin de tâche.
- Rust, pendant le travail : `cargo test <module>`. La suite et clippy une fois avant la fusion.
- Sans Windows ni Rust (Mac, cloud) : pousser la branche et lire le workflow « Vérification », qui joue tout sous Windows. Fusionner seulement s'il est vert. Dire ce qui n'a pas été vu dans la vraie app.
- Relevés `*_this_pc` : seulement celui du domaine touché, sur le PC Windows.

Une instance de Ludex déjà ouverte empêche d'en lancer une seconde, `tauri dev` compris : la fermer avant.

## À ne jamais casser

### Sécurité

- Le front n'envoie qu'un id de jeu (ou une clé d'une liste fermée). Commande de lancement, dossier et URI sont reconstruits côté Rust depuis l'état. Ne jamais exposer de commande qui prend un chemin ou une URI arbitraire venant du front.
- Options de lancement : validées et découpées côté Rust, passées en arguments du processus ou encodées dans l'URI Steam, jamais une chaîne de shell.
- Les liens `ludex://` peuvent venir de n'importe quelle page ou fichier : seul un id de jeu en sort.
- Les jetons GOG et Epic, la clé Steam et la clé SteamGridDB ne sortent jamais de Rust.
- CSP stricte dans `tauri.conf.json` (`csp` et `devCsp`) ; toute nouvelle origine d'image va dans `img-src`.
- Le front n'a que `core:default`, plus `core:window:allow-start-dragging` pour la fenêtre principale. Les plugins Tauri s'utilisent depuis Rust, sans permission au front.

### Données de l'utilisateur

- Préférences dans `user-data.json` du dossier `%APPDATA%/com.ludex.app` : champ absent = vide, valeur inconnue = défaut, sans perdre le reste.
- Les sources lisent fichiers locaux et registre, en lecture seule. Ludex n'écrit jamais dans les fichiers de Steam ni d'un autre launcher.
- Le déplacement de jeu (`game_move.rs`) et celui des données (`relocate.rs`) touchent à de vrais fichiers : copie dans un dossier temporaire, vérification, bascule, et l'original supprimé en dernier. Garder cet ordre.
- Les tests `*_this_pc` ne touchent jamais au dossier de données de l'app : cache dans `%TEMP%`.
- Les fonctions `notify-preview` et `welcome-preview` et `VITE_LUDEX_FAKE_GAMES` ne vont jamais dans une build publiée.

### Publication

- Clé privée des mises à jour : `%USERPROFILE%\.tauri\ludex-updater.key`, hors du dépôt. Ne jamais la committer. La perdre interdit toute mise à jour des versions installées.
- Version identique dans `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` et `package.json`.
- Un nouveau service en ligne se déclare dans `PRIVACY.md`, `PRIVACY.en.md`, le tableau des deux README et `settings.about.services`.
- Quand une version stable est publiée (ni bêta, ni correction), ajouter une très courte ligne à la page Sorties du portfolio (www.a-nerow.fr/sorties). Autre dépôt, `Nerow75/PortFolio` : une entrée en haut de `app/data/sorties.ts` avec `slug: 'ludex'`, la date, la version (`0.3`) et une seule phrase simple, en français et en anglais, en suivant le `CLAUDE.md` de ce dépôt. S'il n'est pas accessible, donner à Nerow l'entrée prête à coller.

## Conventions

- Écran à créer ou à refaire : skill `design-nrw` s'il est disponible, avec `DESIGN.md`.
- Zone sensible (commandes Tauri, liens `ludex://`, jetons, déplacement de fichiers, serveur) : relecture de sécurité avant la fusion.
- Interface et messages d'erreur dans les deux langues : tout nouveau texte va dans les dictionnaires (`src/locales/fr` et `en`) ou passe par `tr!` côté Rust, jamais en dur. Les autres langues ne se touchent pas en passant : texte absent = anglais.
- Ne jamais utiliser le tiret cadratin dans les textes.
- Couleurs, tailles, espacements, rayons, ombres et durées : toujours les tokens `--lx-*` de `src/styles/tokens.css` (décrits dans `DESIGN.md`), jamais de valeur en dur.
- Une nouvelle fonction pure de `src/lib/` arrive avec ses tests Vitest (noms des tests en français), pas de script Node jetable. Pas de test des composants React.
- Appels `invoke` et types regroupés dans `src/lib/api.ts`.

## Suivi des tâches (Hub NRW)

Les tâches de ce projet sont dans le Hub NRW, commun au Mac, au PC fixe et au cloud. Le plugin `taches-nrw` donne au début de la session les tâches ouvertes et les commandes.

- Vrai travail (code, maquette, réglage) : prendre la tâche qui correspond, sinon la créer. Pas pour une simple question.
- Avant de finir : écrire la suite dans la tâche et pousser son code. Ce qui reste sur une seule machine ne se reprend pas ailleurs.
- Tâche marquée « NE PAS REPRENDRE ICI » : prévenir NRW, ne pas forcer.
- Après la mise en production d'une version : lancer `version <nom>`, qui y range les tâches finies.
- Le hub lit les signalements dans les issues GitHub : garder la ligne `Ludex <version>` écrite par « Signaler un problème ».
- Pas de liste au début de la session : le plugin ou le hub manque. Continuer sans, et le dire à la fin.

## Où lire le détail

Chaque fichier garde les règles et les choix de son domaine. Un renvoi « voir « X » » désigne une rubrique en gras : `grep -rn "\*\*X" docs/claude`.

| Quand tu... | Lis |
|---|---|
| lances un relevé réel, mesures avec une fausse bibliothèque, construis l'installeur, écris un test du front | `docs/claude/commandes.md` |
| ajoutes une commande Tauri, touches à `lib.rs`, `App.tsx`, au scan progressif, aux raccourcis clavier ou manette, ou ajoutes une dépendance Rust | `docs/claude/architecture.md` |
| touches à la détection d'un launcher, aux dossiers « Jeux », aux jeux ajoutés à la main, à l'état d'installation ou au rescan automatique | `docs/claude/sources-jeux.md` |
| touches aux dossiers de jeux choisis, aux versions d'un build, à l'ajout de fichiers ou de raccourcis, au glisser-déposer ou à la recherche de jeux sur le PC | `docs/claude/jeux-sans-launcher.md` |
| touches aux émulateurs, aux ROMs, à leurs jaquettes ou à leurs fiches | `docs/claude/emulation.md` |
| touches au temps de jeu, à l'historique des sessions, au relevé de performances ou aux images par seconde | `docs/claude/temps-de-jeu.md` |
| touches aux jaquettes, images perso, SteamGridDB, captures d'écran, fiches, ambiances, durées de vie, configuration requise ou corrections par jeu | `docs/claude/images-et-fiches.md` |
| touches aux actualités, aux mods Workshop, à la page Découvrir, à la liste de souhaits, aux prix comparés ou aux jeux offerts | `docs/claude/boutiques.md` |
| touches aux comptes GOG, Epic ou Steam, aux listes locales d'Ubisoft, Amazon Games ou itch.io, ou à la section « Pas installés » | `docs/claude/comptes.md` |
| touches aux succès (Steam, GOG), aux guides pour platiner ou à la vitrine | `docs/claude/succes.md` |
| touches à la carte interactive d'un jeu, ou ajoutes celle d'un autre jeu | `docs/claude/cartes.md` |
| touches à la copie ou à la restauration des sauvegardes de jeux, émulateurs compris | `docs/claude/sauvegardes.md` |
| touches au stockage, à « Désinstaller… », au déplacement d'un jeu ou des données lourdes | `docs/claude/stockage.md` |
| ajoutes un champ à `user-data.json`, ou touches à l'export, à l'import ou à l'import depuis Playnite | `docs/claude/donnees-utilisateur.md` |
| touches au lancement d'un jeu : options, écran et son par jeu, écran de lancement, lien `ludex://`, raccourci, Jump List | `docs/claude/lancement.md` |
| touches à la recherche rapide, aux notifications, à Discord, à la zone de notification, au démarrage avec Windows ou à l'instance unique | `docs/claude/integration-windows.md` |
| touches aux Paramètres, au premier lancement, au diagnostic ou au journal d'erreurs | `docs/claude/parametres.md` |
| touches à la grille, la vue liste, la recherche, la fiche à onglets, les versions d'un même jeu, le menu contextuel, la barre latérale, la barre de titre, les collections ou le mode canapé | `docs/claude/interface.md` |
| touches à « Pour toi », au temps libre (« J'ai 45 min »), au récap, à la rétro de l'année, au journal des jours ou aux statistiques | `docs/claude/recap-et-stats.md` |
| touches à la section « Amis », à la carte joueur ou à un partage entre joueurs | `docs/claude/amis.md` |
| touches aux avis (notes par critère, avis des joueurs, anti-spoil), au tri par note ou à l'image à partager | `docs/claude/avis.md` |
| touches au serveur (`server/`), aux profils en ligne, aux demandes d'amis, aux guides et avis des joueurs ou à la modération | `docs/claude/espace-en-ligne.md` |
| touches aux couleurs, thèmes, accents, logos, espacements, rayons, composants, ou crées un écran | `DESIGN.md` (système), puis `docs/claude/design.md` (accessibilité, thèmes) |
| ajoutes ou traduis un texte, ou touches au choix de langue | `docs/claude/langue.md` |
| touches au site de présentation (`site/`), à ses textes ou à sa mise en ligne | `docs/claude/site.md` |
| publies une version, touches à l'installeur, aux mises à jour, à « Quoi de neuf » ou à la signature | `docs/claude/publication.md` |
| reprends une fonctionnalité existante : ce qui a été testé, jamais vu à l'écran, et ses limites connues (chercher son nom, ne pas lire en entier) | `docs/claude/historique.md`, `docs/claude/historique-2.md`, `docs/claude/historique-3.md` |

Tâches : projet Ludex du « Task board » (https://claude.ai/artifact/9Rzqv9bABa3Lop7dqCEbmu), commun aux deux postes. Idées non décidées : ancien tableau « Tâches NRW » (https://claude.ai/artifact/LLukjvgWpKWsVhMMez4a8t).
