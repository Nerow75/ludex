# Jeux sans launcher

Lire avant de toucher aux dossiers de jeux choisis, aux versions d'un même jeu dans un dossier, à l'ajout de fichiers, de raccourcis ou par glisser-déposer, ou à la recherche de jeux sur le PC. Le reste de la source « Autres » (exe choisi par score, jeux ajoutés à la main, launchers trouvés dans un dossier « Jeux ») est dans `sources-jeux.md`.

## Dossiers choisis

- **Dossiers de jeux choisis** (`src-tauri/src/library/folders.rs`, commandes dans `builds.rs`, `src/components/GameFoldersPanel.tsx`) : `settings.gameDirs` de `user-data.json`, 50 au plus (`MAX_GAME_DIRS`), relus par `folders::clean` (chemins absolus, sans `..`, sans doublon) et posés par `folders::configure` avant chaque scan. Sélecteur natif ouvert par Rust ; `folders::check` refuse la racine d'un disque, le profil, Documents, Bureau, Téléchargements, Windows, un dossier déjà lu et un dossier qui en recoupe un autre. `remove_game_folder(key)` ne reçoit qu'une clé tirée du chemin (`library::path_token`), cherchée dans la liste, comme `remove_rom_dir`. Les dossiers lus d'office (« Jeux », « Games ») sont montrés sans bouton.
- **Contenu d'un dossier** (`folders::content`) : le dossier est lui-même un jeu (moteur reconnu, exe à son nom), ou une bibliothèque. Dans une bibliothèque : chaque sous-dossier est un jeu, un sous-dossier de rangement (au moins deux jeux dedans, aucun exe à lui) est lu comme une bibliothèque de plus, un seul niveau, et un `.exe` posé là est un jeu à lui seul (`install_dir` absent, session suivie sur ce seul fichier). La surveillance (`watch.rs`) suit aussi ces dossiers, un nouvel `.exe` compris.
- **Moteurs reconnus** (`src-tauri/src/library/engines.rs`) : Unity, Unreal, Godot, GameMaker, RPG Maker, Ren'Py, LÖVE, MonoGame, FNA, Steamworks, raylib, FMOD, Bink, d'après les fichiers du dossier, qui doit contenir un `.exe`. Nom lisible seulement, jamais utilisé pour lancer.

## Versions

- **Versions d'un build** (`src-tauri/src/library/versions.rs`) : `split("ProjetNova-0.9.2-beta-win64")` sépare le nom, le libellé (« 0.9.2 beta ») et un rang. Lus : numéros, dates, canaux (debug, dev, alpha, beta, rc, démo…), plateformes, copies « (1) ». Ordre : numéros, puis canal (une version finale passe devant sa bêta), puis 64 bits, puis date du fichier. `sure` est faux pour un simple nombre final (« Portal 2 ») : il ne regroupe que si un autre dossier porte le même nom.
- Regroupement : dans un dossier choisi, l'id vient du nom sans la version (`folders::folder_id`), donc le jeu garde favoris, temps et notes quand une nouvelle version arrive. Aussi regroupés : des sous-dossiers de versions dans le dossier du jeu (`versions_in`) et un même titre trouvé dans un autre dossier (`local::merge_titles`). Dans les dossiers lus d'office, les ids d'avant ne changent pas. Un jeu déjà connu par les « Applications installées » de Windows garde son id quand son dossier parent est choisi ou retiré : `game_move::keep_folder_ids` note le lien dans `movedIds` au moment du changement ; entre deux versions connues, celle qui a des données l'emporte.
- `Game.version` (texte) et `Game.builds` (sérialisé en nombre). La version la plus récente est lancée d'office. `game_builds(id)` liste les versions, puis les autres exécutables, sous des clés opaques (FNV du chemin) ; `choose_build(id, key)` retrouve l'exe côté Rust et l'enregistre dans `exes[id]`, `null` efface ce choix (retour à « Automatique »). Bloc « Version et exécutable » de la fiche : `src/components/BuildPicker.tsx`.
- À ne pas confondre avec « Versions d'un même jeu » (`interface.md`), qui réunit dans le front le même jeu venu de plusieurs launchers ou consoles.
- `session.rs` suit les dossiers de toutes les versions. `game_move.rs` refuse de déplacer un jeu qui a plusieurs versions dans des dossiers différents.

## Builds PC de GTA VI

