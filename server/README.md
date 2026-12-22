# Serveur de l'espace en ligne de Ludex

Profils, demandes d'amis et heures de jeu, facultatifs. Ludex marche en entier sans ce serveur, et une version de Ludex construite sans son adresse ne montre rien et n'envoie rien.

## Ce qui tourne

| Service | Rôle | Joignable depuis |
|---|---|---|
| `db` | PostgreSQL, une base à part | le réseau interne seulement |
| `api` | PostgREST, qui n'expose que les fonctions du schéma `api` | le réseau interne seulement |
| `web` | Caddy : laisse passer `POST /rpc/<fonction>` (16 Ko au plus) et la page des règles | le tunnel |
| `tunnel` | Cloudflare Tunnel, connexion sortante, aucun port ouvert sur la box | Internet |
| `backup` | une copie par jour, 14 gardées, et le ménage des vieilles données | le réseau interne seulement |

C'est le même moteur que Supabase (PostgreSQL et PostgREST), mais dans une pile séparée : un inconnu qui parle à Ludex ne touche jamais aux autres projets du NAS. Dans un Supabase partagé, les comptes, le secret des jetons et la clé `service_role` sont communs à tous les projets.

## Installer sur le NAS

Il faut Docker avec Compose, et un domaine géré par Cloudflare. Les secrets restent dans `.env` sur le NAS : jamais dans le dépôt, une conversation ou une capture.

1. Copier le dossier `server` sur le NAS et s'y placer.
2. Créer les mots de passe :

   ```sh
   printf 'DB_PASSWORD=%s\nAPI_PASSWORD=%s\nTUNNEL_TOKEN=\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > .env
   chmod 600 .env
   ```

3. Remplacer `A_REMPLIR_CONTACT` et `A_REMPLIR_EDITEUR` dans `web/site/index.html`.
4. Démarrer sans Internet : `docker compose up -d`, puis `docker compose ps` (tout doit être « running », `db` « healthy »).
5. Dans le tableau de bord Cloudflare, Networking > Tunnels > Create Tunnel. Copier le jeton de la commande Docker proposée dans `TUNNEL_TOKEN` du fichier `.env`.
6. Ouvrir : `docker compose --profile internet up -d`.
7. Dans le tunnel, Add route > Published application : un sous-domaine (`ludex.<domaine>`), adresse du service `http://web:8080`.
8. Dans le domaine, Security > règle de limite de débit : chemin qui commence par `/rpc/`, 50 requêtes par 10 secondes et par adresse IP, blocage 10 secondes (l'offre gratuite permet une seule règle, avec ces durées). La base a aussi ses propres limites par profil.

Fermer tout de suite : `docker compose stop tunnel`. Ludex affiche alors que l'espace en ligne ne répond pas, et le reste marche.

## Premiers comptes

```sh
docker compose exec db psql -U ludex_owner -d ludex -c "select hub.first_invite()"
docker compose exec db psql -U ludex_owner -d ludex -c "select hub.make_admin('Pseudo')"
```

La première commande donne une invitation pour s'inscrire dans Ludex. La seconde rend ce profil admin ; un admin nomme ensuite les modérateurs dans Ludex.

## Réglages

Table `hub.settings` : `signup` (`invite`, `open`, `closed`), `invites_per_member`, `reports_to_hide`, `inactive_months`. Mots refusés dans les pseudos : table `hub.banned_words`, à compléter sur le NAS plutôt que dans ce dépôt public.

## Copies et retour en arrière

Les copies sont dans `data/backups`. Elles contiennent des données personnelles : les garder chiffrées si elles sortent du NAS, et 14 jours au plus. Garder une copie hors du NAS, sinon une panne de disque emporte tout.

```sh
docker compose stop api
docker compose exec db createdb -U ludex_owner ludex_retour
docker compose exec -T db pg_restore -U ludex_owner -d ludex_retour --exit-on-error < data/backups/ludex-AAAA-MM-JJ.dump
docker compose exec db psql -U ludex_owner -d postgres -c 'alter database ludex rename to ludex_avant' -c 'alter database ludex_retour rename to ludex'
docker compose start api
```

La base d'avant reste sous le nom `ludex_avant`. Après un retour en arrière, un profil supprimé depuis la copie réapparaît : le supprimer à nouveau.

## Mettre à jour

`docker compose pull && docker compose up -d` pour les corrections de sécurité. Les fichiers de `db/` ne sont lus qu'au tout premier démarrage : un changement de la base s'écrit dans un nouveau fichier `db/1xx-*.sql`, à passer à la main avec `psql`, après une copie.

## Tester

- `tests/run.sh` : règles d'accès, sur un PostgreSQL local (utilisateur `postgres`).
- `tests/smoke.sh` : la pile entière, démarrée avec `-f compose.yaml -f tests/compose.local.yaml`.
- `cargo test full_exchange_with_a_local_server -- --ignored` : le client de Ludex contre cette pile.

Le workflow `Serveur` lance les trois à chaque changement.
