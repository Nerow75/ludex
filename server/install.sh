#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
db=${SUPABASE_DB:-supabase-db}
stop() { echo "ARRET : $1" >&2; exit 1; }
ask() { docker exec "$db" psql -h 127.0.0.1 -U postgres -d postgres -qtAc "$1"; }
secret() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }

docker inspect "$db" >/dev/null 2>&1 || stop "pas de conteneur \"$db\", ou Docker ne repond pas (essaie avec sudo)."
docker compose version >/dev/null 2>&1 || stop "il faut Docker Compose 2."
[ -n "$(find data/avant-ludex -name complete -mtime -1 2>/dev/null)" ] || stop "fais d'abord une copie de ta base : sh first-backup.sh"
[ "$(ask "select to_regnamespace('ludex') is null and not exists (select from pg_roles where rolname like 'ludex%')")" = t ] || stop "un schema ou un role ludex existe deja. Rien n'a ete change."

owner=$(secret)
api=$(secret)
network=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}' "$db" | head -n 1)
[ -n "$network" ] || stop "reseau Docker de \"$db\" introuvable."
cat >.env <<ENV
DB_HOST=$db
DB_PORT=$(ask 'show port')
DB_NETWORK=$network
PG_MAJOR=$(ask "select current_setting('server_version_num')::int / 10000")
OWNER_PASSWORD=$owner
API_PASSWORD=$api
TUNNEL_TOKEN=
ENV
mkdir -p data/backups

apply() {
  {
    printf "\\\\set owner_password '%s'\n\\\\set api_password '%s'\n" "$owner" "$api"
    cat db/0*.sql
  } | docker exec -i "$1" psql -h 127.0.0.1 -U postgres -d postgres -q -1 -v ON_ERROR_STOP=1 >/dev/null
}

echo "Repetition dans une base vide et temporaire, avec la meme image que la tienne..."
trial=ludex-repetition
clean_up() { docker rm -fv "$trial" >/dev/null 2>&1 || true; }
clean_up
trap clean_up EXIT
set --
while IFS= read -r word; do [ -z "$word" ] || set -- "$@" "$word"; done <<WORDS
$(docker inspect -f '{{range .Config.Cmd}}{{.}}{{"\n"}}{{end}}' "$db")
WORDS
docker run -d --name "$trial" --network none --memory 768m -e POSTGRES_PASSWORD="$owner" -e POSTGRES_HOST=/var/run/postgresql "$(docker inspect -f '{{.Image}}' "$db")" "$@" >/dev/null
i=0
until docker exec "$trial" pg_isready -q -h 127.0.0.1 -U postgres; do
  i=$((i + 1))
  [ $i -lt 90 ] || stop "la base temporaire ne demarre pas. Ta vraie base n'a pas ete touchee."
  sleep 2
done
started=$(docker exec "$trial" psql -h 127.0.0.1 -U postgres -d postgres -qtAc 'select pg_postmaster_start_time()')
apply "$trial" || { rm -f .env; stop "la repetition a echoue. Ta vraie base n'a pas ete touchee."; }
[ "$(docker exec "$trial" psql -h 127.0.0.1 -U postgres -d postgres -qtAc 'select ludex.about() is not null and pg_postmaster_start_time() = '"'$started'")" = t ] || { rm -f .env; stop "la repetition s'est mal passee. Ta vraie base n'a pas ete touchee."; }
clean_up
echo "Repetition reussie. Installation dans ta base..."

apply "$db" || { rm -f .env; stop "l'installation a echoue, la base est revenue comme avant."; }
echo "Schema ludex cree. Demarrage des services..."
docker compose up -d
i=0
until docker compose exec -T web wget -qO- --header 'Content-Type: application/json' --post-data '{}' http://127.0.0.1:8080/rpc/about 2>/dev/null | grep -q ludex-hub; do
  i=$((i + 1))
  [ $i -lt 40 ] || stop "les services ne repondent pas : docker compose logs --tail 50"
  sleep 2
done
echo "INSTALLE. Rien n'est visible depuis Internet."
echo "Invitation pour le premier profil : $(ask 'select ludex.first_invite(1)')"
