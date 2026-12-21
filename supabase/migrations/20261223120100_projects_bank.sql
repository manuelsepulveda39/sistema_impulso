-- =====================================================================
-- Sistema IMPULSO · Migración 10 · Banco de proyectos (Fase 5)
-- Contrato: ARCHITECTURE.md §7.9, §8.4, §12.6
--
--   * projects + project_images (máx. 6 por proyecto) + bucket público project-images.
--   * Público: SELECT solo de lo publicado (RLS). Admin: CRUD completo (RLS is_admin()).
--   * Búsqueda: columna search_text (minúsculas, sin tildes) mantenida por trigger
--     con índice trigram (pg_trgm) → ilike '%término%' rápido.
--   * Listado liviano: objectives_excerpt (generada, 240 caracteres) para las tarjetas.
--   * SIN Realtime: el banco cambia poco; los clientes paginan con range().
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Validación de los arreglos JSON (líderes y contactos)
-- ---------------------------------------------------------------------
create or replace function app_private.valid_project_leaders(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 20
     and not exists (
       select 1 from jsonb_array_elements(p) e
        where jsonb_typeof(e) <> 'object'
           or jsonb_typeof(e -> 'name') is distinct from 'string'
           or length(btrim(e ->> 'name')) not between 1 and 120
           or (e ? 'role' and jsonb_typeof(e -> 'role') not in ('string', 'null'))
           or length(coalesce(e ->> 'role', '')) > 120
           or exists (select 1 from jsonb_object_keys(e) k where k not in ('name', 'role')));
$$;

create or replace function app_private.valid_project_contacts(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 20
     and not exists (
       select 1 from jsonb_array_elements(p) e
        where jsonb_typeof(e) <> 'object'
           or (e ->> 'type') is null
           or (e ->> 'type') not in ('whatsapp', 'phone', 'email', 'instagram', 'web', 'other')
           or jsonb_typeof(e -> 'value') is distinct from 'string'
           or length(btrim(e ->> 'value')) not between 1 and 300
           -- Nunca esquemas peligrosos en enlaces (defensa en profundidad; el cliente también sanea).
           or (e ->> 'value') ~* '^\s*(javascript|data|vbscript|file):'
           or (e ? 'label' and jsonb_typeof(e -> 'label') not in ('string', 'null'))
           or length(coalesce(e ->> 'label', '')) > 60
           or exists (select 1 from jsonb_object_keys(e) k where k not in ('type', 'label', 'value')));
$$;

-- Texto normalizado para búsqueda: minúsculas y sin tildes (translate es inmutable).
create or replace function app_private.search_normalize(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(translate(coalesce(p, ''),
    'ÁÀÄÂÃáàäâãÉÈËÊéèëêÍÌÏÎíìïîÓÒÖÔÕóòöôõÚÙÜÛúùüûÑñÇç',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuNnCc'));
$$;

-- ---------------------------------------------------------------------
-- 2. projects
-- ---------------------------------------------------------------------
create table public.projects (
  id                 uuid primary key default gen_random_uuid(),
  initiative         text not null check (length(btrim(initiative)) between 3 and 180),
  objectives         text not null check (length(btrim(objectives)) between 1 and 6000),
  needs              text not null check (length(btrim(needs)) between 1 and 6000),
  leaders            jsonb not null default '[]'::jsonb
                     constraint projects_leaders_chk check (app_private.valid_project_leaders(leaders)),
  contacts           jsonb not null default '[]'::jsonb
                     constraint projects_contacts_chk check (app_private.valid_project_contacts(contacts)),
  is_published       boolean not null default true,
  display_order      int not null default 0,
  objectives_excerpt text generated always as (left(objectives, 240)) stored,
  search_text        text not null default '',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
comment on table public.projects is
  'Banco de proyectos. Público: solo is_published. search_text lo mantiene un trigger (no editar).';

create index projects_list_idx on public.projects (is_published, display_order, created_at desc);
create index projects_search_trgm_idx on public.projects using gin (search_text extensions.gin_trgm_ops);

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function app_private.tg_set_updated_at();

create or replace function app_private.tg_projects_search_text()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.search_text := app_private.search_normalize(concat_ws(' ',
    new.initiative, new.objectives, new.needs,
    (select string_agg(e ->> 'name', ' ') from jsonb_array_elements(new.leaders) e)));
  return new;
end;
$$;

create trigger projects_search_text
  before insert or update of initiative, objectives, needs, leaders, search_text on public.projects
  for each row execute function app_private.tg_projects_search_text();

-- ---------------------------------------------------------------------
-- 3. project_images (máx. 6 por proyecto)
-- ---------------------------------------------------------------------
create table public.project_images (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  image_path    text not null check (length(image_path) between 1 and 300),
  thumb_path    text not null check (length(thumb_path) between 1 and 300),
  alt_text      text check (alt_text is null or length(alt_text) <= 200),
  display_order int not null default 0,
  created_at    timestamptz not null default now()
);
create index project_images_project_order_idx on public.project_images (project_id, display_order);

create or replace function app_private.tg_project_images_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Serializa altas concurrentes del mismo proyecto antes de contar.
  perform 1 from public.projects p where p.id = new.project_id for update;
  if (select count(*) from public.project_images i where i.project_id = new.project_id) >= 6 then
    raise exception 'TOO_MANY_PROJECT_IMAGES' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger project_images_limit
  before insert on public.project_images
  for each row execute function app_private.tg_project_images_limit();

-- ---------------------------------------------------------------------
-- 4. RLS y privilegios
-- ---------------------------------------------------------------------
alter table public.projects       enable row level security;
alter table public.project_images enable row level security;
revoke all on public.projects, public.project_images from public, anon, authenticated;

grant select on public.projects, public.project_images to anon, authenticated;
grant insert (id, initiative, objectives, needs, leaders, contacts, is_published, display_order)
  on public.projects to authenticated;
grant update (initiative, objectives, needs, leaders, contacts, is_published, display_order)
  on public.projects to authenticated;
grant delete on public.projects to authenticated;
grant insert (id, project_id, image_path, thumb_path, alt_text, display_order) on public.project_images to authenticated;
grant update (alt_text, display_order) on public.project_images to authenticated;
grant delete on public.project_images to authenticated;

create policy projects_select_published on public.projects
  for select to anon, authenticated
  using (is_published or (select public.is_admin()));
create policy projects_insert_admin on public.projects
  for insert to authenticated with check ((select public.is_admin()));
create policy projects_update_admin on public.projects
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy projects_delete_admin on public.projects
  for delete to authenticated using ((select public.is_admin()));

create policy project_images_select_published on public.project_images
  for select to anon, authenticated
  using ((select public.is_admin())
         or exists (select 1 from public.projects p where p.id = project_id and p.is_published));
create policy project_images_insert_admin on public.project_images
  for insert to authenticated with check ((select public.is_admin()));
create policy project_images_update_admin on public.project_images
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy project_images_delete_admin on public.project_images
  for delete to authenticated using ((select public.is_admin()));

-- Reordenamiento en bloque (como admin_reorder_agenda).
create or replace function public.admin_reorder_projects(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform app_private.assert_admin();
  update public.projects p
     set display_order = x.ord * 10
    from unnest(p_ids) with ordinality as x(id, ord)
   where p.id = x.id;
end;
$$;

create or replace function public.admin_reorder_project_images(p_project_id uuid, p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform app_private.assert_admin();
  update public.project_images i
     set display_order = x.ord * 10
    from unnest(p_ids) with ordinality as x(id, ord)
   where i.id = x.id and i.project_id = p_project_id;
end;
$$;

revoke all on function public.admin_reorder_projects(uuid[]) from public, anon, authenticated;
grant execute on function public.admin_reorder_projects(uuid[]) to authenticated;
revoke all on function public.admin_reorder_project_images(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.admin_reorder_project_images(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Storage: bucket público project-images (mismo patrón que option-images)
--    Archivos: projects/{project_id}/{uuid}-full.webp y …-thumb.webp
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-images', 'project-images', true, 524288,
        array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy project_images_admin_select on storage.objects
  for select to authenticated
  using (bucket_id = 'project-images' and (select public.is_admin()));
create policy project_images_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'project-images' and (select public.is_admin()));
create policy project_images_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'project-images' and (select public.is_admin()))
  with check (bucket_id = 'project-images' and (select public.is_admin()));
create policy project_images_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'project-images' and (select public.is_admin()));

revoke all on all functions in schema app_private from public, anon, authenticated, service_role;

-- Los CHECK de projects evalúan estos validadores con el rol que escribe (admin = authenticated):
-- PostgreSQL exige EXECUTE en tiempo de ejecución. Son funciones puras sin acceso a datos.
grant execute on function app_private.valid_project_leaders(jsonb)  to authenticated;
grant execute on function app_private.valid_project_contacts(jsonb) to authenticated;
