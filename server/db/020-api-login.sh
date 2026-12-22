#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 -v secret="$API_PASSWORD" -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
create role ludex_api login noinherit connection limit 20 password :'secret';
grant ludex_guest to ludex_api;
alter role ludex_api set statement_timeout = '3s';
SQL
