\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on

create schema t;
grant usage on schema t to ludex_guest;

create function t.key(who text) returns text language sql immutable as $$ select encode(sha256(convert_to('essai-' || who, 'UTF8')), 'hex') $$;

create function t.as(who text, call text) returns jsonb language plpgsql as $$
declare
  result jsonb;
begin
  perform set_config('request.headers', case when who is null then '{}' else json_build_object('x-ludex-key', t.key(who))::text end, true);
  set local role ludex_guest;
  begin
    execute 'select to_jsonb(x) from ' || call || ' x' into result;
  exception when others then
    result := jsonb_build_object('error', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
  return result;
end $$;

create function t.id(who text) returns uuid language sql stable as $$ select id from hub.members where key_hash = sha256(decode(t.key(who), 'hex')) $$;

create function t.eq(what text, got anyelement, want anyelement) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'ECHEC % : obtenu %, attendu %', what, got, want;
  end if;
  raise notice 'ok  %', what;
end $$;

create function t.join(who text) returns void language plpgsql as $$
declare
  answer jsonb := t.as(who, format('api.sign_up(%L, %L, true)', who, hub.first_invite()));
begin
  if answer ? 'error' then raise exception 'inscription de % : %', who, answer; end if;
end $$;

do $$
declare
  r jsonb;
  code text;
  other text;
begin
  perform t.eq('service annoncé', t.as(null, 'api.about()') ->> 'service', 'ludex-hub');

  perform t.eq('sans clé, rien', t.as(null, 'api.me()') ->> 'error', 'PT401 signed_out');
  perform t.eq('clé inconnue', t.as('Fantome', 'api.me()') ->> 'error', 'PT401 unknown_key');
  perform t.eq('table illisible par le public', left(t.as('Nerow', '(select * from hub.members limit 1)') ->> 'error', 5), '42501');
  perform t.eq('fonction interne interdite', left(t.as('Nerow', 'hub.first_invite()') ->> 'error', 5), '42501');
  perform t.eq('aucune fonction interne ouverte', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'hub' and has_function_privilege('ludex_guest', p.oid, 'execute')), 0::bigint);
  perform t.eq('aucune table ouverte', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('hub', 'api') and c.relkind in ('r', 'v') and has_table_privilege('ludex_guest', c.oid, 'select, insert, update, delete')), 0::bigint);
  perform t.eq('chemin de recherche figé partout', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'api' and (not p.prosecdef or p.proconfig is null)), 0::bigint);

  code := hub.first_invite();
  perform t.eq('15 ans obligatoires', t.as('Nerow', format('api.sign_up(%L, %L)', 'Nerow', code)) ->> 'error', 'PT400 too_young');
  perform t.eq('invitation inventée', t.as('Nerow', format('api.sign_up(%L, %L, true)', 'Nerow', 'ABCDEFGHJK')) ->> 'error', 'PT403 invite_invalid');
  perform t.eq('pseudo trop court', t.as('Nerow', format('api.sign_up(%L, %L, true)', 'N', code)) ->> 'error', 'PT400 name_invalid');
  perform t.eq('pseudo réservé, chiffres compris', t.as('Nerow', format('api.sign_up(%L, %L, true)', 'Adm1n-Lud3x', code)) ->> 'error', 'PT400 name_refused');
  r := t.as('Nerow', format('api.sign_up(%L, %L, true)', '  Nerow ', lower(code)));
  perform t.eq('inscription', r ->> 'name', 'Nerow');
  perform t.eq('amis seulement par défaut', r ->> 'visibility', 'friends');
  perform t.eq('code ami de 8 signes', length(r ->> 'friendCode'), 8);
  perform t.eq('la clé n''est jamais renvoyée', r::text like '%key%', false);
  perform t.eq('inscription répétée sans second compte', t.as('Nerow', format('api.sign_up(%L, null, true)', 'Autre')) ->> 'name', 'Nerow');
  perform t.eq('invitation à usage unique', t.as('Alice', format('api.sign_up(%L, %L, true)', 'Alice', code)) ->> 'error', 'PT403 invite_invalid');
  perform t.eq('pseudo pris, casse ignorée', t.as('Alice', format('api.sign_up(%L, %L, true)', 'NEROW', hub.first_invite())) ->> 'error', 'PT409 name_taken');
  perform t.join('Alice');
  perform t.join('Élodie');
  perform t.join('ゲーマー');
  perform t.join('Bob');
  perform t.join('Zoe');

  r := t.as('Nerow', 'api.sync_play(6000, 120, 10, 2, ''[{"title":"Hades","minutes":900},{"title":"  "},"x",{"title":"Celeste","minutes":-5},{"title":"C"},{"title":"D"},{"title":"E"},{"title":"F"}]'')');
  perform t.eq('heures reçues', (r -> 'stats' ->> 'minutes')::int, 6000);
  perform t.eq('cinq jeux au plus', jsonb_array_length(r -> 'stats' -> 'top'), 5);
  perform t.eq('minutes négatives ramenées à zéro', (r -> 'stats' -> 'top' -> 1 ->> 'minutes')::int, 0);
  perform t.eq('heures impossibles refusées', t.as('Nerow', 'api.sync_play(-1, 1, 1, 1, ''[]'')') ->> 'error', 'PT400 invalid');

  r := t.as('Alice', 'api.find_member(''nerow'')');
  perform t.eq('trouvé par le pseudo exact', r ->> 'name', 'Nerow');
  perform t.eq('heures cachées à un inconnu', r -> 'stats', 'null'::jsonb);
  perform t.eq('code ami jamais montré aux autres', r ? 'friendCode', false);
  perform t.eq('pas de recherche partielle', t.as('Alice', 'api.find_member(''Nero'')'), null::jsonb);
  select friend_code into other from hub.members where id = t.id('Nerow');
  perform t.eq('trouvé par le code ami', t.as('Alice', format('api.find_member(%L)', lower(left(other, 4) || '-' || right(other, 4)))) ->> 'name', 'Nerow');

  perform t.eq('demande envoyée', t.as('Alice', format('api.ask_friend(%L)', t.id('Nerow'))) ->> 'relation', 'asked');
  perform t.eq('le demandeur ne peut pas accepter seul', t.as('Alice', format('api.answer_friend(%L, true)', t.id('Nerow'))) ->> 'error', 'PT404 not_found');
  perform t.eq('demande répétée sans effet', t.as('Alice', format('api.ask_friend(%L)', t.id('Nerow'))) ->> 'relation', 'asked');
  perform t.eq('demande reçue', t.as('Nerow', 'api.friends()') -> 'people' -> 0 ->> 'relation', 'asking');
  perform t.eq('heures cachées avant l''accord', t.as('Alice', 'api.friends()') -> 'people' -> 0 -> 'stats', 'null'::jsonb);
  perform t.eq('demande acceptée', t.as('Nerow', format('api.answer_friend(%L, true)', t.id('Alice'))) ->> 'relation', 'friend');
  perform t.eq('heures visibles entre amis', (t.as('Alice', 'api.friends()') -> 'people' -> 0 -> 'stats' ->> 'minutes')::int, 6000);
  perform t.eq('demandes croisées = amis', (t.as('Bob', format('api.ask_friend(%L)', t.id('Zoe'))) ->> 'relation') || (t.as('Zoe', format('api.ask_friend(%L)', t.id('Bob'))) ->> 'relation'), 'askedfriend');
  perform t.eq('pas ami avec soi-même', t.as('Bob', format('api.ask_friend(%L)', t.id('Bob'))) ->> 'error', 'PT400 yourself');

  r := t.as('Nerow', 'api.update_profile(''Nerow'', ''Fan de roguelikes'', ''friends'', false, true)');
  perform t.eq('heures coupées, donc effacées du serveur', (select minutes from hub.members where id = t.id('Nerow')), null::bigint);
  perform t.as('Nerow', 'api.sync_play(6000, 120, 10, 2, ''[{"title":"Hades","minutes":900}]'')');
  perform t.eq('heures coupées, jamais reprises', (select minutes from hub.members where id = t.id('Nerow')), null::bigint);
  perform t.eq('ni dans les jeux favoris', (select top -> 0 -> 'minutes' from hub.members where id = t.id('Nerow')), 'null'::jsonb);
  perform t.eq('lien refusé dans la présentation', t.as('Bob', 'api.update_profile(''Bob'', ''viens sur truc.gg/abc'', ''friends'', true, true)') ->> 'error', 'PT400 bio_link');
  perform t.eq('visibilité inventée refusée', t.as('Bob', 'api.update_profile(''Bob'', null, ''tous'', true, true)') ->> 'error', 'PT400 invalid');
  perform t.as('Zoe', 'api.update_profile(''Zoe'', null, ''everyone'', true, true)');
  perform t.eq('profil ouvert à tous les inscrits', jsonb_typeof(t.as('Alice', 'api.find_member(''Zoe'')') -> 'stats'), 'object');

  perform t.as('Zoe', format('api.set_block(%L, true)', t.id('Bob')));
  perform t.eq('bloqué : introuvable', t.as('Bob', 'api.find_member(''Zoe'')'), null::jsonb);
  perform t.eq('bloqué : plus amis', jsonb_array_length(t.as('Bob', 'api.friends()') -> 'people'), 0);
  perform t.eq('bloqué : pas de demande', t.as('Bob', format('api.ask_friend(%L)', t.id('Zoe'))) ->> 'error', 'PT404 not_found');
  perform t.eq('le bloqué ne sait pas qui l''a bloqué', t.as('Bob', 'api.friends()') -> 'blocked', '[]'::jsonb);
  perform t.as('Zoe', format('api.set_block(%L, false)', t.id('Bob')));

  update hub.members set created_at = now() - interval '3 days';
  perform t.as('Bob', 'api.update_profile(''Bob'', ''texte signalé'', ''everyone'', true, true)');
  perform t.as('Alice', format('api.report(%L, ''insult'', ''pas sympa'')', t.id('Bob')));
  perform t.as('Alice', format('api.report(%L, ''hate'')', t.id('Bob')));
  perform t.as('Zoe', format('api.report(%L, ''insult'')', t.id('Bob')));
  perform t.eq('une personne ne compte qu''une fois', (select hidden_at is null from hub.members where id = t.id('Bob')), true);
  perform t.as('Élodie', format('api.report(%L, ''spam'')', t.id('Bob')));
  perform t.eq('texte masqué après trois signalements', t.as('Alice', 'api.find_member(''Bob'')') -> 'bio', 'null'::jsonb);
  perform t.eq('son auteur le voit encore', t.as('Bob', 'api.me()') ->> 'bio', 'texte signalé');
  perform t.eq('file réservée aux modérateurs', t.as('Alice', 'api.mod_queue()') ->> 'error', 'PT403 not_allowed');
  perform t.eq('action réservée aux modérateurs', t.as('Alice', format('api.mod_act(%L, ''ban'', ''x'')', t.id('Bob'))) ->> 'error', 'PT403 not_allowed');

  perform t.eq('premier admin', hub.make_admin('nerow'), 'nerow : admin');
  perform t.as('Nerow', format('api.mod_set_moderator(%L, true)', t.id('Alice')));
  r := t.as('Alice', 'api.mod_queue()');
  perform t.eq('un signalé dans la file', jsonb_array_length(r -> 'reported'), 1);
  perform t.eq('trois signalements', jsonb_array_length(r -> 'reported' -> 0 -> 'reports'), 3);
  perform t.eq('jamais le nom de qui signale', r::text like '%Élodie%', false);
  perform t.eq('raison obligatoire', t.as('Alice', format('api.mod_act(%L, ''clear'')', t.id('Bob'))) ->> 'error', 'PT400 reason_needed');
  perform t.eq('un modérateur ne touche pas à l''admin', t.as('Alice', format('api.mod_act(%L, ''ban'', ''x'')', t.id('Nerow'))) ->> 'error', 'PT403 not_allowed');
  perform t.eq('un modérateur ne nomme personne', t.as('Alice', format('api.mod_set_moderator(%L, true)', t.id('Zoe'))) ->> 'error', 'PT403 not_allowed');
  perform t.as('Alice', format('api.mod_act(%L, ''keep'')', t.id('Bob')));
  perform t.eq('texte rétabli', t.as('Zoe', 'api.find_member(''Bob'')') ->> 'bio', 'texte signalé');
  perform t.as('Zoe', format('api.report(%L, ''insult'')', t.id('Bob')));
  perform t.as('Élodie', format('api.report(%L, ''spam'')', t.id('Bob')));
  perform t.as('ゲーマー', format('api.report(%L, ''spam'')', t.id('Bob')));
  perform t.eq('déjà jugé : pas remasqué par un groupe', (select hidden_at is null from hub.members where id = t.id('Bob')), true);

  perform t.as('Alice', format('api.mod_act(%L, ''suspend'', ''insultes'', 7)', t.id('Bob')));
  perform t.eq('suspendu : actions refusées', t.as('Bob', 'api.friends()') ->> 'error', 'PT403 suspended');
  perform t.eq('suspendu : raison donnée', t.as('Bob', 'api.me()') -> 'suspension' ->> 'reason', 'insultes');
  perform t.eq('suspendu : invisible', t.as('Zoe', 'api.find_member(''Bob'')'), null::jsonb);
  perform t.eq('suspendu : peut contester', (t.as('Bob', 'api.appeal(''désolé'')') -> 'suspension' ->> 'appealed')::boolean, true);
  perform t.eq('contestation dans la file', t.as('Alice', 'api.mod_queue()') -> 'reported' -> 0 -> 'reports' -> 0 ->> 'reason', 'appeal');
  perform t.eq('suspendu : récupère ses données', t.as('Bob', 'api.export_account()') -> 'profile' ->> 'name', 'Bob');
  perform t.eq('export sans clé', t.as('Bob', 'api.export_account()') -> 'profile' ? 'key_hash', false);
  perform t.as('Alice', format('api.mod_act(%L, ''lift'')', t.id('Bob')));
  perform t.eq('suspension levée', jsonb_typeof(t.as('Bob', 'api.friends()') -> 'people'), 'array');
  perform t.as('Alice', format('api.mod_act(%L, ''ban'', ''récidive'')', t.id('Bob')));
  perform t.eq('exclu sans date de fin', t.as('Bob', 'api.me()') -> 'suspension' -> 'until', 'null'::jsonb);
  perform t.as('Alice', format('api.mod_act(%L, ''rename'', ''pseudo'')', t.id('Zoe')));
  perform t.eq('pseudo remplacé et expliqué', (t.as('Zoe', 'api.me()') ->> 'name' like 'Joueur-______') and t.as('Zoe', 'api.me()') ->> 'notice' = 'pseudo', true);

  for i in 1..3 loop
    perform t.eq('invitation ' || i, length(t.as('Élodie', 'api.create_invite()') ->> 'code'), 10);
  end loop;
  perform t.eq('trois invitations au plus', left(t.as('Élodie', 'api.create_invite()') ->> 'error', 5), 'PT429');

  perform t.as('Élodie', format('api.change_key(%L)', t.key('nouvelle')));
  perform t.eq('ancienne clé morte', t.as('Élodie', 'api.me()') ->> 'error', 'PT401 unknown_key');
  perform t.eq('nouvelle clé bonne', t.as('nouvelle', 'api.me()') ->> 'name', 'Élodie');

  perform t.as('nouvelle', 'api.delete_account()');
  perform t.eq('compte effacé', (select count(*) from hub.members where name = 'Élodie'), 0::bigint);
  perform t.eq('ses invitations aussi', (select count(*) from hub.invites where created_by is not null), 0::bigint);

  update hub.members set seen_on = current_date - 800 where id = t.id('ゲーマー');
  perform hub.purge();
  perform t.eq('inactif depuis plus de 24 mois : effacé', t.id('ゲーマー'), null::uuid);
  perform t.eq('les autres restent', (select count(*) from hub.members), 4::bigint);

  update hub.settings set signup = 'closed';
  perform t.eq('inscriptions fermées', t.as('Tard', 'api.sign_up(''Tard'', null, true)') ->> 'error', 'PT403 signup_closed');
  update hub.settings set signup = 'open';
  perform t.eq('inscriptions ouvertes', t.as('Tard', 'api.sign_up(''Tard'', null, true)') ->> 'name', 'Tard');
end $$;
\echo TOUT EST BON
