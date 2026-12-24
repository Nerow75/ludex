#!/bin/sh
set -eu
cd "$(dirname "$0")"
db=${SUPABASE_DB:-supabase-db}
stop() { echo "ARRET : $1" >&2; exit 1; }
ask() { docker exec "$db" psql -h 127.0.0.1 -U postgres -d postgres -qtAc "$1"; }

docker inspect "$db" >/dev/null 2>&1 || stop "pas de conteneur \"$db\", ou Docker ne repond pas."
[ "$(ask "select to_regclass('ludex.members') is not null")" = t ] || stop "Ludex n'est pas installe : sh install.sh"
[ "$(ask "select to_regclass('ludex.reviews') is null")" = t ] || { echo "Deja a jour."; exit 0; }
[ -n "$(find data/avant-ludex -name complete -mtime -1 2>/dev/null)" ] || stop "fais d'abord une copie de ta base : sh first-backup.sh"

started=$(ask 'select pg_postmaster_start_time()')
cat db/035-holds.sql db/040-reviews.sql db/050-hardening.sql db/090-access.sql | docker exec -i "$db" psql -h 127.0.0.1 -U postgres -d postgres -q -1 -v ON_ERROR_STOP=1 >/dev/null || stop "la mise a jour a echoue, la base est revenue comme avant."
[ "$(ask 'select pg_postmaster_start_time()')" = "$started" ] || stop "la base a redemarre pendant la mise a jour : sh check.sh"
docker compose restart api
i=0
until docker compose exec -T web wget -qO- --header 'Content-Type: application/json' --post-data '{"steam":null,"title_key":"ludex"}' http://127.0.0.1:8080/rpc/game_reviews 2>/dev/null | grep -q '"reviews"'; do
  i=$((i + 1))
  [ $i -lt 40 ] || stop "les services ne repondent pas : docker compose logs --tail 50"
  sleep 2
done
echo "MIS A JOUR : avis des joueurs."
