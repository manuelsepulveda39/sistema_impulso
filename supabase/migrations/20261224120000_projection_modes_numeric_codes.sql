-- =====================================================================
-- Sistema IMPULSO · Migración 12 · v0.9.0
-- Contrato: ARCHITECTURE.md §7.6, §7.7, §12.3, §12.4
--
--   A. /proyeccion con 3 modos: projection_settings.mode ∈ agenda | voting | floor_queue.
--      show_voting pasa a ser columna GENERADA (mode = 'voting'): nunca se desincroniza.
--      Firma única admin_set_projection_mode(p_mode text) (se retira la booleana).
--   B. Códigos de grupo de 4 dígitos: controles compensatorios en validate_voter_code
--      (12 fallos/min y 50/h por IP, alerta global en audit_log a partir de 60 fallos/min
--      entre todas las IPs, sin bloqueo global) y svc_taken_code_hashes() para que la
--      Edge Function descarte de entrada los códigos ya usados.
-- =====================================================================

-- ---------------------------------------------------------------------
-- A. Modo de proyección
-- ---------------------------------------------------------------------
alter table public.projection_settings
  add column mode text not null default 'agenda'
  check (mode in ('agenda', 'voting', 'floor_queue'));

update public.projection_settings
   set mode = case when show_voting then 'voting' else 'agenda' end;

-- El trigger de aviso lee show_voting: se recrea después de cambiar la columna.
drop trigger projection_settings_broadcast on public.projection_settings;
alter table public.projection_settings drop column show_voting;
alter table public.projection_settings
  add column show_voting boolean generated always as (mode = 'voting') stored;

comment on table public.projection_settings is
  'Fila única: qué muestra /proyeccion. mode = agenda (Orden del día) | voting (Votaciones) | floor_queue (Orden de la palabra). show_voting = (mode = ''voting''), generada. Solo vía RPC.';

create or replace function app_private.tg_broadcast_projection_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.broadcast('projection_state', jsonb_build_object(
    'mode', new.mode,
    'show_voting', new.show_voting,
    'updated_at', new.updated_at));
  return null;
end;
$$;

create trigger projection_settings_broadcast
  after update on public.projection_settings
  for each row execute function app_private.tg_broadcast_projection_state();

create or replace function public.get_projection_state()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'mode', coalesce(s.mode, 'agenda'),
    'show_voting', coalesce(s.mode = 'voting', false),
    'updated_at', s.updated_at,
    'active_agenda_item', (
      select jsonb_build_object(
               'id', a.id, 'title', a.title, 'description', a.description,
               'start_label', a.start_label, 'status', a.status,
               'display_order', a.display_order, 'updated_at', a.updated_at)
        from public.agenda_items a
       where a.status = 'in_progress'
       limit 1))
    from (select 1) one
    left join public.projection_settings s on s.id = 1;
$$;

drop function public.admin_set_projection_mode(boolean);

