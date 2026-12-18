-- =====================================================================
-- Sistema IMPULSO · Migración 04 · RPCs de administración y de servicio
-- Contrato: ARCHITECTURE.md §7.7, §9.2, §10.4
--
--   public.admin_*  → usuario autenticado con fila activa en admin_users.
--   public.svc_*    → SOLO service_role (Edge Function admin-manage-group-code),
--                     porque requieren el HMAC calculado con CODE_HMAC_SECRET.
-- =====================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users au
     where au.user_id = (select auth.uid())
       and au.is_active
  );
$$;

create or replace function app_private.assert_admin()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'NOT_ADMIN' using errcode = 'P0001';
  end if;
end;
$$;

-- Suma de cupos efectivos de grupos activos (denominador "X de Y").
create or replace function app_private.compute_votes_enabled(p_max_votes_per_group int)
returns int
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(app_private.effective_quota(g.votes_allowed, p_max_votes_per_group)), 0)::int
    from public.voter_groups g
   where g.is_active;
$$;

-- ---------------------------------------------------------------------
-- Ciclo de vida de preguntas
-- ---------------------------------------------------------------------
create or replace function public.admin_open_question(p_question_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q        record;
  v_snapshot int;
begin
  perform app_private.assert_admin();

  select q.id, q.status, q.max_votes_per_group into v_q
    from public.questions q where q.id = p_question_id
     for update;
  if not found then
    raise exception 'QUESTION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_q.status <> 'draft' then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001';
  end if;
  if (select count(*) from public.question_options o where o.question_id = p_question_id) < 2 then
    raise exception 'QUESTION_NEEDS_OPTIONS' using errcode = 'P0001',
      detail = 'Se requieren al menos 2 opciones para abrir la votación.';
  end if;
  if app_private.voting_in_progress() then
    raise exception 'ANOTHER_QUESTION_OPEN' using errcode = 'P0001';
  end if;

  -- Congela grupos/cupos mientras se calcula el snapshot (no bloquea votos:
  -- SELECT ... FOR UPDATE toma ROW SHARE, compatible con SHARE).
  lock table public.voter_groups in share mode;
  v_snapshot := app_private.compute_votes_enabled(v_q.max_votes_per_group);
  if v_snapshot = 0 then
    raise exception 'NO_ACTIVE_GROUPS' using errcode = 'P0001';
  end if;

  update public.questions
     set status = 'open',
         opened_at = now(),
         total_votes_enabled_snapshot = v_snapshot
   where id = p_question_id;

  perform app_private.audit('question.open', 'questions', p_question_id,
    jsonb_build_object('votes_enabled', v_snapshot));

  return jsonb_build_object('id', p_question_id, 'status', 'open', 'votes_enabled', v_snapshot);
end;
$$;

create or replace function public.admin_close_question(p_question_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q         record;
  v_snapshot  int;
  v_votes     int;
begin
  perform app_private.assert_admin();

  -- FOR UPDATE espera a que terminen los cast_vote en curso (FOR SHARE).
  select q.id, q.status, q.max_votes_per_group into v_q
    from public.questions q where q.id = p_question_id
     for update;
  if not found then
    raise exception 'QUESTION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_q.status <> 'open' then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001';
  end if;

  lock table public.voter_groups in share mode;
  v_snapshot := app_private.compute_votes_enabled(v_q.max_votes_per_group);

  update public.questions
     set status = 'closed',
         closed_at = now(),
         total_votes_enabled_snapshot = v_snapshot
   where id = p_question_id;

  select count(*)::int into v_votes from public.ballot_receipts r where r.question_id = p_question_id;

  perform app_private.audit('question.close', 'questions', p_question_id,
    jsonb_build_object('votes_cast', v_votes, 'votes_enabled', v_snapshot));

  return jsonb_build_object('id', p_question_id, 'status', 'closed',
                            'votes_cast', v_votes, 'votes_enabled', v_snapshot);
end;
$$;

create or replace function public.admin_set_results_visible(p_question_id uuid, p_visible boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  perform app_private.assert_admin();
  if p_visible is null then
    raise exception 'INVALID_REQUEST' using errcode = 'P0001';
  end if;

  select q.status into v_status from public.questions q where q.id = p_question_id for update;
  if not found then
    raise exception 'QUESTION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_status <> 'closed' then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001',
      detail = 'Solo se revelan resultados de preguntas cerradas.';
  end if;

  update public.questions set results_visible = p_visible where id = p_question_id;

  perform app_private.audit(
    case when p_visible then 'question.reveal' else 'question.hide' end,
    'questions', p_question_id);

  return jsonb_build_object('id', p_question_id, 'results_visible', p_visible);
end;
$$;

create or replace function public.admin_archive_question(p_question_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  perform app_private.assert_admin();

  select q.status into v_status from public.questions q where q.id = p_question_id for update;
  if not found then
    raise exception 'QUESTION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_status not in ('draft', 'closed') then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001',
      detail = 'Cierra la votación antes de archivarla.';
  end if;

  update public.questions
     set status = 'archived', results_visible = false
   where id = p_question_id;

  perform app_private.audit('question.archive', 'questions', p_question_id,
    jsonb_build_object('reason', left(coalesce(p_reason, ''), 500)));

  return jsonb_build_object('id', p_question_id, 'status', 'archived');
end;
$$;

-- ---------------------------------------------------------------------
-- Monitoreo y resultados para admin
-- ---------------------------------------------------------------------
-- Participación en vivo (sin conteos por opción): qué grupos han votado y cuánto.
create or replace function public.admin_get_live_participation()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app_private.assert_admin();

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', q.id,
             'title', q.title,
             'opened_at', q.opened_at,
             'votes_enabled', q.total_votes_enabled_snapshot,
             'votes_cast', (select count(*) from public.ballot_receipts r where r.question_id = q.id),
             'groups', (
               select coalesce(jsonb_agg(jsonb_build_object(
                        'id', g.id,
                        'name', g.name,
                        'votes_quota', app_private.effective_quota(g.votes_allowed, q.max_votes_per_group),
                        'votes_used', (select count(*) from public.ballot_receipts r
                                        where r.question_id = q.id and r.voter_group_id = g.id))
                      order by g.name), '[]'::jsonb)
                 from public.voter_groups g
                where g.is_active)
           ) order by q.opened_at), '[]'::jsonb)
      from public.questions q
     where q.status = 'open'
  );
