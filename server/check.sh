#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
db=${SUPABASE_DB:-supabase-db}
stop() { echo "ARRET : $1" >&2; exit 1; }
boss=
for who in supabase_admin postgres; do
  if docker exec "$db" psql -h 127.0.0.1 -U "$who" -d postgres -qtAc 'select 1' >/dev/null 2>&1; then boss=$who; break; fi
done
[ -n "$boss" ] || stop "impossible de lire la base de \"$db\"."
ask() { docker exec -e PGOPTIONS='-c default_transaction_read_only=on' "$db" psql -h 127.0.0.1 -U "$boss" -d postgres -qtAc "$1"; }
picture() {
  docker exec "$db" pg_dump -h 127.0.0.1 -U "$boss" -s -N ludex postgres | grep -v '^\\\|^--\|^$\|ROLE ludex_owner' >"$1/structure.sql"
  docker exec "$db" pg_dumpall -h 127.0.0.1 -U "$boss" --globals-only | grep -v '^\\\|^--\|^$\|ludex_' >"$1/roles.sql"
  ask 'select pg_postmaster_start_time()' >"$1/demarrage"
  docker ps --format '{{.Names}} {{.ID}}' | grep -v '^ludex-' | sort >"$1/conteneurs"
}

if [ "${1:-}" = avant ]; then
  mkdir -p data/controle/avant
  picture data/controle/avant
  echo "PHOTO PRISE. Rien n'a ete change."
  exit 0
fi

[ -f data/controle/avant/conteneurs ] || stop "prends d'abord la photo : sh check.sh avant"
[ "$(ask "select to_regnamespace('ludex') is not null")" = t ] || stop "le schema ludex n'est pas installe."
mkdir -p data/controle/apres
picture data/controle/apres
bad=0
same() {
  if diff "data/controle/avant/$1" "data/controle/apres/$1" >"data/controle/$1.diff"; then echo "ok     $2"; else echo "CHANGE $2 : data/controle/$1.diff"; bad=1; fi
}
same structure.sql "structure des autres donnees"
same roles.sql "roles des autres projets"
same demarrage "la base n'a pas redemarre"
same conteneurs "les autres conteneurs n'ont pas bouge"

reach() {
  ask "select string_agg(format('%s:%I.%I', r.rolname, n.nspname, c.relname), ' ') from pg_roles r, pg_class c join pg_namespace n on n.oid = c.relnamespace
    where r.rolname in ($1) and c.relkind in ('r', 'p', 'v', 'm', 'f') and $2 and has_schema_privilege(r.oid, n.oid, 'usage')
    and has_table_privilege(r.oid, c.oid, 'select, insert, update, delete') and $3 exists (select from aclexplode(c.relacl) a where a.grantee = 0)"
}
none() { if [ -z "$2" ]; then echo "ok     $1"; else echo "OUVERT $1 : $2"; bad=1; fi; }
none "Ludex ne lit aucune table des autres projets" "$(reach "'ludex_owner', 'ludex_api', 'ludex_guest'" "n.nspname <> 'ludex' and n.nspname !~ '^pg_' and n.nspname <> 'information_schema'" not)"
none "les autres acces ne lisent aucune table de Ludex" "$(reach "'anon', 'authenticated', 'service_role', 'authenticator'" "n.nspname = 'ludex'" not)"
none "Ludex n'herite d'aucun autre role" "$(ask "select string_agg(member::regrole || ' de ' || roleid::regrole, ' ') from pg_auth_members where member::regrole::text like 'ludex%' and roleid::regrole::text not like 'ludex%'")"
none "aucun port ouvert par Ludex hors du NAS" "$(docker ps --filter label=com.docker.compose.project=ludex --format '{{.Names}} {{.Ports}}' | grep '0\.0\.0\.0\|\[::\]' || true)"
shared=$(reach "'ludex_guest'" "n.nspname <> 'ludex' and n.nspname !~ '^pg_' and n.nspname <> 'information_schema'" "")
[ -z "$shared" ] || echo "note   tables que cette base ouvre deja a tous ses roles : $shared"
echo "connexions : $(ask 'select count(*) from pg_stat_activity') sur $(ask 'show max_connections')"
[ $bad = 0 ] || stop "au moins un point est a regarder."
echo "CONTROLE BON"
