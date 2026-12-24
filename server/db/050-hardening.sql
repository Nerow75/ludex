set role ludex_owner;

create function ludex.one_script(raw text) returns boolean
language sql immutable as $$
  select raw ~ '^[A-Za-z\u00C0-\u017F\u01A0\u01A1\u01AF\u01B0\u0218-\u021B\u1E00-\u1EFF\u3005\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF0-9 ._-]+$'
    or raw ~ '^[\u0400-\u052F0-9 ._-]+$'
    or raw ~ '^[\u0370-\u03FF\u1F00-\u1FFF0-9 ._-]+$'
    or raw ~ '^[\u0590-\u05FF0-9 ._-]+$'
    or raw ~ '^[\u0600-\u06FF\u0750-\u077F0-9 ._-]+$'
    or raw ~ '^[\u0900-\u0DFF0-9 ._-]+$'
    or raw ~ '^[\u0E00-\u0E7F0-9 ._-]+$'
    or raw ~ '^[\u10A0-\u10FF0-9 ._-]+$'
$$;

create or replace function ludex.checked_name(raw text, self uuid) returns text
language plpgsql stable as $$
declare
  tidy text := ludex.clean(raw);
begin
  if tidy is null or char_length(tidy) not between 3 and 20 or tidy !~ '^[[:alnum:]]([[:alnum:]]|[ ._-](?![ ._-]))*[[:alnum:]]$' then
    perform ludex.fail(400, 'name_invalid');
  end if;
  if not ludex.one_script(tidy) or exists (select from ludex.banned_words where position(ludex.folded(word) in ludex.folded(tidy)) > 0) then
    perform ludex.fail(400, 'name_refused');
  end if;
  if exists (select from ludex.members where replace(lower(name), 'ı', 'i') = replace(lower(tidy), 'ı', 'i') and id is distinct from self) then
    perform ludex.fail(409, 'name_taken');
  end if;
  return tidy;
end $$;

create or replace function ludex.sign_up(name text, invite text default null, adult_enough boolean default false, visibility text default 'friends', share_time boolean default true, share_top boolean default true) returns jsonb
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
  if mode = 'invite' then
    update ludex.invites i set uses_left = i.uses_left - 1
      where i.code = upper(regexp_replace(coalesce(invite, ''), '[^A-Za-z0-9]', '', 'g')) and i.uses_left > 0 and i.expires_at > now()
        and not exists (select from ludex.members m where m.id = i.created_by and m.suspended_until > now());
    if not found then
      perform ludex.fail(403, 'invite_invalid');
    end if;
  end if;
  tidy := ludex.checked_name(name, null);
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

create function ludex.without_time(top jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_agg(e || '{"minutes":null}' order by n), '[]') from jsonb_array_elements(top) with ordinality x(e, n)
$$;

update ludex.members set top = ludex.without_time(top) where not share_time;

create or replace function ludex.update_profile(name text, bio text, visibility text, share_time boolean, share_top boolean) returns jsonb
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
    top = case when not share_top then '[]'::jsonb when share_time then m.top else ludex.without_time(m.top) end,
    notice = null
    where m.id = me.id returning * into me;
  return ludex.own_profile(me);
exception
  when unique_violation then
    perform ludex.fail(409, 'name_taken');
  when check_violation or not_null_violation then
    perform ludex.fail(400, 'invalid');
end $$;

create or replace function ludex.sync_play(minutes bigint, games integer, finished integer, perfect integer, top jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  kept jsonb := '[]';
begin
  perform ludex.limit_daily(me.id, 'sync', 200);
  if me.share_top and jsonb_typeof(top) = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object('title', ludex.safe_title(e ->> 'title', 120), 'minutes', case when me.share_time then least(greatest((e ->> 'minutes')::numeric, 0), 21081600)::bigint end)), '[]')
      into kept
      from (select e from jsonb_array_elements(top) with ordinality x(e, n) where jsonb_typeof(e) = 'object' and ludex.safe_title(e ->> 'title', 120) is not null order by n limit 5) firsts;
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

create or replace function ludex.purge() returns void
language plpgsql volatile set search_path = '' as $$
begin
  delete from ludex.members m where m.role = 'member' and m.seen_on < current_date - make_interval(months => (select s.inactive_months from ludex.settings s));
  delete from ludex.reports r where r.closed_at < now() - interval '6 months';
  delete from ludex.moderation_log l where l.created_at < now() - interval '12 months';
  delete from ludex.invites i where i.expires_at < now() or i.uses_left = 0;
  delete from ludex.counters c where c.day < current_date;
  delete from ludex.held_games h where h.created_at < now() - interval '12 months';
  delete from ludex.guide_reports r where r.closed_at < now() - interval '6 months';
  delete from ludex.review_reports r where r.closed_at < now() - interval '6 months';
end $$;

create or replace function ludex.save_guide(guide uuid, steam integer, title_key text, game text, achievement text, achievement_name text, title text, body text, lang text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  tidy_title text := ludex.clean(title);
  tidy_body text := ludex.clean_lines(body);
  mark bytea;
  held ludex.held_games;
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
      values (me.id, steam, title_key, ludex.safe_title(game, 120), achievement, ludex.safe_title(achievement_name, 120), tidy_title, tidy_body, lang, mark)
      returning * into saved;
    held := ludex.held_game(me.id, 'guide', steam, title_key, array[mark]);
    if held.id is not null then
      update ludex.guides g set hidden_at = now(), removed_reason = held.reason where g.id = saved.id returning * into saved;
      insert into ludex.guide_reports (reporter, guide, reason) values (me.id, saved.id, 'appeal');
    end if;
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

create or replace function ludex.delete_guide(guide uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member(true);
  gone ludex.guides;
begin
  delete from ludex.guides g where g.id = guide and g.author = me.id returning * into gone;
  if gone.hidden_at is not null then
    perform ludex.hold_game(me.id, 'guide', gone.steam, gone.title_key, array[gone.fingerprint], gone.removed_reason);
  end if;
end $$;

create or replace function ludex.mod_guide(guide uuid, remove boolean, reason text default null) returns void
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
  if not keep then
    perform ludex.hold_game(wanted.author, 'guide', wanted.steam, wanted.title_key, array[wanted.fingerprint], why);
  elsif wanted.hidden_at is not null then
    perform ludex.release_game(wanted.author, 'guide', wanted.steam, wanted.title_key, array[wanted.fingerprint]);
  end if;
  insert into ludex.moderation_log (moderator, target, guide, guide_title, action, reason)
    values (me.id, wanted.author, wanted.id, wanted.title, case when keep then 'guide_keep' else 'guide_remove' end, why);
end $$;

reset role;