end;
$$;

-- Resultados completos para el acta: solo preguntas ya cerradas o archivadas.
create or replace function public.admin_get_question_results(p_question_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q record;
begin
  perform app_private.assert_admin();

  select q.id, q.title, q.status, q.results_visible, q.total_votes_enabled_snapshot,
         q.opened_at, q.closed_at
    into v_q
    from public.questions q where q.id = p_question_id;
  if not found then
    raise exception 'QUESTION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_q.status not in ('closed', 'archived') then
    raise exception 'QUESTION_NOT_CLOSED' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'id', v_q.id,
    'title', v_q.title,
    'status', v_q.status,
    'results_visible', v_q.results_visible,
    'opened_at', v_q.opened_at,
    'closed_at', v_q.closed_at,
    'votes_enabled', v_q.total_votes_enabled_snapshot,
    'votes_cast', (select count(*) from public.ballot_receipts r where r.question_id = v_q.id),
    'options', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', o.id, 'label', o.label, 'image_path', o.image_path,
               'display_order', o.display_order,
               'votes', (select count(*) from public.votes v
                          where v.question_id = o.question_id and v.option_id = o.id))
             order by o.display_order, o.created_at), '[]'::jsonb)
        from public.question_options o where o.question_id = v_q.id)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Grupos y sesiones
