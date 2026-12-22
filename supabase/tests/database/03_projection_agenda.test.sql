-- =====================================================================
-- Sistema IMPULSO · Pruebas pgTAP · Proyección y punto activo del Orden del día
-- Contrato: ARCHITECTURE.md §7.7 (projection_settings / admin_set_active_agenda_item)
-- v0.9.0: admin_set_projection_mode(p_mode text); show_voting es columna generada.
-- Ejecutar:  npx supabase test db        (requiere `supabase start` / Docker)
-- Todo corre dentro de una transacción que se revierte al final.
-- =====================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(36);

-- ---------------------------------------------------------------------
-- Datos base (como postgres). En staging puede haber agenda previa:
-- se deja sin punto en curso para que las pruebas sean deterministas.
-- ---------------------------------------------------------------------
update public.agenda_items set status = 'pending' where status = 'in_progress';

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000003a1', 'admin-proj@test.local'),
  ('00000000-0000-4000-8000-0000000003a2', 'no-admin-proj@test.local');
insert into public.admin_users (user_id, full_name, role)
values ('00000000-0000-4000-8000-0000000003a1', 'Admin Proyección', 'owner');

insert into public.agenda_items (id, title, start_label, status, display_order) values
  ('00000000-0000-4000-8000-0000000003b1', '[PJ] Instalación', '8:00 a. m.', 'pending', 900001),
  ('00000000-0000-4000-8000-0000000003b2', '[PJ] Informe de gestión', '9:00 a. m.', 'pending', 900002),
  ('00000000-0000-4000-8000-0000000003b3', '[PJ] Elecciones', '10:00 a. m.', 'pending', 900003);

-- ---------------------------------------------------------------------
-- Estructura
-- ---------------------------------------------------------------------
select ok(exists(select 1 from pg_indexes where schemaname = 'public'
                  and indexname = 'agenda_items_single_active_uidx'),
  'existe el índice único parcial de punto en curso');
select ok(exists(select 1 from pg_trigger where tgname = 'agenda_items_broadcast' and not tgisinternal),
  'agenda_items emite aviso Realtime ante cualquier cambio');
select ok(exists(select 1 from pg_trigger where tgname = 'projection_settings_broadcast' and not tgisinternal),
  'projection_settings emite aviso Realtime');
select is((select count(*)::int from public.projection_settings), 1, 'projection_settings tiene exactamente 1 fila');
select throws_ok($$ insert into public.projection_settings (id, mode) values (2, 'voting') $$,
  '23514', null, 'projection_settings es singleton (id = 1)');

-- ---------------------------------------------------------------------
-- Un único punto in_progress (también contra escrituras directas)
-- ---------------------------------------------------------------------
update public.agenda_items set status = 'in_progress' where id = '00000000-0000-4000-8000-0000000003b1';
select throws_ok(
  $$ update public.agenda_items set status = 'in_progress' where id = '00000000-0000-4000-8000-0000000003b2' $$,
  '23505', null, 'no se pueden tener 2 puntos in_progress simultáneamente');

-- ---------------------------------------------------------------------
-- Permisos de admin_set_active_agenda_item
-- ---------------------------------------------------------------------
set local role anon;
select throws_ok(
  $$ select public.admin_set_active_agenda_item('00000000-0000-4000-8000-0000000003b2') $$,
  '42501', null, 'anon no puede ejecutar admin_set_active_agenda_item');
reset role;

do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000003a2","role":"authenticated"}', true); end $do$;
set local role authenticated;
select throws_ok(
  $$ select public.admin_set_active_agenda_item('00000000-0000-4000-8000-0000000003b2') $$,
  'P0001', 'NOT_ADMIN', 'usuario autenticado que no es admin → NOT_ADMIN');
reset role;

-- ---------------------------------------------------------------------
-- Cambio atómico de punto activo (como admin)
-- ---------------------------------------------------------------------
do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000003a1","role":"authenticated"}', true); end $do$;
set local role authenticated;

select throws_ok(
  $$ select public.admin_set_active_agenda_item('00000000-0000-4000-8000-0000000003b2', 'postponed') $$,
  'P0001', 'INVALID_PREVIOUS_STATUS', 'p_previous_status solo admite done | pending');
select throws_ok(
  $$ select public.admin_set_active_agenda_item('00000000-0000-4000-8000-0000000003ff') $$,
  'P0001', 'AGENDA_ITEM_NOT_FOUND', 'punto inexistente → AGENDA_ITEM_NOT_FOUND');
select is((select status from public.agenda_items where id = '00000000-0000-4000-8000-0000000003b1'), 'in_progress',
  'un error no altera el punto activo (transacción atómica)');

