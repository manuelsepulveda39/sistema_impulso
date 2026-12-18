# Sistema IMPULSO

**Plataforma web de votaciones en vivo para la Asamblea Nacional de Juventudes Scout**
Scouts de Colombia · Red de Jóvenes - Scouts de Colombia

Sistema IMPULSO permite que rovers y futuros nómadas voten en tiempo real durante la asamblea nacional usando un código por grupo/delegación. También permite consultar resultados de votaciones cerradas, revisar el orden del día y, en fases futuras, pedir la palabra y consultar el banco de proyectos.

> 📐 **La fuente de verdad técnica es [`ARCHITECTURE.md`](./ARCHITECTURE.md).** Antes de implementar cualquier cosa (personas o asistentes de IA), léelo. Si algo debe cambiar, se actualiza primero ese documento.

---

## Estado actual

| Fase | Descripción | Estado |
|---|---|---|
| 0 | Contrato técnico (`ARCHITECTURE.md` + `README.md`) | ✅ Completada |
| 1 | Base de datos Supabase: migraciones, RLS, Storage, RPCs, Edge Functions, pruebas SQL | ✅ Desplegada y probada en la nube (2026-12-18) |
| **2** | MVP votantes: Inicio, código, papeleta multi-voto, resultados, orden del día | ⏳ **Siguiente** |
| 3 | Panel `/admin` (escritorio) + vista `/proyeccion` (16:9) | ⏳ Pendiente |
| 4 | Prueba de estrés obligatoria antes del evento | ⏳ Pendiente |
| 5 | Pedir la palabra, Banco de proyectos, "Evalua el Efecto WOW" | ⏳ Pendiente |

**Backend desplegado, frontend por iniciar.** Las 6 migraciones están aplicadas en el proyecto Supabase y las Edge Functions `validate-voter-code` y `admin-manage-group-code` están desplegadas y probadas de punta a punta en la nube. Aún no hay `package.json` ni configuración de Vite/Tailwind (Fase 2). Todavía no existe ningún administrador real: ver "Crear el primer administrador" más abajo.

---

## Funcionalidades principales

- **Votaciones en vivo con multi-voto:** cada grupo tiene un cupo (`votes_allowed`) y vota **una opción a la vez** hasta agotarlo, con comprobante por cada voto ("Voto 1 de 2 registrado").
- **Ingreso sin cuentas:** los votantes usan un código único entregado personalmente a su delegación.
- **Resultados protegidos en servidor:** mientras una votación está abierta solo se ve la participación ("38 de 55 votos emitidos"); los conteos por opción se revelan únicamente al cerrar y publicar.
- **Orden del día** de consulta pública.
- **Panel administrador** para agenda, grupos, códigos, preguntas, opciones con foto y control en vivo.
- **Vista de proyección 16:9** para video beam con contador gigante y revelación animada de resultados.

---

## Stack tecnológico

| Capa | Tecnología |
|---|---|
| Frontend | React + TypeScript + Vite + Tailwind CSS (SPA mobile-first, PWA opcional) |
| Validaciones | Zod |
| Gráficas | Barras CSS/Tailwind nativas (Recharts solo si se necesita en el futuro) |
| Base de datos | Supabase (PostgreSQL) con RLS deny-by-default |
| Lógica crítica | Funciones RPC PL/pgSQL `SECURITY DEFINER` + Supabase Edge Functions (Deno) |
| Tiempo real | Supabase Realtime (Broadcast) para admin/proyección + polling ligero para votantes |
| Archivos | Supabase Storage (`option-images`, imágenes WebP comprimidas en el navegador) |
| Autenticación | Supabase Auth + MFA para administradores · código de grupo para votantes |
| Hosting | Cloudflare Pages (o Vercel) |
| Presupuesto | **$0 USD** — solo planes gratuitos sin suspensión durante el evento |

