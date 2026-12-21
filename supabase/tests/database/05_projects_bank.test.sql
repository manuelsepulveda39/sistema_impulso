-- =====================================================================
-- Sistema IMPULSO · Pruebas pgTAP · Banco de proyectos
-- Contrato: ARCHITECTURE.md §7.9 (projects / project_images / bucket project-images)
-- Ejecutar:  npx supabase test db        (requiere `supabase start` / Docker)
-- Todo corre dentro de una transacción que se revierte al final.
-- =====================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000005a1', 'admin-proj-bank@test.local'),
  ('00000000-0000-4000-8000-0000000005a2', 'no-admin-proj-bank@test.local');
insert into public.admin_users (user_id, full_name, role)
values ('00000000-0000-4000-8000-0000000005a1', 'Admin Proyectos', 'owner');

-- ---------------------------------------------------------------------
-- Admin: CRUD
-- ---------------------------------------------------------------------
do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000005a1","role":"authenticated"}', true); end $do$;
set local role authenticated;

select lives_ok($$
  insert into public.projects (id, initiative, objectives, needs, leaders, contacts, is_published, display_order) values
    ('00000000-0000-4000-8000-0000000005f1', '[PB] Educación Ambiental Rover', repeat('Sembrar árboles nativos. ', 30),
     'Semillas y transporte', '[{"name":"Ana Pérez","role":"Coordinadora"},{"name":"Luis Gómez"}]',
     '[{"type":"whatsapp","value":"+57 300 123 4567"},{"type":"email","label":"Correo","value":"eco@test.local"}]', true, 10),
    ('00000000-0000-4000-8000-0000000005f2', '[PB] Proyecto en borrador', 'Objetivos', 'Necesidades', '[]', '[]', false, 20)
$$, 'admin crea un proyecto publicado y un borrador');

select ok((select search_text from public.projects where id = '00000000-0000-4000-8000-0000000005f1') ~ 'educacion ambiental',
  'search_text: minúsculas y sin tildes');
select ok((select search_text from public.projects where id = '00000000-0000-4000-8000-0000000005f1') ~ 'ana perez',
  'search_text incluye los nombres de líderes');
select is((select length(objectives_excerpt) from public.projects where id = '00000000-0000-4000-8000-0000000005f1'), 240,
  'objectives_excerpt recorta a 240 caracteres para las tarjetas');

select throws_ok($$ insert into public.projects (initiative, objectives, needs, leaders) values ('[PB] X', 'o', 'n', '[{"role":"sin nombre"}]') $$,
  '23514', null, 'líderes sin nombre → CHECK');
select throws_ok($$ insert into public.projects (initiative, objectives, needs, contacts)
                    values ('[PB] X', 'o', 'n', '[{"type":"web","value":"javascript:alert(1)"}]') $$,
  '23514', null, 'contacto javascript: → CHECK');
select throws_ok($$ insert into public.projects (initiative, objectives, needs, contacts)
                    values ('[PB] X', 'o', 'n', '[{"type":"fax","value":"123"}]') $$,
  '23514', null, 'tipo de contacto desconocido → CHECK');

select lives_ok($$
  insert into public.project_images (project_id, image_path, thumb_path, display_order)
  select '00000000-0000-4000-8000-0000000005f1', 'projects/t/' || g || '-full.webp', 'projects/t/' || g || '-thumb.webp', g * 10
    from generate_series(1, 6) g;
  insert into public.project_images (project_id, image_path, thumb_path)
  values ('00000000-0000-4000-8000-0000000005f2', 'projects/d/1-full.webp', 'projects/d/1-thumb.webp');
$$, 'admin sube 6 imágenes al publicado y 1 al borrador');
select throws_ok($$ insert into public.project_images (project_id, image_path, thumb_path)
                    values ('00000000-0000-4000-8000-0000000005f1', 'x', 'y') $$,
  'P0001', 'TOO_MANY_PROJECT_IMAGES', 'máximo 6 imágenes por proyecto');
select is((select count(*)::int from public.projects where id in ('00000000-0000-4000-8000-0000000005f1', '00000000-0000-4000-8000-0000000005f2')), 2,
  'el admin ve publicados y borradores');
select lives_ok($$ select public.admin_reorder_projects(array['00000000-0000-4000-8000-0000000005f2', '00000000-0000-4000-8000-0000000005f1']::uuid[]) $$,
  'admin_reorder_projects');
select is((select display_order from public.projects where id = '00000000-0000-4000-8000-0000000005f1'), 20, 'el orden se actualiza');
reset role;

-- ---------------------------------------------------------------------
-- Público (anon) y autenticado sin admin
-- ---------------------------------------------------------------------
set local role anon;
select is((select count(*)::int from public.projects where initiative like '[PB]%'), 1, 'anon solo ve el proyecto publicado');
select is((select count(*)::int from public.project_images where project_id = '00000000-0000-4000-8000-0000000005f2'), 0,
  'anon no ve imágenes de borradores');
select is((select count(*)::int from public.project_images where project_id = '00000000-0000-4000-8000-0000000005f1'), 6,
  'anon ve las imágenes del publicado');
select is((select count(*)::int from public.projects where search_text ilike '%' || 'educacion' || '%' and initiative like '[PB]%'), 1,
  'búsqueda sin tildes por search_text');
select throws_ok($$ insert into public.projects (initiative, objectives, needs) values ('[PB] anon', 'o', 'n') $$,
  '42501', null, 'anon no crea proyectos');
select throws_ok($$ select public.admin_reorder_projects(array[]::uuid[]) $$, '42501', null, 'anon no reordena');
reset role;

do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000005a2","role":"authenticated"}', true); end $do$;
set local role authenticated;
select throws_ok($$ insert into public.projects (initiative, objectives, needs) values ('[PB] intruso', 'o', 'n') $$,
  '42501', null, 'autenticado sin admin_users no crea proyectos (RLS)');
select is((select count(*)::int from public.projects where initiative like '[PB]%'), 1, 'autenticado sin admin solo ve lo publicado');
reset role;

-- ---------------------------------------------------------------------
-- Cascada y Storage
-- ---------------------------------------------------------------------
do $do$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000005a1","role":"authenticated"}', true); end $do$;
set local role authenticated;
delete from public.projects where id = '00000000-0000-4000-8000-0000000005f1';
reset role;
select is((select count(*)::int from public.project_images where project_id = '00000000-0000-4000-8000-0000000005f1'), 0,
  'ON DELETE CASCADE borra las filas de project_images');

select ok(exists(select 1 from storage.buckets where id = 'project-images' and public and file_size_limit = 524288
                  and allowed_mime_types @> array['image/webp', 'image/jpeg', 'image/png']),
  'bucket project-images público, 512 KB, webp/jpeg/png');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects'
            and policyname like 'project_images_admin_%'), 4, 'bucket: 4 políticas de escritura/lectura solo admin');
select ok((select bool_and(qual ~ 'is_admin' or with_check ~ 'is_admin') from pg_policies
            where schemaname = 'storage' and tablename = 'objects' and policyname like 'project_images_admin_%'),
  'todas las políticas del bucket exigen is_admin()');

select * from finish();
rollback;
