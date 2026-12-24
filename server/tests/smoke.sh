#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
url=${1:-http://127.0.0.1:8099}
owner() { docker exec "${SUPABASE_DB:-supabase-db}" psql -h 127.0.0.1 -U postgres -d "${2:-postgres}" -qtA -c "$1"; }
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
invite=$(owner "select ludex.first_invite(2)")
want "invitation fausse" "$(call a sign_up '{"name":"Alice","invite":"ABCDEFGHJK","adult_enough":true}')" '403 *invite_invalid*'
want "inscription" "$(call a sign_up "{\"name\":\"Alice\",\"invite\":\"$invite\",\"adult_enough\":true}")" '200 *Alice*'
want "seconde inscription" "$(call b sign_up "{\"name\":\"Bruno\",\"invite\":\"$invite\",\"adult_enough\":true}")" '200 *Bruno*'
want "recherche" "$(call a find_member '{"query":"bruno"}')" '200 *Bruno*'
want "table fermee" "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$url/members")" '404'
want "lecture par adresse fermee" "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$url/rpc/about")" '404'
want "fonction interne fermee" "$(call a first_invite '{}')" '401 *permission denied*'
want "fonction interne fermee, sans cle" "$(curl -s -m 10 -o /dev/null -w '%{http_code}' -X POST "$url/rpc/make_admin" -H 'Content-Type: application/json' -d '{"who":"Alice"}')" '401'
want "schema d'un autre projet ferme" "$(curl -s -m 10 -o /dev/null -w '%{http_code}' -X POST "$url/rpc/autre_projet" -H 'Content-Profile: public' -H 'Content-Type: application/json' -d '{}')" '404'
tip='{"guide":null,"steam":1145360,"title_key":"hades","game":"Hades","achievement":null,"achievement_name":null,"title":"Bien finir","body":"Parle au forgeron avant le boss.\nPuis garde la clé.","lang":"fr"}'
want "guide sans compte refuse" "$(curl -sS -m 10 -X POST "$url/rpc/save_guide" -H 'Content-Type: application/json' -d "$tip")" '*signed_out*'
want "guide publie" "$(call a save_guide "$tip")" '200 *Bien finir*'
want "guide copie refuse" "$(call b save_guide "$tip")" '409 *guide_exists*'
want "guide lu sans compte" "$(curl -sS -m 10 -X POST "$url/rpc/game_guides" -H 'Content-Type: application/json' -d '{"steam":null,"title_key":"hades"}')" '*forgeron*'
note='{"steam":1145360,"title_key":"hades","game":"Hades","audience":"everyone","overall":85,"scores":{"story":90},"body":"Un grand jeu","spoiler":"Le père meurt","lang":"fr","minutes":60,"finished":true}'
want "avis sans compte refuse" "$(curl -sS -m 10 -X POST "$url/rpc/save_review" -H 'Content-Type: application/json' -d "$note")" '*signed_out*'
want "avis publie" "$(call a save_review "$note")" '200 *Un grand jeu*'
want "avis lu sans compte" "$(curl -sS -m 10 -X POST "$url/rpc/game_reviews" -H 'Content-Type: application/json' -d '{"steam":null,"title_key":"hades"}')" '*"average": 85*'
head -c 60000 /dev/zero | tr '\0' 'a' >/tmp/ludex-big
want "envoi trop gros refuse" "$(curl -s -m 10 -o /dev/null -w '%{http_code}' -X POST "$url/rpc/report" -H 'Content-Type: application/json' --data-binary @/tmp/ludex-big)" '4*'
want "page des regles" "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$url/regles/")" '200'
docker compose exec -T backup sh -c 'pg_dump -n ludex -Fc -f /tmp/x && pg_restore -l /tmp/x | grep -q "TABLE DATA ludex members"'
owner "create database essai_retour" >/dev/null
docker compose exec -T backup cat /tmp/x | docker exec -i "${SUPABASE_DB:-supabase-db}" pg_restore -h 127.0.0.1 -U postgres -d essai_retour --exit-on-error
want "copie remise en place" "$(owner 'select count(*) from ludex.members' essai_retour)" '2'
want "droits remis en place" "$(owner "select has_function_privilege('ludex_guest', 'ludex.me()', 'execute') and not has_function_privilege('ludex_guest', 'ludex.purge()', 'execute')" essai_retour)" 't'
owner "drop database essai_retour" >/dev/null
echo "TOUT EST BON"
