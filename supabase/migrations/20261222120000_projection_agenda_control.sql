-- =====================================================================
-- Sistema IMPULSO · Migración 08 · Control de proyección y Orden del día activo
-- Contrato: ARCHITECTURE.md §7.7, §8.2, §9.1, §11
--
--   1. agenda_items: como máximo UN punto 'in_progress' (índice único parcial)
--      y RPC atómica admin_set_active_agenda_item para cambiar de punto activo.
--   2. projection_settings (singleton): show_voting decide si /proyeccion muestra
--      el Orden del día (false) o las votaciones (true).
--      Lectura pública SOLO vía get_projection_state(); escritura SOLO vía
--      admin_set_projection_mode(). Tabla sin grants (RLS deny-by-default).
--   3. Avisos Realtime (tópico público 'impulso:public', mismo patrón
--      app_private.broadcast de la migración 06):
--        · agenda            → {active_item_id}            (cualquier cambio de agenda)
--        · projection_state  → {show_voting, updated_at}
--      Datos no sensibles: la agenda ya es pública y show_voting no revela votos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Un único punto 'in_progress'
-- ---------------------------------------------------------------------
-- Saneamiento previo: si hubiera 2+ puntos en curso, queda solo el primero
-- por display_order; los demás vuelven a 'pending'.
with ranked as (
  select id, row_number() over (order by display_order, created_at, id) as rn
    from public.agenda_items
   where status = 'in_progress'
)
update public.agenda_items a
   set status = 'pending'
  from ranked r
 where a.id = r.id
   and r.rn > 1;

create unique index agenda_items_single_active_uidx
  on public.agenda_items ((true))
  where status = 'in_progress';

comment on index public.agenda_items_single_active_uidx is
  'Máximo un punto del orden del día en curso. Cambiar de punto: admin_set_active_agenda_item().';

-- ---------------------------------------------------------------------
-- 2. Cambio atómico de punto activo
--    p_item_id NULL      → desactiva el punto en curso (pasa a p_previous_status).
--    p_item_id NOT NULL  → el anterior (si es otro) pasa a p_previous_status y
--                          p_item_id queda 'in_progress', en una sola transacción.
-- ---------------------------------------------------------------------
create or replace function public.admin_set_active_agenda_item(
  p_item_id uuid,
  p_previous_status text default 'done'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_previous uuid;
begin
  perform app_private.assert_admin();

  if p_previous_status is null or p_previous_status not in ('done', 'pending') then
    raise exception 'INVALID_PREVIOUS_STATUS' using errcode = 'P0001';
  end if;

  -- Serializa cambios concurrentes de dos admins (evita choques con el índice único).
  perform pg_advisory_xact_lock(hashtext('impulso.agenda_active'));

  if p_item_id is not null
     and not exists (select 1 from public.agenda_items a where a.id = p_item_id) then
    raise exception 'AGENDA_ITEM_NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.agenda_items a
     set status = p_previous_status
   where a.status = 'in_progress'
     and a.id is distinct from p_item_id
  returning a.id into v_previous;

  if p_item_id is not null then
    update public.agenda_items a
       set status = 'in_progress'
     where a.id = p_item_id
       and a.status <> 'in_progress';
  end if;

  perform app_private.audit(
    'agenda_set_active', 'agenda_item', p_item_id,
    jsonb_build_object('previous_item_id', v_previous, 'previous_status', p_previous_status));

  return jsonb_build_object('active_item_id', p_item_id, 'previous_item_id', v_previous);
end;
$$;

-- Aviso Realtime ante CUALQUIER cambio de la agenda (crear, editar texto, estado,
-- reordenar, eliminar). Por sentencia: un reordenamiento masivo emite un solo aviso.
create or replace function app_private.tg_broadcast_agenda()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.broadcast('agenda', jsonb_build_object(
    'active_item_id', (select a.id from public.agenda_items a where a.status = 'in_progress' limit 1)));
  return null;
end;
$$;

create trigger agenda_items_broadcast
  after insert or update or delete on public.agenda_items
  for each statement execute function app_private.tg_broadcast_agenda();

-- ---------------------------------------------------------------------
-- 3. projection_settings (singleton)
-- ---------------------------------------------------------------------
create table public.projection_settings (
  id          smallint primary key default 1 check (id = 1),
  show_voting boolean not null default false,
  updated_at  timestamptz not null default now()
);
comment on table public.projection_settings is
  'Fila única: qué muestra /proyeccion (false = Orden del día, true = votaciones). Solo vía RPC.';

insert into public.projection_settings (id, show_voting) values (1, false)
on conflict (id) do nothing;

alter table public.projection_settings enable row level security;
-- Sin políticas ni grants: nadie la lee ni escribe directamente (solo las RPC SECURITY DEFINER).
revoke all on public.projection_settings from public, anon, authenticated;

create or replace function app_private.tg_broadcast_projection_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.broadcast('projection_state', jsonb_build_object(
    'show_voting', new.show_voting,
    'updated_at', new.updated_at));
  return null;
end;
$$;

create trigger projection_settings_broadcast
  after update on public.projection_settings
  for each row execute function app_private.tg_broadcast_projection_state();

-- Lectura pública: modo de proyección + punto activo del orden del día.
create or replace function public.get_projection_state()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'show_voting', coalesce(s.show_voting, false),
    'updated_at', s.updated_at,
    'active_agenda_item', (
      select jsonb_build_object(
               'id', a.id, 'title', a.title, 'description', a.description,
               'start_label', a.start_label, 'status', a.status,
               'display_order', a.display_order, 'updated_at', a.updated_at)
        from public.agenda_items a
       where a.status = 'in_progress'
       limit 1))
  from (select 1) dummy
  left join public.projection_settings s on s.id = 1;
$$;

create or replace function public.admin_set_projection_mode(p_show_voting boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.projection_settings;
begin
  perform app_private.assert_admin();

  if p_show_voting is null then
    raise exception 'INVALID_PROJECTION_MODE' using errcode = 'P0001';
  end if;

  insert into public.projection_settings (id, show_voting, updated_at)
  values (1, p_show_voting, now())
  on conflict (id) do update
     set show_voting = excluded.show_voting,
         updated_at  = excluded.updated_at
  returning * into v_row;

  perform app_private.audit(
    'projection_mode', 'projection_settings', null,
    jsonb_build_object('show_voting', p_show_voting));

  return jsonb_build_object('show_voting', v_row.show_voting, 'updated_at', v_row.updated_at);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Exposición de funciones (deny-by-default: grants explícitos)
-- ---------------------------------------------------------------------
revoke all on function public.admin_set_active_agenda_item(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_active_agenda_item(uuid, text) to authenticated;

revoke all on function public.admin_set_projection_mode(boolean) from public, anon, authenticated;
grant execute on function public.admin_set_projection_mode(boolean) to authenticated;

revoke all on function public.get_projection_state() from public, anon, authenticated;
grant execute on function public.get_projection_state() to anon, authenticated;

revoke all on all functions in schema app_private from public, anon, authenticated, service_role;