- **Builds PC de GTA VI** (`src-tauri/src/library/vi_builds.rs`) : les portages non officiels déjà sur le PC (Tequila, Vodka, Vodka Continued, LarpCity, Larp More Better, Darner, Clancy, VIctory) et les launchers qui les gèrent (Americas Launcher, XSEmu) sont réunis sur une seule fiche « Grand Theft Auto VI », id fixe `other:gta-vi`, chacun étant une version de `Game.builds`. Ludex ne télécharge ni build ni fichier du jeu, et ne donne aucun lien : de faux builds piégés circulent. Cette fiche a une carte interactive (voir « Données » dans `cartes.md`).
- Reconnaissance par noms de fichiers exacts (`RUNNERS`, relevés le 01/01/2027 sur les pages des projets, jamais en ouvrant un build). `sure` : le nom suffit (`tequila-launcher.exe`). `likely` : nom trop courant (`victory.exe`, `darner.exe`), accepté seulement si le contexte parle de GTA VI (dossier nommé ainsi, `game_scarlett_master.exe` à côté, sous-dossier `shader-replace`, dossier connu). Ajouter un build : une ligne dans `RUNNERS`, et `KNOWN_DIRS` s'il a un emplacement fixe.
- Lieux lus : dossiers « Jeux » et dossiers choisis (deux niveaux), dossiers d'Americas Launcher dans `%LOCALAPPDATA%` (`KNOWN_DIRS`), `<disque>\ViceLauncher\ports\<id>\app`. Ailleurs (Téléchargements), la recherche sur le PC ou le glisser-déposer suit le dossier du build, pour qu'il rejoigne la fiche.
- LarpCity se lance par `series-s.cmd` ou `series-x.cmd`, pas par `bin\larp.exe` (consigne du projet) : deux versions sur la fiche. Seul fichier lancé qui n'est pas un `.exe`, accepté par `is_script` (nom exact, `bin\larp.exe` à côté) ; il ne reçoit aucune option de lancement.
- Lancé d'office : un launcher qui gère les builds, sinon le build le plus récent. Un dossier qui n'a que les fichiers du jeu est écarté avec sa raison.

## Ajouter

- **Fenêtre « Ajouter des jeux »** (`src/components/AddGames.tsx`, textes et bilan dans `src/lib/addGames.ts`) : Ctrl+N, bouton « Ajouter », état vide de la bibliothèque et Paramètres. Fichiers (plusieurs à la fois), dossier à suivre, recherche sur le PC. Clavier partagé avec « Signaler un problème » par `useDialog` (`focus.ts`).
- Bilan commun `AddReport` : `{ added, folders, refused: [{ name, reason }], scan }`. Un refus n'empêche pas le reste d'être ajouté.
- **Raccourcis Windows** (`src-tauri/src/library/lnk.rs`) : lecture pure du `.lnk`, bornes vérifiées, 1 Mo au plus. Seules la cible et les options sont gardées ; la cible repasse par `manual::check_exe`, les options par `launch_args::clean`. Un `.url` est refusé.
- **Glisser-déposer** (`builds::on_drag`, `WindowEvent::DragDrop`) : les chemins arrivent directement dans Rust, le front ne reçoit que `drop-hover` (booléen) et `games-dropped` (`AddReport`, noms de fichiers sans chemin). Fenêtre principale seulement, 100 éléments au plus. Un dossier qui est un jeu est ajouté comme jeu, un dossier qui en contient plusieurs est suivi.
- **Recherche sur le PC** (`src-tauri/src/library/finder.rs`) : à la demande seulement. Raccourcis du Bureau et du menu Démarrer, puis dossiers des Téléchargements, du Bureau, de Documents, du profil et des disques, cinq niveaux au plus. Arrêt à 40 000 dossiers, 20 s ou 200 jeux. Seuls les jeux d'un moteur reconnu et absents de la bibliothèque sont montrés. Rust garde la liste : `add_found_games(keys)` n'accepte que des clés de la dernière recherche. Le résultat n'est ni enregistré ni envoyé.

## Limites

- Builds de GTA VI : jamais essayés avec un vrai build, seulement avec de faux programmes du même nom (`essai.yml`). Un build lancé par Americas Launcher depuis un dossier choisi à la main n'est suivi que si ce dossier est lu par Ludex.
- Le sélecteur de Windows peut remplacer un raccourci par sa cible : ses options de lancement sont alors perdues. Elles sont gardées par le glisser-déposer et la recherche.
- Jeu ajouté à la main : la liste ne montre que les exécutables de son propre dossier.
- Une archive (`.zip`, `.7z`) n'est pas ouverte : il faut la décompresser.
- Un jeu fait avec un moteur inconnu n'est pas trouvé par la recherche ; il l'est dans un dossier choisi.