-- ---------------------------------------------------------------------
create or replace function public.admin_revoke_group_sessions(p_group_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  perform app_private.assert_admin();

  update public.voter_sessions
     set revoked_at = now()
   where voter_group_id = p_group_id
     and revoked_at is null;
  get diagnostics v_count = row_count;

  perform app_private.audit('group.revoke_sessions', 'voter_groups', p_group_id,
    jsonb_build_object('revoked_sessions', v_count));
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- Reordenamiento (agenda, preguntas, opciones)
-- ---------------------------------------------------------------------
create or replace function public.admin_reorder_agenda(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.assert_admin();
  update public.agenda_items a
     set display_order = x.ord * 10
    from unnest(p_ids) with ordinality as x(id, ord)
   where a.id = x.id;
end;
$$;

create or replace function public.admin_reorder_questions(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.assert_admin();
  update public.questions q
     set display_order = x.ord * 10
    from unnest(p_ids) with ordinality as x(id, ord)
   where q.id = x.id;
end;
$$;

create or replace function public.admin_reorder_options(p_question_id uuid, p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.assert_admin();
  update public.question_options o
     set display_order = x.ord * 10
    from unnest(p_ids) with ordinality as x(id, ord)
   where o.id = x.id
     and o.question_id = p_question_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RPCs de servicio (SOLO service_role): códigos de votación
-- ---------------------------------------------------------------------
-- Rol activo del admin o NULL. Usado por la Edge Function tras validar el JWT.
create or replace function public.svc_get_active_admin(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('user_id', au.user_id, 'full_name', au.full_name, 'role', au.role)
    from public.admin_users au
   where au.user_id = p_user_id
     and au.is_active;
$$;

-- Alta atómica de uno o varios grupos. p_groups: [{name, votes_allowed, is_active?, code_hash}]
create or replace function public.svc_create_voter_groups(p_actor_id uuid, p_groups jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item       jsonb;
  v_row        public.voter_groups;
  v_out        jsonb := '[]'::jsonb;
  v_constraint text;
begin
  if p_actor_id is null
     or jsonb_typeof(p_groups) is distinct from 'array'
     or jsonb_array_length(p_groups) not between 1 and 300 then
    raise exception 'INVALID_REQUEST' using errcode = 'P0001';
  end if;

  begin
    for v_item in select e.value from jsonb_array_elements(p_groups) with ordinality as e(value, ord) order by e.ord
    loop
      insert into public.voter_groups (name, votes_allowed, is_active, code_hash)
      values (
        btrim(v_item ->> 'name'),
        (v_item ->> 'votes_allowed')::smallint,
        coalesce((v_item ->> 'is_active')::boolean, true),
        v_item ->> 'code_hash'
      )
      returning * into v_row;

      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'id', v_row.id, 'name', v_row.name,
        'votes_allowed', v_row.votes_allowed, 'is_active', v_row.is_active));
    end loop;
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'voter_groups_code_hash_key' then
        raise exception 'CODE_COLLISION' using errcode = 'P0001';
      end if;
      raise exception 'GROUP_NAME_TAKEN' using errcode = 'P0001',
        detail = coalesce(v_item ->> 'name', '');
    when not_null_violation or check_violation
      or invalid_text_representation or numeric_value_out_of_range then
      raise exception 'INVALID_REQUEST' using errcode = 'P0001',
        detail = coalesce(v_item ->> 'name', '');
  end;

  perform app_private.audit('group.create', 'voter_groups', null,
    jsonb_build_object('count', jsonb_array_length(v_out),
                       'names', (select jsonb_agg(x ->> 'name') from jsonb_array_elements(v_out) x)),
    p_actor_id);

  return v_out;
end;
$$;

-- Regenera el código: nuevo hash, code_version + 1 y revocación de sesiones.
create or replace function public.svc_regenerate_group_code(
  p_actor_id  uuid,
  p_group_id  uuid,
  p_code_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row     public.voter_groups;
  v_revoked int;
begin
  if p_actor_id is null or p_group_id is null
     or p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_REQUEST' using errcode = 'P0001';
  end if;

  begin
    update public.voter_groups
       set code_hash = p_code_hash,
           code_version = code_version + 1
     where id = p_group_id
    returning * into v_row;
  exception when unique_violation then
    raise exception 'CODE_COLLISION' using errcode = 'P0001';
  end;

  if v_row.id is null then
    raise exception 'GROUP_NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.voter_sessions
     set revoked_at = now()
   where voter_group_id = p_group_id
     and revoked_at is null;
  get diagnostics v_revoked = row_count;

  perform app_private.audit('group.regenerate_code', 'voter_groups', p_group_id,
    jsonb_build_object('code_version', v_row.code_version, 'revoked_sessions', v_revoked),
    p_actor_id);

  return jsonb_build_object(
    'id', v_row.id, 'name', v_row.name, 'votes_allowed', v_row.votes_allowed,
    'is_active', v_row.is_active, 'code_version', v_row.code_version,
    'revoked_sessions', v_revoked);
end;
$$;
