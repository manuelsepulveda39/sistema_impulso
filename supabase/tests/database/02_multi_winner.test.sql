-- =====================================================================
-- Sistema IMPULSO · Pruebas pgTAP · Elecciones de múltiples ganadores
-- Contrato: ARCHITECTURE.md §7.3, §10.2 (winners_count / is_blank / cast_ballot)
-- Ejecutar:  npx supabase test db        (requiere `supabase start` / Docker)
-- Todo corre dentro de una transacción que se revierte al final.
-- =====================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(41);

-- ---------------------------------------------------------------------
-- Datos base (como postgres). En una BD con datos previos (staging) se
-- desactivan los demás grupos para que el snapshot sea determinista.
-- ---------------------------------------------------------------------
update public.voter_groups set is_active = false where is_active;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000001a1', 'admin-mw@test.local');
insert into public.admin_users (user_id, full_name, role)
values ('00000000-0000-4000-8000-0000000001a1', 'Admin Multi', 'owner');

insert into public.voter_groups (id, name, votes_allowed, code_hash) values
  ('00000000-0000-4000-8000-0000000001b2', '[MW] Grupo Dos Votos', 2,
   encode(extensions.hmac('voter-code:v1:MWTESTA2', 'test-secret', 'sha256'), 'hex')),
  ('00000000-0000-4000-8000-0000000001b1', '[MW] Grupo Un Voto', 1,
   encode(extensions.hmac('voter-code:v1:MWTESTB2', 'test-secret', 'sha256'), 'hex'));

do $do$ begin perform set_config('test.rate_key', encode(extensions.hmac('login-ip:203.0.113.77', 'test-secret', 'sha256'), 'hex'), true); end $do$;

set local role service_role;
do $do$ begin
  perform set_config('test.g2', public.validate_voter_code(
    encode(extensions.hmac('voter-code:v1:MWTESTA2', 'test-secret', 'sha256'), 'hex'),
    current_setting('test.rate_key')) ->> 'session_token', true);
  perform set_config('test.g1', public.validate_voter_code(
    encode(extensions.hmac('voter-code:v1:MWTESTB2', 'test-secret', 'sha256'), 'hex'),
    current_setting('test.rate_key')) ->> 'session_token', true);
end $do$;
reset role;

-- Admin
do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000001a1","role":"authenticated"}', true); end $do$;
set local role authenticated;

-- Q5: 5 ganadores, 6 candidatos (+ blanco que se agrega después)
-- QB: 1 ganador con blanco · QN: Sí/No sin blanco · QX: 3 ganadores solo con blanco
insert into public.questions (id, title, winners_count) values
  ('00000000-0000-4000-8000-0000000001c5', 'Consejo (5 cupos)', 5),
  ('00000000-0000-4000-8000-0000000001cb', 'Coordinación (1 con blanco)', 1),
  ('00000000-0000-4000-8000-0000000001c1', 'Moción Sí/No', 1),
  ('00000000-0000-4000-8000-0000000001c3', 'Sin candidatos', 3);
insert into public.question_options (id, question_id, label, display_order) values
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-0000000001c5', 'Cand 1', 1),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-0000000001c5', 'Cand 2', 2),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-0000000001c5', 'Cand 3', 3),
  ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-0000000001c5', 'Cand 4', 4),
  ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-0000000001c5', 'Cand 5', 5),
  ('00000000-0000-4000-8000-000000000106', '00000000-0000-4000-8000-0000000001c5', 'Cand 6', 6),
  ('00000000-0000-4000-8000-0000000001b0', '00000000-0000-4000-8000-0000000001cb', 'Voto en blanco', 9),
  ('00000000-0000-4000-8000-0000000001ba', '00000000-0000-4000-8000-0000000001cb', 'Candidata A', 1),
  ('00000000-0000-4000-8000-0000000001bb', '00000000-0000-4000-8000-0000000001cb', 'Candidato B', 2),
  ('00000000-0000-4000-8000-0000000001d1', '00000000-0000-4000-8000-0000000001c1', 'Sí', 1),
  ('00000000-0000-4000-8000-0000000001d2', '00000000-0000-4000-8000-0000000001c1', 'No', 2);
