#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
base=ludex_essai
drop() { psql -q -d postgres -c "drop database if exists $base" -c "drop role if exists ludex_api, ludex_guest, ludex_owner" 2>/dev/null; }
drop
psql -q -d postgres -c "create database $base template template0 encoding 'UTF8' lc_collate 'C.UTF-8' lc_ctype 'C.UTF-8'"
psql -q -1 -v ON_ERROR_STOP=1 -v owner_password=essai -v api_password=essai -d "$base" -f db/010-ludex.sql -f db/020-guides.sql -f db/035-holds.sql -f db/040-reviews.sql -f db/050-hardening.sql -f db/090-access.sql
psql -q -d "$base" -f tests/rules.sql
drop
