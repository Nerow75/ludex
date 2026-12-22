#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
base=ludex_hub_essai
psql -q -d postgres -c "drop database if exists $base" -c "create database $base template template0 encoding 'UTF8' lc_collate 'C.UTF-8' lc_ctype 'C.UTF-8'"
psql -q -d postgres -tAc "select 1 from pg_roles where rolname = 'ludex_guest'" | grep -q 1 && psql -q -d postgres -c "drop role ludex_guest"
psql -q -d "$base" -f db/010-hub.sql
psql -q -d "$base" -f tests/hub.sql
psql -q -d postgres -c "drop database $base" -c "drop role ludex_guest"
