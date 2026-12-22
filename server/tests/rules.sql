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

create function t.id(who text) returns uuid language sql stable as $$ select id from ludex.members where key_hash = sha256(decode(t.key(who), 'hex')) $$;

create function t.eq(what text, got anyelement, want anyelement) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'ECHEC % : obtenu %, attendu %', what, got, want;
  end if;
  raise notice 'ok  %', what;
end $$;

create function t.join(who text) returns void language plpgsql as $$
declare
  answer jsonb := t.as(who, format('ludex.sign_up(%L, %L, true)', who, ludex.first_invite()));
begin
  if answer ? 'error' then raise exception 'inscription de % : %', who, answer; end if;
end $$;

do $$
declare
  r jsonb;
  code text;
  other text;
begin
  perform t.eq('service annoncé', t.as(null, 'ludex.about()') ->> 'service', 'ludex-hub');

  perform t.eq('sans clé, rien', t.as(null, 'ludex.me()') ->> 'error', 'PT401 signed_out');
  perform t.eq('clé inconnue', t.as('Fantome', 'ludex.me()') ->> 'error', 'PT401 unknown_key');
  perform t.eq('table illisible par le public', left(t.as('Nerow', '(select * from ludex.members limit 1)') ->> 'error', 5), '42501');
  perform t.eq('fonction interne interdite', left(t.as('Nerow', 'ludex.first_invite()') ->> 'error', 5), '42501');
  perform t.eq('fonctions ouvertes : la liste prévue, rien d''autre', (select string_agg(p.proname, ' ' order by p.proname) from pg_proc p where p.pronamespace = 'ludex'::regnamespace and has_function_privilege('ludex_guest', p.oid, 'execute')), 'about answer_friend appeal ask_friend change_key create_invite delete_account delete_guide export_account find_member friends game_guides me mod_act mod_guide mod_queue mod_set_moderator my_guides remove_friend report report_guide save_guide set_block sign_up sync_play update_profile vote_guide');
  perform t.eq('aucune table ouverte', (select count(*) from pg_class c where c.relnamespace = 'ludex'::regnamespace and c.relkind in ('r', 'v', 'S') and has_table_privilege('ludex_guest', c.oid, 'select, insert, update, delete')), 0::bigint);
  perform t.eq('aucune colonne ouverte', (select count(*) from pg_class c where c.relnamespace = 'ludex'::regnamespace and c.relkind = 'r' and has_any_column_privilege('ludex_guest', c.oid, 'select, insert, update')), 0::bigint);
  perform t.eq('sécurité par ligne partout', (select count(*) from pg_class c where c.relnamespace = 'ludex'::regnamespace and c.relkind = 'r' and not c.relrowsecurity), 0::bigint);
  perform t.eq('chemin de recherche figé partout', (select count(*) from pg_proc p where p.pronamespace = 'ludex'::regnamespace and has_function_privilege('ludex_guest', p.oid, 'execute') and (not p.prosecdef or p.proconfig is null)), 0::bigint);
  perform t.eq('tout appartient au rôle de Ludex', (select count(*) from (select relowner as o from pg_class where relnamespace = 'ludex'::regnamespace union all select proowner from pg_proc where pronamespace = 'ludex'::regnamespace) x where o <> 'ludex_owner'::regrole), 0::bigint);
  perform t.eq('ce rôle n''a aucun pouvoir général', (select rolsuper or rolcreaterole or rolcreatedb or rolbypassrls or rolreplication from pg_roles where rolname = 'ludex_owner'), false);

  code := ludex.first_invite();
  perform t.eq('15 ans obligatoires', t.as('Nerow', format('ludex.sign_up(%L, %L)', 'Nerow', code)) ->> 'error', 'PT400 too_young');
  perform t.eq('invitation inventée', t.as('Nerow', format('ludex.sign_up(%L, %L, true)', 'Nerow', 'ABCDEFGHJK')) ->> 'error', 'PT403 invite_invalid');
  perform t.eq('pseudo trop court', t.as('Nerow', format('ludex.sign_up(%L, %L, true)', 'N', code)) ->> 'error', 'PT400 name_invalid');
  perform t.eq('pseudo réservé, chiffres compris', t.as('Nerow', format('ludex.sign_up(%L, %L, true)', 'Adm1n-Lud3x', code)) ->> 'error', 'PT400 name_refused');
  r := t.as('Nerow', format('ludex.sign_up(%L, %L, true)', '  Nerow ', lower(code)));
  perform t.eq('inscription', r ->> 'name', 'Nerow');
  perform t.eq('amis seulement par défaut', r ->> 'visibility', 'friends');
  perform t.eq('code ami de 8 signes', length(r ->> 'friendCode'), 8);
  perform t.eq('la clé n''est jamais renvoyée', r::text like '%key%', false);
  perform t.eq('inscription répétée sans second compte', t.as('Nerow', format('ludex.sign_up(%L, null, true)', 'Autre')) ->> 'name', 'Nerow');
  perform t.eq('invitation à usage unique', t.as('Alice', format('ludex.sign_up(%L, %L, true)', 'Alice', code)) ->> 'error', 'PT403 invite_invalid');
  perform t.eq('pseudo pris, casse ignorée', t.as('Alice', format('ludex.sign_up(%L, %L, true)', 'NEROW', ludex.first_invite())) ->> 'error', 'PT409 name_taken');
  perform t.join('Alice');
  perform t.join('Élodie');
  perform t.join('ゲーマー');
  perform t.join('Bob');
  perform t.join('Zoe');

  r := t.as('Nerow', 'ludex.sync_play(6000, 120, 10, 2, ''[{"title":"Hades","minutes":900},{"title":"  "},"x",{"title":"Celeste","minutes":-5},{"title":"C"},{"title":"D"},{"title":"E"},{"title":"F"}]'')');
  perform t.eq('heures reçues', (r -> 'stats' ->> 'minutes')::int, 6000);
  perform t.eq('cinq jeux au plus', jsonb_array_length(r -> 'stats' -> 'top'), 5);
  perform t.eq('minutes négatives ramenées à zéro', (r -> 'stats' -> 'top' -> 1 ->> 'minutes')::int, 0);
  perform t.eq('heures impossibles refusées', t.as('Nerow', 'ludex.sync_play(-1, 1, 1, 1, ''[]'')') ->> 'error', 'PT400 invalid');

  r := t.as('Alice', 'ludex.find_member(''nerow'')');
  perform t.eq('trouvé par le pseudo exact', r ->> 'name', 'Nerow');
  perform t.eq('heures cachées à un inconnu', r -> 'stats', 'null'::jsonb);
  perform t.eq('code ami jamais montré aux autres', r ? 'friendCode', false);
  perform t.eq('pas de recherche partielle', t.as('Alice', 'ludex.find_member(''Nero'')'), null::jsonb);
  select friend_code into other from ludex.members where id = t.id('Nerow');
  perform t.eq('trouvé par le code ami', t.as('Alice', format('ludex.find_member(%L)', lower(left(other, 4) || '-' || right(other, 4)))) ->> 'name', 'Nerow');

  perform t.eq('demande envoyée', t.as('Alice', format('ludex.ask_friend(%L)', t.id('Nerow'))) ->> 'relation', 'asked');
  perform t.eq('le demandeur ne peut pas accepter seul', t.as('Alice', format('ludex.answer_friend(%L, true)', t.id('Nerow'))) ->> 'error', 'PT404 not_found');
  perform t.eq('demande répétée sans effet', t.as('Alice', format('ludex.ask_friend(%L)', t.id('Nerow'))) ->> 'relation', 'asked');
  perform t.eq('demande reçue', t.as('Nerow', 'ludex.friends()') -> 'people' -> 0 ->> 'relation', 'asking');
  perform t.eq('heures cachées avant l''accord', t.as('Alice', 'ludex.friends()') -> 'people' -> 0 -> 'stats', 'null'::jsonb);
  perform t.eq('demande acceptée', t.as('Nerow', format('ludex.answer_friend(%L, true)', t.id('Alice'))) ->> 'relation', 'friend');
  perform t.eq('heures visibles entre amis', (t.as('Alice', 'ludex.friends()') -> 'people' -> 0 -> 'stats' ->> 'minutes')::int, 6000);
  perform t.eq('demandes croisées = amis', (t.as('Bob', format('ludex.ask_friend(%L)', t.id('Zoe'))) ->> 'relation') || (t.as('Zoe', format('ludex.ask_friend(%L)', t.id('Bob'))) ->> 'relation'), 'askedfriend');
  perform t.eq('pas ami avec soi-même', t.as('Bob', format('ludex.ask_friend(%L)', t.id('Bob'))) ->> 'error', 'PT400 yourself');

  r := t.as('Nerow', 'ludex.update_profile(''Nerow'', ''Fan de roguelikes'', ''friends'', false, true)');
  perform t.eq('heures coupées, donc effacées du serveur', (select minutes from ludex.members where id = t.id('Nerow')), null::bigint);
  perform t.as('Nerow', 'ludex.sync_play(6000, 120, 10, 2, ''[{"title":"Hades","minutes":900}]'')');
  perform t.eq('heures coupées, jamais reprises', (select minutes from ludex.members where id = t.id('Nerow')), null::bigint);
  perform t.eq('ni dans les jeux favoris', (select top -> 0 -> 'minutes' from ludex.members where id = t.id('Nerow')), 'null'::jsonb);
  perform t.eq('lien refusé dans la présentation', t.as('Bob', 'ludex.update_profile(''Bob'', ''viens sur truc.gg/abc'', ''friends'', true, true)') ->> 'error', 'PT400 bio_link');
  perform t.eq('visibilité inventée refusée', t.as('Bob', 'ludex.update_profile(''Bob'', null, ''tous'', true, true)') ->> 'error', 'PT400 invalid');
  perform t.as('Zoe', 'ludex.update_profile(''Zoe'', null, ''everyone'', true, true)');
  perform t.eq('profil ouvert à tous les inscrits', jsonb_typeof(t.as('Alice', 'ludex.find_member(''Zoe'')') -> 'stats'), 'object');

  perform t.as('Zoe', format('ludex.set_block(%L, true)', t.id('Bob')));
  perform t.eq('bloqué : introuvable', t.as('Bob', 'ludex.find_member(''Zoe'')'), null::jsonb);
  perform t.eq('bloqué : plus amis', jsonb_array_length(t.as('Bob', 'ludex.friends()') -> 'people'), 0);
  perform t.eq('bloqué : pas de demande', t.as('Bob', format('ludex.ask_friend(%L)', t.id('Zoe'))) ->> 'error', 'PT404 not_found');
  perform t.eq('le bloqué ne sait pas qui l''a bloqué', t.as('Bob', 'ludex.friends()') -> 'blocked', '[]'::jsonb);
  perform t.as('Zoe', format('ludex.set_block(%L, false)', t.id('Bob')));

  update ludex.members set created_at = now() - interval '3 days';
  perform t.as('Bob', 'ludex.update_profile(''Bob'', ''texte signalé'', ''everyone'', true, true)');
  perform t.as('Alice', format('ludex.report(%L, ''insult'', ''pas sympa'')', t.id('Bob')));
  perform t.as('Alice', format('ludex.report(%L, ''hate'')', t.id('Bob')));
  perform t.as('Zoe', format('ludex.report(%L, ''insult'')', t.id('Bob')));
  perform t.eq('une personne ne compte qu''une fois', (select hidden_at is null from ludex.members where id = t.id('Bob')), true);
  perform t.as('Élodie', format('ludex.report(%L, ''spam'')', t.id('Bob')));
  perform t.eq('texte masqué après trois signalements', t.as('Alice', 'ludex.find_member(''Bob'')') -> 'bio', 'null'::jsonb);
  perform t.eq('son auteur le voit encore', t.as('Bob', 'ludex.me()') ->> 'bio', 'texte signalé');
  perform t.eq('file réservée aux modérateurs', t.as('Alice', 'ludex.mod_queue()') ->> 'error', 'PT403 not_allowed');
  perform t.eq('action réservée aux modérateurs', t.as('Alice', format('ludex.mod_act(%L, ''ban'', ''x'')', t.id('Bob'))) ->> 'error', 'PT403 not_allowed');

  perform t.eq('premier admin', ludex.make_admin('nerow'), 'nerow : admin');
  perform t.as('Nerow', format('ludex.mod_set_moderator(%L, true)', t.id('Alice')));
  r := t.as('Alice', 'ludex.mod_queue()');
  perform t.eq('un signalé dans la file', jsonb_array_length(r -> 'reported'), 1);
  perform t.eq('trois signalements', jsonb_array_length(r -> 'reported' -> 0 -> 'reports'), 3);
  perform t.eq('jamais le nom de qui signale', r::text like '%Élodie%', false);
  perform t.eq('raison obligatoire', t.as('Alice', format('ludex.mod_act(%L, ''clear'')', t.id('Bob'))) ->> 'error', 'PT400 reason_needed');
  perform t.eq('un modérateur ne touche pas à l''admin', t.as('Alice', format('ludex.mod_act(%L, ''ban'', ''x'')', t.id('Nerow'))) ->> 'error', 'PT403 not_allowed');
  perform t.eq('un modérateur ne nomme personne', t.as('Alice', format('ludex.mod_set_moderator(%L, true)', t.id('Zoe'))) ->> 'error', 'PT403 not_allowed');
  perform t.as('Alice', format('ludex.mod_act(%L, ''keep'')', t.id('Bob')));
  perform t.eq('texte rétabli', t.as('Zoe', 'ludex.find_member(''Bob'')') ->> 'bio', 'texte signalé');
  perform t.as('Zoe', format('ludex.report(%L, ''insult'')', t.id('Bob')));
  perform t.as('Élodie', format('ludex.report(%L, ''spam'')', t.id('Bob')));
  perform t.as('ゲーマー', format('ludex.report(%L, ''spam'')', t.id('Bob')));
  perform t.eq('déjà jugé : pas remasqué par un groupe', (select hidden_at is null from ludex.members where id = t.id('Bob')), true);

  perform t.as('Alice', format('ludex.mod_act(%L, ''suspend'', ''insultes'', 7)', t.id('Bob')));
  perform t.eq('suspendu : actions refusées', t.as('Bob', 'ludex.friends()') ->> 'error', 'PT403 suspended');
  perform t.eq('suspendu : raison donnée', t.as('Bob', 'ludex.me()') -> 'suspension' ->> 'reason', 'insultes');
  perform t.eq('suspendu : invisible', t.as('Zoe', 'ludex.find_member(''Bob'')'), null::jsonb);
  perform t.eq('suspendu : peut contester', (t.as('Bob', 'ludex.appeal(''désolé'')') -> 'suspension' ->> 'appealed')::boolean, true);
  perform t.eq('contestation dans la file', t.as('Alice', 'ludex.mod_queue()') -> 'reported' -> 0 -> 'reports' -> 0 ->> 'reason', 'appeal');
  perform t.eq('suspendu : récupère ses données', t.as('Bob', 'ludex.export_account()') -> 'profile' ->> 'name', 'Bob');
  perform t.eq('export sans clé', t.as('Bob', 'ludex.export_account()') -> 'profile' ? 'key_hash', false);
  perform t.as('Alice', format('ludex.mod_act(%L, ''lift'')', t.id('Bob')));
  perform t.eq('suspension levée', jsonb_typeof(t.as('Bob', 'ludex.friends()') -> 'people'), 'array');
  perform t.as('Alice', format('ludex.mod_act(%L, ''ban'', ''récidive'')', t.id('Bob')));
  perform t.eq('exclu sans date de fin', t.as('Bob', 'ludex.me()') -> 'suspension' -> 'until', 'null'::jsonb);
  perform t.as('Alice', format('ludex.mod_act(%L, ''rename'', ''pseudo'')', t.id('Zoe')));
  perform t.eq('pseudo remplacé et expliqué', (t.as('Zoe', 'ludex.me()') ->> 'name' like 'Joueur-______') and t.as('Zoe', 'ludex.me()') ->> 'notice' = 'pseudo', true);

  for i in 1..3 loop
    perform t.eq('invitation ' || i, length(t.as('Élodie', 'ludex.create_invite()') ->> 'code'), 10);
  end loop;
  perform t.eq('trois invitations au plus', left(t.as('Élodie', 'ludex.create_invite()') ->> 'error', 5), 'PT429');

  perform t.as('Élodie', format('ludex.change_key(%L)', t.key('nouvelle')));
  perform t.eq('ancienne clé morte', t.as('Élodie', 'ludex.me()') ->> 'error', 'PT401 unknown_key');
  perform t.eq('nouvelle clé bonne', t.as('nouvelle', 'ludex.me()') ->> 'name', 'Élodie');

  perform t.as('nouvelle', 'ludex.delete_account()');
  perform t.eq('compte effacé', (select count(*) from ludex.members where name = 'Élodie'), 0::bigint);
  perform t.eq('ses invitations aussi', (select count(*) from ludex.invites where created_by is not null), 0::bigint);

  update ludex.members set seen_on = current_date - 800 where id = t.id('ゲーマー');
  perform ludex.purge();
  perform t.eq('inactif depuis plus de 24 mois : effacé', t.id('ゲーマー'), null::uuid);
  perform t.eq('les autres restent', (select count(*) from ludex.members), 4::bigint);

  update ludex.settings set signup = 'closed';
  perform t.eq('inscriptions fermées', t.as('Tard', 'ludex.sign_up(''Tard'', null, true)') ->> 'error', 'PT403 signup_closed');
  update ludex.settings set signup = 'open';
  perform t.eq('inscriptions ouvertes', t.as('Tard', 'ludex.sign_up(''Tard'', null, true)') ->> 'name', 'Tard');