update public.question_options set is_blank = true where id = '00000000-0000-4000-8000-0000000001b0';
insert into public.question_options (id, question_id, label, is_blank) values
  ('00000000-0000-4000-8000-0000000001f0', '00000000-0000-4000-8000-0000000001c3', 'Voto en blanco', true);

-- ---------------------------------------------------------------------
-- 1. Estructura y apertura
-- ---------------------------------------------------------------------
select is((select winners_count from public.questions where id = '00000000-0000-4000-8000-0000000001c1'), 1,
  'winners_count por defecto/explícito = 1');

select throws_ok(
  $$ insert into public.questions (title, winners_count) values ('x', 0) $$,
  '23514', null, 'winners_count < 1 rechazado');

select throws_ok($$ select public.admin_open_question('00000000-0000-4000-8000-0000000001c5') $$,
  'P0001', 'MISSING_BLANK_OPTION', '5 ganadores sin opción blanca no abre');

select throws_ok($$ select public.admin_open_question('00000000-0000-4000-8000-0000000001c3') $$,
  'P0001', 'NOT_ENOUGH_OPTIONS', '3 ganadores con solo el blanco no abre');

insert into public.question_options (id, question_id, label, display_order, is_blank) values
  ('00000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-0000000001c5', 'Voto en blanco', 99, true);

select throws_ok(
  $$ insert into public.question_options (question_id, label, is_blank)
     values ('00000000-0000-4000-8000-0000000001c5', 'Otro blanco', true) $$,
  '23505', null, 'máximo 1 opción is_blank por pregunta');

select is((public.admin_open_question('00000000-0000-4000-8000-0000000001c5') ->> 'votes_enabled')::int, 3,
  'snapshot = papeletas habilitadas (2 + 1), NO multiplicado por winners_count');

select throws_ok(
  $$ update public.questions set winners_count = 3 where id = '00000000-0000-4000-8000-0000000001c5' $$,
  'P0001', 'QUESTION_NOT_EDITABLE', 'winners_count solo se cambia en draft');

-- ---------------------------------------------------------------------
-- 2. Papeletas multi-ganador
-- ---------------------------------------------------------------------
reset role;
set local role anon;

select is((public.get_voter_context(current_setting('test.g2')) -> 'open_questions' -> 0 ->> 'winners_count')::int, 5,
  'get_voter_context expone winners_count');
select is((select count(*)::int
             from jsonb_array_elements(public.get_voter_context(current_setting('test.g2')) -> 'open_questions' -> 0 -> 'options') o
            where (o ->> 'is_blank')::boolean), 1,
  'get_voter_context expone is_blank en las opciones');

select throws_ok(
  $$ select public.cast_vote(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001c5',
                             '00000000-0000-4000-8000-000000000101', gen_random_uuid()) $$,
  'P0001', 'USE_CAST_BALLOT', 'cast_vote rechazado en multi-ganador');

select throws_ok(
  $$ select public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001c5',
       array['00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000101']::uuid[], gen_random_uuid()) $$,
  'P0001', 'DUPLICATE_OPTION_IN_BALLOT', 'candidato repetido en la misma papeleta → rechazado');

select throws_ok(
  $$ select public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001c5',
       array['00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000102',
             '00000000-0000-4000-8000-000000000103','00000000-0000-4000-8000-000000000104',
             '00000000-0000-4000-8000-000000000105','00000000-0000-4000-8000-000000000106']::uuid[], gen_random_uuid()) $$,
  'P0001', 'TOO_MANY_SELECTIONS', '6 candidatos en papeleta de 5 → rechazado');

select throws_ok(
  $$ select public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001c5',
       array['00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000100']::uuid[], gen_random_uuid()) $$,
  'P0001', 'INVALID_OPTION', 'enviar la opción blanca dentro de p_option_ids → rechazado');

select throws_ok(
  $$ select public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001c5',
       array['00000000-0000-4000-8000-000000000101', null]::uuid[], gen_random_uuid()) $$,
  'P0001', 'INVALID_OPTION', 'elemento NULL en p_option_ids → rechazado');

