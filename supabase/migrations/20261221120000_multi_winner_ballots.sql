-- =====================================================================
-- Sistema IMPULSO · Migración 07 · Elecciones de múltiples ganadores
-- Contrato: ARCHITECTURE.md §7.3, §9.1, §10.2 (v0.6.0)
--
-- Regla de negocio:
--   * questions.winners_count = x (≥ 1, por defecto 1).
--   * Cada voto del cupo efectivo de un grupo = 1 PAPELETA completa.
--   * En cada papeleta se eligen n candidatos DISTINTOS (no blanco), 0 ≤ n ≤ x.
--     Las x − n selecciones restantes se rellenan en servidor como
--     "Voto en blanco" (la única opción con is_blank = true de la pregunta).
--   * x = 1 sin opción blanca (Sí/No): exactamente 1 opción.
--     x = 1 con opción blanca: 1 candidato, o 0 → 1 voto en blanco.
--
-- Secreto operativo: ballot_receipts sigue sin saber QUÉ se eligió ni cuántos
-- candidatos/blancos tenía la papeleta; votes sigue sin referencia al grupo.
-- "votes_cast" (papeletas) SIEMPRE cuenta ballot_receipts, nunca filas de votes.
--
-- Retrocompatible: las filas existentes quedan con winners_count = 1 e
-- is_blank = false (mismo comportamiento que antes).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Esquema
-- ---------------------------------------------------------------------
alter table public.questions
  add column winners_count integer not null default 1
    constraint questions_winners_count_chk check (winners_count between 1 and 50);
comment on column public.questions.winners_count is
  'Cantidad de selecciones por papeleta (x). Cada voto del cupo = 1 papeleta con x selecciones (candidatos distintos + blancos automáticos).';

alter table public.question_options
  add column is_blank boolean not null default false;
comment on column public.question_options.is_blank is
  '"Voto en blanco": recibe automáticamente las x − n selecciones no usadas de cada papeleta. Máximo una por pregunta.';

-- Máximo 1 opción "Voto en blanco" por pregunta.
create unique index question_options_single_blank_uidx
  on public.question_options (question_id) where is_blank;

-- votes NO tiene (ni debe tener) ninguna restricción UNIQUE sobre
-- (question_id, option_id): una papeleta 0+5 inserta 5 filas del blanco.
do $chk$
begin
  if exists (
    select 1
      from pg_index i
     where i.indrelid = 'public.votes'::regclass
       and i.indisunique
       and not i.indisprimary
  ) then
    raise exception 'La tabla votes tiene un índice UNIQUE inesperado: revisar antes de aplicar.';
  end if;
end;
$chk$;

-- ---------------------------------------------------------------------
-- 2. Reglas de integridad (triggers): winners_count e is_blank quedan
--    bloqueados igual que el resto del contenido en cuanto hay votos, y
--    además solo se cambian en draft (afectan la validación de apertura).
-- ---------------------------------------------------------------------
create or replace function app_private.tg_questions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.results_visible then
      raise exception 'INVALID_TRANSITION' using errcode = 'P0001',
        detail = 'Las preguntas se crean en estado draft.';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status = 'open' then
      raise exception 'INVALID_TRANSITION' using errcode = 'P0001',
        detail = 'No se puede eliminar una pregunta abierta.';
    end if;
    if app_private.question_has_votes(old.id) then
      raise exception 'QUESTION_HAS_VOTES' using errcode = 'P0001',
        detail = 'La pregunta tiene votos: archívala y crea una nueva.';
    end if;
    return old;
  end if;

  -- UPDATE: transiciones permitidas
  if new.status is distinct from old.status and not (
       (old.status = 'draft'  and new.status in ('open', 'archived'))
    or (old.status = 'open'   and new.status = 'closed')
    or (old.status = 'closed' and new.status = 'archived')
  ) then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001',
      detail = format('Transición %s → %s no permitida.', old.status, new.status);
  end if;

  -- Contenido: solo editable en draft, o en open mientras no haya votos.
  if (new.title, new.description, new.allow_repeat_option, new.max_votes_per_group, new.winners_count)
     is distinct from
     (old.title, old.description, old.allow_repeat_option, old.max_votes_per_group, old.winners_count) then
    if app_private.question_has_votes(old.id) then
      raise exception 'QUESTION_HAS_VOTES' using errcode = 'P0001',
        detail = 'La pregunta tiene votos: archívala y crea una nueva.';
    end if;
    if old.status in ('closed', 'archived') then
      raise exception 'QUESTION_NOT_EDITABLE' using errcode = 'P0001';
    end if;
    -- Cupo y ganadores afectan el snapshot / la validación: solo antes de abrir.
    if old.status <> 'draft' and (
         new.max_votes_per_group is distinct from old.max_votes_per_group
      or new.winners_count       is distinct from old.winners_count) then
      raise exception 'QUESTION_NOT_EDITABLE' using errcode = 'P0001',
        detail = 'El tope de votos y la cantidad de ganadores solo se cambian en draft.';
    end if;
  end if;

  return new;