select is(public.admin_set_active_agenda_item('00000000-0000-4000-8000-0000000003b2') ->> 'previous_item_id',
  '00000000-0000-4000-8000-0000000003b1', 'activar B devuelve A como punto anterior');
select is((select status from public.agenda_items where id = '00000000-0000-4000-8000-0000000003b1'), 'done',
  'por defecto el punto anterior pasa a done');
select is((select status from public.agenda_items where id = '00000000-0000-4000-8000-0000000003b2'), 'in_progress',
  'B queda in_progress');
select is((select count(*)::int from public.agenda_items where status = 'in_progress'), 1,
  'sigue habiendo exactamente 1 punto en curso');

select lives_ok(
  $$ select public.admin_set_active_agenda_item('00000000-0000-4000-8000-0000000003b3', 'pending') $$,
  'activar C pasando el anterior a pending');
select is((select status from public.agenda_items where id = '00000000-0000-4000-8000-0000000003b2'), 'pending',
  'con p_previous_status = pending el anterior vuelve a pending');
select is((select status from public.agenda_items where id = '00000000-0000-4000-8000-0000000003b3'), 'in_progress',
  'C queda in_progress');

select is(public.admin_set_active_agenda_item('00000000-0000-4000-8000-0000000003b3') ->> 'previous_item_id', null,
  'reactivar el mismo punto es idempotente (sin punto anterior)');
select is((select status from public.agenda_items where id = '00000000-0000-4000-8000-0000000003b3'), 'in_progress',
  'C sigue in_progress tras reactivarlo');

select is(public.admin_set_active_agenda_item(null) ->> 'previous_item_id',
  '00000000-0000-4000-8000-0000000003b3', 'p_item_id NULL desactiva el punto en curso');
select is((select count(*)::int from public.agenda_items where status = 'in_progress'), 0,
  'sin punto en curso tras desactivar');
select is((select status from public.agenda_items where id = '00000000-0000-4000-8000-0000000003b3'), 'done',
  'el punto desactivado pasa a done');

-- Escritura directa del formulario de admin: permitida si no hay otro en curso.
select lives_ok(
  $$ update public.agenda_items set status = 'in_progress' where id = '00000000-0000-4000-8000-0000000003b2' $$,
  'admin puede marcar in_progress desde el formulario si no hay otro en curso');
select throws_ok(
  $$ update public.agenda_items set status = 'in_progress' where id = '00000000-0000-4000-8000-0000000003b1' $$,
  '23505', null, 'el formulario no puede crear un segundo punto en curso');

-- ---------------------------------------------------------------------
-- projection_settings: solo admins modifican (vía RPC)
-- ---------------------------------------------------------------------
select throws_ok($$ update public.projection_settings set mode = 'voting' $$,
  '42501', null, 'ni siquiera un admin escribe la tabla directamente');
select is(public.admin_set_projection_mode('voting') ->> 'show_voting', 'true',
  'admin_set_projection_mode(''voting'') activa las votaciones');
reset role;

set local role anon;
select throws_ok($$ select * from public.projection_settings $$,
  '42501', null, 'anon no lee la tabla projection_settings');
select throws_ok($$ select public.admin_set_projection_mode('agenda') $$,
  '42501', null, 'anon no puede ejecutar admin_set_projection_mode');
select is(public.get_projection_state() ->> 'show_voting', 'true',
  'get_projection_state() es público y refleja show_voting = true');
select is(public.get_projection_state() -> 'active_agenda_item' ->> 'id',
  '00000000-0000-4000-8000-0000000003b2', 'get_projection_state() incluye el punto activo');
reset role;

do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000003a2","role":"authenticated"}', true); end $do$;
set local role authenticated;
select throws_ok($$ select public.admin_set_projection_mode('agenda') $$,
  'P0001', 'NOT_ADMIN', 'usuario autenticado que no es admin no cambia la proyección');
reset role;

do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000003a1","role":"authenticated"}', true); end $do$;
set local role authenticated;
select throws_ok($$ select public.admin_set_projection_mode(null) $$,
  'P0001', 'INVALID_PROJECTION_MODE', 'modo NULL → INVALID_PROJECTION_MODE');
select lives_ok($$ select public.admin_set_projection_mode('agenda') $$, 'admin vuelve a Orden del día');
reset role;

select is((public.get_projection_state() ->> 'show_voting')::boolean, false,
  'get_projection_state() refleja show_voting = false');
select is((select count(*)::int from public.audit_log
            where action in ('agenda_set_active', 'projection_mode')
              and actor_id = '00000000-0000-4000-8000-0000000003a1'), 6,
  'cada cambio queda en audit_log (4 de agenda + 2 de proyección)');

select * from finish();
rollback;
