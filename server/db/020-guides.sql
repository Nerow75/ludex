set role ludex_owner;

create table ludex.guides (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references ludex.members on delete cascade,
  steam integer check (steam > 0),
  title_key text not null check (char_length(title_key) between 1 and 160),
  game text not null check (char_length(game) between 1 and 120),
  achievement text check (octet_length(achievement) between 1 and 128),
  achievement_name text check (char_length(achievement_name) between 1 and 120),
  title text not null check (char_length(title) between 3 and 80),
  body text not null check (char_length(body) between 20 and 4000),
  lang text not null check (lang ~ '^[a-z]{2}$'),
  fingerprint bytea not null unique,
  hidden_at timestamptz,
  removed_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (achievement is not null or achievement_name is null)
);
create index guides_steam on ludex.guides (steam);
create index guides_title on ludex.guides (title_key);
create index guides_author on ludex.guides (author);

create table ludex.guide_votes (
  guide uuid not null references ludex.guides on delete cascade,
  member uuid not null references ludex.members on delete cascade,
  created_at timestamptz not null default now(),
  primary key (guide, member)
);
create index guide_votes_member on ludex.guide_votes (member);

create table ludex.guide_reports (
  id bigint generated always as identity primary key,
  reporter uuid references ludex.members on delete set null,
  guide uuid not null references ludex.guides on delete cascade,
  reason text not null check (reason in ('copied', 'insult', 'hate', 'sexual', 'spam', 'other', 'appeal')),
  detail text check (char_length(detail) between 1 and 300),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index guide_reports_open on ludex.guide_reports (reporter, guide) where closed_at is null;
create index guide_reports_guide on ludex.guide_reports (guide) where closed_at is null;

create function ludex.clean_lines(raw text) returns text
language sql immutable as $$
  select nullif(btrim(regexp_replace(string_agg(coalesce(ludex.clean(line), ''), E'\n' order by n), '\n{3,}', E'\n\n', 'g'), E'\n'), '')
  from regexp_split_to_table(raw, '\r\n|\r|\n') with ordinality lines(line, n)
$$;

create function ludex.viewer() returns uuid
language sql stable as $$
  select m.id
  from (select nullif(current_setting('request.headers', true), '')::json ->> 'x-ludex-key' as given) h
  join ludex.members m on m.key_hash = case when h.given ~ '^[0-9a-f]{64}$' then sha256(decode(h.given, 'hex')) end
  where m.suspended_until is null or m.suspended_until <= now()
$$;

create function ludex.guide_view(viewer uuid, g ludex.guides) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', g.id,
    'author', m.name,
    'mine', viewer is not distinct from g.author,
    'game', g.game,
    'achievement', g.achievement,
    'achievementName', g.achievement_name,
    'title', g.title,
    'body', g.body,
    'lang', g.lang,
    'useful', (select count(*) from ludex.guide_votes v where v.guide = g.id),
    'voted', exists (select from ludex.guide_votes v where v.guide = g.id and v.member = viewer),
    'hidden', g.hidden_at is not null,
    'removedReason', case when viewer = g.author then g.removed_reason end,
    'updatedAt', extract(epoch from g.updated_at)::bigint)
  from ludex.members m where m.id = g.author
$$;

create function ludex.readable_guide(viewer uuid, g ludex.guides) returns boolean
language sql stable as $$
  select (g.hidden_at is null or g.author is not distinct from viewer)
    and exists (select from ludex.members m where m.id = g.author and (m.suspended_until is null or m.suspended_until <= now()))
    and not exists (select from ludex.blocks b where (b.blocker, b.blocked) in ((viewer, g.author), (g.author, viewer)))
$$;

create function ludex.open_guide(viewer uuid, wanted uuid) returns ludex.guides
language plpgsql stable as $$
declare
  found_guide ludex.guides;
begin
  select * into found_guide from ludex.guides g where g.id = wanted and ludex.readable_guide(viewer, g);
  if found_guide.id is null then
    perform ludex.fail(404, 'guide_not_found');
  end if;
  return found_guide;
end $$;

