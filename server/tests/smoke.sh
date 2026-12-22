#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
url=${1:-http://127.0.0.1:8099}
owner() { docker compose exec -T db psql -qtA -U ludex_owner -d ludex -c "$1"; }
key() { printf '%s' "$1-$$" | sha256sum | cut -c1-64; }
call() {
  curl -sS -m 10 -o /tmp/ludex-smoke -w '%{http_code}' -X POST "$url/rpc/$2" -H 'Content-Type: application/json' -H "X-Ludex-Key: $(key "$1")" -d "$3"
  printf ' %s\n' "$(cat /tmp/ludex-smoke)"
}
want() {
  case "$2" in
    $3) echo "ok  $1" ;;
    *) echo "ECHEC $1 : $2" >&2; exit 1 ;;
  esac
}
i=0
until curl -sf -m 3 -X POST "$url/rpc/about" -H 'Content-Type: application/json' -d '{}' >/dev/null; do
  i=$((i + 1)); [ $i -lt 40 ] || { echo "le service ne repond pas" >&2; exit 1; }; sleep 2
done
want "service annonce" "$(call a about '{}')" '200 *ludex-hub*'
want "sans compte" "$(call a me '{}')" '401 *unknown_key*'
invite=$(owner "select hub.first_invite(2)")
want "invitation fausse" "$(call a sign_up '{"name":"Alice","invite":"ABCDEFGHJK","adult_enough":true}')" '403 *invite_invalid*'
want "inscription" "$(call a sign_up "{\"name\":\"Alice\",\"invite\":\"$invite\",\"adult_enough\":true}")" '200 *Alice*'
want "seconde inscription" "$(call b sign_up "{\"name\":\"Bruno\",\"invite\":\"$invite\",\"adult_enough\":true}")" '200 *Bruno*'
want "recherche" "$(call a find_member '{"query":"bruno"}')" '200 *Bruno*'
want "table fermee" "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$url/members")" '404'
want "lecture par adresse fermee" "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$url/rpc/about")" '404'
want "fonction interne fermee" "$(call a first_invite '{}')" '404 *'
want "autre schema ferme" "$(curl -s -m 10 -o /tmp/ludex-smoke -w '%{http_code}' -X POST "$url/rpc/first_invite" -H 'Content-Profile: hub' -H 'Content-Type: application/json' -d '{}')" '404'
head -c 40000 /dev/zero | tr '\0' 'a' >/tmp/ludex-big
want "envoi trop gros refuse" "$(curl -s -m 10 -o /dev/null -w '%{http_code}' -X POST "$url/rpc/report" -H 'Content-Type: application/json' --data-binary @/tmp/ludex-big)" '4*'
want "page des regles" "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$url/")" '200'
docker compose run --rm -T --entrypoint sh backup -c 'pg_dump -Fc -f /tmp/x && pg_restore -l /tmp/x | grep -q "TABLE DATA hub members"'
echo "ok  copie relisible"
docker compose exec -T db sh -c 'createdb -U ludex_owner essai_retour && pg_dump -U ludex_owner -Fc ludex | pg_restore -U ludex_owner -d essai_retour --exit-on-error'
want "copie remise en place" "$(docker compose exec -T db psql -qtA -U ludex_owner -d essai_retour -c 'select count(*) from hub.members')" '2'
docker compose exec -T db dropdb -U ludex_owner essai_retour
echo "TOUT EST BON"
