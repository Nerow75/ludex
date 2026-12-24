set role ludex_owner;

create table ludex.reviews (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references ludex.members on delete cascade,
  steam integer check (steam > 0),
  title_key text not null check (char_length(title_key) between 1 and 160),
  game text not null check (char_length(game) between 1 and 120),
  audience text not null check (audience in ('friends', 'everyone')),
  overall integer not null check (overall between 0 and 100),
  scores jsonb not null default '{}',
  body text check (char_length(body) between 1 and 280),
  spoiler text check (char_length(spoiler) between 1 and 1000),
  body_spoiler boolean not null default false,
  lang text not null check (lang ~ '^[a-z]{2}$'),
  minutes integer check (minutes between 0 and 21081600),
  finished boolean not null default false,
  hidden_at timestamptz,
  removed_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reviews_steam on ludex.reviews (steam);
create index reviews_title on ludex.reviews (title_key);
create index reviews_author on ludex.reviews (author, updated_at desc);
create unique index reviews_one_steam on ludex.reviews (author, steam) where steam is not null;
create unique index reviews_one_title on ludex.reviews (author, title_key) where steam is null;

create table ludex.review_votes (
  review uuid not null references ludex.reviews on delete cascade,
  member uuid not null references ludex.members on delete cascade,
  created_at timestamptz not null default now(),
  primary key (review, member)
);
create index review_votes_member on ludex.review_votes (member);

create table ludex.review_reports (
  id bigint generated always as identity primary key,
  reporter uuid references ludex.members on delete set null,
  review uuid not null references ludex.reviews on delete cascade,
  reason text not null check (reason in ('spoiler', 'insult', 'hate', 'sexual', 'spam', 'other', 'appeal')),
  detail text check (char_length(detail) between 1 and 300),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index review_reports_open on ludex.review_reports (reporter, review) where closed_at is null;
create index review_reports_review on ludex.review_reports (review) where closed_at is null;

alter table ludex.moderation_log add column review uuid, add column review_game text;

create function ludex.forget_review_time() returns trigger
language plpgsql as $$
begin
  update ludex.reviews r set minutes = null where r.author = new.id and r.minutes is not null;
  return null;
end $$;
create trigger members_forget_review_time after update of share_time on ludex.members
  for each row when (old.share_time and not new.share_time) execute function ludex.forget_review_time();

create function ludex.same_game(one_steam integer, one_key text, other_steam integer, other_key text) returns boolean
language sql immutable as $$
  select one_steam = other_steam or (one_key = other_key and (one_steam is null or other_steam is null))
$$;

create function ludex.review_marks(r ludex.reviews) returns bytea[]
language sql stable as $$
  select case when r.body is null and r.spoiler is null then ludex.text_marks(r.game) else ludex.text_marks(r.body, r.spoiler) end
$$;

create function ludex.checked_scores(raw jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_object_agg(key, round(value::numeric / 5)::integer * 5), '{}')
  from jsonb_each(case when jsonb_typeof(raw) = 'object' then raw else '{}' end)
  where key in ('story', 'gameplay', 'visuals', 'sound', 'atmosphere', 'content')
    and case when jsonb_typeof(value) = 'number' then value::numeric between 0 and 100 else false end
$$;

create function ludex.review_view(viewer uuid, r ludex.reviews) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', r.id,
    'author', m.name,
    'mine', viewer is not distinct from r.author,
    'friend', coalesce(ludex.friends_with(viewer, r.author), false),
    'steam', r.steam,
    'titleKey', r.title_key,
    'game', case when r.hidden_at is null or viewer = r.author then r.game else '' end,
    'audience', r.audience,
    'overall', r.overall,
    'scores', r.scores,
    'body', case when r.hidden_at is null or viewer = r.author then r.body end,
    'spoiler', case when r.hidden_at is null or viewer = r.author then r.spoiler end,
    'bodySpoiler', r.body_spoiler,
    'hidden', r.hidden_at is not null,
    'removedReason', case when viewer = r.author then r.removed_reason end,
    'lang', r.lang,
    'minutes', r.minutes,
    'finished', r.finished,
    'useful', (select count(*) from ludex.review_votes v where v.review = r.id),
    'voted', exists (select from ludex.review_votes v where v.review = r.id and v.member = viewer),
    'updatedAt', extract(epoch from r.updated_at)::bigint)
  from ludex.members m where m.id = r.author
$$;

create function ludex.readable_review(viewer uuid, r ludex.reviews) returns boolean
language sql stable as $$
  select (r.author is not distinct from viewer or r.audience = 'everyone' or coalesce(ludex.friends_with(viewer, r.author), false))
    and exists (select from ludex.members m where m.id = r.author and (m.suspended_until is null or m.suspended_until <= now()))
    and not exists (select from ludex.blocks b where (b.blocker, b.blocked) in ((viewer, r.author), (r.author, viewer)))
$$;

create function ludex.open_review(viewer uuid, wanted uuid) returns ludex.reviews
language plpgsql stable as $$
declare
  found_review ludex.reviews;
begin
  select * into found_review from ludex.reviews r where r.id = wanted and ludex.readable_review(viewer, r);
  if found_review.id is null then
    perform ludex.fail(404, 'review_not_found');
  end if;
  return found_review;
end $$;

create function ludex.game_reviews(steam integer, title_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  viewer uuid := ludex.viewer();
begin
  return (
    with public_ones as materialized (
      select distinct on (r.author) r.overall, r.scores from ludex.reviews r join ludex.members m on m.id = r.author
      where ludex.same_game(r.steam, r.title_key, steam, title_key) and r.audience = 'everyone' and (m.suspended_until is null or m.suspended_until <= now())
      order by r.author, r.updated_at desc, r.id
    ), readable as materialized (
      select distinct on (r.author) r from ludex.reviews r
      where ludex.same_game(r.steam, r.title_key, steam, title_key) and ludex.readable_review(viewer, r)
      order by r.author, r.updated_at desc, r.id
    )
    select jsonb_build_object(
      'count', (select count(*) from public_ones),
      'average', (select round(avg(p.overall))::integer from public_ones p),
      'scores', (select coalesce(jsonb_object_agg(c.key, c.mean), '{}') from (
        select s.key, round(avg(s.value::numeric))::integer as mean from public_ones p, jsonb_each(p.scores) s group by s.key) c),
      'reviews', (select coalesce(jsonb_agg(ludex.review_view(viewer, best.r) order by best.rank desc, best.useful desc, (best.r).updated_at desc), '[]') from (
        select o.r, case when (o.r).author = viewer then 2 when coalesce(ludex.friends_with(viewer, (o.r).author), false) then 1 else 0 end as rank,
          (select count(*) from ludex.review_votes v where v.review = (o.r).id) as useful
        from readable o
        order by 2 desc, 3 desc, (o.r).updated_at desc limit 60) best)));
end $$;

create function ludex.friend_reviews() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me ludex.members := ludex.current_member();
begin
  return (
    select coalesce(jsonb_agg(ludex.review_view(me.id, recent.r) order by (recent.r).updated_at desc), '[]') from (
      select r from ludex.friendships f
      join ludex.reviews r on r.author = case when f.low = me.id then f.high else f.low end
      where me.id in (f.low, f.high) and f.accepted_at is not null and r.hidden_at is null and ludex.readable_review(me.id, r)
      order by r.updated_at desc limit 20) recent);
end $$;

create function ludex.member_reviews(member uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  wanted uuid := coalesce(member, me.id);
begin
  if wanted <> me.id then
    perform ludex.reachable(me.id, wanted);
  end if;
  return (
    with theirs as materialized (
      select r from ludex.reviews r where r.author = wanted and ludex.readable_review(me.id, r)
    ), common as (
      select abs(mine.overall - (t.r).overall) as gap from theirs t
      cross join lateral (select o.overall from ludex.reviews o
        where o.author = me.id and ludex.same_game(o.steam, o.title_key, (t.r).steam, (t.r).title_key)
        order by o.updated_at desc limit 1) mine
      where wanted <> me.id
    )
    select jsonb_build_object(
      'common', (select count(*) from common),
      'agreement', (select round(100 - avg(gap))::integer from common having count(*) >= 3),
      'reviews', (select coalesce(jsonb_agg(ludex.review_view(me.id, recent.r) order by (recent.r).updated_at desc), '[]')
        from (select t.r from theirs t where wanted = me.id or (t.r).hidden_at is null order by (t.r).updated_at desc limit 100) recent)));
end $$;

create function ludex.save_review(steam integer, title_key text, game text, audience text, overall integer, scores jsonb, body text, spoiler text, lang text, minutes bigint, finished boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  tidy_body text := ludex.clean(body);
  tidy_spoiler text := ludex.clean(spoiler);
  played integer := case when me.share_time then least(greatest(minutes, 0), 21081600)::integer end;
  old ludex.reviews;
  saved ludex.reviews;
  held ludex.held_games;
  veiled ludex.held_games;
  asks boolean := false;
begin
  if char_length(tidy_body) > 280 or char_length(tidy_spoiler) > 1000 then
    perform ludex.fail(400, 'review_too_long');
  end if;
  if ludex.has_link(tidy_body) or ludex.has_link(tidy_spoiler) then
    perform ludex.fail(400, 'review_link');
  end if;
  perform ludex.limit_daily(me.id, 'review', 200);
  perform from ludex.members m where m.id = me.id for update;
  select * into old from ludex.reviews r
    where r.author = me.id and ludex.same_game(r.steam, r.title_key, steam, title_key)
    order by (r.steam is not distinct from steam) desc, r.updated_at desc limit 1;
  if old.id is null then
    insert into ludex.reviews (author, steam, title_key, game, audience, overall, scores, body, spoiler, lang, minutes, finished)
      values (me.id, steam, title_key, ludex.safe_title(game, 120), audience, overall, ludex.checked_scores(scores), tidy_body, tidy_spoiler, lang, played, coalesce(finished, false))
      returning * into saved;
  else
    update ludex.reviews r set
      steam = coalesce(r.steam, steam),
      audience = audience,
      overall = overall,
      scores = ludex.checked_scores(scores),
      body = tidy_body,
      spoiler = tidy_spoiler,
      lang = lang,
      minutes = played,
      finished = coalesce(finished, false),
      updated_at = now()
      where r.id = old.id returning * into saved;
  end if;
  if (old.id, old.body, old.spoiler) is distinct from (saved.id, saved.body, saved.spoiler) then
    if saved.body is null and saved.spoiler is null then
      held := ludex.held_game(me.id, 'review', null, null, ludex.review_marks(saved));
    else
      held := ludex.held_game(me.id, 'review', saved.steam, saved.title_key, ludex.review_marks(saved));
      veiled := ludex.held_game(me.id, 'review', saved.steam, saved.title_key, ludex.review_marks(saved), true);
      asks := saved.body_spoiler or veiled.id is not null or saved.removed_reason is not null;
    end if;
    if held.id is not null or asks then
      update ludex.reviews r set
        hidden_at = case when held.id is not null or r.removed_reason is not null then coalesce(r.hidden_at, now()) else r.hidden_at end,
        removed_reason = coalesce(r.removed_reason, held.reason),
        body_spoiler = r.body_spoiler or veiled.id is not null
        where r.id = saved.id returning * into saved;
      insert into ludex.review_reports (reporter, review, reason) values (me.id, saved.id, 'appeal') on conflict do nothing;
    end if;
  end if;
  return ludex.review_view(me.id, saved);
exception
  when check_violation or not_null_violation or unique_violation or numeric_value_out_of_range then
    perform ludex.fail(400, 'invalid');
end $$;

create function ludex.delete_review(review uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member(true);
  gone ludex.reviews;
begin
  delete from ludex.reviews r where r.id = review and r.author = me.id returning * into gone;
  if gone.hidden_at is not null then
    perform ludex.hold_game(me.id, 'review', gone.steam, gone.title_key, ludex.review_marks(gone), gone.removed_reason);
  end if;
  if gone.body_spoiler then
    perform ludex.hold_game(me.id, 'review', gone.steam, gone.title_key, ludex.review_marks(gone), null, true);
  end if;
end $$;

create function ludex.vote_review(review uuid, useful boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  wanted ludex.reviews := ludex.open_review(me.id, review);
begin
  if wanted.author = me.id then
    perform ludex.fail(400, 'own_review');
  end if;
  perform ludex.limit_daily(me.id, 'vote', 300);
  if useful then
    insert into ludex.review_votes (review, member) values (wanted.id, me.id) on conflict do nothing;
  else
    delete from ludex.review_votes v where v.review = wanted.id and v.member = me.id;
  end if;
  return ludex.review_view(me.id, wanted);
end $$;

create function ludex.report_review(review uuid, reason text, detail text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.current_member();
  wanted ludex.reviews := ludex.open_review(me.id, review);
  needed integer := (select s.reports_to_hide from ludex.settings s);
  spoiled integer;
  shocked integer;
begin
  if wanted.author = me.id or reason = 'appeal' then
    perform ludex.fail(400, 'own_review');
  end if;
  if wanted.body is null and wanted.spoiler is null and reason = 'spoiler' then
    perform ludex.fail(400, 'review_no_text');
  end if;
  perform ludex.limit_daily(me.id, 'report', 20);
  update ludex.review_reports r set reason = reason, detail = left(ludex.clean(detail), 300)
    where r.reporter = me.id and r.review = wanted.id and r.closed_at is null;
  if not found then
    insert into ludex.review_reports (reporter, review, reason, detail) values (me.id, wanted.id, reason, left(ludex.clean(detail), 300))
      on conflict do nothing;
  end if;
  if exists (select from ludex.moderation_log l where l.review = wanted.id and l.action = 'review_keep' and l.created_at >= greatest(wanted.updated_at, now() - interval '30 days')) then
    return;
  end if;
  select count(*) filter (where r.reason = 'spoiler'), count(*) filter (where r.reason not in ('spoiler', 'appeal')) into spoiled, shocked
    from ludex.review_reports r join ludex.members m on m.id = r.reporter
    where r.review = wanted.id and r.closed_at is null and m.created_at < now() - interval '1 day';
  update ludex.reviews r set
    body_spoiler = r.body_spoiler or spoiled >= 2,
    hidden_at = case when shocked >= needed then coalesce(r.hidden_at, now()) else r.hidden_at end
    where r.id = wanted.id and (spoiled >= 2 or shocked >= needed);
exception
  when check_violation or not_null_violation then
    perform ludex.fail(400, 'invalid');
end $$;

create function ludex.mod_review(review uuid, decision text, reason text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me ludex.members := ludex.moderator();
  wanted ludex.reviews;
  why text := left(ludex.clean(reason), 300);
begin
  if decision is null or decision not in ('keep', 'spoiler', 'remove') then
    perform ludex.fail(400, 'invalid');
  end if;
  select * into wanted from ludex.reviews r where r.id = review for update;
  if wanted.id is null then
    perform ludex.fail(404, 'review_not_found');
  end if;
  if wanted.author = me.id then
    perform ludex.fail(403, 'not_allowed');
  end if;
  if decision = 'remove' and why is null then
    perform ludex.fail(400, 'reason_needed');
  end if;
  update ludex.reviews r set
    body_spoiler = case decision when 'keep' then false when 'spoiler' then true else r.body_spoiler end,
    hidden_at = case when decision = 'remove' then coalesce(r.hidden_at, now()) end,
    removed_reason = case when decision = 'remove' then why end
    where r.id = wanted.id;
  update ludex.review_reports r set closed_at = now() where r.review = wanted.id and r.closed_at is null;
  if decision = 'remove' then
    perform ludex.hold_game(wanted.author, 'review', wanted.steam, wanted.title_key, ludex.review_marks(wanted), why);
  elsif wanted.hidden_at is not null or (decision = 'keep' and wanted.body_spoiler) then
    perform ludex.release_game(wanted.author, 'review', wanted.steam, wanted.title_key, ludex.review_marks(wanted));
  end if;
  insert into ludex.moderation_log (moderator, target, review, review_game, action, reason)
    values (me.id, wanted.author, wanted.id, wanted.game, 'review_' || decision, why);
end $$;

create or replace function ludex.export_account() returns jsonb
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
    'reviews', (select coalesce(jsonb_agg(to_jsonb(v) - 'author'), '[]') from ludex.reviews v where v.author = me.id),
    'reviewsFoundUseful', (select coalesce(jsonb_agg(r.game), '[]') from ludex.review_votes v join ludex.reviews r on r.id = v.review where v.member = me.id),
    'reviewReportsSent', (select coalesce(jsonb_agg(jsonb_build_object('reason', r.reason, 'detail', r.detail, 'at', r.created_at, 'closedAt', r.closed_at)), '[]') from ludex.review_reports r where r.reporter = me.id),
    'heldGames', (select coalesce(jsonb_agg(to_jsonb(h) - 'member' - 'id' - 'marks'), '[]') from ludex.held_games h where h.member = me.id),
    'decisions', (select coalesce(jsonb_agg(jsonb_build_object('action', l.action, 'guide', l.guide_title, 'review', l.review_game, 'reason', l.reason, 'at', l.created_at)), '[]') from ludex.moderation_log l where l.target = me.id));
end $$;

create or replace function ludex.mod_queue() returns jsonb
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
          'earlier', (select count(*) from ludex.moderation_log l where l.target = m.id and l.action not in ('keep', 'lift', 'promote', 'demote', 'guide_keep', 'review_keep', 'review_spoiler')),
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
    'reviews', (
      select coalesce(jsonb_agg(item order by first_at), '[]') from (
        select min(r.created_at) as first_at, jsonb_build_object(
          'id', v.id, 'game', v.game, 'body', v.body, 'spoiler', v.spoiler, 'bodySpoiler', v.body_spoiler,
          'author', m.name, 'hidden', v.hidden_at is not null,
          'reports', jsonb_agg(jsonb_build_object('reason', r.reason, 'detail', r.detail, 'at', extract(epoch from r.created_at)::bigint) order by r.created_at)) as item
        from ludex.review_reports r join ludex.reviews v on v.id = r.review join ludex.members m on m.id = v.author
        where r.closed_at is null and m.id <> me.id
        group by v.id, m.id order by min(r.created_at) limit 50) queue),
    'log', (
      select coalesce(jsonb_agg(entry order by at desc), '[]') from (
        select l.created_at as at, jsonb_build_object('moderator', who.name, 'target', m.name, 'targetId', l.target, 'action', l.action, 'guide', l.guide_title, 'review', l.review_game, 'reason', l.reason, 'at', extract(epoch from l.created_at)::bigint,
          'suspended', coalesce(m.suspended_until > now(), false)) as entry
        from ludex.moderation_log l left join ludex.members who on who.id = l.moderator left join ludex.members m on m.id = l.target
        order by l.created_at desc, l.id desc limit 50) recent));
end $$;

reset role;
