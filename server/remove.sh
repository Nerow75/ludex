#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
db=${SUPABASE_DB:-supabase-db}
if [ "${1:-}" != "--oui" ]; then
  printf 'Retire le schema ludex et ses services. Le reste de la base ne change pas. Tape ludex pour continuer : '
  read -r word
  [ "$word" = ludex ] || { echo "Rien n'a ete change."; exit 1; }
fi
mkdir -p data/backups
last=data/backups/dernier-$(date +%Y-%m-%d-%Hh%M).dump
docker exec "$db" pg_dump -h 127.0.0.1 -U postgres --role=ludex_owner -n ludex -Fc postgres >"$last"
docker exec -i "$db" pg_restore -l <"$last" >/dev/null
docker compose --profile internet down
docker exec -i "$db" psql -h 127.0.0.1 -U postgres -d postgres -q -1 -v ON_ERROR_STOP=1 <<'SQL'
drop schema ludex cascade;
set role ludex_owner;
alter default privileges for role ludex_owner grant execute on functions to public;
reset role;
drop role ludex_api, ludex_guest, ludex_owner;
SQL
echo "RETIRE. Derniere copie : $last"
