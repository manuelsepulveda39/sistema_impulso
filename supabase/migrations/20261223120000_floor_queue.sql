-- =====================================================================
-- Sistema IMPULSO · Migración 09 · Pedir la palabra (Fase 5)
-- Contrato: ARCHITECTURE.md §7.8, §8.4, §9.1, §9.2, §11
--
--   * floor_settings (singleton): ¿se reciben nuevas solicitudes?
--   * floor_requests: fila FIFO exacta por queue_seq (identity, sin empates).
--   * Público SIN acceso a las tablas (RLS sin grants): todo vía RPC SECURITY DEFINER.
--   * NO se bloquea voter_groups (sin contención con cast_ballot): la exclusión la
--     garantizan client_request_id UNIQUE + índices únicos parciales.
--   * Avisos Realtime (tópico público 'impulso:public', patrón app_private.broadcast):
--       · floor_queue     → {waiting_count, speaking_seq}   (cualquier cambio de la fila)
--       · floor_settings  → {is_open, updated_at}
--     Datos no sensibles: los votantes NO usan Realtime (polling 5–7 s); el admin sí.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------
create table public.floor_settings (
  id         smallint primary key default 1 check (id = 1),
  is_open    boolean not null default true,
  updated_at timestamptz not null default now()
);
comment on table public.floor_settings is
  'Fila única: si la fila de «Pedir la palabra» acepta nuevas solicitudes. Solo vía RPC.';

insert into public.floor_settings (id, is_open) values (1, true)
on conflict (id) do nothing;

create table public.floor_requests (
  id                uuid primary key default gen_random_uuid(),
  queue_seq         bigint generated always as identity unique,
  voter_group_id    uuid not null references public.voter_groups (id) on delete cascade,
  client_request_id uuid not null unique,
  status            text not null default 'waiting'
                    check (status in ('waiting', 'speaking', 'done', 'cancelled')),
  requested_at      timestamptz not null default now(),
  started_at        timestamptz,
  resolved_at       timestamptz
);
comment on table public.floor_requests is
  'Solicitudes de palabra. Orden de atención = queue_seq ASC (asignado por el servidor al insertar).';

-- Un grupo no puede tener dos turnos activos a la vez.
create unique index floor_requests_one_active_per_group_uidx
  on public.floor_requests (voter_group_id)
  where status in ('waiting', 'speaking');
-- Un solo micrófono: como máximo un turno 'speaking'.
create unique index floor_requests_single_speaking_uidx
  on public.floor_requests ((true))
  where status = 'speaking';
create index floor_requests_status_seq_idx on public.floor_requests (status, queue_seq);

alter table public.floor_settings enable row level security;
alter table public.floor_requests enable row level security;
-- Sin políticas ni grants: solo las RPC SECURITY DEFINER las leen o escriben.
revoke all on public.floor_settings, public.floor_requests from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Avisos Realtime
-- ---------------------------------------------------------------------
create or replace function app_private.tg_broadcast_floor_queue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.broadcast('floor_queue', jsonb_build_object(
    'waiting_count', (select count(*) from public.floor_requests r where r.status = 'waiting'),
    'speaking_seq', (select r.queue_seq from public.floor_requests r where r.status = 'speaking' limit 1)));
  return null;
end;
$$;

create trigger floor_requests_broadcast
  after insert or update or delete on public.floor_requests
  for each statement execute function app_private.tg_broadcast_floor_queue();

create or replace function app_private.tg_broadcast_floor_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.broadcast('floor_settings', jsonb_build_object(
    'is_open', new.is_open, 'updated_at', new.updated_at));
  return null;
end;
$$;

create trigger floor_settings_broadcast
  after update on public.floor_settings
  for each row execute function app_private.tg_broadcast_floor_settings();

-- Posición (1-based) de un turno en espera, o null si no está esperando.
create or replace function app_private.floor_position(p_request_id uuid)
returns int
language sql
stable
set search_path = ''
as $$
  select case when r.status = 'waiting' then
           (select count(*)::int from public.floor_requests w
             where w.status = 'waiting' and w.queue_seq <= r.queue_seq)
         end
    from public.floor_requests r
   where r.id = p_request_id;
$$;

