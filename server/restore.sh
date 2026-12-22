#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
db=${SUPABASE_DB:-supabase-db}
from=${1:-}
stop() { echo "ARRET : $1" >&2; exit 1; }
[ -f "$from" ] || stop "donne la copie a remettre : sh restore.sh data/backups/ludex-AAAA-MM-JJ.dump"
docker exec -i "$db" pg_restore -l <"$from" | grep -q 'TABLE DATA ludex members' || stop "ce fichier n'est pas une copie de Ludex."
if [ "${2:-}" != "--oui" ]; then
  printf 'Remplace les donnees de Ludex par cette copie. Le reste de la base ne change pas. Tape ludex pour continuer : '
  read -r word
  [ "$word" = ludex ] || { echo "Rien n'a ete change."; exit 1; }
fi
mkdir -p data/backups
last=data/backups/avant-retour-$(date +%Y-%m-%d-%Hh%Mm%S).dump
docker exec "$db" pg_dump -h 127.0.0.1 -U postgres --role=ludex_owner -n ludex -Fc postgres >"$last"
docker exec -i "$db" pg_restore -l <"$last" >/dev/null
docker compose stop api
result=0
docker exec -i "$db" pg_restore -h 127.0.0.1 -U postgres -d postgres -n ludex --clean --if-exists --single-transaction --exit-on-error <"$from" || result=1
docker compose start api
[ $result = 0 ] || stop "le retour en arriere a echoue, les donnees sont restees comme avant."
echo "REMIS. Les donnees d'avant sont dans $last"
