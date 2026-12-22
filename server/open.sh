#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
stop() { echo "ARRET : $1" >&2; exit 1; }
[ -f .env ] || stop "installe d'abord Ludex : sh install.sh"
[ -t 0 ] || [ "${LUDEX_TEST:-}" = oui ] || stop "a lancer dans un terminal, pour y taper le jeton."
kept() { sed -n "s/^$1='\{0,1\}\([^']*\)'\{0,1\}\$/\1/p" .env | head -n 1; }
ask() {
  before=$(kept "$2")
  if [ -n "$before" ]; then printf '%s [%s] : ' "$1" "$before"; else printf '%s : ' "$1"; fi
  read -r answer
  answer=$(printf %s "${answer:-$before}" | tr -d '\r' | sed "s/'/’/g")
  [ -n "$answer" ] || stop "il manque une reponse. Rien n'a ete change."
}

echo "Ces deux reponses s'affichent sur la page publique des regles."
ask "Nom de la personne qui tient le service" PUBLISHER
publisher=$answer
ask "Contact (e-mail ou page de contact)" CONTACT
contact=$answer
printf 'Jeton du tunnel Cloudflare (rien ne s affiche pendant la saisie) : '
[ ! -t 0 ] || stty -echo
trap '[ ! -t 0 ] || stty echo' EXIT INT TERM
read -r pasted || true
[ ! -t 0 ] || stty echo
echo
token=$(printf %s "$pasted" | tr -d '\r' | tr ' ' '\n' | grep '^eyJ[A-Za-z0-9+/=_-]\{40,\}$' | tail -n 1 || true)
[ -n "$token" ] || token=$(kept TUNNEL_TOKEN)
[ -n "$token" ] || stop "ce n'est pas un jeton de tunnel. Rien n'a ete change."

grep -v '^PUBLISHER=\|^CONTACT=\|^TUNNEL_TOKEN=' .env >.env.tmp
printf "PUBLISHER='%s'\nCONTACT='%s'\nTUNNEL_TOKEN=%s\n" "$publisher" "$contact" "$token" >>.env.tmp
mv .env.tmp .env
[ "${LUDEX_TEST:-}" != oui ] || { docker compose up -d web; echo "ESSAI : tunnel non demarre."; exit 0; }
docker compose --profile internet up -d
i=0
until docker compose logs tunnel 2>/dev/null | grep -q 'Registered tunnel connection'; do
  i=$((i + 1))
  if [ $i -ge 30 ]; then
    docker compose stop tunnel
    stop "Cloudflare ne repond pas, le tunnel est referme. Verifie le jeton et relance."
  fi
  sleep 2
done
echo "OUVERT. Pour refermer : docker compose stop tunnel"