create or replace function app_private.floor_request_json(p_request_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
           'id', r.id, 'queue_seq', r.queue_seq, 'status', r.status,
           'position', app_private.floor_position(r.id),
           'requested_at', r.requested_at, 'started_at', r.started_at)
    from public.floor_requests r
   where r.id = p_request_id;
$$;

-- ---------------------------------------------------------------------
-- 3. RPCs públicas
-- ---------------------------------------------------------------------

-- Estado de la fila (público). Con token válido agrega my_request / is_mine.
-- Nunca expone códigos, tokens ni ids de otros grupos.
create or replace function public.get_floor_queue_state(p_session_token text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_group_id   uuid;
  v_group_name text;
  v_valid      boolean;
  v_mine       uuid;
begin
  if p_session_token is not null then
    begin
      select s.group_id, s.group_name into v_group_id, v_group_name
        from app_private.resolve_voter_session(p_session_token) s;
      v_valid := true;
    exception when others then
      v_valid := false;
      v_group_id := null;
      v_group_name := null;
    end;
  end if;

  if v_group_id is not null then
    select r.id into v_mine
      from public.floor_requests r
     where r.voter_group_id = v_group_id and r.status in ('waiting', 'speaking');
  end if;

  return jsonb_build_object(
    'is_open', coalesce((select s.is_open from public.floor_settings s where s.id = 1), false),
    'server_now', now(),
    'session_valid', v_valid,
    'group_name', v_group_name,
    'speaking', (
      select jsonb_build_object('queue_seq', r.queue_seq, 'group_name', g.name,
                                'started_at', r.started_at, 'is_mine', r.voter_group_id = v_group_id)
        from public.floor_requests r
        join public.voter_groups g on g.id = r.voter_group_id
       where r.status = 'speaking'
       limit 1),
    'waiting_count', (select count(*)::int from public.floor_requests r where r.status = 'waiting'),
    'queue', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'position', x.position, 'queue_seq', x.queue_seq, 'group_name', x.group_name,
               'requested_at', x.requested_at, 'is_mine', x.is_mine) order by x.queue_seq), '[]'::jsonb)
        from (
          select r.queue_seq, g.name as group_name, r.requested_at,
                 coalesce(r.voter_group_id = v_group_id, false) as is_mine,
                 row_number() over (order by r.queue_seq)::int as position
            from public.floor_requests r
            join public.voter_groups g on g.id = r.voter_group_id
           where r.status = 'waiting'
        ) x),
    'my_request', case when v_mine is null then null else app_private.floor_request_json(v_mine) end
  );
end;
$$;

