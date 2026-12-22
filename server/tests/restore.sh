#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
db=${SUPABASE_DB:-supabase-db}
url=${LUDEX_HUB_URL:-http://127.0.0.1:8099}
key=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
name=Retour$(od -An -N3 -tx1 /dev/urandom | tr -d ' \n')
ask() { docker exec "$db" psql -h 127.0.0.1 -U postgres -d postgres -qtAc "$1"; }
call() { curl -sS -m 10 -X POST "$url/rpc/$1" -H 'Content-Type: application/json' -H "X-Ludex-Key: $key" -d "$2"; }
rights() { docker exec "$db" pg_dump -h 127.0.0.1 -U postgres --role=ludex_owner -s -n ludex postgres | grep -v '^\\'; }
others() { docker exec "$db" pg_dump -h 127.0.0.1 -U supabase_admin -N ludex postgres | grep -v '^\\' | cksum; }
fail() { echo "RATE $1" >&2; exit 1; }

invite=$(ask 'select ludex.first_invite(1)')
call sign_up "{\"name\":\"$name\",\"invite\":\"$invite\",\"adult_enough\":true}" | grep -q "$name" || fail "inscription"
call save_guide "{\"guide\":null,\"steam\":null,\"title_key\":\"essai\",\"game\":\"Essai\",\"achievement\":null,\"achievement_name\":null,\"title\":\"Guide de $name\",\"body\":\"Un texte assez long pour $name.\",\"lang\":\"fr\"}" | grep -q "$name" || fail "guide"

copy=data/backups/ludex-essai.dump
docker compose exec -T backup sh -c 'pg_dump -n ludex -Fc -f /backups/ludex-essai.dump'
rights >/tmp/ludex-droits-avant
outside=$(others)
call delete_account '{}' >/dev/null
[ "$(ask "select count(*) from ludex.members where name = '$name'")" = 0 ] || fail "profil supprime"
sh restore.sh "$copy" --oui
until call about '{}' | grep -q ludex-hub; do sleep 1; done
call me '{}' | grep -q "$name" || fail "profil revenu"
call my_guides '{}' | grep -q "$name" || fail "guide revenu"
rights | diff /tmp/ludex-droits-avant - || fail "droits identiques"
[ "$outside" = "$(others)" ] || fail "reste de la base identique"
docker exec "$db" pg_dump -h 127.0.0.1 -U supabase_admin -Fc postgres >"$copy.entiere"
call delete_account '{}' >/dev/null
sh restore.sh "$copy.entiere" --oui
until call about '{}' | grep -q ludex-hub; do sleep 1; done
call my_guides '{}' | grep -q "$name" || fail "guide revenu depuis une copie de toute la base"
rights | diff /tmp/ludex-droits-avant - || fail "droits identiques depuis une copie de toute la base"
[ "$outside" = "$(others)" ] || fail "reste de la base identique depuis une copie de toute la base"
if sh restore.sh compose.yaml --oui 2>/dev/null; then fail "mauvais fichier refuse"; fi
call delete_account '{}' >/dev/null
rm -f "$copy" "$copy.entiere"
echo "RETOUR EN ARRIERE BON"