end;
$$;

create or replace function app_private.tg_question_options_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_question_id uuid := coalesce(new.question_id, old.question_id);
  v_status      text;
begin
  if tg_op = 'UPDATE' and new.question_id <> old.question_id then
    raise exception 'INVALID_OPTION' using errcode = 'P0001',
      detail = 'Una opción no puede moverse a otra pregunta.';
  end if;

  select q.status into v_status from public.questions q where q.id = v_question_id;

  -- Borrado en cascada de una pregunta draft: la pregunta ya no existe.
  if v_status is null and tg_op = 'DELETE' then
    return old;
  end if;

  if app_private.question_has_votes(v_question_id) then
    raise exception 'QUESTION_HAS_VOTES' using errcode = 'P0001';
  end if;

  if tg_op in ('INSERT', 'DELETE') and v_status <> 'draft' then
    raise exception 'QUESTION_NOT_EDITABLE' using errcode = 'P0001',
      detail = 'Las opciones solo se agregan o eliminan en draft.';
  end if;

  if tg_op = 'UPDATE' and v_status not in ('draft', 'open') then
    raise exception 'QUESTION_NOT_EDITABLE' using errcode = 'P0001';
  end if;

  -- Marcar/desmarcar "Voto en blanco" cambia la regla de la papeleta: solo en draft.
  if tg_op = 'UPDATE' and new.is_blank is distinct from old.is_blank and v_status <> 'draft' then
    raise exception 'QUESTION_NOT_EDITABLE' using errcode = 'P0001',
      detail = 'La opción "Voto en blanco" solo se cambia en draft.';
  end if;

  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Privilegios de columna para el panel admin (RLS is_admin() ya aplica)
-- ---------------------------------------------------------------------
grant insert (winners_count) on public.questions to authenticated;
grant update (winners_count) on public.questions to authenticated;
grant insert (is_blank) on public.question_options to authenticated;
grant update (is_blank) on public.question_options to authenticated;

