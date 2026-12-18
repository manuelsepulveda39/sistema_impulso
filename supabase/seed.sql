-- =====================================================================
-- Sistema IMPULSO · Datos de prueba SOLO para desarrollo local
-- Se carga con `npx supabase db reset` (local). `supabase db push` NO lo
-- aplica al proyecto en la nube (salvo --include-seed: no usarlo).
--
-- Los hashes usan el secreto LOCAL de supabase/functions/.env.example:
--   CODE_HMAC_SECRET=local-dev-only-not-for-production-0123456789
-- Códigos de prueba: PRUE-BA22 (2 votos) · PRUE-BA33 (1 voto) · PRUE-BA44 (inactivo)
-- NUNCA poner aquí códigos reales del evento.
-- =====================================================================

insert into public.voter_groups (name, votes_allowed, is_active, code_hash) values
  ('Región Antioquia Scout (prueba)', 2, true,
   encode(extensions.hmac('voter-code:v1:PRUEBA22', 'local-dev-only-not-for-production-0123456789', 'sha256'), 'hex')),
  ('Región Prueba Un Voto', 1, true,
   encode(extensions.hmac('voter-code:v1:PRUEBA33', 'local-dev-only-not-for-production-0123456789', 'sha256'), 'hex')),
  ('Región Prueba Inactiva', 1, false,
   encode(extensions.hmac('voter-code:v1:PRUEBA44', 'local-dev-only-not-for-production-0123456789', 'sha256'), 'hex'));

insert into public.agenda_items (title, description, start_label, status, display_order) values
  ('Instalación de la Asamblea', 'Verificación de quórum y bienvenida.', '8:00 a. m.', 'done', 10),
  ('Informe de la Red de Jóvenes', null, '9:00 a. m.', 'in_progress', 20),
  ('Elección de representantes', 'Votación por delegaciones.', '10:30 a. m.', 'pending', 30),
  ('Proposiciones y varios', null, '12:00 m.', 'pending', 40);

with q as (
  insert into public.questions (title, description, display_order)
  values ('¿Pregunta de ensayo? (prueba local)',
          'Texto de ejemplo para verificar la papeleta, el multi-voto y la revelación de resultados.', 10)
  returning id
)
insert into public.question_options (question_id, label, display_order)
select q.id, x.label, x.ord
  from q, (values ('Opción A', 10), ('Opción B', 20), ('Opción C', 30)) as x(label, ord);

-- Admin local: crea primero el usuario en Studio (http://127.0.0.1:54323 →
-- Authentication → Add user) y luego ejecuta, con su UUID:
--   insert into public.admin_users (user_id, full_name, role)
--   values ('<uuid-del-usuario>', 'Admin Local', 'owner');