-- Pedir la palabra (idempotente por p_client_request_id).
create or replace function public.request_floor(p_session_token text, p_client_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_group_id   uuid;
  v_existing   public.floor_requests;
  v_id         uuid;
  v_constraint text;
begin
  select s.group_id into v_group_id from app_private.resolve_voter_session(p_session_token) s;

  if p_client_request_id is null then
    raise exception 'INVALID_REQUEST' using errcode = 'P0001';
  end if;

  -- Reintento (doble clic / corte de red): devuelve el mismo turno.
  select * into v_existing from public.floor_requests r where r.client_request_id = p_client_request_id;
  if found then
    if v_existing.voter_group_id <> v_group_id then
      raise exception 'REQUEST_ID_CONFLICT' using errcode = 'P0001';
    end if;
    return jsonb_build_object('ok', true, 'idempotent_replay', true,
                              'request', app_private.floor_request_json(v_existing.id));
  end if;

  if not coalesce((select s.is_open from public.floor_settings s where s.id = 1), false) then
    raise exception 'FLOOR_QUEUE_CLOSED' using errcode = 'P0001';
  end if;

  select r.id into v_id from public.floor_requests r
   where r.voter_group_id = v_group_id and r.status in ('waiting', 'speaking');
  if found then
    raise exception 'ALREADY_IN_QUEUE' using errcode = 'P0001',
      detail = coalesce(app_private.floor_position(v_id)::text, 'speaking');
  end if;

  begin
    insert into public.floor_requests (voter_group_id, client_request_id)
    values (v_group_id, p_client_request_id)
    returning id into v_id;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    -- Carrera con el mismo request id (otra pestaña / reintento simultáneo).
    if v_constraint = 'floor_requests_client_request_id_key' then
      select * into v_existing from public.floor_requests r where r.client_request_id = p_client_request_id;
      if v_existing.voter_group_id <> v_group_id then
        raise exception 'REQUEST_ID_CONFLICT' using errcode = 'P0001';
      end if;
      return jsonb_build_object('ok', true, 'idempotent_replay', true,
                                'request', app_private.floor_request_json(v_existing.id));
    end if;
    -- Otro dispositivo del mismo grupo ganó la carrera.
    select r.id into v_id from public.floor_requests r
     where r.voter_group_id = v_group_id and r.status in ('waiting', 'speaking');
    raise exception 'ALREADY_IN_QUEUE' using errcode = 'P0001',
      detail = coalesce(app_private.floor_position(v_id)::text, 'speaking');
  end;

  return jsonb_build_object('ok', true, 'idempotent_replay', false,
                            'request', app_private.floor_request_json(v_id));
end;
$$;

-- Cancelar el turno propio: SOLO en espera (si ya habla, lo cierra el moderador).
create or replace function public.cancel_my_floor_request(p_session_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_group_id uuid;
  v_id       uuid;
begin
  select s.group_id into v_group_id from app_private.resolve_voter_session(p_session_token) s;

  update public.floor_requests r
     set status = 'cancelled', resolved_at = now()
   where r.voter_group_id = v_group_id and r.status = 'waiting'
  returning r.id into v_id;

  if v_id is null then
    if exists (select 1 from public.floor_requests r where r.voter_group_id = v_group_id and r.status = 'speaking') then
      raise exception 'FLOOR_ALREADY_SPEAKING' using errcode = 'P0001';
    end if;
    raise exception 'NO_ACTIVE_FLOOR_REQUEST' using errcode = 'P0001';
  end if;

  return jsonb_build_object('ok', true, 'cancelled_id', v_id);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. RPCs de administración
-- ---------------------------------------------------------------------
create or replace function public.admin_get_floor_queue()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'America/Bogota') at time zone 'America/Bogota';
begin
  perform app_private.assert_admin();
  return jsonb_build_object(
    'is_open', coalesce((select s.is_open from public.floor_settings s where s.id = 1), false),
    'settings_updated_at', (select s.updated_at from public.floor_settings s where s.id = 1),
    'server_now', now(),
    'speaking', (
      select jsonb_build_object('id', r.id, 'queue_seq', r.queue_seq, 'group_name', g.name,
                                'requested_at', r.requested_at, 'started_at', r.started_at)
        from public.floor_requests r
        join public.voter_groups g on g.id = r.voter_group_id
       where r.status = 'speaking'
       limit 1),
    'waiting', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', x.id, 'queue_seq', x.queue_seq, 'position', x.position,
               'group_name', x.group_name, 'requested_at', x.requested_at) order by x.queue_seq), '[]'::jsonb)
        from (
          select r.id, r.queue_seq, g.name as group_name, r.requested_at,
                 row_number() over (order by r.queue_seq)::int as position
            from public.floor_requests r
            join public.voter_groups g on g.id = r.voter_group_id
           where r.status = 'waiting'
        ) x),
    'history', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', h.id, 'queue_seq', h.queue_seq, 'group_name', h.group_name, 'status', h.status,
               'requested_at', h.requested_at, 'started_at', h.started_at, 'resolved_at', h.resolved_at)
               order by h.resolved_at desc nulls last, h.queue_seq desc), '[]'::jsonb)
        from (
          select r.id, r.queue_seq, g.name as group_name, r.status, r.requested_at, r.started_at, r.resolved_at
            from public.floor_requests r
            join public.voter_groups g on g.id = r.voter_group_id
           where r.status in ('done', 'cancelled')
             and coalesce(r.resolved_at, r.requested_at) >= v_day_start
           order by r.resolved_at desc nulls last, r.queue_seq desc
           limit 20
        ) h)
  );
end;
$$;

