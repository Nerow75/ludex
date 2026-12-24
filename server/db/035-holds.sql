set role ludex_owner;

create or replace function ludex.has_link(raw text) returns boolean
language sql immutable as $$
  select coalesce(
    raw ~* '(h(tt|xx)ps?:|www\.|[[:alnum:]-]+\.(com|net|org|fr|gg|io|ru|xyz|me|tv|link|shop|site|top|co|ly|cc|app|dev|info|biz|eu)([^[:alnum:]]|$))'
    or raw ~* '[[:alnum:]-]\.[a-z]{2,}/[^[:space:]]'
    or raw ~* '[[:alnum:]-]( +\. *(com|net|org|gg|io|ru|xyz)| *[[({] *(\.|dot|point) *[])}] *[a-z]{2,})([^[:alnum:]]|$)', false)
$$;

create or replace function ludex.folded(raw text) returns text
language sql immutable as $$
  select translate(regexp_replace(lower(normalize(raw, NFKD)), '[^[:alnum:]]', '', 'g'), '013457ı', 'oieasti')
$$;

create table ludex.held_games (
  id bigint generated always as identity primary key,
  member uuid not null references ludex.members on delete cascade,
  kind text not null check (kind in ('guide', 'review')),
  steam integer,
  title_key text not null,
  marks bytea[] not null default '{}',
  veil boolean not null default false,
  reason text,
  created_at timestamptz not null default now()
);
create index held_games_member on ludex.held_games (member, kind);

create function ludex.text_marks(variadic texts text[]) returns bytea[]
language sql immutable as $$
  select coalesce(array_agg(sha256(convert_to(ludex.folded(x), 'UTF8'))), '{}') from unnest(texts) x where ludex.folded(x) <> ''
$$;

create function ludex.hold_game(who uuid, what text, steam integer, title_key text, marks bytea[], why text, veil boolean default false) returns void
language sql volatile as $$
  delete from ludex.held_games h where h.member = who and h.kind = what and h.steam is not distinct from hold_game.steam and h.title_key = hold_game.title_key and h.marks = hold_game.marks and h.veil = hold_game.veil;
  insert into ludex.held_games (member, kind, steam, title_key, marks, veil, reason) values (who, what, steam, title_key, marks, veil, why)
$$;

create function ludex.held_game(who uuid, what text, wanted_steam integer, wanted_key text, wanted_marks bytea[], wanted_veil boolean default false) returns ludex.held_games
language sql stable as $$
  select h from ludex.held_games h
    where h.member = who and h.kind = what and h.veil = wanted_veil and (h.steam = wanted_steam or h.title_key = wanted_key or h.marks && wanted_marks)
    order by h.created_at desc, h.id desc limit 1
$$;

create function ludex.release_game(who uuid, what text, wanted_steam integer, wanted_key text, wanted_marks bytea[]) returns void
language sql volatile as $$
  delete from ludex.held_games h where h.member = who and h.kind = what and (h.steam = wanted_steam or h.title_key = wanted_key or h.marks && wanted_marks)
$$;

create function ludex.safe_title(raw text, size integer) returns text
language sql immutable as $$
  select ludex.clean(left(case when ludex.has_link(tidy) then regexp_replace(tidy, '[^[:alnum:]\s]+', ' ', 'g') else tidy end, size)) from (select ludex.clean(raw) as tidy) x
$$;

reset role;
