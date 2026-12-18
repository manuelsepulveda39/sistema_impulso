-- =====================================================================
-- Sistema IMPULSO · Migración 03 · RPCs del votante y públicas
-- Contrato: ARCHITECTURE.md §9.1, §9.3, §9.4, §10
--
-- Todas son SECURITY DEFINER con search_path vacío y nombres calificados.
-- Los GRANT EXECUTE se definen en la migración de seguridad (05).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Resolución de sesión (interna)
-- ---------------------------------------------------------------------
create or replace function app_private.resolve_voter_session(p_session_token text)
returns table (
  session_id    uuid,
  group_id      uuid,
  group_name    text,
  votes_allowed smallint,
  expires_at    timestamptz
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v record;
begin
  if p_session_token is null or p_session_token !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_SESSION' using errcode = 'P0001';
  end if;

  select s.id, s.voter_group_id, s.code_version, s.expires_at, s.revoked_at,
         g.name, g.votes_allowed, g.is_active, g.code_version as group_code_version
    into v
    from public.voter_sessions s
    join public.voter_groups g on g.id = s.voter_group_id
   where s.token_hash = app_private.hash_token(p_session_token);

  if not found or v.revoked_at is not null or v.code_version <> v.group_code_version then
    raise exception 'INVALID_SESSION' using errcode = 'P0001';
  end if;
  if v.expires_at <= now() then
    raise exception 'SESSION_EXPIRED' using errcode = 'P0001';
  end if;
  if not v.is_active then
    raise exception 'GROUP_INACTIVE' using errcode = 'P0001';
  end if;

  return query select v.id, v.voter_group_id, v.name, v.votes_allowed, v.expires_at;
end;
$$;

-- Cupo efectivo de un grupo en una pregunta (D4).
create or replace function app_private.effective_quota(p_votes_allowed int, p_max_votes_per_group int)
returns int
language sql
immutable
set search_path = ''
as $$
  select least(p_votes_allowed, coalesce(p_max_votes_per_group, p_votes_allowed));
$$;

-- ---------------------------------------------------------------------
-- validate_voter_code — SOLO service_role (Edge Function validate-voter-code)
--   p_code_hash : HMAC-SHA256 hex del código normalizado
--   p_rate_key  : HMAC-SHA256 hex de la IP del cliente
-- Devuelve jsonb {ok, ...} en lugar de lanzar errores para que el registro
-- del intento fallido NO se revierta.
-- ---------------------------------------------------------------------
create or replace function public.validate_voter_code(p_code_hash text, p_rate_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Ajustables tras la prueba de estrés (NAT compartida en el auditorio: §12.4).
  c_max_failures_per_minute constant int := 20;
  c_max_failures_per_hour   constant int := 100;
  c_session_ttl             constant interval := interval '14 hours';

  v_minute       timestamptz := date_trunc('minute', now());
  v_fail_minute  int;
  v_fail_hour    int;
  v_oldest       timestamptz;
  v_group        record;
  v_token        text;
  v_expires_at   timestamptz;
begin
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$'
     or p_rate_key is null or p_rate_key !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_REQUEST' using errcode = 'P0001';
  end if;

  -- 1. Rate limit (solo cuentan intentos fallidos).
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

-- ---------------------------------------------------------------------
-- get_voter_context — papeleta: grupo, cupos y pregunta(s) abierta(s)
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
           'votes_quota', k.quota,
           'votes_used', u.used,
           'votes_remaining', greatest(k.quota - u.used, 0),
           'options', (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'id', o.id,
                      'label', o.label,
                      'image_path', o.image_path,
                      'display_order', o.display_order)
                    order by o.display_order, o.created_at), '[]'::jsonb)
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
-- cast_vote — un voto individual, atómico e idempotente (§10.2)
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

create or replace function app_private.replay_or_conflict(
  p_receipt     public.ballot_receipts,
  p_group_id    uuid,
  p_question_id uuid,
  p_votes_allowed int
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_max int;
begin
  if p_receipt.voter_group_id <> p_group_id or p_receipt.question_id <> p_question_id then
    raise exception 'REQUEST_ID_CONFLICT' using errcode = 'P0001';
  end if;
  select q.max_votes_per_group into v_max from public.questions q where q.id = p_question_id;
  return app_private.receipt_response(
    p_receipt, app_private.effective_quota(p_votes_allowed, v_max), true);
end;
$$;

create or replace function public.cast_vote(
  p_session_token     text,
  p_question_id       uuid,
  p_option_id         uuid,
  p_client_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s             record;
  v_receipt       public.ballot_receipts;
  v_votes_allowed smallint;
  v_is_active     boolean;
  v_question      record;
  v_quota         int;
  v_used          int;
  v_constraint    text;
begin
  if p_question_id is null or p_option_id is null or p_client_request_id is null then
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

  -- 5. Pregunta abierta. FOR SHARE: un cierre concurrente espera a los votos
  --    en curso y los votos posteriores ven el estado ya cerrado.
  select q.id, q.status, q.max_votes_per_group
    into v_question
    from public.questions q
   where q.id = p_question_id
     for share;
  if not found or v_question.status <> 'open' then
    raise exception 'QUESTION_NOT_OPEN' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.question_options o
     where o.id = p_option_id and o.question_id = p_question_id
  ) then
    raise exception 'INVALID_OPTION' using errcode = 'P0001';
  end if;

  -- 6. Cupo. (allow_repeat_option = false está bloqueado por CHECK; ver D8.)
  v_quota := app_private.effective_quota(v_votes_allowed, v_question.max_votes_per_group);

  select count(*)::int into v_used
    from public.ballot_receipts r
   where r.question_id = p_question_id and r.voter_group_id = v_s.group_id;

  if v_used >= v_quota then
    raise exception 'NO_VOTES_REMAINING' using errcode = 'P0001';
  end if;

  -- 7. Comprobante + papeleta anónima en la misma transacción.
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
    -- (question_id, voter_group_id, vote_seq) no debería violarse gracias al bloqueo.
    raise exception 'NO_VOTES_REMAINING' using errcode = 'P0001';
  end;

  insert into public.votes (question_id, option_id, created_at)
  values (p_question_id, p_option_id, date_trunc('hour', now(), 'UTC'));

  -- 8. Respuesta.
  return app_private.receipt_response(v_receipt, v_quota, false);
end;
$$;

-- ---------------------------------------------------------------------
-- logout_voter — "Cambiar código / Salir"
-- ---------------------------------------------------------------------
create or replace function public.logout_voter(p_session_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_session_token is null or p_session_token !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  update public.voter_sessions
     set revoked_at = now()
   where token_hash = app_private.hash_token(p_session_token)
     and revoked_at is null;
end;
$$;

-- ---------------------------------------------------------------------
-- get_results_summary — resultados públicos (§7.4)
-- REGLA CRÍTICA: los conteos por opción SOLO salen si status = 'closed'
-- y results_visible = true. En cualquier otro caso, solo participación.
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
             'opened_at', q.opened_at,
             'closed_at', q.closed_at,
             'votes_cast', p.votes_cast,
             'votes_enabled', q.total_votes_enabled_snapshot,
             'groups_voted', p.groups_voted,
             'options', o.options
           ) as item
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
                     'display_order', qo.display_order, 'votes', vc.votes)
                 else
                   jsonb_build_object(
                     'id', qo.id, 'label', qo.label, 'image_path', qo.image_path,
                     'display_order', qo.display_order)
                 end
               order by qo.display_order, qo.created_at), '[]'::jsonb) as options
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
