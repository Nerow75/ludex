#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
db=${SUPABASE_DB:-supabase-db}
stop() { echo "ARRET : $1" >&2; exit 1; }

docker info >/dev/null 2>&1 || stop "Docker ne repond pas. Relance avec sudo : sudo sh first-backup.sh"
if ! docker inspect "$db" >/dev/null 2>&1; then
  echo "Conteneurs qui ressemblent a une base :"
  docker ps --format '{{.Names}}  {{.Image}}' | grep -i 'postgres\|supabase' || true
  stop "pas de conteneur \"$db\". Relance avec le bon nom : SUPABASE_DB=nom sh first-backup.sh"
fi

boss=
for who in supabase_admin postgres; do
  if docker exec "$db" psql -h 127.0.0.1 -U "$who" -d postgres -qtAc 'select 1' >/dev/null 2>&1; then boss=$who; break; fi
done
[ -n "$boss" ] || stop "impossible de lire la base de \"$db\"."
ask() { docker exec "$db" psql -h 127.0.0.1 -U "$boss" -d postgres -qtAc "$1"; }

size=$(ask "select ceil(sum(pg_database_size(datname)) / 1048576)::bigint from pg_database where datallowconn")
free=$(df -Pm . | awk 'NR == 2 { print $4 }')
[ "$free" -gt $((size * 2 + 200)) ] || stop "pas assez de place ici : $free Mo libres, il en faut $((size * 2 + 200))."

to=data/avant-ludex/$(date +%Y-%m-%d-%Hh%M)
mkdir -p "$to"
docker exec "$db" pg_dumpall -h 127.0.0.1 -U "$boss" --globals-only >"$to/roles.sql"
for base in $(ask "select datname from pg_database where datallowconn and not datistemplate order by datname"); do
  docker exec "$db" pg_dump -h 127.0.0.1 -U "$boss" -Fc "$base" >"$to/$base.dump"
  docker exec -i "$db" pg_restore -l <"$to/$base.dump" >"$to/$base.liste"
  [ "$(grep -c 'TABLE DATA' "$to/$base.liste")" -gt 0 ] || [ "$base" != postgres ] || stop "la copie de $base est vide."
done
docker exec "$db" sh -c 'test ! -d /etc/postgresql-custom || tar -C /etc -cf - postgresql-custom' >"$to/cles.tar"
touch "$to/complete"

echo
echo "COPIE FAITE dans $(pwd)/$to ($(du -sh "$to" | cut -f1))"
echo "Rien n'a ete change dans ta base. A renvoyer a Claude (aucun secret ici) :"
echo "  processeur : $(uname -m)"
echo "  docker     : $(docker version --format '{{.Server.Version}}' 2>/dev/null), compose $(docker compose version --short 2>/dev/null || echo absent)"
echo "  postgres   : $(ask 'show server_version'), $(ask 'show max_connections') connexions au plus, ${size} Mo"
echo "  reseau     : $(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$db")"
echo "  ludex      : $(ask "select case when to_regnamespace('ludex') is null then 'pas encore la' else 'deja la' end")"
