-- =====================================================================
-- Sistema IMPULSO · Pruebas pgTAP de reglas críticas de votación
-- Contrato: ARCHITECTURE.md §7.3, §7.4, §10, §12
-- Ejecutar:  npx supabase test db        (requiere `supabase start` / Docker)
-- Todo corre dentro de una transacción que se revierte al final.
-- La concurrencia real (peticiones paralelas) se prueba en la Fase 4.
-- =====================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(33);

-- ---------------------------------------------------------------------
-- Datos base (como postgres)
-- ---------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin@test.local'),
  ('00000000-0000-4000-8000-0000000000a2', 'otro@test.local');
insert into public.admin_users (user_id, full_name, role)
values ('00000000-0000-4000-8000-0000000000a1', 'Admin Prueba', 'owner');

-- Hashes de prueba: en producción los calcula la Edge Function con CODE_HMAC_SECRET.
insert into public.voter_groups (id, name, votes_allowed, code_hash) values
  ('00000000-0000-4000-8000-0000000000b1', 'Grupo Dos Votos', 2,
   encode(extensions.hmac('voter-code:v1:TESTAAAA', 'test-secret', 'sha256'), 'hex')),
  ('00000000-0000-4000-8000-0000000000b2', 'Grupo Un Voto', 1,
   encode(extensions.hmac('voter-code:v1:TESTBBBB', 'test-secret', 'sha256'), 'hex'));

do $do$ begin perform set_config('test.rate_key', encode(extensions.hmac('login-ip:203.0.113.9', 'test-secret', 'sha256'), 'hex'), true); end $do$;
do $do$ begin perform set_config('test.hash_a',   encode(extensions.hmac('voter-code:v1:TESTAAAA', 'test-secret', 'sha256'), 'hex'), true); end $do$;
do $do$ begin perform set_config('test.hash_b',   encode(extensions.hmac('voter-code:v1:TESTBBBB', 'test-secret', 'sha256'), 'hex'), true); end $do$;

-- ---------------------------------------------------------------------
-- 1. Ingreso con código (validate_voter_code solo para service_role)
-- ---------------------------------------------------------------------
set local role anon;
select throws_ok(
  $$ select public.validate_voter_code(current_setting('test.hash_a'), current_setting('test.rate_key')) $$,
  '42501', null, 'anon NO puede llamar validate_voter_code directamente');

reset role;
set local role service_role;
select is(
  public.validate_voter_code(encode(extensions.hmac('voter-code:v1:NOPE2345', 'test-secret', 'sha256'), 'hex'),
                             current_setting('test.rate_key')) ->> 'error',
  'INVALID_CODE', 'código inexistente → INVALID_CODE');

do $do$ begin perform set_config('test.t1', public.validate_voter_code(current_setting('test.hash_a'), current_setting('test.rate_key')) ->> 'session_token', true); end $do$;
do $do$ begin perform set_config('test.t2', public.validate_voter_code(current_setting('test.hash_b'), current_setting('test.rate_key')) ->> 'session_token', true); end $do$;
select ok(current_setting('test.t1') ~ '^[0-9a-f]{64}$', 'código válido → token de sesión opaco');

-- ---------------------------------------------------------------------
-- 2. RLS / privilegios
-- ---------------------------------------------------------------------
reset role;
set local role anon;
select throws_ok($$ select * from public.votes $$,           '42501', null, 'anon sin acceso a votes');
select throws_ok($$ select * from public.ballot_receipts $$, '42501', null, 'anon sin acceso a ballot_receipts');
select throws_ok($$ select * from public.voter_groups $$,    '42501', null, 'anon sin acceso a voter_groups');

reset role;
do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true); end $do$;
set local role authenticated;
select throws_ok($$ select code_hash from public.voter_groups $$, '42501', null, 'ni el admin lee code_hash');

reset role;
do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true); end $do$;
set local role authenticated;
select is((select count(*)::int from public.voter_groups), 0, 'usuario autenticado no-admin no ve grupos');

