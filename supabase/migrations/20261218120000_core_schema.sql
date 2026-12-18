-- =====================================================================
-- Sistema IMPULSO · Migración 01 · Esquema núcleo
-- Contrato: ARCHITECTURE.md §8 (Modelo de datos)
--
-- Convenciones:
--   * PK uuid aleatorias (gen_random_uuid), fechas timestamptz (UTC).
--   * Errores de negocio: RAISE con message = código estable (ver §9.3).
--   * Esquema app_private: helpers internos NO expuestos por la Data API.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Deny-by-default para objetos FUTUROS creados por el rol de migraciones.
-- Supabase concede por defecto todo a anon/authenticated en "public";
-- aquí se revoca para que cada tabla/función nueva exija GRANT explícito.
-- (Las revocaciones globales sobre funciones aplican a PUBLIC.)
-- ---------------------------------------------------------------------
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

-- ---------------------------------------------------------------------
-- Esquema privado
-- ---------------------------------------------------------------------
create schema if not exists app_private;
revoke all on schema app_private from public;
comment on schema app_private is
  'Helpers internos del Sistema IMPULSO. No expuesto por PostgREST; solo lo usan funciones SECURITY DEFINER.';

create or replace function app_private.tg_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- SHA-256 hex de un token de sesión (el token en claro solo vive en el navegador).
create or replace function app_private.hash_token(p_token text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- Cadena aleatoria criptográficamente segura (CSPRNG) sin sesgo de módulo.
-- Alfabeto por defecto sin caracteres ambiguos (sin O/0, I/1/L).
create or replace function app_private.random_string(
  p_length   int,
  p_alphabet text default 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alpha_len int := length(p_alphabet);
  v_limit     int;
  v_bytes     bytea;
  v_byte      int;
  v_out       text := '';
begin
  if p_length < 1 or v_alpha_len < 2 or v_alpha_len > 256 then
    raise exception 'INVALID_ARGUMENT' using errcode = 'P0001';
  end if;
  v_limit := 256 - (256 % v_alpha_len);       -- rechazo para evitar sesgo
  while length(v_out) < p_length loop
    v_bytes := extensions.gen_random_bytes(p_length * 2);
    for i in 0 .. length(v_bytes) - 1 loop
      v_byte := get_byte(v_bytes, i);
      if v_byte < v_limit then
        v_out := v_out || substr(p_alphabet, (v_byte % v_alpha_len) + 1, 1);
        exit when length(v_out) >= p_length;
      end if;
    end loop;
  end loop;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------
-- admin_users
-- ---------------------------------------------------------------------
create table public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null check (length(btrim(full_name)) between 1 and 120),
  role       text not null default 'admin'
             check (role in ('owner', 'admin', 'moderator')),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.admin_users is
  'Administradores autorizados. Se gestiona por SQL/dashboard (no hay alta por API).';

create trigger admin_users_set_updated_at
  before update on public.admin_users
  for each row execute function app_private.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- voter_groups
-- ---------------------------------------------------------------------
create table public.voter_groups (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(btrim(name)) between 1 and 120),
  code_hash     text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  code_version  int not null default 1 check (code_version >= 1),
  votes_allowed smallint not null check (votes_allowed between 1 and 50),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint voter_groups_code_hash_key unique (code_hash)
);
create unique index voter_groups_name_ci_uidx on public.voter_groups (lower(btrim(name)));
comment on column public.voter_groups.code_hash is
  'HMAC-SHA256(código normalizado, CODE_HMAC_SECRET) calculado en Edge Functions. Nunca el código en claro.';

create trigger voter_groups_set_updated_at
  before update on public.voter_groups
  for each row execute function app_private.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- voter_sessions
-- ---------------------------------------------------------------------
create table public.voter_sessions (
  id             uuid primary key default gen_random_uuid(),
  voter_group_id uuid not null references public.voter_groups (id) on delete cascade,
  token_hash     text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  code_version   int not null,
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null,
  last_seen_at   timestamptz,
  revoked_at     timestamptz,
  constraint voter_sessions_token_hash_key unique (token_hash),
  constraint voter_sessions_expiry_chk check (expires_at > created_at)
);
create index voter_sessions_group_idx on public.voter_sessions (voter_group_id);

-- ---------------------------------------------------------------------
-- questions
-- ---------------------------------------------------------------------
create table public.questions (
  id                            uuid primary key default gen_random_uuid(),
  title                         text not null check (length(btrim(title)) between 1 and 300),
  description                   text check (description is null or length(description) <= 5000),
  status                        text not null default 'draft'
                                check (status in ('draft', 'open', 'closed', 'archived')),
  results_visible               boolean not null default false,
  allow_repeat_option           boolean not null default true,
  max_votes_per_group           smallint check (max_votes_per_group between 1 and 50),
  total_votes_enabled_snapshot  int check (total_votes_enabled_snapshot >= 0),
  display_order                 int not null default 0,
  opened_at                     timestamptz,
  closed_at                     timestamptz,
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now(),
  constraint questions_results_visible_chk check (not results_visible or status = 'closed'),
  constraint questions_opened_at_chk  check (status not in ('open', 'closed') or opened_at is not null),
  constraint questions_closed_at_chk  check (status <> 'closed' or closed_at is not null),
  constraint questions_snapshot_chk   check (status not in ('open', 'closed') or total_votes_enabled_snapshot is not null),
  -- D8 (ARCHITECTURE.md §16): allow_repeat_option = false requiere la tabla
  -- auxiliar ballot_option_marks, aún no implementada. Se bloquea para que la
  -- regla nunca se ignore en silencio.
  constraint questions_allow_repeat_option_chk check (allow_repeat_option)
);
create index questions_status_order_idx on public.questions (status, display_order);
-- D5: una sola pregunta abierta a la vez.
create unique index questions_single_open_uidx on public.questions ((true)) where status = 'open';

comment on column public.questions.max_votes_per_group is
  'D4: tope opcional por pregunta. Cupo efectivo = LEAST(voter_groups.votes_allowed, max_votes_per_group).';
comment on column public.questions.total_votes_enabled_snapshot is
  'Denominador histórico ("X de Y"): suma de cupos efectivos de grupos activos, congelada al abrir y confirmada al cerrar.';

create trigger questions_set_updated_at
  before update on public.questions
  for each row execute function app_private.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- question_options
-- ---------------------------------------------------------------------
create table public.question_options (
  id            uuid primary key default gen_random_uuid(),
  question_id   uuid not null references public.questions (id) on delete cascade,
  label         text not null check (length(btrim(label)) between 1 and 300),
  image_path    text check (image_path is null or (length(image_path) <= 300 and image_path !~ '(^/|\.\.)')),
  display_order int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- Permite la FK compuesta desde votes: garantiza opción ∈ pregunta.
  constraint question_options_question_id_id_key unique (question_id, id)
);
create index question_options_question_order_idx on public.question_options (question_id, display_order);
comment on column public.question_options.image_path is
  'Ruta del objeto dentro del bucket option-images (no URL completa).';

create trigger question_options_set_updated_at
  before update on public.question_options
  for each row execute function app_private.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- ballot_receipts (quién votó y cuántas veces; NUNCA qué opción)
-- ---------------------------------------------------------------------
create table public.ballot_receipts (
  id                uuid primary key default gen_random_uuid(),
  question_id       uuid not null references public.questions (id) on delete restrict,
  voter_group_id    uuid not null references public.voter_groups (id) on delete restrict,
  vote_seq          smallint not null check (vote_seq >= 1),
  client_request_id uuid not null,
  receipt_code      text not null check (receipt_code ~ '^[A-Z2-9]{3}-[A-Z2-9]{3}$'),
  submitted_at      timestamptz not null default now(),
  -- NO existe UNIQUE (question_id, voter_group_id): rompería el multi-voto.
  constraint ballot_receipts_seq_key unique (question_id, voter_group_id, vote_seq),
  constraint ballot_receipts_client_request_id_key unique (client_request_id)
);
create index ballot_receipts_question_idx on public.ballot_receipts (question_id);

-- ---------------------------------------------------------------------
-- votes (papeleta anónima; sin referencia al grupo)
-- ---------------------------------------------------------------------
create table public.votes (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete restrict,
  option_id   uuid not null,
  -- Truncado a la hora para dificultar la correlación con ballot_receipts (§12.5).
  created_at  timestamptz not null default date_trunc('hour', now(), 'UTC'),
  constraint votes_option_fk foreign key (question_id, option_id)
    references public.question_options (question_id, id) on delete restrict
);
create index votes_question_option_idx on public.votes (question_id, option_id);

-- ---------------------------------------------------------------------
-- agenda_items
-- ---------------------------------------------------------------------
create table public.agenda_items (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (length(btrim(title)) between 1 and 200),
  description   text check (description is null or length(description) <= 2000),
  start_label   text check (start_label is null or length(start_label) <= 40),
  status        text not null default 'pending'
                check (status in ('pending', 'in_progress', 'done', 'postponed')),
  display_order int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index agenda_items_order_idx on public.agenda_items (display_order);

create trigger agenda_items_set_updated_at
  before update on public.agenda_items
  for each row execute function app_private.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- voter_login_attempts (rate limiting de intentos FALLIDOS de código)
-- ---------------------------------------------------------------------
create table public.voter_login_attempts (
  bucket_key   text not null check (bucket_key ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  attempts     int not null default 1 check (attempts >= 0),
  primary key (bucket_key, window_start)
);
comment on table public.voter_login_attempts is
  'Intentos fallidos por ventana de 1 minuto. bucket_key = HMAC de la IP (nunca la IP en claro).';

-- ---------------------------------------------------------------------
-- audit_log (acciones administrativas sensibles)
-- ---------------------------------------------------------------------
create table public.audit_log (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid,
  action     text not null,
  entity     text not null,
  entity_id  uuid,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);
comment on table public.audit_log is
  'Bitácora de acciones de admin (abrir/cerrar/revelar/archivar, crear/regenerar códigos). Nunca contiene códigos ni opciones votadas.';

create or replace function app_private.audit(
  p_action    text,
  p_entity    text,
  p_entity_id uuid,
  p_details   jsonb default '{}'::jsonb,
  p_actor_id  uuid default null
)
returns void
language sql
set search_path = ''
as $$
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (coalesce(p_actor_id, auth.uid()), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;