create or replace function public.admin_set_floor_open(p_is_open boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.floor_settings;
begin
  perform app_private.assert_admin();
  if p_is_open is null then
    raise exception 'INVALID_REQUEST' using errcode = 'P0001';
  end if;

  insert into public.floor_settings (id, is_open, updated_at)
  values (1, p_is_open, now())
  on conflict (id) do update set is_open = excluded.is_open, updated_at = excluded.updated_at
  returning * into v_row;

  perform app_private.audit('floor_set_open', 'floor_settings', null, jsonb_build_object('is_open', p_is_open));
  return jsonb_build_object('is_open', v_row.is_open, 'updated_at', v_row.updated_at);
end;
$$;

-- start_speaking (cierra el turno anterior en la misma transacción) | mark_done | cancel
create or replace function public.admin_advance_floor_request(p_request_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_req      public.floor_requests;
  v_previous uuid;
begin
  perform app_private.assert_admin();
  if p_action is null or p_action not in ('start_speaking', 'mark_done', 'cancel') then
    raise exception 'INVALID_FLOOR_ACTION' using errcode = 'P0001';
  end if;

  -- Serializa a los moderadores (dos admins pulsando «Dar la palabra» a la vez).
  perform pg_advisory_xact_lock(hashtext('impulso.floor_queue'));

  select * into v_req from public.floor_requests r where r.id = p_request_id for update;
  if not found then
    raise exception 'FLOOR_REQUEST_NOT_FOUND' using errcode = 'P0001';
  end if;

  if p_action = 'start_speaking' then
    if v_req.status = 'speaking' then
      return jsonb_build_object('ok', true, 'id', v_req.id, 'status', 'speaking', 'previous_id', null);
    end if;
    if v_req.status <> 'waiting' then
      raise exception 'INVALID_FLOOR_TRANSITION' using errcode = 'P0001';
    end if;
    update public.floor_requests r
       set status = 'done', resolved_at = now()
     where r.status = 'speaking'
    returning r.id into v_previous;
    update public.floor_requests r
       set status = 'speaking', started_at = now()
     where r.id = p_request_id;
  elsif p_action = 'mark_done' then
    if v_req.status <> 'speaking' then
      raise exception 'INVALID_FLOOR_TRANSITION' using errcode = 'P0001';
    end if;
    update public.floor_requests r set status = 'done', resolved_at = now() where r.id = p_request_id;
  else -- cancel
    if v_req.status not in ('waiting', 'speaking') then
      raise exception 'INVALID_FLOOR_TRANSITION' using errcode = 'P0001';
    end if;
    update public.floor_requests r set status = 'cancelled', resolved_at = now() where r.id = p_request_id;
  end if;

  perform app_private.audit('floor_' || p_action, 'floor_request', p_request_id,
                            jsonb_build_object('queue_seq', v_req.queue_seq, 'previous_id', v_previous));

  return jsonb_build_object('ok', true, 'id', p_request_id,
    'status', (select r.status from public.floor_requests r where r.id = p_request_id),
    'previous_id', v_previous);
end;
$$;

-- Nuevo bloque de debate: cancela todo lo pendiente (espera y micrófono).
create or replace function public.admin_clear_floor_queue()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count int;
begin
  perform app_private.assert_admin();
  perform pg_advisory_xact_lock(hashtext('impulso.floor_queue'));

  update public.floor_requests r
     set status = 'cancelled', resolved_at = now()
   where r.status in ('waiting', 'speaking');
  get diagnostics v_count = row_count;

  perform app_private.audit('floor_clear_queue', 'floor_requests', null, jsonb_build_object('cancelled', v_count));
  return jsonb_build_object('ok', true, 'cancelled', v_count);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Exposición de funciones (deny-by-default: grants explícitos)
-- ---------------------------------------------------------------------
revoke all on function public.get_floor_queue_state(text) from public, anon, authenticated;
grant execute on function public.get_floor_queue_state(text) to anon, authenticated;
revoke all on function public.request_floor(text, uuid) from public, anon, authenticated;
grant execute on function public.request_floor(text, uuid) to anon, authenticated;
revoke all on function public.cancel_my_floor_request(text) from public, anon, authenticated;
grant execute on function public.cancel_my_floor_request(text) to anon, authenticated;

revoke all on function public.admin_get_floor_queue() from public, anon, authenticated;
grant execute on function public.admin_get_floor_queue() to authenticated;
revoke all on function public.admin_set_floor_open(boolean) from public, anon, authenticated;
grant execute on function public.admin_set_floor_open(boolean) to authenticated;
revoke all on function public.admin_advance_floor_request(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_advance_floor_request(uuid, text) to authenticated;
revoke all on function public.admin_clear_floor_queue() from public, anon, authenticated;
grant execute on function public.admin_clear_floor_queue() to authenticated;

revoke all on all functions in schema app_private from public, anon, authenticated, service_role;
