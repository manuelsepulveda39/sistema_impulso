-- =====================================================================
-- Sistema IMPULSO · Pruebas pgTAP · v0.9.0
--   A. /proyeccion con 3 modos (projection_settings.mode, admin_set_projection_mode(text))
--   B. Controles compensatorios del código de 4 dígitos (validate_voter_code:
--      12 fallos/min y 50/h por IP, alerta global ≥ 60 fallos/min) y svc_taken_code_hashes()
-- Contrato: ARCHITECTURE.md §7.7, §12.3, §12.4
-- Ejecutar:  npx supabase test db        (requiere `supabase start` / Docker)
-- Todo corre dentro de una transacción que se revierte al final.
-- =====================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(42);

-- ---------------------------------------------------------------------
-- Datos base (como postgres)
-- ---------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000006a1', 'admin-modes@test.local'),
  ('00000000-0000-4000-8000-0000000006a2', 'no-admin-modes@test.local');
insert into public.admin_users (user_id, full_name, role)
values ('00000000-0000-4000-8000-0000000006a1', 'Admin Modos', 'owner');

-- Grupo con código de 4 dígitos (el servidor solo ve el HMAC; el formato lo valida la Edge Function).
insert into public.voter_groups (id, name, votes_allowed, code_hash) values
  ('00000000-0000-4000-8000-0000000006c1', '[MC] Grupo 0482', 2,
   encode(extensions.hmac('voter-code:v1:0482', 'test-secret', 'sha256'), 'hex'));

-- Claves de rate limit (HMAC de IPs ficticias) y hashes inexistentes.
do $do$ begin
  perform set_config('test.ip_a', encode(extensions.hmac('login-ip:198.51.100.1', 'test-secret', 'sha256'), 'hex'), true);
  perform set_config('test.ip_b', encode(extensions.hmac('login-ip:198.51.100.2', 'test-secret', 'sha256'), 'hex'), true);
  perform set_config('test.ip_c', encode(extensions.hmac('login-ip:198.51.100.3', 'test-secret', 'sha256'), 'hex'), true);
  perform set_config('test.ip_d', encode(extensions.hmac('login-ip:198.51.100.4', 'test-secret', 'sha256'), 'hex'), true);
  perform set_config('test.good', encode(extensions.hmac('voter-code:v1:0482', 'test-secret', 'sha256'), 'hex'), true);
  perform set_config('test.bad', encode(extensions.hmac('voter-code:v1:9137', 'test-secret', 'sha256'), 'hex'), true);
end $do$;

-- =====================================================================
-- A. Modos de proyección
-- =====================================================================
select ok(exists(select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'projection_settings' and column_name = 'mode'
                    and is_nullable = 'NO' and column_default like '%agenda%'),
  'projection_settings.mode existe, NOT NULL y por defecto agenda');
select ok(exists(select 1 from pg_attribute
                  where attrelid = 'public.projection_settings'::regclass and attname = 'show_voting' and attgenerated = 's'),
  'show_voting es columna GENERADA (mode = voting)');
select ok(not exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.proname = 'admin_set_projection_mode'
                        and pg_get_function_identity_arguments(p.oid) = 'p_show_voting boolean'),
  'la firma booleana antigua de admin_set_projection_mode ya no existe');
select ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'admin_set_projection_mode'
                    and pg_get_function_identity_arguments(p.oid) = 'p_mode text' and p.prosecdef),
  'admin_set_projection_mode(p_mode text) existe y es SECURITY DEFINER');
select ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'admin_set_projection_mode'
                    and p.proconfig @> array['search_path=public, pg_temp']),
  'admin_set_projection_mode fija search_path = public, pg_temp');
select ok(exists(select 1 from pg_trigger where tgname = 'projection_settings_broadcast' and not tgisinternal),
  'projection_settings sigue emitiendo el aviso Realtime projection_state');
select ok(pg_get_functiondef('app_private.tg_broadcast_projection_state()'::regprocedure) like '%''mode''%',
  'el aviso Realtime projection_state incluye mode');
select throws_ok($$ update public.projection_settings set mode = 'pantalla' where id = 1 $$,
  '23514', null, 'CHECK: mode solo admite agenda | voting | floor_queue');