-- ---------------------------------------------------------------------
-- 3. Preguntas (admin)
-- ---------------------------------------------------------------------
reset role;
do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true); end $do$;
set local role authenticated;

insert into public.questions (id, title) values
  ('00000000-0000-4000-8000-0000000000c1', 'Pregunta 1'),
  ('00000000-0000-4000-8000-0000000000c2', 'Pregunta 2');
insert into public.question_options (id, question_id, label) values
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c1', 'Opción A'),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000c1', 'Opción B'),
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000c2', 'Sí'),
  ('00000000-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-0000000000c2', 'No');

select is((select count(*)::int from public.question_options
            where question_id in ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000c2')),
  4, 'admin crea preguntas y opciones en draft (vía RLS)');

select throws_ok(
  $$ update public.questions set status = 'open' where id = '00000000-0000-4000-8000-0000000000c1' $$,
  '42501', null, 'el estado solo cambia por RPC (sin UPDATE directo de status)');

select throws_ok(
  $$ insert into public.questions (title, allow_repeat_option) values ('x', false) $$,
  '23514', null, 'allow_repeat_option = false bloqueado hasta implementar D8');

reset role;
set local role anon;
select throws_ok(
  $$ select public.cast_vote(current_setting('test.t1'), '00000000-0000-4000-8000-0000000000c1',
                             '00000000-0000-4000-8000-0000000000d1', gen_random_uuid()) $$,
  'P0001', 'QUESTION_NOT_OPEN', 'no se vota en draft');

reset role;
do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true); end $do$;
set local role authenticated;
select throws_ok($$ select public.admin_open_question('00000000-0000-4000-8000-0000000000c1') $$,
  'P0001', 'NOT_ADMIN', 'no-admin no puede abrir votaciones');

reset role;
do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true); end $do$;
set local role authenticated;
select is((public.admin_open_question('00000000-0000-4000-8000-0000000000c1') ->> 'votes_enabled')::int, 3,
  'al abrir, snapshot = suma de cupos (2 + 1)');

-- ---------------------------------------------------------------------
-- 4. Multi-voto, idempotencia y cupo
-- ---------------------------------------------------------------------
reset role;
set local role anon;
select is((public.cast_vote(current_setting('test.t1'), '00000000-0000-4000-8000-0000000000c1',
           '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1') ->> 'vote_seq')::int,
  1, 'voto 1 de 2 registrado');

select is((public.cast_vote(current_setting('test.t1'), '00000000-0000-4000-8000-0000000000c1',
           '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1') ->> 'idempotent_replay')::boolean,
  true, 'reintento con el mismo client_request_id es idempotente');

select is((public.get_voter_context(current_setting('test.t1')) -> 'open_questions' -> 0 ->> 'votes_remaining')::int,
  1, 'el reintento no descontó otro voto');

select throws_ok(
  $$ select public.cast_vote(current_setting('test.t2'), '00000000-0000-4000-8000-0000000000c1',
                             '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1') $$,
  'P0001', 'REQUEST_ID_CONFLICT', 'client_request_id de otro grupo → conflicto');

select throws_ok(
  $$ select public.cast_vote(current_setting('test.t1'), '00000000-0000-4000-8000-0000000000c1',
                             '00000000-0000-4000-8000-0000000000d3', gen_random_uuid()) $$,
  'P0001', 'INVALID_OPTION', 'opción de otra pregunta → INVALID_OPTION');

select is((public.cast_vote(current_setting('test.t1'), '00000000-0000-4000-8000-0000000000c1',
           '00000000-0000-4000-8000-0000000000d1', gen_random_uuid()) ->> 'votes_remaining')::int,
  0, 'voto 2 de 2 (repetir opción permitido)');