Justificación completa de cada elección: [`ARCHITECTURE.md` §3](./ARCHITECTURE.md#3-stack-tecnológico-y-justificación).

---

## Estructura de carpetas planeada

```text
sistema_impulso/
├── ARCHITECTURE.md        # Contrato de arquitectura (fuente de verdad)
├── README.md
├── .env.example           # Plantilla de variables públicas del frontend (Publishable key)
├── .gitignore / .gitattributes
├── public/
├── src/
│   ├── app/               # Router y layouts (MobileVoterLayout, AdminDesktopLayout, ProjectionLayout)
│   ├── assets/            # Logos, trama Scout, ilustraciones
│   ├── components/ui/     # Componentes base con diseño Scout
│   ├── lib/               # Cliente Supabase, RPCs tipadas, WebP, Zod, sesión de votante
│   ├── features/
│   │   ├── home/          # Pantalla principal
│   │   ├── voting/        # Código, sesión y papeleta multi-voto
│   │   ├── results/       # Resultados (ocultos mientras la votación está abierta)
│   │   ├── agenda/        # Orden del día
│   │   ├── floor-queue/   # Pedir la palabra (Fase 5)
│   │   ├── projects/      # Banco de proyectos (Fase 5)
│   │   ├── projection/    # Vista 16:9 para video beam
│   │   └── admin/         # Panel administrador (desktop-first)
│   └── types/             # Tipos generados desde el esquema de Supabase
├── supabase/              # ✅ Fase 1 (existe)
│   ├── config.jsonc       # Configuración del CLI (formato JSONC del CLI v3)
│   ├── migrations/        # 6 migraciones SQL versionadas
│   ├── tests/database/    # Pruebas pgTAP de reglas críticas
│   ├── functions/
│   │   ├── _shared/                  # Código común (env, CORS, códigos + HMAC)
│   │   ├── validate-voter-code/      # Ingreso de votantes (sin JWT)
│   │   ├── admin-manage-group-code/  # Crear grupos / regenerar códigos (solo admin)
│   │   └── .env.example              # Secretos locales de funciones
│   └── seed.sql           # Datos de prueba solo locales
└── scripts/stress/        # Prueba de estrés de votaciones (Fase 4)
```

### Rutas

| Modo | Rutas |
|---|---|
| Votantes (mobile-first) | `/` · `/votar` · `/resultados` · `/orden-del-dia` · `/pedir-la-palabra` · `/banco-proyectos` |
| Administrador (desktop-first) | `/admin/*` |
| Proyección (16:9) | `/proyeccion` |

---

## Prerrequisitos locales

- **Node.js LTS** (versión LTS vigente) y **npm** o **pnpm** (el gestor definitivo se fija al iniciar la Fase 1/2; no mezclar lockfiles).
- **Git** y acceso al repositorio en GitHub.
- **Cuenta de Supabase** (plan gratuito) con acceso al proyecto de la comisión.
- **Supabase CLI** — se usa con `npx supabase …` (no requiere instalación global). Necesaria para migraciones, pruebas SQL, Edge Functions y generación de tipos.
- **Docker Desktop** — solo para correr Supabase en local (`npx supabase start`, `db reset`, `test db`). Sin Docker se puede trabajar directamente contra el proyecto en la nube, con más cuidado.
- Recomendado: VS Code con extensiones de ESLint, Tailwind CSS IntelliSense y Prettier.

---

## Setup local

### Backend (Fase 1 — disponible)

```bash
# 1. Clonar
git clone <url-del-repositorio> sistema_impulso
cd sistema_impulso

# 2. Secretos locales de Edge Functions (valor de prueba, coincide con seed.sql)
cp supabase/functions/.env.example supabase/functions/.env

# 3. Levantar Supabase local (Docker) y aplicar migraciones + seed
npx supabase start
npx supabase db reset

# 4. Pruebas de base de datos (pgTAP)
npx supabase test db

# 5. Servir las Edge Functions localmente
npx supabase functions serve
#   Código de prueba del seed: PRUE-BA22 (2 votos) · PRUE-BA33 (1 voto)
```

Para crear un administrador local: crear el usuario en Studio (`http://127.0.0.1:54323` → *Authentication*) e insertar su UUID en `public.admin_users` (ver el final de `supabase/seed.sql`).

### Frontend (previsto para la Fase 2)

> Todavía no hay `package.json`; estos pasos se activarán en la Fase 2.

```bash
npm install
cp .env.example .env.local     # pegar URL y Publishable key (las muestra `npx supabase status`)
npx supabase gen types typescript --local > src/types/database.types.ts
npm run dev
```

### Aplicar cambios a la nube (ya aplicado el 2026-12-18; repetir solo con migraciones nuevas)

```bash
npx supabase db push --remote --dry-run   # ver qué migraciones se aplicarían (CLI v3: sin --remote apunta a local)
npx supabase db push --remote            # aplica las migraciones (NO aplica seed.sql)
npx supabase functions deploy validate-voter-code --no-verify-jwt
npx supabase functions deploy admin-manage-group-code
```

Antes de desplegar, confirmar en el panel las variables que espera cada función: [`ARCHITECTURE.md` §14.5](./ARCHITECTURE.md#145-variables-de-entorno-de-las-edge-functions).

### Crear el primer administrador (nube)

1. Panel de Supabase → *Authentication → Users → Add user* (correo + contraseña segura, marcar "Auto Confirm User").
2. Copiar el UUID del usuario y ejecutar en *SQL Editor*:
   ```sql
   insert into public.admin_users (user_id, full_name, role)
   values ('<uuid-del-usuario>', 'Nombre Apellido', 'owner');
   ```
3. Repetir para cada admin (`role` = `admin`; `moderator` queda para Pedir la palabra). Para retirar a alguien: `update public.admin_users set is_active = false where user_id = '…';`

---

## Variables de entorno

### Frontend (`.env.example` en la raíz → copiar a `.env.local`)

```dotenv
# URL del proyecto (Dashboard → Project Settings → API / Data API)
VITE_SUPABASE_URL=https://<project-ref>.supabase.co

# Publishable key (sb_publishable_...). Es pública por diseño:
# la seguridad la garantizan RLS y las RPCs, no esta clave.
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxxxxxxxxxxxxxxxxxxxxxx
```

> **Equivalencia con proyectos antiguos:** la *Publishable key* reemplaza a la antigua **anon key** (JWT legacy). Si un proyecto solo tiene `anon key`, se pega ese valor en `VITE_SUPABASE_PUBLISHABLE_KEY`; el cliente `supabase-js` acepta ambas.

### Edge Functions (servidor)

| Variable | Origen | Usada por |
|---|---|---|
| `SUPABASE_URL` | Inyectada por Supabase | ambas funciones |
| Clave privilegiada: `SUPABASE_SECRET_KEYS` → `SUPABASE_SECRET_KEY` → `SUPABASE_SERVICE_ROLE_KEY` (la primera que exista) | Inyectada por Supabase | ambas funciones |
| `CODE_HMAC_SECRET` | `npx supabase secrets set` (✅ ya configurado en la nube) | ambas funciones |
| `ALLOWED_ORIGINS` (opcional) | `secrets set` | ambas (CORS) |
| `REQUIRE_ADMIN_MFA` (opcional) | `secrets set` | `admin-manage-group-code` |

Detalle y checklist de verificación en el panel: [`ARCHITECTURE.md` §14.5](./ARCHITECTURE.md#145-variables-de-entorno-de-las-edge-functions). En local se usa `supabase/functions/.env` (copiado de `supabase/functions/.env.example`).

⚠️ **Reglas obligatorias:**

- **Nunca** pongas la *Secret key* (`sb_secret_…`) ni la `service_role` en el frontend ni en ninguna variable `VITE_*`: todo lo que empiece por `VITE_` termina incrustado en el JavaScript público.
- `CODE_HMAC_SECRET` de producción **no se cambia** una vez impresos los códigos (invalidaría todos) y **nunca** se reutiliza el valor local de prueba.
- `.gitignore` ya excluye `.env`, `.env.local`, `supabase/.temp/` y `supabase/functions/.env`. **Nunca** subas archivos con códigos de votación.
- Los códigos de votación se muestran **una sola vez** al crearlos o regenerarlos: se exportan para impresión y se guardan **fuera del repositorio**.

---

## Flujo de trabajo y convenciones

### Git

- `main` = rama estable desplegada en producción (Cloudflare Pages). No se hace push directo a `main` durante fases activas.
- Ramas por tarea: `feat/voting-ballot`, `fix/results-visibility`, `db/cast-vote-rpc`, `docs/architecture-v0.2`.
- Commits en español o inglés, pero consistentes, preferiblemente con [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `db:`, `test:`).
- Pull requests pequeños, con referencia a la sección de `ARCHITECTURE.md` que implementan.
- Toda migración SQL es un archivo nuevo; **nunca** se edita una migración ya aplicada.

### Desarrollo asistido por IA (Claude Code / Codex)

- Al iniciar cada tarea, indicar al asistente que lea `ARCHITECTURE.md` y trabaje **una fase o un módulo a la vez**.
- El asistente no debe introducir dependencias, tablas o rutas que no estén en el contrato sin actualizarlo primero.
- Revisión humana obligatoria de todo lo relacionado con votos, RLS y seguridad.

### Fases y calidad

- Cada fase tiene criterios de salida definidos en [`ARCHITECTURE.md` §15](./ARCHITECTURE.md#15-hoja-de-ruta-y-pruebas-obligatorias).
- **Prueba de estrés obligatoria (Fase 4) antes de la asamblea**: 200–500 votos simultáneos, intentos paralelos con el mismo código, reintentos con el mismo `client_request_id` y códigos inválidos. **Sin esta prueba aprobada, el sistema no se usa en el evento.**
- Antes del evento se sigue el checklist operativo de [`ARCHITECTURE.md` §14.3](./ARCHITECTURE.md#143-checklist-previo-al-evento-obligatorio) (Supabase activo y no pausado, límites del plan revisados, backups, ensayo en sala).

---

## Decisiones pendientes

Hay decisiones abiertas que la comisión debe confirmar (voto secreto vs. nominal, formato de códigos, tope de votos por pregunta, paleta oficial, entre otras). Ver [`ARCHITECTURE.md` §16](./ARCHITECTURE.md#16-decisiones-abiertas--por-confirmar).

---

## Créditos

Desarrollado por la **Comisión Regional de Proyectos de la Región Antioquia Scout 2026**
para la **Asamblea Nacional de Juventudes Scout** — **Scouts de Colombia** y **Red de Jóvenes - Scouts de Colombia**.

Los logos, nombres e identidad visual de Scouts de Colombia, la Red de Jóvenes y la Región Antioquia Scout pertenecen a sus respectivas instituciones y se usan exclusivamente para este evento.
