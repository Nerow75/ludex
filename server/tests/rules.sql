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
  perform t.eq('fonctions ouvertes : la liste prévue, rien d''autre', (select string_agg(p.proname, ' ' order by p.proname) from pg_proc p where p.pronamespace = 'ludex'::regnamespace and has_function_privilege('ludex_guest', p.oid, 'execute')), 'about answer_friend appeal ask_friend change_key create_invite delete_account delete_guide delete_review export_account find_member friend_reviews friends game_guides game_reviews me member_reviews mod_act mod_guide mod_queue mod_review mod_set_moderator my_guides remove_friend report report_guide report_review save_guide save_review set_block sign_up sync_play update_profile vote_guide vote_review');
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
do $$
declare
  r jsonb;
  one uuid;
  two uuid;
  write text := 'ludex.save_review(%s, %L, %L, %L, %s, %L, %L, %L, ''fr'', %s, %L)';
  hades text := 'ludex.game_reviews(1145360, ''hades'')';
begin
  delete from ludex.members;
  delete from ludex.moderation_log;
  perform t.join(x) from unnest(array['Ana', 'Ben', 'Cleo', 'Dan', 'Eva', 'Modo']) x;
  perform ludex.make_admin('Modo');
  perform t.as('Ana', format('ludex.ask_friend(%L)', t.id('Ben')));
  perform t.as('Ben', format('ludex.ask_friend(%L)', t.id('Ana')));

  perform t.eq('avis : sans compte, publication refusée', t.as(null, format(write, 1145360, 'hades', 'Hades', 'everyone', 90, '{}', null, null, 60, true)) ->> 'error', 'PT401 signed_out');
  perform t.eq('avis : lien refusé, même dans la partie cachée', t.as('Ana', format(write, 1145360, 'hades', 'Hades', 'everyone', 90, '{}', 'Bien', 'voir https://exemple.fr', 60, true)) ->> 'error', 'PT400 review_link');
  perform t.eq('avis : texte trop long', t.as('Ana', format(write, 1145360, 'hades', 'Hades', 'everyone', 90, '{}', repeat('a', 281), null, 60, true)) ->> 'error', 'PT400 review_too_long');
  perform t.eq('avis : note impossible', t.as('Ana', format(write, 1145360, 'hades', 'Hades', 'everyone', 101, '{}', null, null, 60, true)) ->> 'error', 'PT400 invalid');
  perform t.eq('avis : note obligatoire', t.as('Ana', format(write, 1145360, 'hades', 'Hades', 'everyone', 'null', '{}', null, null, 60, true)) ->> 'error', 'PT400 invalid');
  perform t.eq('avis : public inventé', t.as('Ana', format(write, 1145360, 'hades', 'Hades', 'tous', 90, '{}', null, null, 60, true)) ->> 'error', 'PT400 invalid');

  r := t.as('Ana', format(write, 1145360, 'hades', 'Hades', 'friends', 90, '{"story":93,"gameplay":"dix","sound":250,"visuals":80,"cadeau":50}', '  Un  grand jeu ', 'Le père meurt', 600, true));
  one := (r ->> 'id')::uuid;
  perform t.eq('avis publié, texte rangé', r ->> 'body', 'Un grand jeu');
  perform t.eq('notes inconnues ou impossibles laissées de côté', r -> 'scores', '{"story":95,"visuals":80}'::jsonb);
  perform t.eq('heures de l''avis', (r ->> 'minutes')::int, 600);
  perform t.eq('avis entre amis : lu par un ami', t.as('Ben', hades) -> 'reviews' -> 0 ->> 'spoiler', 'Le père meurt');
  perform t.eq('avis entre amis : inconnu des autres', t.as('Cleo', hades) -> 'reviews', '[]'::jsonb);
  perform t.eq('avis entre amis : inconnu sans compte', t.as(null, hades) -> 'reviews', '[]'::jsonb);
  perform t.eq('avis entre amis : hors de la moyenne', t.as('Ben', hades) -> 'average', 'null'::jsonb);
  perform t.eq('avis entre amis : pas signalable par un inconnu', t.as('Cleo', format('ludex.report_review(%L, ''spam'')', one)) ->> 'error', 'PT404 review_not_found');

  r := t.as('Ana', format(write, 1145360, 'hades', 'Hades', 'everyone', 80, '{"story":80}', 'Un grand jeu', 'Le père meurt', 600, true));
  perform t.eq('un seul avis par jeu et par joueur', (r ->> 'id')::uuid, one);
  perform t.as('Ben', format(write, 'null', 'hades', 'HADES', 'everyone', 61, '{"story":60,"sound":70}', null, null, 30, false));
  r := t.as(null, hades);
  perform t.eq('moyenne des joueurs, autre boutique comprise', (r ->> 'average') || '/' || (r ->> 'count'), '71/2');
  perform t.eq('moyenne par critère', r -> 'scores', '{"story":70,"sound":70}'::jsonb);
  perform t.eq('mon avis d''abord, puis mes amis', (select string_agg(x ->> 'author', ' ') from jsonb_array_elements(t.as('Ben', hades) -> 'reviews') x), 'Ben Ana');
  perform t.eq('la clé d''un profil n''apparaît jamais dans un avis', r::text ~ 'hash|friend_code', false);
  perform t.as('Cleo', format(write, 5, 'hades', 'Hades', 'everyone', 10, '{}', null, null, 0, false));
  perform t.eq('un autre jeu du même nom ne se mélange pas', (t.as(null, hades) ->> 'count')::int, 2);
  perform t.as('Cleo', format('ludex.delete_review(%L)', (select id from ludex.reviews where author = t.id('Cleo'))));

  perform t.eq('avis utile', (t.as('Cleo', format('ludex.vote_review(%L, true)', one)) ->> 'useful')::int, 1);
  perform t.eq('pas utile à soi-même', t.as('Ana', format('ludex.vote_review(%L, true)', one)) ->> 'error', 'PT400 own_review');
  perform t.as('Ben', format('ludex.delete_review(%L)', one));
  perform t.eq('avis supprimé par un autre : sans effet', (select count(*) from ludex.reviews), 2::bigint);

  perform t.eq('derniers avis des amis', (select string_agg(x ->> 'author', ' ') from jsonb_array_elements(t.as('Ana', 'ludex.friend_reviews()')) x), 'Ben');
  perform t.eq('pas d''ami, pas d''avis', t.as('Cleo', 'ludex.friend_reviews()'), '[]'::jsonb);
  for i in 1..2 loop
    perform t.as('Ana', format(write, i, 'jeu' || i, 'Jeu ' || i, 'everyone', 50 + i * 10, '{}', null, null, 0, false));
    perform t.as('Ben', format(write, i, 'jeu' || i, 'Jeu ' || i, 'everyone', 50, '{}', null, null, 0, false));
    if i = 1 then
      perform t.eq('goûts : rien sous trois jeux en commun', t.as('Ben', format('ludex.member_reviews(%L)', t.id('Ana'))) -> 'agreement', 'null'::jsonb);
    end if;
  end loop;
  r := t.as('Ben', format('ludex.member_reviews(%L)', t.id('Ana')));
  perform t.eq('goûts en commun', (r ->> 'agreement') || '/' || (r ->> 'common'), '84/3');
  perform t.eq('avis d''un joueur', jsonb_array_length(r -> 'reviews'), 3);
  perform t.eq('mes avis', jsonb_array_length(t.as('Ana', 'ludex.member_reviews()') -> 'reviews'), 3);

  perform t.as('Cleo', format('ludex.set_block(%L, true)', t.id('Ana')));
  perform t.eq('auteur bloqué : avis caché', (select string_agg(x ->> 'author', ' ') from jsonb_array_elements(t.as('Cleo', hades) -> 'reviews') x), 'Ben');
  perform t.eq('auteur bloqué : sa page aussi', t.as('Cleo', format('ludex.member_reviews(%L)', t.id('Ana'))) ->> 'error', 'PT404 not_found');
  perform t.as('Cleo', format('ludex.set_block(%L, false)', t.id('Ana')));

  perform t.as('Ana', 'ludex.update_profile(''Ana'', null, ''friends'', false, true)');
  perform t.eq('heures coupées : effacées des avis', (select count(*) from ludex.reviews where author = t.id('Ana') and minutes is not null), 0::bigint);
  r := t.as('Ana', format(write, 1145360, 'hades', 'Hades', 'everyone', 80, '{"story":80}', 'Un grand jeu', 'Le père meurt', 600, true));
  perform t.eq('heures coupées : jamais reprises dans un avis', r -> 'minutes', 'null'::jsonb);

  two := (select id from ludex.reviews where author = t.id('Ben') and title_key = 'hades');
  perform t.eq('une note seule n''a pas de spoiler', t.as('Cleo', format('ludex.report_review(%L, ''spoiler'')', two)) ->> 'error', 'PT400 review_no_text');
  perform t.as(x, format('ludex.report_review(%L, ''spoiler'')', one)) from unnest(array['Ben', 'Cleo']) x;
  perform t.eq('comptes du jour : ne cachent rien', (select body_spoiler from ludex.reviews where id = one), false);
  update ludex.members set created_at = now() - interval '3 days';
  perform t.as('Cleo', format('ludex.report_review(%L, ''spoiler'')', one));
  r := t.as('Dan', hades) -> 'reviews' -> 0;
  perform t.eq('deux joueurs crient au spoiler : texte à dévoiler, pas retiré', (r ->> 'bodySpoiler') || ' ' || (r ->> 'body'), 'true Un grand jeu');
  perform t.as(x, format('ludex.report_review(%L, ''insult'')', one)) from unnest(array['Ben', 'Cleo', 'Dan']) x;
  r := t.as('Eva', hades);
  perform t.eq('texte masqué après trois signalements', (select x ->> 'body' from jsonb_array_elements(r -> 'reviews') x where x ->> 'author' = 'Ana'), null);
  perform t.eq('partie cachée masquée aussi', (select x ->> 'spoiler' from jsonb_array_elements(r -> 'reviews') x where x ->> 'author' = 'Ana'), null);
  perform t.eq('la note reste, des signalements n''effacent pas une opinion', (r ->> 'count')::int, 2);
  perform t.eq('son auteur le lit encore', t.as('Ana', hades) -> 'reviews' -> 0 ->> 'body', 'Un grand jeu');
  perform t.eq('modération réservée', t.as('Ben', format('ludex.mod_review(%L, ''keep'')', one)) ->> 'error', 'PT403 not_allowed');
  r := t.as('Modo', 'ludex.mod_queue()');
  perform t.eq('avis dans la file', r -> 'reviews' -> 0 ->> 'game', 'Hades');
  perform t.eq('jamais le nom de qui signale un avis', (r -> 'reviews')::text ~ 'Ben|Cleo|Dan', false);
  perform t.eq('retrait sans raison refusé', t.as('Modo', format('ludex.mod_review(%L, ''remove'')', one)) ->> 'error', 'PT400 reason_needed');
  perform t.eq('décision inventée refusée', t.as('Modo', format('ludex.mod_review(%L, ''brûler'')', one)) ->> 'error', 'PT400 invalid');
  perform t.as('Modo', format('ludex.mod_review(%L, ''keep'')', one));
  perform t.eq('gardé : texte lisible, sans voile', (select body_spoiler or hidden_at is not null from ludex.reviews where id = one), false);
  perform t.as(x, format('ludex.report_review(%L, ''insult'')', one)) from unnest(array['Ben', 'Cleo', 'Dan']) x;
  perform t.eq('déjà jugé : pas remasqué par un groupe', (select hidden_at is null from ludex.reviews where id = one), true);
  perform t.as('Modo', format('ludex.mod_review(%L, ''spoiler'')', one));
  perform t.eq('voilé par un modérateur', (select body_spoiler from ludex.reviews where id = one), true);
  r := t.as('Ana', format(write, 1145360, 'hades', 'Hades', 'everyone', 85, '{}', 'Un grand jeu', 'Le père meurt', 600, true));
  perform t.eq('texte inchangé : reste voilé', (r ->> 'bodySpoiler')::boolean, true);
  perform t.as('Modo', format('ludex.mod_review(%L, ''remove'', ''insulte'')', one));
  perform t.eq('retiré : raison donnée à l''auteur', t.as('Ana', hades) -> 'reviews' -> 0 ->> 'removedReason', 'insulte');
  perform t.eq('retiré : raison cachée aux autres', (select x ->> 'removedReason' from jsonb_array_elements(t.as('Eva', hades) -> 'reviews') x where x ->> 'author' = 'Ana'), null);
  r := t.as('Ana', format(write, 1145360, 'hades', 'Hades', 'everyone', 85, '{}', 'Texte plus calme', null, 600, true));
  perform t.eq('réécrit : toujours caché', (r ->> 'hidden')::boolean, true);
  perform t.eq('réécrit : revient dans la file', t.as('Modo', 'ludex.mod_queue()') -> 'reviews' -> 0 -> 'reports' -> 0 ->> 'reason', 'appeal');
  perform t.eq('décision sur un avis au journal', t.as('Modo', 'ludex.mod_queue()') -> 'log' -> 0 ->> 'review', 'Hades');

  perform t.as('Modo', format('ludex.mod_act(%L, ''suspend'', ''pub'', 7)', t.id('Ben')));
  perform t.eq('auteur suspendu : hors de la moyenne', (t.as(null, hades) ->> 'average') || '/' || (t.as(null, hades) ->> 'count'), '85/1');
  perform t.eq('suspendu : ne publie pas', t.as('Ben', format(write, 9, 'x', 'X', 'everyone', 50, '{}', null, null, 0, false)) ->> 'error', 'PT403 suspended');
  perform t.eq('suspendu : retire son avis', t.as('Ben', format('ludex.delete_review(%L)', two)) ? 'error', false);
  perform t.eq('export : mes avis', jsonb_array_length(t.as('Ana', 'ludex.export_account()') -> 'reviews'), 3);
  perform t.as('Ana', 'ludex.delete_account()');
  perform t.eq('compte effacé : ses avis aussi', (select count(*) from ludex.reviews where game = 'Hades'), 0::bigint);
