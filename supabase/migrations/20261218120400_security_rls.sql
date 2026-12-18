-- =====================================================================
-- Sistema IMPULSO · Migración 05 · RLS, privilegios y exposición de RPCs
-- Contrato: ARCHITECTURE.md §12.1, §12.2
--
-- Modelo:
--   anon           → solo RPCs públicas + SELECT de agenda_items.
--   authenticated  → igual que anon + CRUD de admin bajo RLS (is_admin()).
--   service_role   → RPCs svc_* y validate_voter_code (Edge Functions).
-- RLS habilitado en TODAS las tablas; sin política = denegado.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. RLS en todas las tablas
-- ---------------------------------------------------------------------
alter table public.admin_users          enable row level security;
alter table public.voter_groups         enable row level security;
alter table public.voter_sessions       enable row level security;
alter table public.questions            enable row level security;
alter table public.question_options     enable row level security;
alter table public.ballot_receipts      enable row level security;
alter table public.votes                enable row level security;
alter table public.agenda_items         enable row level security;
alter table public.voter_login_attempts enable row level security;
alter table public.audit_log            enable row level security;

-- ---------------------------------------------------------------------
-- 2. Privilegios de tabla: se parte de cero y se concede lo mínimo.
-- ---------------------------------------------------------------------
revoke all on
  public.admin_users, public.voter_groups, public.voter_sessions,
  public.questions, public.question_options, public.ballot_receipts,
  public.votes, public.agenda_items, public.voter_login_attempts, public.audit_log
from anon, authenticated;

-- Público: solo el orden del día.
grant select on public.agenda_items to anon, authenticated;

-- Admin (rol authenticated + RLS is_admin()).
grant select on public.admin_users to authenticated;

-- voter_groups: sin acceso a code_hash; altas y códigos solo por Edge Function.
grant select (id, name, code_version, votes_allowed, is_active, created_at, updated_at)
  on public.voter_groups to authenticated;
grant update (name, votes_allowed, is_active) on public.voter_groups to authenticated;
grant delete on public.voter_groups to authenticated;

-- questions: estado, visibilidad y snapshot solo cambian vía admin_* RPC.
grant select on public.questions to authenticated;
grant insert (id, title, description, allow_repeat_option, max_votes_per_group, display_order)
  on public.questions to authenticated;
grant update (title, description, allow_repeat_option, max_votes_per_group, display_order)
  on public.questions to authenticated;
grant delete on public.questions to authenticated;

grant select on public.question_options to authenticated;
grant insert (id, question_id, label, image_path, display_order) on public.question_options to authenticated;
grant update (label, image_path, display_order) on public.question_options to authenticated;
grant delete on public.question_options to authenticated;

grant insert (id, title, description, start_label, status, display_order) on public.agenda_items to authenticated;
grant update (title, description, start_label, status, display_order) on public.agenda_items to authenticated;
grant delete on public.agenda_items to authenticated;

grant select on public.audit_log to authenticated;

-- voter_sessions, ballot_receipts, votes, voter_login_attempts: sin acceso
-- directo para anon/authenticated (solo a través de RPCs).

-- ---------------------------------------------------------------------
-- 3. Políticas RLS
-- ---------------------------------------------------------------------
create policy admin_users_select_admin on public.admin_users
  for select to authenticated using ((select public.is_admin()));

create policy voter_groups_select_admin on public.voter_groups
  for select to authenticated using ((select public.is_admin()));
create policy voter_groups_update_admin on public.voter_groups
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy voter_groups_delete_admin on public.voter_groups
  for delete to authenticated using ((select public.is_admin()));

create policy questions_select_admin on public.questions
  for select to authenticated using ((select public.is_admin()));
create policy questions_insert_admin on public.questions
  for insert to authenticated with check ((select public.is_admin()));
create policy questions_update_admin on public.questions
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy questions_delete_admin on public.questions
  for delete to authenticated using ((select public.is_admin()));

create policy question_options_select_admin on public.question_options
  for select to authenticated using ((select public.is_admin()));
create policy question_options_insert_admin on public.question_options
  for insert to authenticated with check ((select public.is_admin()));
create policy question_options_update_admin on public.question_options
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy question_options_delete_admin on public.question_options
  for delete to authenticated using ((select public.is_admin()));

create policy agenda_items_select_public on public.agenda_items
  for select to anon, authenticated using (true);
create policy agenda_items_insert_admin on public.agenda_items
  for insert to authenticated with check ((select public.is_admin()));
create policy agenda_items_update_admin on public.agenda_items
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy agenda_items_delete_admin on public.agenda_items
  for delete to authenticated using ((select public.is_admin()));

create policy audit_log_select_admin on public.audit_log
  for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------
-- 4. Funciones: revocar todo y exponer solo lo necesario.
-- ---------------------------------------------------------------------
revoke all on all functions in schema app_private from public, anon, authenticated, service_role;
revoke all on all functions in schema public from public, anon, authenticated;

-- Públicas (votantes y proyección)
grant execute on function public.get_voter_context(text)              to anon, authenticated;
grant execute on function public.cast_vote(text, uuid, uuid, uuid)    to anon, authenticated;
grant execute on function public.logout_voter(text)                   to anon, authenticated;
grant execute on function public.get_results_summary(uuid)            to anon, authenticated;

-- Usada por las políticas RLS
grant execute on function public.is_admin()                           to authenticated;

-- Administración (cada una verifica is_admin() internamente)
grant execute on function public.admin_open_question(uuid)            to authenticated;
grant execute on function public.admin_close_question(uuid)           to authenticated;
grant execute on function public.admin_set_results_visible(uuid, boolean) to authenticated;
grant execute on function public.admin_archive_question(uuid, text)   to authenticated;
grant execute on function public.admin_get_live_participation()       to authenticated;
grant execute on function public.admin_get_question_results(uuid)     to authenticated;
grant execute on function public.admin_revoke_group_sessions(uuid)    to authenticated;
grant execute on function public.admin_reorder_agenda(uuid[])         to authenticated;
grant execute on function public.admin_reorder_questions(uuid[])      to authenticated;
grant execute on function public.admin_reorder_options(uuid, uuid[])  to authenticated;

-- Solo Edge Functions (service_role). NUNCA a anon: el rate limit y el HMAC
-- viven en la Edge Function y no deben poder saltarse llamando la RPC directo.
revoke all on function public.validate_voter_code(text, text)              from public, anon, authenticated;
revoke all on function public.svc_get_active_admin(uuid)                   from public, anon, authenticated;
revoke all on function public.svc_create_voter_groups(uuid, jsonb)         from public, anon, authenticated;
revoke all on function public.svc_regenerate_group_code(uuid, uuid, text)  from public, anon, authenticated;
grant execute on function public.validate_voter_code(text, text)             to service_role;
grant execute on function public.svc_get_active_admin(uuid)                  to service_role;
grant execute on function public.svc_create_voter_groups(uuid, jsonb)        to service_role;
grant execute on function public.svc_regenerate_group_code(uuid, uuid, text) to service_role;
