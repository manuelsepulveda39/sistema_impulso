-- =====================================================================
-- Sistema IMPULSO · Pruebas pgTAP · Pedir la palabra
-- Contrato: ARCHITECTURE.md §7.8 (floor_requests / floor_settings)
-- Ejecutar:  npx supabase test db        (requiere `supabase start` / Docker)
-- Todo corre dentro de una transacción que se revierte al final.
-- =====================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(39);

-- ---------------------------------------------------------------------
-- Datos base (como postgres). En staging se parte de una fila vacía y abierta.
-- ---------------------------------------------------------------------
update public.floor_requests set status = 'cancelled', resolved_at = now() where status in ('waiting', 'speaking');
update public.floor_settings set is_open = true where id = 1;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000004a1', 'admin-floor@test.local'),
  ('00000000-0000-4000-8000-0000000004a2', 'no-admin-floor@test.local');
insert into public.admin_users (user_id, full_name, role)
values ('00000000-0000-4000-8000-0000000004a1', 'Admin Palabra', 'owner');

insert into public.voter_groups (id, name, votes_allowed, code_hash) values
  ('00000000-0000-4000-8000-0000000004b1', '[FL] Grupo Uno', 1,
   encode(extensions.hmac('voter-code:v1:FLTESTA1', 'test-secret', 'sha256'), 'hex')),
  ('00000000-0000-4000-8000-0000000004b2', '[FL] Grupo Dos', 1,
   encode(extensions.hmac('voter-code:v1:FLTESTB2', 'test-secret', 'sha256'), 'hex')),
  ('00000000-0000-4000-8000-0000000004b3', '[FL] Grupo Tres', 1,
   encode(extensions.hmac('voter-code:v1:FLTESTC3', 'test-secret', 'sha256'), 'hex'));

do $do$ begin perform set_config('test.rate_key', encode(extensions.hmac('login-ip:203.0.113.88', 'test-secret', 'sha256'), 'hex'), true); end $do$;

set local role service_role;
do $do$ begin
  perform set_config('test.t1', public.validate_voter_code(
    encode(extensions.hmac('voter-code:v1:FLTESTA1', 'test-secret', 'sha256'), 'hex'), current_setting('test.rate_key')) ->> 'session_token', true);
  perform set_config('test.t2', public.validate_voter_code(
    encode(extensions.hmac('voter-code:v1:FLTESTB2', 'test-secret', 'sha256'), 'hex'), current_setting('test.rate_key')) ->> 'session_token', true);
  perform set_config('test.t3', public.validate_voter_code(
    encode(extensions.hmac('voter-code:v1:FLTESTC3', 'test-secret', 'sha256'), 'hex'), current_setting('test.rate_key')) ->> 'session_token', true);
end $do$;
reset role;

-- ---------------------------------------------------------------------
-- Permisos: el público no toca las tablas ni las RPC de admin
-- ---------------------------------------------------------------------
set local role anon;
select throws_ok($$ select * from public.floor_requests $$, '42501', null, 'anon no lee floor_requests');
select throws_ok($$ select * from public.floor_settings $$, '42501', null, 'anon no lee floor_settings');
select throws_ok($$ insert into public.floor_requests (voter_group_id, client_request_id)
                    values ('00000000-0000-4000-8000-0000000004b1', gen_random_uuid()) $$,
  '42501', null, 'anon no escribe floor_requests');
select throws_ok($$ select public.admin_get_floor_queue() $$, '42501', null, 'anon no ejecuta admin_get_floor_queue');
select throws_ok($$ select public.admin_advance_floor_request(gen_random_uuid(), 'start_speaking') $$,
  '42501', null, 'anon no ejecuta admin_advance_floor_request');

select is(public.get_floor_queue_state() ->> 'session_valid', null, 'estado público sin token: session_valid = null');
select is((public.get_floor_queue_state() ->> 'is_open')::boolean, true, 'la fila arranca abierta');
select is((public.get_floor_queue_state(repeat('0', 64)) ->> 'session_valid')::boolean, false, 'token inválido → session_valid = false');

-- ---------------------------------------------------------------------
-- FIFO por queue_seq + idempotencia
-- ---------------------------------------------------------------------
select is((public.request_floor(current_setting('test.t1'), '00000000-0000-4000-8000-0000000004c1') -> 'request' ->> 'position')::int, 1,
  'Grupo Uno pide la palabra → posición 1');
select is((public.request_floor(current_setting('test.t2'), '00000000-0000-4000-8000-0000000004c2') -> 'request' ->> 'position')::int, 2,
  'Grupo Dos → posición 2');
select is((public.request_floor(current_setting('test.t3'), '00000000-0000-4000-8000-0000000004c3') -> 'request' ->> 'position')::int, 3,
  'Grupo Tres → posición 3');
select is((select jsonb_agg(q ->> 'group_name' order by (q ->> 'queue_seq')::bigint)
             from jsonb_array_elements(public.get_floor_queue_state() -> 'queue') q),
  '["[FL] Grupo Uno", "[FL] Grupo Dos", "[FL] Grupo Tres"]'::jsonb, 'la fila pública respeta el orden de llegada');

select is((public.request_floor(current_setting('test.t1'), '00000000-0000-4000-8000-0000000004c1') ->> 'idempotent_replay')::boolean, true,
  'reintento con el mismo client_request_id → idempotent_replay');
select throws_ok($$ select public.request_floor(current_setting('test.t1'), gen_random_uuid()) $$,
  'P0001', 'ALREADY_IN_QUEUE', 'el mismo grupo no puede tener dos turnos activos');
select throws_ok($$ select public.request_floor(current_setting('test.t2'), '00000000-0000-4000-8000-0000000004c1') $$,
  'P0001', 'REQUEST_ID_CONFLICT', 'un client_request_id ajeno → REQUEST_ID_CONFLICT');