-- ---------------------------------------------------------------------
-- 4. Apertura: validación de estructura según winners_count
-- ---------------------------------------------------------------------
create or replace function public.admin_open_question(p_question_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q          record;
  v_snapshot   int;
  v_total      int;
  v_blanks     int;
begin
  perform app_private.assert_admin();

  select q.id, q.status, q.max_votes_per_group, q.winners_count into v_q
    from public.questions q where q.id = p_question_id
     for update;
  if not found then
    raise exception 'QUESTION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_q.status <> 'draft' then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001';
  end if;

  select count(*)::int, count(*) filter (where o.is_blank)::int
    into v_total, v_blanks
    from public.question_options o
   where o.question_id = p_question_id;

  if v_q.winners_count > 1 then
    if v_blanks <> 1 then
      raise exception 'MISSING_BLANK_OPTION' using errcode = 'P0001',
        detail = 'Una elección de varios ganadores necesita exactamente una opción "Voto en blanco".';
    end if;
    if v_total - v_blanks < 1 then
      raise exception 'NOT_ENOUGH_OPTIONS' using errcode = 'P0001',
        detail = 'Se requiere al menos 1 candidato además del voto en blanco.';
    end if;
  elsif v_total < 2 then
    raise exception 'QUESTION_NEEDS_OPTIONS' using errcode = 'P0001',
      detail = 'Se requieren al menos 2 opciones para abrir la votación.';
  end if;

  if app_private.voting_in_progress() then
    raise exception 'ANOTHER_QUESTION_OPEN' using errcode = 'P0001';
  end if;

  -- Congela grupos/cupos mientras se calcula el snapshot (no bloquea votos:
  -- SELECT ... FOR UPDATE toma ROW SHARE, compatible con SHARE).
  -- El snapshot cuenta PAPELETAS habilitadas (no se multiplica por winners_count).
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
    jsonb_build_object('votes_enabled', v_snapshot, 'winners_count', v_q.winners_count));

  return jsonb_build_object('id', p_question_id, 'status', 'open', 'votes_enabled', v_snapshot,
                            'winners_count', v_q.winners_count);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Comprobante: se añade ok = true (mismo contenido; sin opciones elegidas)
-- ---------------------------------------------------------------------
create or replace function app_private.receipt_response(
  p_receipt   public.ballot_receipts,
  p_quota     int,
  p_replay    boolean
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'receipt_code', (p_receipt).receipt_code,
    'question_id', (p_receipt).question_id,
    'vote_seq', (p_receipt).vote_seq,
    'votes_allowed', p_quota,
    'votes_remaining', greatest(p_quota - (
        select count(*)::int from public.ballot_receipts r
         where r.question_id = (p_receipt).question_id
           and r.voter_group_id = (p_receipt).voter_group_id), 0),
    'submitted_at', (p_receipt).submitted_at,
    'server_time', now(),
    'idempotent_replay', p_replay
  );
$$;