create function ludex.game_guides(steam integer, title_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  viewer uuid := ludex.viewer();
begin
  return (
    select coalesce(jsonb_agg(ludex.guide_view(viewer, best.g) order by best.useful desc, (best.g).updated_at desc), '[]') from (
      select g, (select count(*) from ludex.guide_votes v where v.guide = g.id) as useful
      from ludex.guides g
      where (g.steam = steam or g.title_key = title_key) and ludex.readable_guide(viewer, g)
      order by 2 desc, g.updated_at desc limit 100) best);
end $$;

create function ludex.my_guides() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me ludex.members := ludex.current_member();
begin
  return (select coalesce(jsonb_agg(ludex.guide_view(me.id, g) order by g.updated_at desc), '[]') from ludex.guides g where g.author = me.id);
end $$;

create function ludex.save_guide(guide uuid, steam integer, title_key text, game text, achievement text, achievement_name text, title text, body text, lang text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  tidy_title text := ludex.clean(title);
  tidy_body text := ludex.clean_lines(body);
  mark bytea;
  saved ludex.guides;
begin
  if tidy_title is null or char_length(tidy_title) not between 3 and 80 then
    perform ludex.fail(400, 'guide_title');
  end if;
  if tidy_body is null or char_length(tidy_body) not between 20 and 4000 then
    perform ludex.fail(400, 'guide_body');
  end if;
  if ludex.has_link(tidy_title) or ludex.has_link(tidy_body) then
    perform ludex.fail(400, 'guide_link');
  end if;
  mark := sha256(convert_to(ludex.folded(tidy_body), 'UTF8'));
  if guide is null then
    perform ludex.limit_daily(me.id, 'guide', 20);
    insert into ludex.guides (author, steam, title_key, game, achievement, achievement_name, title, body, lang, fingerprint)
      values (me.id, steam, title_key, left(ludex.clean(game), 120), achievement, left(ludex.clean(achievement_name), 120), tidy_title, tidy_body, lang, mark)
      returning * into saved;
  else
    perform ludex.limit_daily(me.id, 'guide_edit', 100);
    update ludex.guides g set title = tidy_title, body = tidy_body, lang = coalesce(lang, g.lang), fingerprint = mark, updated_at = now()
      where g.id = guide and g.author = me.id returning * into saved;
    if saved.id is null then
      perform ludex.fail(404, 'guide_not_found');
    end if;
    if saved.removed_reason is not null then
      insert into ludex.guide_reports (reporter, guide, reason) values (me.id, saved.id, 'appeal') on conflict do nothing;
    end if;
  end if;
  return ludex.guide_view(me.id, saved);
exception
  when unique_violation then
    perform ludex.fail(409, 'guide_exists');
  when check_violation or not_null_violation then
    perform ludex.fail(400, 'invalid');
end $$;

create function ludex.delete_guide(guide uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member(true);
begin
  delete from ludex.guides g where g.id = guide and g.author = me.id;
end $$;

create function ludex.vote_guide(guide uuid, useful boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  wanted ludex.guides := ludex.open_guide(me.id, guide);
begin
  if wanted.author = me.id then
    perform ludex.fail(400, 'own_guide');
  end if;
  perform ludex.limit_daily(me.id, 'vote', 300);
  if useful then
    insert into ludex.guide_votes (guide, member) values (wanted.id, me.id) on conflict do nothing;
  else
    delete from ludex.guide_votes v where v.guide = wanted.id and v.member = me.id;
  end if;
  return (select ludex.guide_view(me.id, g) from ludex.guides g where g.id = wanted.id);
end $$;

create function ludex.report_guide(guide uuid, reason text, detail text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  wanted ludex.guides := ludex.open_guide(me.id, guide);
  needed integer := (select s.reports_to_hide from ludex.settings s);
begin
  if wanted.author = me.id or reason = 'appeal' then
    perform ludex.fail(400, 'own_guide');
  end if;
  perform ludex.limit_daily(me.id, 'report', 20);
  update ludex.guide_reports r set reason = reason, detail = left(ludex.clean(detail), 300)
    where r.reporter = me.id and r.guide = wanted.id and r.closed_at is null;
  if not found then
    insert into ludex.guide_reports (reporter, guide, reason, detail) values (me.id, wanted.id, reason, left(ludex.clean(detail), 300))
      on conflict do nothing;
  end if;
  if (select count(*) from ludex.guide_reports r join ludex.members m on m.id = r.reporter
      where r.guide = wanted.id and r.closed_at is null and m.created_at < now() - interval '1 day') >= needed
    and not exists (select from ludex.moderation_log l where l.guide = wanted.id and l.action = 'guide_keep' and l.created_at >= greatest(wanted.updated_at, now() - interval '30 days')) then
    update ludex.guides g set hidden_at = coalesce(g.hidden_at, now()) where g.id = wanted.id;
  end if;
exception
  when check_violation or not_null_violation then
    perform ludex.fail(400, 'invalid');
end $$;

create function ludex.mod_guide(guide uuid, remove boolean, reason text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.moderator();
  keep boolean := remove is false;
  wanted ludex.guides;
  why text := left(ludex.clean(reason), 300);
begin
  select * into wanted from ludex.guides g where g.id = guide for update;
  if wanted.id is null then
    perform ludex.fail(404, 'guide_not_found');
  end if;
  if wanted.author = me.id then
    perform ludex.fail(403, 'not_allowed');
  end if;
  if not keep and why is null then
    perform ludex.fail(400, 'reason_needed');
  end if;
  update ludex.guides g set
    hidden_at = case when keep then null else coalesce(g.hidden_at, now()) end,
    removed_reason = case when keep then null else why end
    where g.id = wanted.id;
  update ludex.guide_reports r set closed_at = now() where r.guide = wanted.id and r.closed_at is null;
  insert into ludex.moderation_log (moderator, target, guide, guide_title, action, reason)
    values (me.id, wanted.author, wanted.id, wanted.title, case when keep then 'guide_keep' else 'guide_remove' end, why);
end $$;

reset role;