select throws_ok($$ update public.projection_settings set show_voting = true where id = 1 $$,
  '428C9', null, 'show_voting no se escribe directamente (generada)');
select ok(has_function_privilege('authenticated', 'public.admin_set_projection_mode(text)', 'execute')
          and not has_function_privilege('anon', 'public.admin_set_projection_mode(text)', 'execute'),
  'admin_set_projection_mode: EXECUTE solo para authenticated');

-- Admin recorre los 3 modos
do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000006a1","role":"authenticated"}', true); end $do$;
set local role authenticated;
select is(public.admin_set_projection_mode('voting') ->> 'mode', 'voting', 'admin → voting');
select is(public.get_projection_state() ->> 'show_voting', 'true', 'voting ⇒ show_voting = true');
select is(public.admin_set_projection_mode('floor_queue') ->> 'mode', 'floor_queue', 'admin → floor_queue');
select is(public.get_projection_state() ->> 'mode', 'floor_queue', 'get_projection_state() refleja floor_queue');
select is(public.get_projection_state() ->> 'show_voting', 'false', 'floor_queue ⇒ show_voting = false');
select ok(public.get_projection_state() ? 'active_agenda_item', 'get_projection_state() conserva active_agenda_item');
select throws_ok($$ select public.admin_set_projection_mode('pantalla') $$,
  'P0001', 'INVALID_PROJECTION_MODE', 'modo desconocido → INVALID_PROJECTION_MODE');
select throws_ok($$ select public.admin_set_projection_mode(null) $$,
  'P0001', 'INVALID_PROJECTION_MODE', 'modo NULL → INVALID_PROJECTION_MODE');
select throws_ok($$ update public.projection_settings set mode = 'voting' $$,
  '42501', null, 'ni un admin escribe la tabla directamente');
select is(public.admin_set_projection_mode('agenda') ->> 'show_voting', 'false', 'admin → agenda');
reset role;

do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000006a2","role":"authenticated"}', true); end $do$;
set local role authenticated;
select throws_ok($$ select public.admin_set_projection_mode('voting') $$,
  'P0001', 'NOT_ADMIN', 'autenticado sin admin_users activo → NOT_ADMIN');
reset role;

set local role anon;
select throws_ok($$ select public.admin_set_projection_mode('voting') $$,
  '42501', null, 'anon no puede cambiar el modo');
select is(public.get_projection_state() ->> 'mode', 'agenda', 'anon lee el modo vía get_projection_state()');
select throws_ok($$ select * from public.projection_settings $$,
  '42501', null, 'anon no lee la tabla projection_settings');
reset role;

select is((select array_agg(details ->> 'mode' order by details ->> 'mode')::text from public.audit_log
            where action = 'projection_mode' and actor_id = '00000000-0000-4000-8000-0000000006a1'),
  '{agenda,floor_queue,voting}', 'cada cambio de modo queda en audit_log con el modo (3 cambios)');

-- =====================================================================
-- B. Código de 4 dígitos: controles compensatorios
-- =====================================================================
select ok(has_function_privilege('service_role', 'public.validate_voter_code(text, text)', 'execute')
          and not has_function_privilege('anon', 'public.validate_voter_code(text, text)', 'execute')
          and not has_function_privilege('authenticated', 'public.validate_voter_code(text, text)', 'execute'),
  'validate_voter_code: EXECUTE solo para service_role');
select ok(has_function_privilege('service_role', 'public.svc_taken_code_hashes()', 'execute')
          and not has_function_privilege('anon', 'public.svc_taken_code_hashes()', 'execute')
          and not has_function_privilege('authenticated', 'public.svc_taken_code_hashes()', 'execute'),
  'svc_taken_code_hashes: EXECUTE solo para service_role');

set local role service_role;
select ok(current_setting('test.good') = any(public.svc_taken_code_hashes()),
  'svc_taken_code_hashes() incluye el hash del grupo 0482');
select is(public.validate_voter_code(current_setting('test.good'), current_setting('test.ip_a')) ->> 'ok', 'true',
  'login válido con el código de 4 dígitos');

-- 11 fallos desde la IP A: aún no bloquea; un código válido sigue entrando.
do $do$ begin
  for i in 1..11 loop
    perform public.validate_voter_code(current_setting('test.bad'), current_setting('test.ip_a'));
  end loop;