-- ---------------------------------------------------------------------
-- 6. cast_ballot — UNA papeleta completa, atómica e idempotente
--    p_option_ids: candidatos distintos (nunca la opción blanca). Los
--    blancos (winners_count − n) los calcula y registra el servidor.
-- ---------------------------------------------------------------------
create or replace function public.cast_ballot(
  p_session_token     text,
  p_question_id       uuid,
  p_option_ids        uuid[],
  p_client_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids           uuid[] := coalesce(p_option_ids, '{}'::uuid[]);
  v_n             int;
  v_s             record;
  v_receipt       public.ballot_receipts;
  v_votes_allowed smallint;
  v_is_active     boolean;
  v_question      record;
  v_quota         int;
  v_used          int;
  v_valid         int;
  v_blank_count   int;
  v_blank_id      uuid;
  v_constraint    text;
begin
  if p_question_id is null or p_client_request_id is null then
    raise exception 'INVALID_REQUEST' using errcode = 'P0001';
  end if;

  -- 1. Sesión válida, no revocada, grupo activo.
  select * into v_s from app_private.resolve_voter_session(p_session_token);

  -- 2. Idempotencia (lectura rápida, sin bloqueo).
  select * into v_receipt from public.ballot_receipts where client_request_id = p_client_request_id;
  if found then
    return app_private.replay_or_conflict(v_receipt, v_s.group_id, p_question_id, v_s.votes_allowed);
  end if;

  -- 3. Serializa SOLO las peticiones concurrentes del mismo grupo.
  select g.votes_allowed, g.is_active
    into v_votes_allowed, v_is_active
    from public.voter_groups g
   where g.id = v_s.group_id
     for update;
  if not found or not v_is_active then
    raise exception 'GROUP_INACTIVE' using errcode = 'P0001';
  end if;

  -- 4. Re-verificación de idempotencia tras el bloqueo (reintentos simultáneos).
  select * into v_receipt from public.ballot_receipts where client_request_id = p_client_request_id;
  if found then
    return app_private.replay_or_conflict(v_receipt, v_s.group_id, p_question_id, v_votes_allowed);
  end if;

  -- 5. Pregunta abierta. FOR SHARE: un cierre concurrente espera a las
  --    papeletas en curso y las posteriores ven el estado ya cerrado.
  select q.id, q.status, q.max_votes_per_group, q.winners_count
    into v_question
    from public.questions q
   where q.id = p_question_id
     for share;
  if not found or v_question.status <> 'open' then
    raise exception 'QUESTION_NOT_OPEN' using errcode = 'P0001';
  end if;

  -- 6. Validación estricta de la papeleta.
  if array_position(v_ids, null) is not null then
    raise exception 'INVALID_OPTION' using errcode = 'P0001';
  end if;
  v_n := cardinality(v_ids);
  if v_n <> (select count(distinct x) from unnest(v_ids) as x) then
    raise exception 'DUPLICATE_OPTION_IN_BALLOT' using errcode = 'P0001';
  end if;
  if v_n > v_question.winners_count then
    raise exception 'TOO_MANY_SELECTIONS' using errcode = 'P0001';
  end if;
  select count(*)::int into v_valid
    from public.question_options o
   where o.question_id = p_question_id
     and o.id = any (v_ids)
     and not o.is_blank;
  if v_valid <> v_n then
    -- Opción inexistente, de otra pregunta, o la blanca enviada a mano.
    raise exception 'INVALID_OPTION' using errcode = 'P0001';
  end if;

  v_blank_count := v_question.winners_count - v_n;
  if v_blank_count > 0 then
    select o.id into v_blank_id
      from public.question_options o
     where o.question_id = p_question_id and o.is_blank;
    if not found then
      if v_question.winners_count > 1 then
        raise exception 'MISSING_BLANK_OPTION' using errcode = 'P0001';
      end if;
      raise exception 'SELECTION_REQUIRED' using errcode = 'P0001';
    end if;
  end if;

  -- 7. Cupo de papeletas.
  v_quota := app_private.effective_quota(v_votes_allowed, v_question.max_votes_per_group);

  select count(*)::int into v_used
    from public.ballot_receipts r
   where r.question_id = p_question_id and r.voter_group_id = v_s.group_id;

  if v_used >= v_quota then
    raise exception 'NO_VOTES_REMAINING' using errcode = 'P0001';
  end if;

  -- 8. Comprobante (1 fila) + selecciones anónimas (winners_count filas),
  --    todo en la misma transacción. No se actualiza questions.
  begin
    insert into public.ballot_receipts
      (question_id, voter_group_id, vote_seq, client_request_id, receipt_code)
    values
      (p_question_id, v_s.group_id, v_used + 1, p_client_request_id,
       app_private.random_string(3) || '-' || app_private.random_string(3))
    returning * into v_receipt;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'ballot_receipts_client_request_id_key' then
      select * into v_receipt from public.ballot_receipts where client_request_id = p_client_request_id;
      return app_private.replay_or_conflict(v_receipt, v_s.group_id, p_question_id, v_votes_allowed);
    end if;
    raise exception 'NO_VOTES_REMAINING' using errcode = 'P0001';
  end;

  insert into public.votes (question_id, option_id, created_at)
  select p_question_id, x, date_trunc('hour', now(), 'UTC')
    from unnest(v_ids) as x
  union all
  select p_question_id, v_blank_id, date_trunc('hour', now(), 'UTC')
    from generate_series(1, v_blank_count)
   where v_blank_count > 0;

  -- 9. Respuesta: solo datos del comprobante (nunca las opciones ni blancos).
  return app_private.receipt_response(v_receipt, v_quota, false);
end;
$$;

-- ---------------------------------------------------------------------
-- 7. cast_vote — compatibilidad defensiva (clientes con caché viejo)
--    · winners_count > 1 → USE_CAST_BALLOT (evita papeletas incompletas).
--    · winners_count = 1 → delega en cast_ballot (la opción blanca → '{}').
-- ---------------------------------------------------------------------
create or replace function public.cast_vote(
  p_session_token     text,
  p_question_id       uuid,
  p_option_id         uuid,
  p_client_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_winners  int;
  v_is_blank boolean;
begin
  if p_question_id is null or p_option_id is null or p_client_request_id is null then
    raise exception 'INVALID_REQUEST' using errcode = 'P0001';
  end if;

  select q.winners_count into v_winners from public.questions q where q.id = p_question_id;
  if found and v_winners > 1 then
    raise exception 'USE_CAST_BALLOT' using errcode = 'P0001';
  end if;

  select o.is_blank into v_is_blank
    from public.question_options o
   where o.id = p_option_id and o.question_id = p_question_id;

  return public.cast_ballot(
    p_session_token,
    p_question_id,
    case when coalesce(v_is_blank, false) then '{}'::uuid[] else array[p_option_id] end,
    p_client_request_id);
end;
$$;

-- ---------------------------------------------------------------------
-- 8. get_voter_context — expone winners_count e is_blank
-- ---------------------------------------------------------------------
create or replace function public.get_voter_context(p_session_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s         record;
  v_questions jsonb;
begin
  select * into v_s from app_private.resolve_voter_session(p_session_token);

  update public.voter_sessions
     set last_seen_at = now()
   where id = v_s.session_id
     and (last_seen_at is null or last_seen_at < now() - interval '5 minutes');

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', q.id,
           'title', q.title,
           'description', q.description,
           'allow_repeat_option', q.allow_repeat_option,
           'winners_count', q.winners_count,
           'votes_quota', k.quota,
           'votes_used', u.used,
           'votes_remaining', greatest(k.quota - u.used, 0),
           'options', (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'id', o.id,
                      'label', o.label,
                      'image_path', o.image_path,
                      'display_order', o.display_order,
                      'is_blank', o.is_blank)
                    order by o.is_blank, o.display_order, o.created_at), '[]'::jsonb)
               from public.question_options o
              where o.question_id = q.id)
         ) order by q.display_order, q.opened_at), '[]'::jsonb)
    into v_questions
    from public.questions q
    cross join lateral (
      select app_private.effective_quota(v_s.votes_allowed, q.max_votes_per_group) as quota
    ) k
    cross join lateral (
      select count(*)::int as used
        from public.ballot_receipts r
       where r.question_id = q.id and r.voter_group_id = v_s.group_id
    ) u
   where q.status = 'open';

  return jsonb_build_object(
    'group_name', v_s.group_name,
    'votes_allowed', v_s.votes_allowed,
    'session_expires_at', v_s.expires_at,
    'open_questions', v_questions,
    'server_time', now()
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 9. get_results_summary — papeletas vs. selecciones
-- REGLA CRÍTICA (sin cambios): conteos por opción y selections_cast SOLO
-- salen si status = 'closed' y results_visible = true.
--   votes_cast      → papeletas emitidas (ballot_receipts)
--   votes_enabled   → papeletas habilitadas (snapshot)
--   selections_cast → filas de votes (= votes_cast × winners_count), solo publicada
-- Orden publicado: candidatos por votos DESC, "Voto en blanco" siempre al final.
-- ---------------------------------------------------------------------
create or replace function public.get_results_summary(p_question_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(s.item order by s.display_order, s.opened_at nulls last), '[]'::jsonb)
  from (
    select q.display_order,
           q.opened_at,
           jsonb_build_object(
             'id', q.id,
             'title', q.title,
             'description', q.description,
             'status', q.status,
             'results_visible', (q.status = 'closed' and q.results_visible),
             'winners_count', q.winners_count,
             'opened_at', q.opened_at,
             'closed_at', q.closed_at,
             'votes_cast', p.votes_cast,
             'votes_enabled', q.total_votes_enabled_snapshot,
             'groups_voted', p.groups_voted,
             'options', o.options
           )
           || case when q.status = 'closed' and q.results_visible then
                jsonb_build_object('selections_cast', (
                  select count(*)::int from public.votes v where v.question_id = q.id))
              else '{}'::jsonb end
           as item
      from public.questions q
      cross join lateral (
        select count(*)::int as votes_cast,
               count(distinct r.voter_group_id)::int as groups_voted
          from public.ballot_receipts r
         where r.question_id = q.id
      ) p
      cross join lateral (
        select coalesce(jsonb_agg(
                 case when q.status = 'closed' and q.results_visible then
                   jsonb_build_object(
                     'id', qo.id, 'label', qo.label, 'image_path', qo.image_path,
                     'display_order', qo.display_order, 'is_blank', qo.is_blank,
                     'votes', vc.votes)
                 else
                   jsonb_build_object(
                     'id', qo.id, 'label', qo.label, 'image_path', qo.image_path,
                     'display_order', qo.display_order, 'is_blank', qo.is_blank)
                 end
               order by qo.is_blank,
                        case when q.status = 'closed' and q.results_visible then vc.votes end desc nulls last,
                        qo.display_order, qo.label, qo.created_at), '[]'::jsonb) as options
          from public.question_options qo
          left join lateral (
            select count(*)::int as votes
              from public.votes v
             where v.question_id = q.id
               and v.option_id = qo.id
               and q.status = 'closed'
               and q.results_visible
          ) vc on true
         where qo.question_id = q.id
      ) o
     where q.status in ('open', 'closed')
       and (p_question_id is null or q.id = p_question_id)
  ) s;
$$;

-- ---------------------------------------------------------------------
-- 10. admin_get_live_participation — sigue contando ballot_receipts por
--     grupo (sin opciones); se añade winners_count para el badge.
-- ---------------------------------------------------------------------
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
             'winners_count', q.winners_count,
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

-- ---------------------------------------------------------------------
-- 11. admin_get_question_results — acta con papeletas y selecciones
-- ---------------------------------------------------------------------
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
         q.opened_at, q.closed_at, q.winners_count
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
    'winners_count', v_q.winners_count,
    'opened_at', v_q.opened_at,
    'closed_at', v_q.closed_at,
    'votes_enabled', v_q.total_votes_enabled_snapshot,
    'votes_cast', (select count(*) from public.ballot_receipts r where r.question_id = v_q.id),
    'selections_cast', (select count(*) from public.votes v where v.question_id = v_q.id),
    'options', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', x.id, 'label', x.label, 'image_path', x.image_path,
               'display_order', x.display_order, 'is_blank', x.is_blank,
               'votes', x.votes)
             order by x.is_blank, x.votes desc, x.display_order, x.label, x.created_at), '[]'::jsonb)
        from (
          select o.id, o.label, o.image_path, o.display_order, o.is_blank, o.created_at,
                 (select count(*)::int from public.votes v
                   where v.question_id = o.question_id and v.option_id = o.id) as votes
            from public.question_options o
           where o.question_id = v_q.id
        ) x)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 12. Exposición de funciones (deny-by-default: grants explícitos)
-- ---------------------------------------------------------------------
revoke all on function public.cast_ballot(text, uuid, uuid[], uuid) from public, anon, authenticated;
grant execute on function public.cast_ballot(text, uuid, uuid[], uuid) to anon, authenticated;

revoke all on function public.cast_vote(text, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.cast_vote(text, uuid, uuid, uuid) to anon, authenticated;

-- CREATE OR REPLACE conserva los grants existentes; se reafirman por claridad.
grant execute on function public.get_voter_context(text)        to anon, authenticated;
grant execute on function public.get_results_summary(uuid)      to anon, authenticated;
grant execute on function public.admin_open_question(uuid)      to authenticated;
grant execute on function public.admin_get_live_participation() to authenticated;
grant execute on function public.admin_get_question_results(uuid) to authenticated;

revoke all on all functions in schema app_private from public, anon, authenticated, service_role;
