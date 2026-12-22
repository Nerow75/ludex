create role ludex_owner login password :'owner_password' connection limit 5;
create role ludex_guest nologin;
create role ludex_api login noinherit password :'api_password' connection limit 10;
grant ludex_owner to :"USER";
grant ludex_guest to ludex_api;
alter role ludex_guest set statement_timeout = '3s';
alter role ludex_guest set idle_in_transaction_session_timeout = '5s';
alter role ludex_api set statement_timeout = '3s';

create schema ludex authorization ludex_owner;
set role ludex_owner;
alter default privileges for role ludex_owner revoke execute on functions from public;

create table ludex.settings (
  only_row boolean primary key default true check (only_row),
  schema_version integer not null default 1,
  signup text not null default 'invite' check (signup in ('invite', 'open', 'closed')),
  invites_per_member integer not null default 3 check (invites_per_member between 0 and 100),
  reports_to_hide integer not null default 3 check (reports_to_hide between 2 and 100),
  inactive_months integer not null default 24 check (inactive_months between 6 and 36)
);
insert into ludex.settings default values;

create table ludex.members (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 3 and 20),
  friend_code text not null unique,
  key_hash bytea not null unique,
  role text not null default 'member' check (role in ('member', 'moderator', 'admin')),
  bio text check (char_length(bio) between 1 and 160),
  visibility text not null default 'friends' check (visibility in ('friends', 'everyone')),
  share_time boolean not null default true,
  share_top boolean not null default true,
  minutes bigint check (minutes between 0 and 21081600),
  games integer check (games between 0 and 100000),
  finished integer check (finished between 0 and 100000),
  perfect integer check (perfect between 0 and 100000),
  top jsonb not null default '[]',
  synced_at timestamptz,
  hidden_at timestamptz,
  suspended_until timestamptz,
  suspension_reason text,
  notice text,
  created_at timestamptz not null default now(),
  seen_on date not null default current_date
);
create unique index members_name on ludex.members (lower(name));

create table ludex.invites (
  code text primary key,
  created_by uuid references ludex.members on delete cascade,
  uses_left integer not null default 1 check (uses_left between 0 and 1000),
  expires_at timestamptz not null
);
create index invites_by on ludex.invites (created_by);

create table ludex.friendships (
  low uuid not null references ludex.members on delete cascade,
  high uuid not null references ludex.members on delete cascade,
  asked_by uuid not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (low, high),
  check (low < high),
  check (asked_by in (low, high))
);
create index friendships_high on ludex.friendships (high);

