-- =====================================================================
-- Sistema IMPULSO · Migración 06 · Storage y Realtime Broadcast
-- Contrato: ARCHITECTURE.md §11, §12.6
-- =====================================================================

-- ---------------------------------------------------------------------
-- Storage: bucket option-images
--   Lectura pública (URL pública del bucket); escritura solo admins.
--   Las imágenes llegan ya comprimidas a WebP ≤ 600×600 desde el cliente.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('option-images', 'option-images', true, 307200,
        array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Sin política SELECT para anon: el bucket público sirve los archivos por URL
-- pero no permite listar su contenido por API.
create policy option_images_admin_select on storage.objects
  for select to authenticated
  using (bucket_id = 'option-images' and (select public.is_admin()));

create policy option_images_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'option-images' and (select public.is_admin()));

create policy option_images_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'option-images' and (select public.is_admin()))
  with check (bucket_id = 'option-images' and (select public.is_admin()));

create policy option_images_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'option-images' and (select public.is_admin()));

-- ---------------------------------------------------------------------
-- Realtime Broadcast desde la base de datos
--   Tópico público 'impulso:public' (solo datos no sensibles):
--     · participation   → {question_id, votes_cast, votes_enabled, groups_voted}
--     · question_state  → {question_id, status, results_visible}
--   NUNCA se emiten conteos por opción. Realtime es una mejora: si falla,
--   el voto NO se revierte y los clientes siguen funcionando por polling.
-- ---------------------------------------------------------------------
create or replace function app_private.broadcast(p_event text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(p_payload, p_event, 'impulso:public', false);
exception when others then
  raise warning 'IMPULSO broadcast % falló: %', p_event, sqlerrm;
end;
$$;

create or replace function app_private.tg_broadcast_participation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.broadcast('participation', (
    select jsonb_build_object(
             'question_id', new.question_id,
             'votes_cast', count(*),
             'groups_voted', count(distinct r.voter_group_id),
             'votes_enabled', (select q.total_votes_enabled_snapshot
                                 from public.questions q where q.id = new.question_id))
      from public.ballot_receipts r
     where r.question_id = new.question_id));
  return null;
end;
$$;

create trigger ballot_receipts_broadcast
  after insert on public.ballot_receipts
  for each row execute function app_private.tg_broadcast_participation();

create or replace function app_private.tg_broadcast_question_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.broadcast('question_state', jsonb_build_object(
    'question_id', new.id,
    'status', new.status,
    'results_visible', new.results_visible));
  return null;
end;
$$;

create trigger questions_broadcast_state
  after update of status, results_visible on public.questions
  for each row
  when (old.status is distinct from new.status
        or old.results_visible is distinct from new.results_visible)
  execute function app_private.tg_broadcast_question_state();

revoke all on all functions in schema app_private from public, anon, authenticated, service_role;
