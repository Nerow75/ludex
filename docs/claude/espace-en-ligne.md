# Espace en ligne (profils, demandes d'amis, modération)

Lire avant de toucher à `server/`, `src-tauri/src/community/`, `HubView.tsx` ou `src/lib/hub.ts`. Installation et exploitation : `server/README.md`.

- **Coupé par défaut** : l'adresse du serveur est fixée à la compilation (`LUDEX_HUB_URL`, https, sans chemin). Sans elle, `hub` renvoie `available: false`, la section « Amis » ne montre que les cartes joueur, aucun fil ne démarre et aucune requête ne part. En debug seulement, la variable d'environnement du même nom est lue au lancement, `http://127.0.0.1:<port>` accepté. Ne jamais mettre l'adresse dans une build publiée sans l'accord de Nerow.
- **Compte facultatif** : pseudo et clé de 32 octets tirée au hasard par Rust, aucun e-mail ni mot de passe. Le serveur ne garde que le SHA-256 de la clé. Sur le PC, elle est dans le coffre DPAPI (`vault::HubKey`), jamais au front, au journal ni à l'export ; `hub_save_key` l'écrit dans un fichier choisi par l'utilisateur, seul moyen de revenir depuis un autre PC. L'inscription rejouée avec la même clé rend le même profil : une réponse perdue ne crée pas de doublon.
- **Ce qui part** : pseudo, présentation, réglages, total de minutes (0 si non partagé), nombre de jeux, terminés, à 100 %, et cinq titres au plus si l'option est cochée. Jamais les jeux masqués, les outils, ni un titre « Autres » ou d'émulateur. Envoi à l'ouverture de la section, 2 min après le lancement puis toutes les 6 h, seulement avec un profil.
- **Serveur éteint** : 8 s d'attente au plus, jamais au démarrage ni pendant un scan. Le dernier état lu (`hub-cache.json`) reste affiché, actions grisées, « Réessayer ». Une page HTML, une redirection ou une erreur 5xx comptent comme une panne. Les cartes joueur marchent toujours.
- **Règles d'accès** : le rôle public n'a aucun droit sur une table, il peut seulement exécuter les fonctions du schéma `api` (`security definer`, `search_path` vide). Chaque fonction commence par `hub.current_member()` ou `hub.moderator()`. Une nouvelle fonction du schéma `api` arrive avec son test dans `server/tests/hub.sql`.
- **Erreurs** : le serveur renvoie un code (`name_taken`), traduit par `Failure::message` ; un texte du serveur n'est jamais affiché.
- **Vie privée par défaut** : chiffres visibles des amis seulement. Recherche par code ami ou pseudo exact, jamais de liste ni de recherche partielle. Couper les heures les efface du serveur. Un profil bloqué ou suspendu est introuvable, comme s'il n'existait pas.
- **Modération** : pas de messagerie ni d'image envoyée, donc peu à modérer. Côté serveur : mots refusés dans les pseudos, pas de lien dans la présentation, texte masqué après trois signalements de comptes de plus d'un jour (pas dans les 30 jours après un « Rien à signaler »). Le reste est décidé par une personne, avec une raison montrée au joueur et une contestation possible. L'admin est nommé sur le NAS, les modérateurs par l'admin.
- **Moins de 15 ans** : case « J'ai 15 ans ou plus », réponse non gardée. Choix le plus léger : pas de recueil de l'accord d'un parent. La CNIL admet qu'un mineur de 15 ans ou plus s'inscrive seul si le service est adapté, clair et si un parent peut faire supprimer le compte (adresse de contact sur la page des règles).

## À changer dans le même commit que l'adresse

- `PRIVACY.md` et `PRIVACY.en.md` : la première phrase (« Il n'a ni serveur… ») et une rubrique « Espace en ligne » avec l'hôte, quand et quoi.
- Les deux README : « Aucun compte obligatoire », la ligne « Amis » et le tableau des services.
- `settings.about.services` et le texte qui dit que rien n'est envoyé, dans les deux langues.
- `hub-cache.json` dans la liste des fichiers écrits, `docs/releases/<version>.md`.

## Vérifié et pas vérifié

- 22/12/2026 : règles d'accès (PostgreSQL 16 et 17), pile complète et client Rust contre elle dans le workflow `Serveur`. Écrans vus dans Chromium avec un faux Rust.
- Jamais essayé : sur un NAS, derrière Cloudflare (qui pourrait bloquer l'agent de Ludex), sous Windows avec le coffre DPAPI et les sélecteurs de fichiers, à plusieurs vraies personnes.
