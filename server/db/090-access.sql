set role ludex_owner;

do $$
declare
  item text;
begin
  for item in select tablename from pg_tables where schemaname = 'ludex' loop
    execute format('alter table ludex.%I enable row level security', item);
  end loop;
end $$;

revoke execute on all functions in schema ludex from public;
grant usage on schema ludex to ludex_guest;

do $$
declare
  item text;
begin
  foreach item in array array[
    'about', 'sign_up', 'me', 'update_profile', 'sync_play', 'change_key', 'export_account', 'delete_account',
    'find_member', 'friends', 'ask_friend', 'answer_friend', 'remove_friend', 'set_block', 'create_invite',
    'game_guides', 'my_guides', 'save_guide', 'delete_guide', 'vote_guide',
    'game_reviews', 'friend_reviews', 'member_reviews', 'save_review', 'delete_review', 'vote_review',
    'report', 'report_guide', 'report_review', 'appeal', 'mod_queue', 'mod_act', 'mod_guide', 'mod_review', 'mod_set_moderator'
  ] loop
    execute (select format('grant execute on function %s to ludex_guest', p.oid::regprocedure) from pg_proc p where p.pronamespace = 'ludex'::regnamespace and p.proname = item);
  end loop;
end $$;

reset role;