select throws_ok(
  $$ select public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001c5',
       array['00000000-0000-4000-8000-0000000001ba']::uuid[], gen_random_uuid()) $$,
  'P0001', 'INVALID_OPTION', 'candidato de otra pregunta → rechazado');

-- Papeleta 1 del grupo de 2 votos: 5 candidatos, 0 blancos.
select is((public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001c5',
       array['00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000102',
             '00000000-0000-4000-8000-000000000103','00000000-0000-4000-8000-000000000104',
             '00000000-0000-4000-8000-000000000105']::uuid[],
       '00000000-0000-4000-8000-0000000001e1') ->> 'vote_seq')::int, 1,
  'papeleta 5/5 registrada (voto 1 de 2)');

select is(public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001c5',
       array['00000000-0000-4000-8000-000000000106']::uuid[],
       '00000000-0000-4000-8000-0000000001e1') ->> 'idempotent_replay', 'true',
  'reintento con el mismo client_request_id → replay del comprobante original');

select ok(not (public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001c5',
       '{}'::uuid[], '00000000-0000-4000-8000-0000000001e1') ?| array['option_ids', 'blank_count', 'options']),
  'la respuesta no revela opciones ni blancos');

-- Papeleta 2: repite Cand 1 respecto a la papeleta 1 (permitido) → 3 + 2 blancos.
select is((public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001c5',
       array['00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000106',
             '00000000-0000-4000-8000-000000000102']::uuid[], gen_random_uuid()) ->> 'votes_remaining')::int, 0,
  'papeleta 3+2 registrada (voto 2 de 2, repitiendo candidato entre papeletas)');

select throws_ok(
  $$ select public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001c5',
       array['00000000-0000-4000-8000-000000000103']::uuid[], gen_random_uuid()) $$,
  'P0001', 'NO_VOTES_REMAINING', 'tercera papeleta del grupo de 2 → cupo agotado');

-- Grupo de 1 voto: 0 candidatos → 5 blancos.
select is((public.cast_ballot(current_setting('test.g1'), '00000000-0000-4000-8000-0000000001c5',
       null, gen_random_uuid()) ->> 'ok')::boolean, true,
  'papeleta 0+5 (todo en blanco, p_option_ids NULL) registrada');

select ok(not exists (
  select 1 from jsonb_array_elements(public.get_results_summary('00000000-0000-4000-8000-0000000001c5') -> 0 -> 'options') o
   where o ? 'votes') and not (public.get_results_summary('00000000-0000-4000-8000-0000000001c5') -> 0 ? 'selections_cast'),
  'abierta: sin conteos por opción ni selections_cast');

select is((public.get_results_summary('00000000-0000-4000-8000-0000000001c5') -> 0 ->> 'votes_cast')::int, 3,
  'abierta: votes_cast cuenta papeletas (3), no selecciones (15)');

-- ---------------------------------------------------------------------
-- 3. Bloqueos con votos
-- ---------------------------------------------------------------------
reset role;
set local role authenticated;
select throws_ok(
  $$ update public.question_options set is_blank = false where id = '00000000-0000-4000-8000-000000000100' $$,
  'P0001', 'QUESTION_HAS_VOTES', 'is_blank bloqueado con votos');

reset role;
select is((select count(*)::int from public.ballot_receipts where question_id = '00000000-0000-4000-8000-0000000001c5'), 3,
  '3 comprobantes (1 por papeleta)');
select is((select count(*)::int from public.votes where question_id = '00000000-0000-4000-8000-0000000001c5'), 15,
  '15 selecciones = 3 papeletas × 5');

-- ---------------------------------------------------------------------
-- 4. Cierre, revelación y orden
-- ---------------------------------------------------------------------
set local role authenticated;
select lives_ok($$ select public.admin_close_question('00000000-0000-4000-8000-0000000001c5') $$, 'cierre Q5');
select lives_ok($$ select public.admin_set_results_visible('00000000-0000-4000-8000-0000000001c5', true) $$, 'revela Q5');