select throws_ok(
  $$ select public.cast_vote(current_setting('test.t1'), '00000000-0000-4000-8000-0000000000c1',
                             '00000000-0000-4000-8000-0000000000d2', gen_random_uuid()) $$,
  'P0001', 'NO_VOTES_REMAINING', 'cupo agotado → NO_VOTES_REMAINING');

-- ---------------------------------------------------------------------
-- 5. Visibilidad de resultados (regla crítica en servidor)
-- ---------------------------------------------------------------------
select ok(not exists (
  select 1 from jsonb_array_elements(public.get_results_summary('00000000-0000-4000-8000-0000000000c1') -> 0 -> 'options') o
   where o ? 'votes'), 'votación abierta: ninguna opción incluye conteo');

select is((public.get_results_summary('00000000-0000-4000-8000-0000000000c1') -> 0 ->> 'votes_cast')::int,
  2, 'votación abierta: solo participación global (2 votos)');

-- ---------------------------------------------------------------------
-- 6. Bloqueos durante la votación
-- ---------------------------------------------------------------------
reset role;
set local role authenticated;
select throws_ok(
  $$ update public.voter_groups set votes_allowed = 5 where id = '00000000-0000-4000-8000-0000000000b1' $$,
  'P0001', 'GROUPS_LOCKED_DURING_VOTING', 'cupos congelados con votación abierta');

select throws_ok(
  $$ update public.questions set title = 'Cambio' where id = '00000000-0000-4000-8000-0000000000c1' $$,
  'P0001', 'QUESTION_HAS_VOTES', 'no se edita una pregunta con votos');

reset role;
select throws_ok($$ delete from public.votes $$, 'P0001', 'IMMUTABLE_RECORD',
  'votes es inmutable incluso para postgres');

-- ---------------------------------------------------------------------
-- 7. Cierre y revelación
-- ---------------------------------------------------------------------
set local role authenticated;
select lives_ok($$ select public.admin_close_question('00000000-0000-4000-8000-0000000000c1') $$,
  'admin cierra la votación');

reset role;
set local role anon;
select throws_ok(
  $$ select public.cast_vote(current_setting('test.t2'), '00000000-0000-4000-8000-0000000000c1',
                             '00000000-0000-4000-8000-0000000000d2', gen_random_uuid()) $$,
  'P0001', 'QUESTION_NOT_OPEN', 'no se vota tras el cierre');

select ok(not exists (
  select 1 from jsonb_array_elements(public.get_results_summary('00000000-0000-4000-8000-0000000000c1') -> 0 -> 'options') o
   where o ? 'votes'), 'cerrada sin revelar: sigue sin conteos');

reset role;
set local role authenticated;
select lives_ok($$ select public.admin_set_results_visible('00000000-0000-4000-8000-0000000000c1', true) $$,
  'admin revela resultados');

reset role;
set local role anon;
select is((select (o ->> 'votes')::int
             from jsonb_array_elements(public.get_results_summary('00000000-0000-4000-8000-0000000000c1') -> 0 -> 'options') o
            where o ->> 'id' = '00000000-0000-4000-8000-0000000000d1'),
  2, 'revelada: Opción A tiene 2 votos');

reset role;
select is((select count(*)::int from public.votes where question_id = '00000000-0000-4000-8000-0000000000c1'),
          (select count(*)::int from public.ballot_receipts where question_id = '00000000-0000-4000-8000-0000000000c1'),
  'votos anónimos = comprobantes');

-- ---------------------------------------------------------------------
-- 8. Regenerar código invalida sesiones previas
-- ---------------------------------------------------------------------
set local role service_role;
do $do$ begin
  perform public.svc_regenerate_group_code('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1',
    encode(extensions.hmac('voter-code:v1:NEWCODE2', 'test-secret', 'sha256'), 'hex'));
end $do$;

reset role;
set local role anon;
select throws_ok($$ select public.get_voter_context(current_setting('test.t1')) $$,
  'P0001', 'INVALID_SESSION', 'tras regenerar el código, la sesión anterior queda inválida');

reset role;
select * from finish();
rollback;
