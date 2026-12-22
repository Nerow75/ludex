#!/bin/sh
set -eu
to=$1
image=${2:-}
commit=c5bd398bebba6dfb49a843766ddeba7a91a1a993
git init -q "$to"
git -C "$to" remote add origin https://github.com/supabase/supabase.git
git -C "$to" sparse-checkout set docker
git -C "$to" fetch -q --depth 1 --filter=blob:none origin $commit
git -C "$to" checkout -q FETCH_HEAD
cd "$to/docker"
cp .env.example .env
[ -z "$image" ] || sed -i "s|image: supabase/postgres:.*|image: $image|" docker-compose.yml
docker compose up -d --wait db
docker exec -i supabase-db psql -h 127.0.0.1 -U postgres -d postgres -q -v ON_ERROR_STOP=1 <<'SQL'
create table public.autre_projet (id int primary key, secret text);
insert into public.autre_projet values (1, 'donnee privee');
create schema prive;
create table prive.notes (texte text);
SQL