reset role;
set local role anon;
select is((public.get_results_summary('00000000-0000-4000-8000-0000000001c5') -> 0 ->> 'selections_cast')::int, 15,
  'revelada: selections_cast = 15');
select is((select (o ->> 'votes')::int
             from jsonb_array_elements(public.get_results_summary('00000000-0000-4000-8000-0000000001c5') -> 0 -> 'options') o
            where (o ->> 'is_blank')::boolean), 7,
  'Voto en blanco = 0 + 2 + 5 = 7');
select is((select (o ->> 'votes')::int
             from jsonb_array_elements(public.get_results_summary('00000000-0000-4000-8000-0000000001c5') -> 0 -> 'options') o
            where o ->> 'id' = '00000000-0000-4000-8000-000000000101'), 2,
  'Cand 1 = 2 (máx. 1 por papeleta)');
select is((public.get_results_summary('00000000-0000-4000-8000-0000000001c5') -> 0 -> 'options' -> -1 ->> 'is_blank')::boolean, true,
  'el Voto en blanco va siempre al final');
select is(public.get_results_summary('00000000-0000-4000-8000-0000000001c5') -> 0 -> 'options' -> 0 ->> 'label', 'Cand 1',
  'candidatos ordenados por votos DESC (desempate por display_order)');

-- ---------------------------------------------------------------------
-- 5. Regresión 1 ganador: Sí/No sin blanco
-- ---------------------------------------------------------------------
reset role;
set local role authenticated;
select lives_ok($$ select public.admin_open_question('00000000-0000-4000-8000-0000000001c1') $$, 'abre Sí/No');

reset role;
set local role anon;
select throws_ok(
  $$ select public.cast_ballot(current_setting('test.g1'), '00000000-0000-4000-8000-0000000001c1', '{}'::uuid[], gen_random_uuid()) $$,
  'P0001', 'SELECTION_REQUIRED', 'Sí/No sin blanco: papeleta vacía → SELECTION_REQUIRED');
select is((public.cast_vote(current_setting('test.g1'), '00000000-0000-4000-8000-0000000001c1',
           '00000000-0000-4000-8000-0000000001d1', gen_random_uuid()) ->> 'vote_seq')::int, 1,
  'cast_vote (legacy) sigue funcionando en 1 ganador');

reset role;
set local role authenticated;
select lives_ok($$ select public.admin_close_question('00000000-0000-4000-8000-0000000001c1') $$, 'cierra Sí/No');

-- ---------------------------------------------------------------------
-- 6. Regresión 1 ganador con Voto en blanco
-- ---------------------------------------------------------------------
select lives_ok($$ select public.admin_open_question('00000000-0000-4000-8000-0000000001cb') $$, 'abre 1 ganador con blanco');
select throws_ok(
  $$ update public.question_options set is_blank = false where id = '00000000-0000-4000-8000-0000000001b0' $$,
  'P0001', 'QUESTION_NOT_EDITABLE', 'is_blank solo se cambia en draft');

reset role;
set local role anon;
select throws_ok(
  $$ select public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001cb',
       array['00000000-0000-4000-8000-0000000001ba','00000000-0000-4000-8000-0000000001bb']::uuid[], gen_random_uuid()) $$,
  'P0001', 'TOO_MANY_SELECTIONS', '1 ganador: 2 candidatos → rechazado');
do $do$ begin
  perform public.cast_ballot(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001cb', '{}'::uuid[], gen_random_uuid());
  -- cast_vote con la opción blanca → se registra como blanco (n = 0)
  perform public.cast_vote(current_setting('test.g2'), '00000000-0000-4000-8000-0000000001cb',
                           '00000000-0000-4000-8000-0000000001b0', gen_random_uuid());
end $do$;

reset role;
select is((select count(*)::int from public.votes
            where question_id = '00000000-0000-4000-8000-0000000001cb'
              and option_id = '00000000-0000-4000-8000-0000000001b0'), 2,
  '1 ganador con blanco: papeleta vacía y cast_vote(blanco) → 2 votos en blanco');

select * from finish();
rollback;