end $do$;
select is(public.validate_voter_code(current_setting('test.good'), current_setting('test.ip_a')) ->> 'ok', 'true',
  'con 11 fallos/min la IP todavía puede ingresar un código válido');
select is(public.validate_voter_code(current_setting('test.bad'), current_setting('test.ip_a')) ->> 'error', 'INVALID_CODE',
  'el fallo #12 todavía responde INVALID_CODE');
select is(public.validate_voter_code(current_setting('test.bad'), current_setting('test.ip_a')) ->> 'error', 'RATE_LIMITED',
  'tras 12 fallos/min la IP queda RATE_LIMITED');
select is(public.validate_voter_code(current_setting('test.good'), current_setting('test.ip_a')) ->> 'error', 'RATE_LIMITED',
  'el bloqueo por IP aplica incluso a un código válido');
select ok((public.validate_voter_code(current_setting('test.bad'), current_setting('test.ip_a')) ->> 'retry_after')::int between 1 and 60,
  'RATE_LIMITED informa retry_after (1–60 s)');
select is(public.validate_voter_code(current_setting('test.good'), current_setting('test.ip_b')) ->> 'ok', 'true',
  'otra IP no se ve afectada');
reset role;

-- Límite por hora: 50 fallos repartidos en minutos anteriores (IP C).
insert into public.voter_login_attempts (bucket_key, window_start, attempts) values
  (current_setting('test.ip_c'), date_trunc('minute', now()) - interval '10 minutes', 25),
  (current_setting('test.ip_c'), date_trunc('minute', now()) - interval '40 minutes', 25);
set local role service_role;
select is(public.validate_voter_code(current_setting('test.good'), current_setting('test.ip_c')) ->> 'error', 'RATE_LIMITED',
  'tras 50 fallos/hora la IP queda RATE_LIMITED');
select ok((public.validate_voter_code(current_setting('test.good'), current_setting('test.ip_c')) ->> 'retry_after')::int > 60,
  'el bloqueo horario informa un retry_after mayor a 1 minuto');
reset role;

-- Alerta global: ≥ 60 fallos en el minuto entre todas las IPs → 1 fila en audit_log, sin bloqueo global.
delete from public.audit_log where action = 'voter_login.failure_spike' and created_at >= date_trunc('minute', now());
insert into public.voter_login_attempts as a (bucket_key, window_start, attempts)
values (current_setting('test.ip_d'), date_trunc('minute', now()), 10)
on conflict (bucket_key, window_start) do update set attempts = a.attempts + excluded.attempts;
-- Relleno de otras IPs hasta superar el umbral global (aunque staging ya tenga fallos en este minuto).
insert into public.voter_login_attempts (bucket_key, window_start, attempts)
select encode(extensions.hmac('login-ip:203.0.113.' || g, 'test-secret', 'sha256'), 'hex'), date_trunc('minute', now()), 5
  from generate_series(1, 9) g;
set local role service_role;
select is(public.validate_voter_code(current_setting('test.bad'), current_setting('test.ip_d')) ->> 'error', 'INVALID_CODE',
  'con muchos fallos globales cada IP sigue con su propio límite (sin bloqueo global)');
reset role;
select is((select count(*)::int from public.audit_log
            where action = 'voter_login.failure_spike' and created_at >= date_trunc('minute', now())), 1,
  'superar 60 fallos/min globales registra la alerta voter_login.failure_spike');
set local role service_role;
select is(public.validate_voter_code(current_setting('test.good'), current_setting('test.ip_d')) ->> 'ok', 'true',
  'durante la alerta global un código válido entra sin bloqueo');
do $do$ begin perform public.validate_voter_code(current_setting('test.bad'), current_setting('test.ip_b')); end $do$;
reset role;
select is((select count(*)::int from public.audit_log
            where action = 'voter_login.failure_spike' and created_at >= date_trunc('minute', now())), 1,
  'la alerta global se registra una sola vez por minuto');
select ok((select (details ->> 'failures')::int >= 60 and (details ->> 'threshold')::int = 60 from public.audit_log
            where action = 'voter_login.failure_spike' and created_at >= date_trunc('minute', now()) limit 1),
  'la alerta registra el conteo de fallos y el umbral (sin IPs ni códigos)');

select * from finish();
rollback;