select throws_ok($$ select public.request_floor(repeat('a', 64), gen_random_uuid()) $$,
  'P0001', 'INVALID_SESSION', 'sesión inválida → INVALID_SESSION');

select is((public.get_floor_queue_state(current_setting('test.t2')) -> 'my_request' ->> 'position')::int, 2,
  'my_request trae la posición del propio grupo');
select is((select count(*)::int from jsonb_array_elements(public.get_floor_queue_state(current_setting('test.t2')) -> 'queue') q
            where (q ->> 'is_mine')::boolean), 1, 'solo la fila propia viene marcada is_mine');
select ok(public.get_floor_queue_state(current_setting('test.t2'))::text !~ '(voter_group_id|code_hash|client_request_id|token_hash)',
  'el estado público no expone ids de grupo, hashes ni request ids');
reset role;

-- ---------------------------------------------------------------------
-- Moderación (admin)
-- ---------------------------------------------------------------------
do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000004a2","role":"authenticated"}', true); end $do$;
set local role authenticated;
select throws_ok($$ select public.admin_set_floor_open(false) $$, 'P0001', 'NOT_ADMIN', 'autenticado sin admin_users → NOT_ADMIN');
reset role;

do $do$ begin
  perform set_config('test.r1', (select id::text from public.floor_requests where client_request_id = '00000000-0000-4000-8000-0000000004c1'), true);
  perform set_config('test.r2', (select id::text from public.floor_requests where client_request_id = '00000000-0000-4000-8000-0000000004c2'), true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000004a1","role":"authenticated"}', true);
end $do$;
set local role authenticated;

select is(public.admin_advance_floor_request(current_setting('test.r2')::uuid, 'start_speaking') ->> 'status', 'speaking',
  'el moderador da la palabra a Grupo Dos');
select throws_ok($$ select public.admin_advance_floor_request(current_setting('test.r2')::uuid, 'bogus') $$,
  'P0001', 'INVALID_FLOOR_ACTION', 'acción desconocida → INVALID_FLOOR_ACTION');
select throws_ok($$ select public.admin_advance_floor_request(current_setting('test.r1')::uuid, 'mark_done') $$,
  'P0001', 'INVALID_FLOOR_TRANSITION', 'no se finaliza un turno que aún espera');
reset role;

set local role anon;
select throws_ok($$ select public.cancel_my_floor_request(current_setting('test.t2')) $$,
  'P0001', 'FLOOR_ALREADY_SPEAKING', 'quien ya habla no puede cancelarse (lo cierra el moderador)');
select is(public.get_floor_queue_state() -> 'speaking' ->> 'group_name', '[FL] Grupo Dos', 'el público ve quién está en el micrófono');
reset role;

set local role authenticated;
select is(public.admin_advance_floor_request(current_setting('test.r1')::uuid, 'start_speaking') ->> 'previous_id',
  current_setting('test.r2'), 'start_speaking cierra el turno anterior en la misma transacción');
reset role;
select is((select status from public.floor_requests where id = current_setting('test.r2')::uuid), 'done', 'el turno anterior queda done');
select is((select count(*)::int from public.floor_requests where status = 'speaking'), 1, 'un solo micrófono a la vez');

set local role anon;
select lives_ok($$ select public.cancel_my_floor_request(current_setting('test.t3')) $$, 'Grupo Tres cancela su turno en espera');
select throws_ok($$ select public.cancel_my_floor_request(current_setting('test.t3')) $$,
  'P0001', 'NO_ACTIVE_FLOOR_REQUEST', 'cancelar sin turno activo → NO_ACTIVE_FLOOR_REQUEST');
select is((public.request_floor(current_setting('test.t3'), '00000000-0000-4000-8000-0000000004c4') -> 'request' ->> 'position')::int, 1,
  'tras cancelar, el grupo puede volver a pedir la palabra');
reset role;

set local role authenticated;
select lives_ok($$ select public.admin_set_floor_open(false) $$, 'el moderador cierra la recepción');
reset role;
set local role anon;
select throws_ok($$ select public.request_floor(current_setting('test.t2'), gen_random_uuid()) $$,
  'P0001', 'FLOOR_QUEUE_CLOSED', 'con la fila cerrada no entran solicitudes nuevas');
select is((public.get_floor_queue_state(current_setting('test.t3')) -> 'my_request' ->> 'position')::int, 1,
  'quien ya esperaba conserva su posición con la fila cerrada');
reset role;

set local role authenticated;
select is(jsonb_array_length(public.admin_get_floor_queue() -> 'history'), 2, 'historial del día: 1 atendido + 1 cancelado');
select is((public.admin_clear_floor_queue() ->> 'cancelled')::int, 2, 'limpiar fila cancela el que habla y el que espera');
reset role;
select is((select count(*)::int from public.floor_requests where status in ('waiting', 'speaking')), 0, 'sin turnos activos tras limpiar');

-- Escrituras directas (como postgres): los índices únicos parciales también protegen.
insert into public.floor_requests (voter_group_id, client_request_id, status)
values ('00000000-0000-4000-8000-0000000004b1', gen_random_uuid(), 'speaking');
select throws_ok($$ insert into public.floor_requests (voter_group_id, client_request_id, status)
                    values ('00000000-0000-4000-8000-0000000004b2', gen_random_uuid(), 'speaking') $$,
  '23505', null, 'índice único: nunca dos turnos speaking');

select is((select count(*)::int from public.audit_log
            where actor_id = '00000000-0000-4000-8000-0000000004a1' and action like 'floor_%'), 4,
  'audit_log registra start_speaking ×2, cierre de fila y limpieza');

select * from finish();
rollback;