create or replace function public.admin_set_projection_mode(p_mode text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.projection_settings;
begin
  perform app_private.assert_admin();
  if p_mode is null or p_mode not in ('agenda', 'voting', 'floor_queue') then
    raise exception 'INVALID_PROJECTION_MODE' using errcode = 'P0001';
  end if;

  insert into public.projection_settings (id, mode, updated_at)
  values (1, p_mode, now())
  on conflict (id) do update set mode = excluded.mode, updated_at = excluded.updated_at
  returning * into v_row;

  perform app_private.audit('projection_mode', 'projection_settings', null, jsonb_build_object('mode', p_mode));
  return jsonb_build_object('mode', v_row.mode, 'show_voting', v_row.show_voting, 'updated_at', v_row.updated_at);
end;
$$;

revoke all on function public.get_projection_state() from public, anon, authenticated;
grant execute on function public.get_projection_state() to anon, authenticated;
revoke all on function public.admin_set_projection_mode(text) from public, anon, authenticated;
grant execute on function public.admin_set_projection_mode(text) to authenticated;

-- ---------------------------------------------------------------------
-- B. Códigos de 4 dígitos: controles compensatorios
-- ---------------------------------------------------------------------
-- Suma global de fallos del minuto actual (solo se consulta en la rama de FALLO).
create index if not exists voter_login_attempts_window_idx on public.voter_login_attempts (window_start);

create or replace function public.validate_voter_code(p_code_hash text, p_rate_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- v0.9.0 · Códigos de 4 dígitos (10.000 combinaciones): límites más estrictos por IP,
  -- equilibrados para un Wi-Fi compartido de auditorio (§12.4). Plan B: datos móviles.
  c_max_failures_per_minute constant int := 12;
  c_max_failures_per_hour   constant int := 50;
  -- Umbral de alerta global (todas las IPs). Solo registra en audit_log: NO bloquea.
  c_global_alert_per_minute constant int := 60;
  c_session_ttl             constant interval := interval '14 hours';

  v_minute       timestamptz := date_trunc('minute', now());
  v_fail_minute  int;
  v_fail_hour    int;
  v_oldest       timestamptz;
  v_global       int;
  v_group        record;
  v_token        text;
  v_expires_at   timestamptz;
begin
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$'
     or p_rate_key is null or p_rate_key !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_REQUEST' using errcode = 'P0001';
  end if;

  -- 1. Rate limit por IP (solo cuentan intentos fallidos).
  select coalesce(sum(a.attempts) filter (where a.window_start = v_minute), 0),
         coalesce(sum(a.attempts), 0),
         min(a.window_start)
    into v_fail_minute, v_fail_hour, v_oldest
    from public.voter_login_attempts a
   where a.bucket_key = p_rate_key
     and a.window_start > v_minute - interval '1 hour';

  if v_fail_minute >= c_max_failures_per_minute then
    return jsonb_build_object('ok', false, 'error', 'RATE_LIMITED',
      'retry_after', greatest(1, ceil(extract(epoch from (v_minute + interval '1 minute' - now())))::int));
  end if;
  if v_fail_hour >= c_max_failures_per_hour then
    return jsonb_build_object('ok', false, 'error', 'RATE_LIMITED',
      'retry_after', greatest(1, ceil(extract(epoch from (v_oldest + interval '61 minutes' - now())))::int));
  end if;

  -- 2. Búsqueda del grupo por hash.
  select g.id, g.name, g.votes_allowed, g.is_active, g.code_version
    into v_group
    from public.voter_groups g
   where g.code_hash = p_code_hash;

  if not found then
    insert into public.voter_login_attempts as a (bucket_key, window_start, attempts)
    values (p_rate_key, v_minute, 1)
    on conflict (bucket_key, window_start) do update set attempts = a.attempts + 1;

    -- Alerta global (posible barrido distribuido): una sola fila de auditoría por minuto.
    select coalesce(sum(a.attempts), 0) into v_global
      from public.voter_login_attempts a
     where a.window_start = v_minute;
    if v_global >= c_global_alert_per_minute
       and not exists (select 1 from public.audit_log l
                        where l.action = 'voter_login.failure_spike' and l.created_at >= v_minute) then
      perform app_private.audit('voter_login.failure_spike', 'voter_login_attempts', null,
        jsonb_build_object('minute', v_minute, 'failures', v_global, 'threshold', c_global_alert_per_minute));
    end if;

    -- Limpieza oportunista de ventanas viejas.
    if random() < 0.02 then
      delete from public.voter_login_attempts where window_start < now() - interval '2 hours';
    end if;

    return jsonb_build_object('ok', false, 'error', 'INVALID_CODE');
  end if;

  if not v_group.is_active then
    return jsonb_build_object('ok', false, 'error', 'GROUP_INACTIVE');
  end if;

  -- 3. Sesión opaca (el token en claro solo se devuelve aquí, una vez).
  v_token      := encode(extensions.gen_random_bytes(32), 'hex');
  v_expires_at := now() + c_session_ttl;

  insert into public.voter_sessions (voter_group_id, token_hash, code_version, expires_at)
  values (v_group.id, app_private.hash_token(v_token), v_group.code_version, v_expires_at);

  return jsonb_build_object(
    'ok', true,
    'session_token', v_token,
    'group_name', v_group.name,
    'votes_allowed', v_group.votes_allowed,
    'expires_at', v_expires_at
  );
end;
$$;

-- Hashes ya asignados (sin nombres ni ids): la Edge Function los excluye al generar
-- códigos nuevos. Sin el CODE_HMAC_SECRET un hash no revela el código.
create or replace function public.svc_taken_code_hashes()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(g.code_hash), '{}') from public.voter_groups g;
$$;

revoke all on function public.validate_voter_code(text, text) from public, anon, authenticated;
grant execute on function public.validate_voter_code(text, text) to service_role;
revoke all on function public.svc_taken_code_hashes() from public, anon, authenticated;
grant execute on function public.svc_taken_code_hashes() to service_role;

revoke all on all functions in schema app_private from public, anon, authenticated, service_role;
-- Validadores de projects usados en CHECK (migración 10): el rol que escribe necesita EXECUTE.
grant execute on function app_private.valid_project_leaders(jsonb)  to authenticated;
grant execute on function app_private.valid_project_contacts(jsonb) to authenticated;
