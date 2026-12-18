-- =====================================================================
-- Sistema IMPULSO · Migración 02 · Reglas de integridad (triggers)
-- Contrato: ARCHITECTURE.md §7.7 (ciclo de vida), §8.2, §10.4
--
-- Estas reglas se aplican a CUALQUIER rol (incluido service_role y las
-- funciones SECURITY DEFINER): son la última barrera, no la UI.
-- =====================================================================

create or replace function app_private.question_has_votes(p_question_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.ballot_receipts r where r.question_id = p_question_id);
$$;

create or replace function app_private.voting_in_progress()
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.questions q where q.status = 'open');
$$;

-- ---------------------------------------------------------------------
-- questions: transiciones de estado y bloqueo de edición con votos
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
  if (new.title, new.description, new.allow_repeat_option, new.max_votes_per_group)
     is distinct from
     (old.title, old.description, old.allow_repeat_option, old.max_votes_per_group) then
    if app_private.question_has_votes(old.id) then
      raise exception 'QUESTION_HAS_VOTES' using errcode = 'P0001',
        detail = 'La pregunta tiene votos: archívala y crea una nueva.';
    end if;
    if old.status in ('closed', 'archived') then
      raise exception 'QUESTION_NOT_EDITABLE' using errcode = 'P0001';
    end if;
    -- El cupo afecta el snapshot: solo se cambia antes de abrir.
    if old.status <> 'draft'
       and new.max_votes_per_group is distinct from old.max_votes_per_group then
      raise exception 'QUESTION_NOT_EDITABLE' using errcode = 'P0001',
        detail = 'El tope de votos solo se cambia en draft.';
    end if;
  end if;

  return new;
end;
$$;

create trigger questions_guard
  before insert or update or delete on public.questions
  for each row execute function app_private.tg_questions_guard();

-- ---------------------------------------------------------------------
-- question_options: alta/baja solo en draft; texto/imagen solo sin votos
-- ---------------------------------------------------------------------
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

  return coalesce(new, old);
end;
$$;

create trigger question_options_guard
  before insert or update or delete on public.question_options
  for each row execute function app_private.tg_question_options_guard();

-- ---------------------------------------------------------------------
-- voter_groups: cupos y grupos congelados mientras haya votación abierta (D6)
-- Regenerar código (code_hash / code_version) SÍ está permitido.
-- ---------------------------------------------------------------------
create or replace function app_private.tg_voter_groups_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if app_private.voting_in_progress() then
    if tg_op in ('INSERT', 'DELETE')
       or new.votes_allowed is distinct from old.votes_allowed
       or new.is_active     is distinct from old.is_active then
      raise exception 'GROUPS_LOCKED_DURING_VOTING' using errcode = 'P0001',
        detail = 'Cierra la votación abierta antes de modificar grupos o cupos.';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger voter_groups_guard
  before insert or update or delete on public.voter_groups
  for each row execute function app_private.tg_voter_groups_guard();

-- ---------------------------------------------------------------------
-- ballot_receipts / votes: inmutables (auditoría)
-- ---------------------------------------------------------------------
create or replace function app_private.tg_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'IMMUTABLE_RECORD' using errcode = 'P0001',
    detail = format('Los registros de %I no se modifican ni se eliminan.', tg_table_name);
end;
$$;

create trigger ballot_receipts_immutable
  before update or delete on public.ballot_receipts
  for each row execute function app_private.tg_immutable();

create trigger votes_immutable
  before update or delete on public.votes
  for each row execute function app_private.tg_immutable();

create trigger ballot_receipts_no_truncate
  before truncate on public.ballot_receipts
  for each statement execute function app_private.tg_immutable();

create trigger votes_no_truncate
  before truncate on public.votes
  for each statement execute function app_private.tg_immutable();