end $$;
do $$
declare
  r jsonb;
  tip uuid;
  write text := 'ludex.save_guide(%L, %s, %L, %L, %L, %L, %L, %L, ''fr'')';
  words text := E'  Parle au forgeron avant le boss.  \r\n\r\n\r\n\r\nPuis   garde la clé.  ';
begin
  delete from ludex.members;
  delete from ludex.moderation_log;
  update ludex.settings set signup = 'open';
  perform t.join(x) from unnest(array['Ana', 'Ben', 'Cleo', 'Dan', 'Eva', 'Modo']) x;
  perform ludex.make_admin('Modo');

  perform t.eq('guide : sans compte, écriture refusée', t.as(null, format(write, null, 1145360, 'hades', 'Hades', null, null, 'Bien finir', words)) ->> 'error', 'PT401 signed_out');
  perform t.eq('guide trop court', t.as('Ana', format(write, null, 1145360, 'hades', 'Hades', null, null, 'Bien finir', 'court')) ->> 'error', 'PT400 guide_body');
  perform t.eq('guide sans titre', t.as('Ana', format(write, null, 1145360, 'hades', 'Hades', null, null, '  ', words)) ->> 'error', 'PT400 guide_title');
  perform t.eq('lien refusé dans un guide', t.as('Ana', format(write, null, 1145360, 'hades', 'Hades', null, null, 'Bien finir', words || ' https://exemple.fr')) ->> 'error', 'PT400 guide_link');
  perform t.eq('langue inventée', t.as('Ana', format(replace(write, '''fr''', '''français'''), null, 1145360, 'hades', 'Hades', null, null, 'Bien finir', words)) ->> 'error', 'PT400 invalid');
  r := t.as('Ana', format(write, null, 1145360, 'hades', 'Hades', 'AchFirst', 'Première fuite', ' Bien  finir ', words));
  tip := (r ->> 'id')::uuid;
  perform t.eq('guide publié, espaces rangés, paragraphes gardés', r ->> 'body', E'Parle au forgeron avant le boss.\n\nPuis garde la clé.');
  perform t.eq('titre rangé', r ->> 'title', 'Bien finir');
  perform t.eq('guide à moi', (r ->> 'mine')::boolean, true);
  perform t.eq('texte copié refusé', t.as('Ben', format(write, null, 'null', 'autre', 'Autre', null, null, 'À moi', 'parle au forgeron, AVANT le boss... Puis garde la clé !')) ->> 'error', 'PT409 guide_exists');

  perform t.eq('lisible sans compte', jsonb_array_length(t.as(null, 'ludex.game_guides(1145360, ''x'')')), 1);
  perform t.eq('trouvé par le titre d''une autre boutique', t.as('Ben', 'ludex.game_guides(null, ''hades'')') -> 0 ->> 'author', 'Ana');
  perform t.eq('pas chez un autre jeu', t.as('Ben', 'ludex.game_guides(10, ''doom'')'), '[]'::jsonb);
  perform t.eq('la clé d''un profil n''apparaît jamais', t.as(null, 'ludex.game_guides(1145360, ''x'')')::text ~ 'hash|friend|fingerprint', false);

  perform t.eq('utile', (t.as('Ben', format('ludex.vote_guide(%L, true)', tip)) ->> 'useful')::int, 1);
  perform t.eq('utile une seule fois par personne', (t.as('Ben', format('ludex.vote_guide(%L, true)', tip)) ->> 'useful')::int, 1);
  perform t.eq('pas utile à soi-même', t.as('Ana', format('ludex.vote_guide(%L, true)', tip)) ->> 'error', 'PT400 own_guide');
  perform t.eq('voix retirée', (t.as('Ben', format('ludex.vote_guide(%L, false)', tip)) ->> 'useful')::int, 0);
  perform t.eq('voix sans compte refusée', t.as(null, format('ludex.vote_guide(%L, true)', tip)) ->> 'error', 'PT401 signed_out');

  perform t.eq('modifié par un autre : introuvable', t.as('Ben', format(write, tip, 1145360, 'hades', 'Hades', null, null, 'Volé', words || ' bis')) ->> 'error', 'PT404 guide_not_found');
  perform t.as('Ben', format('ludex.delete_guide(%L)', tip));
  perform t.eq('supprimé par un autre : sans effet', (select count(*) from ludex.guides), 1::bigint);
  r := t.as('Ana', format(write, tip, 1, 'autre', 'Autre', null, null, 'Mieux finir', words));
  perform t.eq('modifié, toujours sur le même jeu', (r ->> 'title') || ' ' || (r ->> 'game'), 'Mieux finir Hades');
  perform t.eq('mes guides', jsonb_array_length(t.as('Ana', 'ludex.my_guides()')), 1);

  perform t.as('Ben', format('ludex.set_block(%L, true)', t.id('Ana')));
  perform t.eq('auteur bloqué : guide caché', t.as('Ben', 'ludex.game_guides(1145360, ''x'')'), '[]'::jsonb);
  perform t.eq('auteur bloqué : pas de voix', t.as('Ben', format('ludex.vote_guide(%L, true)', tip)) ->> 'error', 'PT404 guide_not_found');
  perform t.as('Ben', format('ludex.set_block(%L, false)', t.id('Ana')));

  perform t.as('Ben', format('ludex.report_guide(%L, ''copied'', ''vu ailleurs'')', tip));
  perform t.as('Cleo', format('ludex.report_guide(%L, ''spam'')', tip));
  perform t.as('Dan', format('ludex.report_guide(%L, ''spam'')', tip));
  perform t.eq('comptes du jour : ne masquent rien', (select hidden_at is null from ludex.guides where id = tip), true);
  update ludex.members set created_at = now() - interval '3 days';
  perform t.as('Dan', format('ludex.report_guide(%L, ''spam'')', tip));
  perform t.eq('masqué après trois signalements', t.as('Ben', 'ludex.game_guides(1145360, ''x'')'), '[]'::jsonb);
  perform t.eq('son auteur le voit encore', (t.as('Ana', 'ludex.game_guides(1145360, ''x'')') -> 0 ->> 'hidden')::boolean, true);
  perform t.eq('raison inventée refusée', t.as('Eva', format('ludex.report_guide(%L, ''moche'')', (select tip))) ->> 'error', 'PT404 guide_not_found');
  perform t.eq('modération réservée', t.as('Ben', format('ludex.mod_guide(%L, true, ''x'')', tip)) ->> 'error', 'PT403 not_allowed');
  r := t.as('Modo', 'ludex.mod_queue()');
  perform t.eq('guide dans la file, trois signalements', jsonb_array_length(r -> 'guides' -> 0 -> 'reports'), 3);
  perform t.eq('jamais le nom de qui signale un guide', (r -> 'guides')::text ~ 'Ben|Cleo|Dan', false);
  perform t.eq('retrait sans raison refusé', t.as('Modo', format('ludex.mod_guide(%L, true)', tip)) ->> 'error', 'PT400 reason_needed');
  perform t.as('Modo', format('ludex.mod_guide(%L, false)', tip));
  perform t.eq('gardé : de nouveau visible', jsonb_array_length(t.as('Ben', 'ludex.game_guides(1145360, ''x'')')), 1);
  perform t.as(x, format('ludex.report_guide(%L, ''spam'')', tip)) from unnest(array['Ben', 'Cleo', 'Dan']) x;
  perform t.eq('déjà jugé : pas remasqué par un groupe', (select hidden_at is null from ludex.guides where id = tip), true);
  perform t.as('Modo', format('ludex.mod_guide(%L, true, ''copié d''''un site'')', tip));
  perform t.eq('retiré : raison donnée à l''auteur', t.as('Ana', 'ludex.my_guides()') -> 0 ->> 'removedReason', 'copié d''un site');
  perform t.eq('retiré : invisible aux autres', t.as(null, 'ludex.game_guides(1145360, ''x'')'), '[]'::jsonb);
  r := t.as('Ana', format(write, tip, 1145360, 'hades', 'Hades', null, null, 'Réécrit', 'Avec mes propres mots cette fois, promis.'));
  perform t.eq('réécrit : toujours caché', (r ->> 'hidden')::boolean, true);
  perform t.eq('réécrit : revient dans la file', t.as('Modo', 'ludex.mod_queue()') -> 'guides' -> 0 -> 'reports' -> 0 ->> 'reason', 'appeal');
  perform t.as('Modo', format('ludex.mod_guide(%L, false)', tip));
  perform t.eq('rétabli', t.as('Ben', 'ludex.game_guides(1145360, ''x'')') -> 0 ->> 'title', 'Réécrit');
  perform t.eq('décision sur un guide au journal', t.as('Modo', 'ludex.mod_queue()') -> 'log' -> 0 ->> 'guide', 'Réécrit');

  perform t.as('Modo', format('ludex.mod_act(%L, ''suspend'', ''pub'', 7)', t.id('Ana')));
  perform t.eq('auteur suspendu : guides cachés', t.as('Ben', 'ludex.game_guides(1145360, ''x'')'), '[]'::jsonb);
  perform t.eq('suspendu : ne publie pas', t.as('Ana', format(write, null, 1, 'x', 'X', null, null, 'Encore', words || ' encore un')) ->> 'error', 'PT403 suspended');
  perform t.eq('suspendu : lit comme un inconnu', t.as('Ana', 'ludex.game_guides(1145360, ''x'')'), '[]'::jsonb);
  perform t.eq('export : mes guides', t.as('Ana', 'ludex.export_account()') -> 'guides' -> 0 ->> 'title', 'Réécrit');
  perform t.as('Ana', 'ludex.delete_account()');
  perform t.eq('compte effacé : ses guides aussi', (select count(*) from ludex.guides), 0::bigint);

  for i in 1..20 loop
    perform t.as('Eva', format(write, null, 1, 'x', 'X', null, null, 'Guide ' || i, repeat('mot ', i) || 'assez long pour passer'));
  end loop;
  perform t.eq('vingt guides par jour au plus', t.as('Eva', format(write, null, 1, 'x', 'X', null, null, 'Un de trop', 'encore un texte assez long')) ->> 'error', 'PT429 too_many');
  perform ludex.purge();
  perform t.eq('le ménage garde les guides', (select count(*) from ludex.guides), 20::bigint);
end $$;
\echo TOUT EST BON
