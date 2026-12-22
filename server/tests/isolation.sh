#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
db=${SUPABASE_DB:-supabase-db}
run() { docker exec -i "$db" psql -h 127.0.0.1 -U "$1" -d postgres -qtA -v ON_ERROR_STOP=1 -c "$2" 2>&1; }
refused() {
  if got=$(run postgres "set role $1; select count(*) from $2"); then
    echo "ECHEC $1 lit $2 : $got" >&2
    exit 1
  fi
  case "$got" in
    *"permission denied"*) echo "ok  $1 ne lit pas $2" ;;
    *) echo "ECHEC $1, $2 : $got" >&2; exit 1 ;;
  esac
}
run postgres "grant ludex_guest to postgres" >/dev/null
for role in ludex_owner ludex_guest; do
  for table in public.autre_projet prive.notes auth.users storage.objects vault.secrets; do refused $role $table; done
done
for role in anon authenticated service_role; do refused $role ludex.members; done
run postgres "revoke ludex_guest from postgres" >/dev/null
for role in ludex_owner ludex_guest ludex_api; do
  [ "$(run postgres "select count(*) from pg_auth_members where member = '$role'::regrole and roleid <> 'ludex_guest'::regrole")" = 0 ] || { echo "ECHEC $role est membre d'un autre role" >&2; exit 1; }
done
echo "ok  aucun role de Ludex n'a de droit herite"
echo "ISOLATION BONNE"
