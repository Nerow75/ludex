# Serveur de l'espace en ligne de Ludex

Profils, demandes d'amis, heures de jeu, guides et avis des joueurs, facultatifs. Ludex marche en entier sans ce serveur, et une version de Ludex construite sans son adresse ne montre rien et n'envoie rien.

## Où vont les données

Dans un Supabase auto-hébergé déjà en place, sous un schéma à part nommé `ludex`. Rien n'est ajouté aux autres schémas.

| Service ajouté | Rôle | Joignable depuis |
|---|---|---|
| `api` | PostgREST propre à Ludex, qui n'expose que les fonctions permises du schéma `ludex` | le réseau interne seulement |
| `web` | Caddy : laisse passer `POST /rpc/<fonction>` (32 Ko au plus) et les pages de `web/site` : règles à `/regles/`, accueil à `/` | le tunnel |
| `tunnel` | Cloudflare Tunnel, connexion sortante, aucun port ouvert sur la box. Éteint par défaut | Internet |
| `backup` | une copie du schéma `ludex` par jour, 14 jours gardés, et le ménage des vieilles données | le réseau interne seulement |

## Ce qui protège les autres projets

- L'API, les comptes et les clés de Supabase ne servent pas à Ludex et ne sont pas exposés par lui. Les profils Ludex ne sont pas des utilisateurs de `auth.users`.
- Trois rôles à part : `ludex_owner` (possède le schéma), `ludex_api` (connexion de l'API), `ludex_guest` (exécute les fonctions permises). Aucun ne peut lire une table d'un autre schéma, ni `auth`, `storage` ou `vault`.
- Dans l'autre sens, `anon`, `authenticated` et `service_role` ne lisent rien dans `ludex`.
- `check.sh` vérifie ces points sur la vraie base, en lecture seule.
- Exception venue de Supabase : l'extension `pg_net` ouvre ses deux tables (`net.http_request_queue`, `net._http_response`) à tous les rôles. `check.sh` le signale. Un joueur n'y accède pas : il ne peut appeler que les fonctions permises.

Ce qui reste partagé : le processus PostgreSQL. Une panne, un disque plein ou une faille de PostgreSQL toucherait tous les projets de la base. L'API de Ludex garde 6 connexions au plus.

## Installer

Il faut Docker avec Compose 2 et un Supabase auto-hébergé (PostgreSQL 15 ou 17 testés). Les secrets restent dans `.env` sur le NAS : jamais dans le dépôt, une conversation ou une capture. Si le conteneur de la base ne s'appelle pas `supabase-db`, ajouter `SUPABASE_DB=<nom>` devant chaque commande.

1. Copier le dossier `server` sur le NAS et s'y placer.
2. `sh first-backup.sh` : copie complète de la base existante, en lecture seule, dans `data/avant-ludex/`. Elle contient des mots de passe et des clés : la garder privée, avec un double hors du NAS. Les fichiers de Supabase Storage n'y sont pas.
3. `sh check.sh avant` : note la structure de la base, les rôles et les conteneurs en marche.
4. `sh install.sh` : refuse de démarrer sans copie de moins d'un jour. Il répète l'installation dans une base vide et temporaire de la même image, puis l'applique à la vraie en une seule transaction. Une erreur laisse la base comme avant. Il finit par une invitation pour le premier profil.
5. `sh check.sh` : compare avec la photo d'avant et contrôle les accès. Doit finir par « CONTROLE BON ».

Rien n'est visible depuis Internet à ce stade.

### Essayer depuis son PC, sans Internet

Sur le NAS : `docker compose -f compose.yaml -f tests/compose.local.yaml up -d` (écoute sur `127.0.0.1:8099` du NAS seulement). Sur le PC : `ssh -L 8099:127.0.0.1:8099 <nas>`, puis une version de développement de Ludex lancée avec `LUDEX_HUB_URL=http://127.0.0.1:8099`. Revenir à l'état fermé : `docker compose up -d`.

### Ouvrir à Internet

Un tunnel à part, même s'il en existe déjà un pour d'autres sites : Ludex reste hors de leur réseau Docker, et le fermer ne coupe que lui.

1. Tableau de bord Cloudflare, Networking > Tunnels > Create Tunnel, nom `ludex`. Copier la commande proposée sous « Install and Run », sans la lancer : elle contient le jeton.
2. Sur le NAS, dans le dossier : `sh open.sh`. Il demande le nom et le contact affichés sur la page des règles, puis le jeton (coller la commande entière convient, rien ne s'affiche). Les trois restent dans `.env`. Sans réponse de Cloudflare en une minute, il referme le tunnel.
3. Dans le tunnel `ludex`, Routes > Add route > Published application : le sous-domaine (`ludex.<domaine>`), adresse du service `http://web:8080`. C'est cette étape qui rend l'adresse publique.
4. Facultatif, si la règle gratuite du domaine est libre : Security > limite de débit, hôte du sous-domaine et chemin qui commence par `/rpc/`, 50 requêtes par 10 secondes et par adresse IP, blocage 10 secondes. La base a aussi ses propres limites par profil.

« Bot Fight Mode » doit être coupé sur ce domaine : il vaut pour tout le domaine, ne se contourne pas sur l'offre gratuite et peut bloquer Ludex.

Fermer tout de suite : `docker compose stop tunnel`. Ludex affiche alors que l'espace en ligne ne répond pas, et le reste marche.

## Site en page d'accueil

Sans site, `/` renvoie vers `/regles/`. Pour y mettre le site de Ludex : `SITE_URL=https://<hôte> npm run site` sur un PC, copier `dist-site/` sur le NAS, puis dans le dossier `sh publish-site.sh DOSSIER`. L'ancienne version reste dans `data/site-precedent`. Aucun conteneur ne redémarre, et `/rpc/` et `/regles/` ne changent pas.

## Administrer

```sh
docker exec supabase-db psql -h 127.0.0.1 -U postgres -d postgres -c "select ludex.first_invite(1)"
docker exec supabase-db psql -h 127.0.0.1 -U postgres -d postgres -c "select ludex.make_admin('Pseudo')"
```

La première commande donne une invitation. La seconde rend ce profil admin ; un admin nomme ensuite les modérateurs dans Ludex.

Réglages dans la table `ludex.settings` : `signup` (`invite`, `open`, `closed`), `invites_per_member`, `reports_to_hide`, `inactive_months`. Mots refusés dans les pseudos : table `ludex.banned_words`, à compléter sur le NAS plutôt que dans ce dépôt public.

## Revenir en arrière

- Remettre une copie de Ludex : `sh restore.sh data/backups/ludex-AAAA-MM-JJ.dump`. L'état actuel est copié avant, et le reste de la base ne change pas. Un profil supprimé depuis la copie réapparaît : le supprimer à nouveau.
- Tout retirer : `sh remove.sh`. Une dernière copie est faite, puis le schéma, les rôles et les services disparaissent. La structure de la base redevient celle d'avant.

Une sauvegarde qui copie déjà toute la base `postgres` prend aussi le schéma `ludex`, sans rien ajouter, mais pas les rôles. Pour en sortir Ludex, en format `pg_dump -Fc` :

- Ludex est encore installé : `sh restore.sh <copie>`. Seul le schéma `ludex` est relu dans la copie.
- Le NAS est à refaire : remettre d'abord les autres projets avec `pg_restore -N ludex`, puis `sh install.sh`, qui recrée les rôles et les mots de passe, puis `sh restore.sh <copie>`.

Les copies contiennent des données personnelles : chiffrées si elles sortent du NAS, et 28 jours au plus (durée écrite dans la page des règles, à changer avec elle).

## Mettre à jour

`docker compose pull && docker compose up -d` pour les corrections de sécurité.

Pour un nouveau contenu de la base : copier le dossier `server` sur le NAS sans toucher à `.env` ni à `data`, puis `sh first-backup.sh`, `sh update.sh` et `sh check.sh`. `update.sh` passe en une seule transaction les fichiers ajoutés depuis l'installation, puis relance l'API. Une erreur laisse la base comme avant, et le relancer ne fait rien.

| Fichier | Contenu | Sur une base déjà installée |
|---|---|---|
| `010`, `020` | profils, guides (Ludex 0.4) | ne plus changer |
| `035` | textes retenus après un retrait, liens (Ludex 0.5) | passé par `update.sh` |
| `040` | avis des joueurs (Ludex 0.5) | passé par `update.sh` |
| `050` | règles renforcées (Ludex 0.5) | passé par `update.sh` |
| `090` | liste des fonctions ouvertes au public | repassé à chaque mise à jour |

Le serveur se met à jour avant la version de Ludex qui en a besoin : une version plus ancienne continue de marcher.

## Tester

- `tests/run.sh` : règles d'accès, sur un PostgreSQL local (utilisateur `postgres`).
- `tests/supabase.sh <dossier> <image>` : démarre un vrai Supabase jetable.
- `tests/smoke.sh`, `tests/isolation.sh`, `tests/restore.sh` : la pile entière, avec `-f compose.yaml -f tests/compose.local.yaml`.
- `cargo test full_exchange_with_a_local_server -- --ignored` : le client de Ludex contre cette pile.

Le workflow `Serveur` lance tout à chaque changement, sur PostgreSQL 15 et 17, et vérifie après `remove.sh` que la base est redevenue comme avant.