create table ludex.blocks (
  blocker uuid not null references ludex.members on delete cascade,
  blocked uuid not null references ludex.members on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index blocks_blocked on ludex.blocks (blocked);

create table ludex.reports (
  id bigint generated always as identity primary key,
  reporter uuid references ludex.members on delete set null,
  target uuid not null references ludex.members on delete cascade,
  reason text not null check (reason in ('insult', 'hate', 'sexual', 'spam', 'impersonation', 'other', 'appeal')),
  detail text check (char_length(detail) between 1 and 300),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index reports_open on ludex.reports (reporter, target) where closed_at is null;
create index reports_target on ludex.reports (target) where closed_at is null;

create table ludex.moderation_log (
  id bigint generated always as identity primary key,
  moderator uuid references ludex.members on delete set null,
  target uuid not null,
  guide uuid,
  guide_title text,
  action text not null,
  reason text,
  created_at timestamptz not null default now()
);

create table ludex.banned_words (
  word text primary key check (word = lower(word) and char_length(word) between 3 and 40)
);

insert into ludex.banned_words values ('admin'), ('moderateur'), ('moderator'), ('ludex'), ('support');

create table ludex.counters (
  member uuid not null references ludex.members on delete cascade,
  action text not null,
  day date not null default current_date,
  count integer not null default 1,
  primary key (member, action, day)
);

create function ludex.fail(status integer, reason text) returns void
language plpgsql as $$
begin
  raise exception using errcode = 'PT' || status, message = reason;
end $$;

create function ludex.random_code(size integer) returns text
language sql volatile as $$
  select string_agg(substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', 1 + (get_byte(b, i) * 256 + get_byte(b, i + size)) % 30, 1), '')
  from (select decode(replace(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex') as raw) r,
       lateral (select sha256(r.raw) as b) h,
       generate_series(0, size - 1) i
$$;

create function ludex.clean(raw text) returns text
language sql immutable as $$
  select nullif(btrim(regexp_replace(regexp_replace(normalize(raw, NFKC), '[\u0000-\u001F\u007F-\u009F\u00AD\u061C\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]', ' ', 'g'), '\s+', ' ', 'g')), '')
$$;

create function ludex.has_link(raw text) returns boolean
language sql immutable as $$
  select coalesce(raw ~* '(https?:|www\.|[[:alnum:]-]+\.(com|net|org|fr|gg|io|ru|xyz|me|tv|link|shop|site|top|co)([^[:alnum:]]|$))', false)
$$;

create function ludex.folded(raw text) returns text
language sql immutable as $$
  select translate(regexp_replace(lower(normalize(raw, NFKD)), '[^[:alnum:]]', '', 'g'), '013457', 'oieast')
$$;

create function ludex.current_member(allow_suspended boolean default false) returns ludex.members
language plpgsql volatile as $$
declare
  given text := nullif(current_setting('request.headers', true), '')::json ->> 'x-ludex-key';
  found_member ludex.members;
begin
  if given is null or given !~ '^[0-9a-f]{64}$' then
    perform ludex.fail(401, 'signed_out');
  end if;
  select * into found_member from ludex.members where key_hash = sha256(decode(given, 'hex'));
  if found_member.id is null then
    perform ludex.fail(401, 'unknown_key');
  end if;
  if not allow_suspended and found_member.suspended_until > now() then
    perform ludex.fail(403, 'suspended');
  end if;
  if found_member.seen_on <> current_date then
    update ludex.members set seen_on = current_date where id = found_member.id;
  end if;
  return found_member;
end $$;

create function ludex.moderator() returns ludex.members
language plpgsql volatile as $$
declare
  me ludex.members := ludex.current_member();
begin
  if me.role not in ('moderator', 'admin') then
    perform ludex.fail(403, 'not_allowed');
  end if;
  return me;
end $$;

create function ludex.limit_daily(who uuid, what text, most integer) returns void
language plpgsql volatile as $$
declare
  reached integer;
begin
  insert into ludex.counters (member, action) values (who, what)
    on conflict (member, action, day) do update set count = ludex.counters.count + 1
    returning count into reached;
  if reached > most then
    perform ludex.fail(429, 'too_many');
  end if;
end $$;

create function ludex.checked_name(raw text, self uuid) returns text
language plpgsql stable as $$
declare
  tidy text := ludex.clean(raw);
begin
  if tidy is null or char_length(tidy) not between 3 and 20 or tidy !~ '^[[:alnum:]]([[:alnum:]]|[ ._-](?![ ._-]))*[[:alnum:]]$' then
    perform ludex.fail(400, 'name_invalid');
  end if;
  if exists (select from ludex.banned_words where position(ludex.folded(word) in ludex.folded(tidy)) > 0) then
    perform ludex.fail(400, 'name_refused');
  end if;
  if exists (select from ludex.members where lower(name) = lower(tidy) and id is distinct from self) then
    perform ludex.fail(409, 'name_taken');
  end if;
  return tidy;
end $$;

create function ludex.checked_bio(raw text) returns text
language plpgsql stable as $$
declare
  tidy text := ludex.clean(raw);
begin
  if char_length(tidy) > 160 then
    perform ludex.fail(400, 'bio_too_long');
  end if;
  if ludex.has_link(tidy) then
    perform ludex.fail(400, 'bio_link');
  end if;
  return tidy;
end $$;

create function ludex.friends_with(one uuid, other uuid) returns boolean
language sql stable as $$
  select exists (select from ludex.friendships where low = least(one, other) and high = greatest(one, other) and accepted_at is not null)
$$;

create function ludex.reachable(viewer uuid, target uuid) returns ludex.members
language plpgsql stable as $$
declare
  other ludex.members;
begin
  select * into other from ludex.members m
    where m.id = target
      and (m.suspended_until is null or m.suspended_until <= now())
      and not exists (select from ludex.blocks b where (b.blocker, b.blocked) in ((viewer, m.id), (m.id, viewer)));
  if other.id is null then
    perform ludex.fail(404, 'not_found');
  end if;
  return other;
end $$;

create function ludex.shown(viewer uuid, m ludex.members) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', m.id,
    'name', m.name,
    'bio', case when m.hidden_at is null or viewer = m.id then m.bio end,
    'relation', case
      when viewer = m.id then 'self'
      when f.accepted_at is not null then 'friend'
      when f.asked_by = viewer then 'asked'
      when f.asked_by = m.id then 'asking'
      else 'none' end,
    'moderator', m.role <> 'member',
    'stats', case when viewer = m.id or f.accepted_at is not null or m.visibility = 'everyone' then jsonb_build_object(
      'minutes', m.minutes,
      'games', m.games,
      'finished', m.finished,
      'perfect', m.perfect,
      'top', case when m.hidden_at is null or viewer = m.id then m.top else '[]'::jsonb end,
      'syncedAt', extract(epoch from m.synced_at)::bigint) end)
  from (select 1) one
  left join ludex.friendships f on f.low = least(viewer, m.id) and f.high = greatest(viewer, m.id)
$$;

create function ludex.own_profile(m ludex.members) returns jsonb
language sql stable as $$
  select ludex.shown(m.id, m) || jsonb_build_object(
    'friendCode', m.friend_code,
    'role', m.role,
    'visibility', m.visibility,
    'shareTime', m.share_time,
    'shareTop', m.share_top,
    'hidden', m.hidden_at is not null,
    'notice', m.notice,
    'suspension', case when m.suspended_until > now() then jsonb_build_object(
      'until', case when m.suspended_until <> 'infinity' then extract(epoch from m.suspended_until)::bigint end,
      'reason', m.suspension_reason,
      'appealed', exists (select from ludex.reports where reporter = m.id and target = m.id and closed_at is null)) end)
$$;

create function ludex.about() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('service', 'ludex-hub', 'version', schema_version, 'signup', signup) from ludex.settings
$$;

create function ludex.sign_up(name text, invite text default null, adult_enough boolean default false, visibility text default 'friends', share_time boolean default true, share_top boolean default true) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  given text := nullif(current_setting('request.headers', true), '')::json ->> 'x-ludex-key';
  mode text := (select s.signup from ludex.settings s);
  tidy text;
  me ludex.members;
begin
  if given is null or given !~ '^[0-9a-f]{64}$' then
    perform ludex.fail(401, 'signed_out');
  end if;
  select * into me from ludex.members m where m.key_hash = sha256(decode(given, 'hex'));
  if me.id is not null then
    return ludex.own_profile(me);
  end if;
  if mode = 'closed' then
    perform ludex.fail(403, 'signup_closed');
  end if;
  if adult_enough is not true then
    perform ludex.fail(400, 'too_young');
  end if;
  tidy := ludex.checked_name(name, null);
  if mode = 'invite' then
    update ludex.invites i set uses_left = i.uses_left - 1
      where i.code = upper(regexp_replace(coalesce(invite, ''), '[^A-Za-z0-9]', '', 'g')) and i.uses_left > 0 and i.expires_at > now();
    if not found then
      perform ludex.fail(403, 'invite_invalid');
    end if;
  end if;
  insert into ludex.members (name, friend_code, key_hash, visibility, share_time, share_top)
    values (tidy, ludex.random_code(8), sha256(decode(given, 'hex')), coalesce(visibility, 'friends'), coalesce(share_time, true), coalesce(share_top, true))
    returning * into me;
  return ludex.own_profile(me);
exception
  when unique_violation then
    perform ludex.fail(409, 'name_taken');
  when check_violation then
    perform ludex.fail(400, 'invalid');
end $$;

create function ludex.me() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  return ludex.own_profile(ludex.current_member(true));
end $$;

create function ludex.update_profile(name text, bio text, visibility text, share_time boolean, share_top boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  tidy_name text := ludex.checked_name(name, me.id);
  tidy_bio text := ludex.checked_bio(bio);
begin
  if tidy_name <> me.name then
    perform ludex.limit_daily(me.id, 'rename', 3);
  end if;
  update ludex.members m set
    name = tidy_name,
    bio = tidy_bio,
    visibility = visibility,
    share_time = share_time,
    share_top = share_top,
    minutes = case when share_time then m.minutes end,
    top = case when share_top then m.top else '[]'::jsonb end,
    notice = null
    where m.id = me.id returning * into me;
  return ludex.own_profile(me);
exception
  when unique_violation then
    perform ludex.fail(409, 'name_taken');
  when check_violation or not_null_violation then
    perform ludex.fail(400, 'invalid');
end $$;

create function ludex.sync_play(minutes bigint, games integer, finished integer, perfect integer, top jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  kept jsonb := '[]';
begin
  perform ludex.limit_daily(me.id, 'sync', 200);
  if me.share_top and jsonb_typeof(top) = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object('title', left(ludex.clean(e ->> 'title'), 120), 'minutes', case when me.share_time then least(greatest((e ->> 'minutes')::numeric, 0), 21081600)::bigint end)), '[]')
      into kept
      from (select e from jsonb_array_elements(top) with ordinality x(e, n) where jsonb_typeof(e) = 'object' and ludex.clean(e ->> 'title') is not null order by n limit 5) firsts;
  end if;
  update ludex.members m set
    minutes = case when m.share_time then minutes end,
    games = games,
    finished = finished,
    perfect = perfect,
    top = kept,
    synced_at = now()
    where m.id = me.id returning * into me;
  return ludex.own_profile(me);
exception
  when check_violation or invalid_text_representation or numeric_value_out_of_range then
    perform ludex.fail(400, 'invalid');
end $$;

create function ludex.find_member(query text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  code text := upper(regexp_replace(coalesce(query, ''), '[^A-Za-z0-9]', '', 'g'));
  hit ludex.members;
begin
  perform ludex.limit_daily(me.id, 'find', 200);
  select * into hit from ludex.members m
    where (m.friend_code = code or lower(m.name) = lower(ludex.clean(query)))
      and (m.suspended_until is null or m.suspended_until <= now())
      and not exists (select from ludex.blocks b where (b.blocker, b.blocked) in ((me.id, m.id), (m.id, me.id)))
    order by (m.friend_code = code) desc limit 1;
  return case when hit.id is not null then ludex.shown(me.id, hit) end;
end $$;

create function ludex.friends() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me ludex.members := ludex.current_member();
begin
  return jsonb_build_object(
    'people', (
      select coalesce(jsonb_agg(ludex.shown(me.id, m) order by lower(m.name)), '[]')
      from ludex.friendships f
      join ludex.members m on m.id = case when f.low = me.id then f.high else f.low end
      where me.id in (f.low, f.high) and (m.suspended_until is null or m.suspended_until <= now())),
    'blocked', (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) order by lower(m.name)), '[]')
      from ludex.blocks b join ludex.members m on m.id = b.blocked where b.blocker = me.id));
end $$;

create function ludex.ask_friend(member uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  other ludex.members;
  link ludex.friendships;
begin
  if member = me.id then
    perform ludex.fail(400, 'yourself');
  end if;
  other := ludex.reachable(me.id, member);
  perform ludex.limit_daily(me.id, 'ask', 30);
  if (select count(*) from ludex.friendships f where me.id in (f.low, f.high)) >= 500 then
    perform ludex.fail(409, 'too_many_friends');
  end if;
  insert into ludex.friendships as f (low, high, asked_by) values (least(me.id, other.id), greatest(me.id, other.id), me.id)
    on conflict (low, high) do update set accepted_at = coalesce(f.accepted_at, case when f.asked_by <> me.id then now() end)
    returning * into link;
  return ludex.shown(me.id, other);
end $$;

create function ludex.answer_friend(member uuid, accept boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  other ludex.members := ludex.reachable(me.id, member);
begin
  if accept then
    update ludex.friendships f set accepted_at = now()
      where f.low = least(me.id, member) and f.high = greatest(me.id, member) and f.asked_by = member and f.accepted_at is null;
  else
    delete from ludex.friendships f
      where f.low = least(me.id, member) and f.high = greatest(me.id, member) and f.asked_by = member and f.accepted_at is null;
  end if;
  if not found then
    perform ludex.fail(404, 'not_found');
  end if;
  return ludex.shown(me.id, other);
end $$;

create function ludex.remove_friend(member uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
begin
  delete from ludex.friendships f where f.low = least(me.id, member) and f.high = greatest(me.id, member) and (f.accepted_at is not null or f.asked_by = me.id);
end $$;

create function ludex.set_block(member uuid, blocked boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
begin
  if not blocked then
    delete from ludex.blocks b where b.blocker = me.id and b.blocked = member;
    return;
  end if;
  if member = me.id then
    perform ludex.fail(400, 'yourself');
  end if;
  if not exists (select from ludex.members m where m.id = member) then
    perform ludex.fail(404, 'not_found');
  end if;
  if (select count(*) from ludex.blocks b where b.blocker = me.id) >= 1000 then
    perform ludex.fail(429, 'too_many');
  end if;
  insert into ludex.blocks (blocker, blocked) values (me.id, member) on conflict do nothing;
  delete from ludex.friendships f where f.low = least(me.id, member) and f.high = greatest(me.id, member);
end $$;

create function ludex.report(member uuid, reason text, detail text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  needed integer := (select s.reports_to_hide from ludex.settings s);
begin
  if member = me.id or reason = 'appeal' then
    perform ludex.fail(400, 'yourself');
  end if;
  if not exists (select from ludex.members m where m.id = member) then
    perform ludex.fail(404, 'not_found');
  end if;
  perform ludex.limit_daily(me.id, 'report', 20);
  insert into ludex.reports (reporter, target, reason, detail) values (me.id, member, reason, left(ludex.clean(detail), 300))
    on conflict (reporter, target) where closed_at is null do update set reason = excluded.reason, detail = excluded.detail;
  if (select count(*) from ludex.reports r join ludex.members m on m.id = r.reporter
      where r.target = member and r.closed_at is null and r.reason <> 'appeal' and m.created_at < now() - interval '1 day') >= needed
    and not exists (select from ludex.moderation_log l where l.target = member and l.action = 'keep' and l.created_at > now() - interval '30 days') then
    update ludex.members m set hidden_at = coalesce(m.hidden_at, now()) where m.id = member;
  end if;
exception
  when check_violation or not_null_violation then
    perform ludex.fail(400, 'invalid');
end $$;

create function ludex.appeal(detail text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member(true);
  tidy text := left(ludex.clean(detail), 300);
begin
  if me.suspended_until is null or me.suspended_until <= now() then
    perform ludex.fail(400, 'not_suspended');
  end if;
  if tidy is null then
    perform ludex.fail(400, 'invalid');
  end if;
  perform ludex.limit_daily(me.id, 'appeal', 3);
  insert into ludex.reports (reporter, target, reason, detail) values (me.id, me.id, 'appeal', tidy)
    on conflict (reporter, target) where closed_at is null do update set detail = excluded.detail;
  return ludex.own_profile(me);
end $$;

create function ludex.create_invite() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me ludex.members := ludex.current_member();
  allowed integer := (select case when me.role = 'member' then s.invites_per_member else 100 end from ludex.settings s);
  made ludex.invites;
begin
  perform ludex.limit_daily(me.id, 'invite', greatest(allowed, 1));
  if (select count(*) from ludex.invites i where i.created_by = me.id and i.uses_left > 0 and i.expires_at > now()) >= allowed then
    perform ludex.fail(429, 'too_many_invites');
  end if;
  insert into ludex.invites (code, created_by, expires_at) values (ludex.random_code(10), me.id, now() + interval '14 days') returning * into made;
  return jsonb_build_object('code', made.code, 'expiresAt', extract(epoch from made.expires_at)::bigint);
end $$;

create function ludex.change_key(new_key text) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member(true);
begin
  if new_key is null or new_key !~ '^[0-9a-f]{64}$' then
    perform ludex.fail(400, 'invalid');
  end if;
  update ludex.members m set key_hash = sha256(decode(new_key, 'hex')) where m.id = me.id;
end $$;

create function ludex.export_account() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me ludex.members := ludex.current_member(true);
begin
  perform ludex.limit_daily(me.id, 'export', 20);
  return jsonb_build_object(
    'profile', to_jsonb(me) - 'key_hash',
    'friends', (select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'askedByYou', f.asked_by = me.id, 'askedAt', f.created_at, 'acceptedAt', f.accepted_at)), '[]')
      from ludex.friendships f join ludex.members m on m.id = case when f.low = me.id then f.high else f.low end where me.id in (f.low, f.high)),
    'blocked', (select coalesce(jsonb_agg(m.name), '[]') from ludex.blocks b join ludex.members m on m.id = b.blocked where b.blocker = me.id),
    'reportsSent', (select coalesce(jsonb_agg(jsonb_build_object('reason', r.reason, 'detail', r.detail, 'at', r.created_at, 'closedAt', r.closed_at)), '[]') from ludex.reports r where r.reporter = me.id),
    'guides', (select coalesce(jsonb_agg(to_jsonb(g) - 'author' - 'fingerprint'), '[]') from ludex.guides g where g.author = me.id),
    'guidesFoundUseful', (select coalesce(jsonb_agg(g.title), '[]') from ludex.guide_votes v join ludex.guides g on g.id = v.guide where v.member = me.id),
    'guideReportsSent', (select coalesce(jsonb_agg(jsonb_build_object('reason', r.reason, 'detail', r.detail, 'at', r.created_at, 'closedAt', r.closed_at)), '[]') from ludex.guide_reports r where r.reporter = me.id),
    'decisions', (select coalesce(jsonb_agg(jsonb_build_object('action', l.action, 'guide', l.guide_title, 'reason', l.reason, 'at', l.created_at)), '[]') from ludex.moderation_log l where l.target = me.id));
end $$;

create function ludex.delete_account() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  me ludex.members := ludex.current_member(true);
begin
  delete from ludex.members m where m.id = me.id;
end $$;

create function ludex.mod_queue() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me ludex.members := ludex.moderator();
begin
  return jsonb_build_object(
    'reported', (
      select coalesce(jsonb_agg(item order by first_at), '[]') from (
        select min(r.created_at) as first_at, jsonb_build_object(
          'id', m.id, 'name', m.name, 'bio', m.bio, 'top', m.top, 'role', m.role,
          'hidden', m.hidden_at is not null,
          'suspended', coalesce(m.suspended_until > now(), false),
          'earlier', (select count(*) from ludex.moderation_log l where l.target = m.id and l.action not in ('keep', 'lift', 'promote', 'demote', 'guide_keep')),
          'reports', jsonb_agg(jsonb_build_object('reason', r.reason, 'detail', r.detail, 'at', extract(epoch from r.created_at)::bigint) order by r.created_at)) as item
        from ludex.reports r join ludex.members m on m.id = r.target
        where r.closed_at is null and m.id <> me.id
        group by m.id order by min(r.created_at) limit 50) queue),
    'guides', (
      select coalesce(jsonb_agg(item order by first_at), '[]') from (
        select min(r.created_at) as first_at, jsonb_build_object(
          'id', g.id, 'game', g.game, 'achievement', g.achievement_name, 'title', g.title, 'body', g.body,
          'author', m.name, 'hidden', g.hidden_at is not null,
          'reports', jsonb_agg(jsonb_build_object('reason', r.reason, 'detail', r.detail, 'at', extract(epoch from r.created_at)::bigint) order by r.created_at)) as item
        from ludex.guide_reports r join ludex.guides g on g.id = r.guide join ludex.members m on m.id = g.author
        where r.closed_at is null and m.id <> me.id
        group by g.id, m.id order by min(r.created_at) limit 50) queue),
    'log', (
      select coalesce(jsonb_agg(entry order by at desc), '[]') from (
        select l.created_at as at, jsonb_build_object('moderator', who.name, 'target', m.name, 'targetId', l.target, 'action', l.action, 'guide', l.guide_title, 'reason', l.reason, 'at', extract(epoch from l.created_at)::bigint,
          'suspended', coalesce(m.suspended_until > now(), false)) as entry
        from ludex.moderation_log l left join ludex.members who on who.id = l.moderator left join ludex.members m on m.id = l.target
        order by l.created_at desc, l.id desc limit 50) recent));
end $$;

create function ludex.mod_act(member uuid, action text, reason text default null, days integer default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.moderator();
  other ludex.members;
  why text := left(ludex.clean(reason), 300);
begin
  select * into other from ludex.members m where m.id = member for update;
  if other.id is null then
    perform ludex.fail(404, 'not_found');
  end if;
  if other.id = me.id or other.role = 'admin' or (other.role = 'moderator' and me.role <> 'admin') then
    perform ludex.fail(403, 'not_allowed');
  end if;
  if action is null or action not in ('keep', 'clear', 'rename', 'suspend', 'ban', 'lift') then
    perform ludex.fail(400, 'invalid');
  end if;
  if action not in ('keep', 'lift') and why is null then
    perform ludex.fail(400, 'reason_needed');
  end if;
  if action = 'suspend' and (days is null or days not between 1 and 365) then
    perform ludex.fail(400, 'invalid');
  end if;
  update ludex.members m set
    hidden_at = null,
    bio = case when action = 'clear' then null else m.bio end,
    top = case when action = 'clear' then '[]'::jsonb else m.top end,
    name = case when action = 'rename' then 'Joueur-' || ludex.random_code(6) else m.name end,
    notice = case when action in ('clear', 'rename') then why else m.notice end,
    suspended_until = case action when 'suspend' then now() + make_interval(days => days) when 'ban' then 'infinity'::timestamptz when 'lift' then null else m.suspended_until end,
    suspension_reason = case when action in ('suspend', 'ban') then why when action = 'lift' then null else m.suspension_reason end
    where m.id = other.id;
  update ludex.reports r set closed_at = now() where r.target = other.id and r.closed_at is null;
  insert into ludex.moderation_log (moderator, target, action, reason) values (me.id, other.id, action, why);
end $$;

create function ludex.mod_set_moderator(member uuid, moderator boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.moderator();
begin
  if me.role <> 'admin' then
    perform ludex.fail(403, 'not_allowed');
  end if;
  update ludex.members m set role = case when moderator then 'moderator' else 'member' end where m.id = member and m.role <> 'admin';
  if not found then
    perform ludex.fail(404, 'not_found');
  end if;
  insert into ludex.moderation_log (moderator, target, action) values (me.id, member, case when moderator then 'promote' else 'demote' end);
end $$;

create function ludex.purge() returns void
language plpgsql volatile set search_path = '' as $$
begin
  delete from ludex.members m where m.role = 'member' and m.seen_on < current_date - make_interval(months => (select s.inactive_months from ludex.settings s));
  delete from ludex.reports r where r.closed_at < now() - interval '6 months';
  delete from ludex.moderation_log l where l.created_at < now() - interval '12 months';
  delete from ludex.invites i where i.expires_at < now() or i.uses_left = 0;
  delete from ludex.counters c where c.day < current_date;
  delete from ludex.guide_reports r where r.closed_at < now() - interval '6 months';
end $$;

create function ludex.make_admin(who text) returns text
language plpgsql volatile set search_path = '' as $$
begin
  update ludex.members m set role = 'admin' where lower(m.name) = lower(who);
  return case when found then who || ' : admin' else who || ' : introuvable' end;
end $$;

create function ludex.first_invite(uses integer default 1) returns text
language sql volatile set search_path = '' as $$
  insert into ludex.invites (code, uses_left, expires_at) values (ludex.random_code(10), uses, now() + interval '14 days') returning code
$$;

reset role;
