-- =====================================================================
-- Sistema IMPULSO · Migración 11 · Banco de proyectos: políticas de lectura por rol
-- Contrato: ARCHITECTURE.md §7.9
--
-- La migración 10 usaba una sola política SELECT para anon y authenticated con
-- `is_published OR is_admin()`. anon no tiene EXECUTE sobre is_admin() (deny-by-default),
-- así que la lectura pública fallaba con 42501. Se separan las políticas por rol:
--   · anon          → solo lo publicado (sin llamar a is_admin()).
--   · authenticated → publicado, o todo si es admin activo.
-- =====================================================================

drop policy projects_select_published on public.projects;
drop policy project_images_select_published on public.project_images;

create policy projects_select_anon on public.projects
  for select to anon
  using (is_published);
create policy projects_select_authenticated on public.projects
  for select to authenticated
  using (is_published or (select public.is_admin()));

create policy project_images_select_anon on public.project_images
  for select to anon
  using (exists (select 1 from public.projects p where p.id = project_id and p.is_published));
create policy project_images_select_authenticated on public.project_images
  for select to authenticated
  using ((select public.is_admin())
         or exists (select 1 from public.projects p where p.id = project_id and p.is_published));