end $$;
truncate ludex.members cascade;
update ludex.settings set signup = 'invite';

do $$
declare
  guide text := 'ludex.save_guide(%L, %L::integer, %L, %L, null, null, %L, %L, ''fr'')';
  review text := 'ludex.save_review(%L::integer, %L, %L, %L, %L, %L::jsonb, %L, %L, ''fr'', %L, %L)';
  words text := 'Commence par la porte de gauche, puis garde tes clés pour la fin.';
  r jsonb;
  pass text;
  one uuid;
begin
  perform t.join(x) from unnest(array['Modo', 'Ana', 'Ben']) x;
  update ludex.members set role = 'admin' where name = 'Modo';

  perform t.eq('sans invitation : un pseudo pris ne se devine pas', t.as('Zed', 'ludex.sign_up(''Ana'', ''ABCDEFGHJK'', true)') ->> 'error', 'PT403 invite_invalid');
  pass := ludex.first_invite();
  perform t.eq('pseudo pris : refusé', t.as('Zed', format('ludex.sign_up(''Ana'', %L, true)', pass)) ->> 'error', 'PT409 name_taken');
  perform t.eq('pseudo pris : l''invitation resservira', (select uses_left from ludex.invites i where i.code = pass), 1);
  perform t.eq('pseudo sosie refusé : ' || x, t.as('Zed', format('ludex.sign_up(%L, %L, true)', x, pass)) ->> 'error', 'PT400 name_refused')
    from unnest(array[U&'\0410lice', U&'\1D00\1D05\1D0D\026A\0274', U&'\1D00dmin', U&'adm\0131n', U&'B\03BFb', U&'l\0251la']) x;
  perform t.eq('i sans point : le même pseudo', t.as('Zed', format('ludex.sign_up(%L, %L, true)', U&'N\0131na', pass)) ->> 'name', U&'N\0131na');
  perform t.eq('i sans point : pas de double', t.as('Yan', format('ludex.sign_up(''Nina'', %L, true)', ludex.first_invite())) ->> 'error', 'PT409 name_taken');
  perform t.eq('pseudo accepté : ' || x, ludex.checked_name(x, null), x)
    from unnest(array['Zoé', 'Łukasz', 'Şeyma', 'Nguyễn Anh', 'Сергей', 'Ελένη', '桜の木', '김민준', '王小明', 'Sami桜', 'محمد', 'Max_75', 'Joueur-AB23CD']) x;

  pass := t.as('Ben', 'ludex.create_invite()') ->> 'code';
  perform t.as('Modo', format('ludex.mod_act(%L, ''ban'', ''triche'')', t.id('Ben')));
  perform t.eq('banni : son invitation ne sert plus', t.as('Bis', format('ludex.sign_up(''Bis'', %L, true)', pass)) ->> 'error', 'PT403 invite_invalid');
  perform t.as('Modo', format('ludex.mod_act(%L, ''lift'')', t.id('Ben')));
  perform t.eq('sanction levée : son invitation resert', t.as('Bis', format('ludex.sign_up(''Bis'', %L, true)', pass)) ->> 'name', 'Bis');

  perform t.as('Ana', 'ludex.sync_play(600, 3, 1, 0, ''[{"title":"Hades","minutes":500},{"title":"Celeste","minutes":100}]'')');
  r := t.as('Ana', 'ludex.update_profile(''Ana'', null, ''everyone'', false, true)') -> 'stats';
  perform t.eq('heures coupées : effacées des jeux préférés aussi', r ->> 'top', '[{"title": "Hades", "minutes": null}, {"title": "Celeste", "minutes": null}]');

  perform t.eq('lien refusé : ' || x, ludex.has_link(x), true)
    from unnest(array['va sur bit.ly/abc', 'truc.zone/x', 'hxxp://truc', 'evil . com', 'evil[.]com', 'evil (dot) com', 'evil(point)zone', 'HTTPS://x']) x;
  perform t.eq('phrase acceptée : ' || x, ludex.has_link(x), false)
    from unnest(array['Fini. Net et sans bavure', 'Un 8.5/10 pour moi', 'Super . Top du top', 'Attention...com on y va', 'Le boss (point faible) est dur', 'et/ou bien']) x;

  r := t.as('Ana', format(guide, null, 1145360, 'hades', 'Hades', 'Bien finir', words));
  perform t.eq('guide lisible au départ', jsonb_array_length(t.as('Ben', 'ludex.game_guides(1145360, ''hades'')')), 1);
  perform t.as('Modo', format('ludex.mod_guide(%L, true, ''pub'')', r ->> 'id'));
  perform t.as('Ana', format('ludex.delete_guide(%L)', r ->> 'id'));
  r := t.as('Ana', format(guide, null, 1145360, 'hades', 'Hades', 'Bien finir', words));
  perform t.eq('guide retiré, effacé, republié : caché', (r ->> 'hidden') || ' ' || (r ->> 'removedReason'), 'true pub');
  perform t.eq('guide republié : invisible aux autres', t.as('Ben', 'ludex.game_guides(1145360, ''hades'')'), '[]'::jsonb);
  perform t.eq('guide republié : dans la file', t.as('Modo', 'ludex.mod_queue()') -> 'guides' -> 0 -> 'reports' -> 0 ->> 'reason', 'appeal');
  perform t.eq('sans numéro Steam : caché aussi', t.as('Ana', format(guide, null, null, 'hades', 'Hades', 'Autre titre', words || ' Et voilà.')) ->> 'hidden', 'true');
  perform t.eq('un autre jeu reste libre', t.as('Ana', format(guide, null, 5, 'celeste', 'Celeste', 'Grimper', words || ' Respire.')) ->> 'hidden', 'false');
  perform t.eq('la retenue est dans mes données', t.as('Ana', 'ludex.export_account()') -> 'heldGames' -> 0 ->> 'reason', 'pub');
  perform t.as('Modo', format('ludex.mod_guide(%L, false)', r ->> 'id'));
  perform t.eq('guide accepté : lisible', jsonb_array_length(t.as('Ben', 'ludex.game_guides(1145360, ''hades'')')), 1);
  perform t.eq('guide accepté : le suivant est libre', t.as('Ana', format(guide, null, 1145360, 'hades', 'Hades', 'La suite', words || ' Et la suite.')) ->> 'hidden', 'false');

  one := (t.as('Ana', format(review, 1145360, 'hades', 'Hades', 'everyone', 90, '{}', 'Bande de nuls', null, 0, false)) ->> 'id')::uuid;
  perform t.as('Modo', format('ludex.mod_review(%L, ''remove'', ''insulte'')', one));
  perform t.as('Ana', format('ludex.delete_review(%L)', one));
  perform t.eq('avis retiré, effacé : la note seule reste libre', t.as('Ana', format(review, 1145360, 'hades', 'Hades', 'everyone', 90, '{}', null, null, 0, false)) ->> 'hidden', 'false');
  r := t.as('Ana', format(review, 1145360, 'hades', 'Hades', 'everyone', 90, '{}', 'Bande de nuls', null, 0, false));
  perform t.eq('avis republié : caché avec sa raison', (r ->> 'hidden') || ' ' || (r ->> 'removedReason'), 'true insulte');
  perform t.eq('avis republié : texte invisible, note comptée', (select (x ->> 'body') is null and (x ->> 'overall')::int = 90 from jsonb_array_elements(t.as('Ben', 'ludex.game_reviews(1145360, ''hades'')') -> 'reviews') x), true);
  perform t.eq('avis republié : dans la file', t.as('Modo', 'ludex.mod_queue()') -> 'reviews' -> 0 ->> 'body', 'Bande de nuls');
  perform t.as('Modo', format('ludex.mod_review(%L, ''keep'')', r ->> 'id'));
  perform t.eq('avis accepté : la suite est libre', t.as('Ana', format(review, 1145360, 'hades', 'Hades', 'everyone', 90, '{}', 'Un très bon jeu', null, 0, false)) ->> 'hidden', 'false');

  one := (select id from ludex.reviews where author = t.id('Ana'));
  update ludex.reviews set hidden_at = now() where id = one;
  perform t.as('Ana', format('ludex.delete_review(%L)', one));
  perform t.eq('avis masqué par signalements, effacé, republié : reste masqué', t.as('Ana', format(review, 1145360, 'hades', 'Hades', 'everyone', 90, '{}', 'Un très bon jeu', null, 0, false)) ->> 'hidden', 'true');
  update ludex.held_games set created_at = now() - interval '13 months';
  perform ludex.purge();
  perform t.eq('retenues oubliées après douze mois', (select count(*) from ludex.held_games), 0::bigint);
  perform t.join(x) from unnest(array['Cleo', 'Dan', 'Eva']) x;
  delete from ludex.reviews;
  delete from ludex.held_games;
  perform t.as('Ben', format(review, null, 'tunic', 'Tunic', 'everyone', 100, '{"story":100}', null, null, 0, false));
  perform t.as('Cleo', format(review, 553420, 'tunic', 'Tunic', 'everyone', 90, '{"story":90}', null, null, 0, false));
  perform t.as('Ana', format(review, n, 'tunic', 'Tunic', 'everyone', 0, '{"story":0}', null, null, 0, false)) from generate_series(1, 40) n;
  r := t.as('Dan', 'ludex.game_reviews(null, ''tunic'')');
  perform t.eq('une voix par joueur : quarante notes n''en font qu''une', (r ->> 'count') || ' ' || (r ->> 'average') || ' ' || (r -> 'scores' ->> 'story'), '3 63 63');
  perform t.eq('une voix par joueur : une ligne aussi', jsonb_array_length(r -> 'reviews'), 3);
  perform t.as('Cleo', format(review, null, 'tunic', 'Tunic', 'everyone', 0, '{}', null, null, 0, false));
  perform t.as('Cleo', format(review, 553420, 'autre', 'Tunic', 'everyone', 0, '{}', null, null, 0, false));
  r := t.as('Dan', 'ludex.game_reviews(553420, ''tunic'')');
  perform t.eq('deux façons de nommer le jeu : une seule voix', (select count(*) from jsonb_array_elements(r -> 'reviews') x where x ->> 'author' = 'Cleo'), 1::bigint);

  delete from ludex.reviews;
  r := t.as('Ana', format(review, null, 'tunic', 'Tunic', 'everyone', 90, '{}', 'Bande de nuls', null, 0, false));
  perform t.as('Modo', format('ludex.mod_review(%L, ''remove'', ''insulte'')', r ->> 'id'));
  perform t.eq('même texte sous un autre nom de jeu : caché', t.as('Ana', format(review, 553420, 'autre', 'Autre', 'everyone', 90, '{}', 'BANDE, de nuls !', null, 0, false)) ->> 'hidden', 'true');
  perform t.eq('même texte glissé dans la partie cachée : caché', t.as('Ana', format(review, 77, 'encore', 'Encore', 'everyone', 90, '{}', 'Bon jeu', 'bande de nuls', 0, false)) ->> 'hidden', 'true');
  perform t.eq('un autre texte ailleurs reste libre', t.as('Ana', format(review, 78, 'libre', 'Libre', 'everyone', 90, '{}', 'Bon jeu', null, 0, false)) ->> 'hidden', 'false');
  r := t.as('Ana', format(guide, null, 9, 'outer', 'Outer Wilds', 'Le début', words || ' Regarde les étoiles.'));
  perform t.as('Modo', format('ludex.mod_guide(%L, true, ''pub'')', r ->> 'id'));
  perform t.as('Ana', format('ludex.delete_guide(%L)', r ->> 'id'));
  perform t.eq('guide retiré, sous un autre nom de jeu : caché', t.as('Ana', format(guide, null, 10, 'ailleurs', 'Ailleurs', 'Le début', words || ' Regarde les étoiles.')) ->> 'hidden', 'true');

  delete from ludex.reviews;
  delete from ludex.held_games;
  r := t.as('Ana', format(review, 5, 'celeste', 'Celeste', 'everyone', 90, '{}', 'Elle arrive au sommet', null, 0, false));
  one := (r ->> 'id')::uuid;
  perform t.as('Modo', format('ludex.mod_review(%L, ''spoiler'')', one));
  r := t.as('Ana', format(review, 5, 'celeste', 'Celeste', 'everyone', 90, '{}', 'Elle arrive au sommet.', null, 0, false));
  perform t.eq('voile d''un modérateur : une lettre de plus ne l''enlève pas', (r ->> 'bodySpoiler') || ' ' || (r ->> 'hidden'), 'true false');
  perform t.eq('texte voilé modifié : revient dans la file', t.as('Modo', 'ludex.mod_queue()') -> 'reviews' -> 0 -> 'reports' -> 0 ->> 'reason', 'appeal');
  perform t.as('Ana', format('ludex.delete_review(%L)', one));
  r := t.as('Ana', format(review, 5, 'celeste', 'Celeste', 'everyone', 90, '{}', 'Elle arrive tout en haut', null, 0, false));
  perform t.eq('texte voilé, effacé, republié : voilé, pas caché', (r ->> 'bodySpoiler') || ' ' || (r ->> 'hidden'), 'true false');
  perform t.as('Modo', format('ludex.mod_review(%L, ''keep'')', r ->> 'id'));
  r := t.as('Ana', format(review, 5, 'celeste', 'Celeste', 'everyone', 90, '{}', 'Une belle montée', null, 0, false));
  perform t.eq('voile levé par un modérateur : la suite est libre', (r ->> 'bodySpoiler') || ' ' || (r ->> 'hidden'), 'false false');

  perform t.eq('titre de jeu : pas de lien', t.as('Ana', format(review, 6, 'pub', 'va sur evil.com/x', 'everyone', 90, '{}', null, null, 0, false)) ->> 'game', 'va sur evil com x');
  perform t.eq('titre de jeu : lien séparé refusé aussi', ludex.has_link(ludex.safe_title(x, 120)), false) from unnest(array['evil . com', 'hxxps://evil.com', 'www.evil.com', 'evil[.]com', 'a.b.com']) x;
  perform t.eq('titre de jeu : les vrais restent lisibles', ludex.safe_title(x, 120), y) from (values ('Agar.io', 'Agar io'), ('S.T.A.L.K.E.R. 2', 'S.T.A.L.K.E.R. 2'), ('NieR:Automata', 'NieR:Automata'), ('Baldur''s Gate 3', 'Baldur''s Gate 3')) v(x, y);
  perform t.eq('titre dans un guide : pas de lien', t.as('Ana', format(guide, null, 6, 'pub', 'truc.gg', 'Un guide', words || ' Encore un.')) ->> 'game', 'truc gg');
  perform t.eq('titre dans les jeux préférés : pas de lien', t.as('Cleo', 'ludex.sync_play(1, 1, 0, 0, ''[{"title":"truc.gg","minutes":1}]'')') -> 'stats' -> 'top' -> 0 ->> 'title', 'truc gg');
  r := t.as('Ana', format(review, null, 'insulte', 'Cleo est nulle', 'everyone', 10, '{}', null, null, 0, false));
  one := (r ->> 'id')::uuid;
  perform t.eq('note seule : pas de spoiler à signaler', t.as('Cleo', format('ludex.report_review(%L, ''spoiler'')', one)) ->> 'error', 'PT400 review_no_text');
  update ludex.members set created_at = now() - interval '3 days';
  perform t.as(x, format('ludex.report_review(%L, ''insult'')', one)) from unnest(array['Cleo', 'Dan', 'Eva']) x;
  r := t.as('Dan', 'ludex.game_reviews(null, ''insulte'')');
  perform t.eq('titre signalé : caché, la note reste', (r ->> 'count') || (r -> 'reviews' -> 0 ->> 'game'), '1');
  perform t.eq('titre signalé : absent de la page du joueur', (select count(*) from jsonb_array_elements(t.as('Dan', format('ludex.member_reviews(%L)', t.id('Ana'))) -> 'reviews') x where x ->> 'id' = one::text), 0::bigint);
  perform t.eq('titre signalé : son auteur le voit', (select x ->> 'game' from jsonb_array_elements(t.as('Ana', 'ludex.member_reviews()') -> 'reviews') x where x ->> 'id' = one::text), 'Cleo est nulle');
  perform t.as('Ana', format('ludex.delete_review(%L)', one));
  perform t.eq('titre signalé, effacé, republié : caché', t.as('Ana', format(review, null, 'insulte', 'Cleo est nulle', 'everyone', 10, '{}', null, null, 0, false)) ->> 'hidden', 'true');
end $$;
\echo TOUT EST BON
