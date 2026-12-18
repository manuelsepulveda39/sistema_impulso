# Sistema IMPULSO

**Plataforma web de votaciones en vivo para la Asamblea Nacional de Juventudes Scout**
Scouts de Colombia · Red de Jóvenes - Scouts de Colombia

Sistema IMPULSO permite que rovers y futuros nómadas voten en tiempo real durante la asamblea nacional usando un código por grupo/delegación. También permite consultar resultados de votaciones cerradas, revisar el orden del día y, en fases futuras, pedir la palabra y consultar el banco de proyectos.

> 📐 **La fuente de verdad técnica es [`ARCHITECTURE.md`](./ARCHITECTURE.md).** Antes de implementar cualquier cosa (personas o asistentes de IA), léelo. Si algo debe cambiar, se actualiza primero ese documento.

---

## Estado actual

| Fase | Descripción | Estado |
|---|---|---|
| **0** | Contrato técnico (`ARCHITECTURE.md` + `README.md`) | ✅ **En curso / actual** |
| 1 | Base de datos Supabase: migraciones, RLS, Storage, RPCs, pruebas SQL | ⏳ Pendiente |
| 2 | MVP votantes: Inicio, código, papeleta multi-voto, resultados, orden del día | ⏳ Pendiente |
| 3 | Panel `/admin` (escritorio) + vista `/proyeccion` (16:9) | ⏳ Pendiente |
| 4 | Prueba de estrés obligatoria antes del evento | ⏳ Pendiente |
| 5 | Pedir la palabra, Banco de proyectos, "Evalua el Efecto WOW" | ⏳ Pendiente |

**Arquitectura definida; el código está por iniciar.** Todavía no hay `package.json`, configuración de Vite/Tailwind ni migraciones.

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
├── .env.example           # Plantilla de variables públicas del frontend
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
├── supabase/
│   ├── migrations/        # SQL versionado
│   ├── tests/             # Pruebas pgTAP
│   ├── functions/         # Edge Functions (voter-login)
│   └── seed.sql
└── scripts/stress/        # Prueba de estrés de votaciones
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
- **Supabase CLI** — necesaria desde la Fase 1 para migraciones, pruebas SQL, Edge Functions y generación de tipos.
- **Docker Desktop** — para correr Supabase en local con `supabase start`.
- Recomendado: VS Code con extensiones de ESLint, Tailwind CSS IntelliSense y Prettier.

---

## Setup local (previsto a partir de la Fase 1–2)

> Estos comandos aún no funcionan: el proyecto no tiene código todavía. Se documentan como guía del flujo esperado.

```bash
# 1. Clonar
git clone <url-del-repositorio> sistema_impulso
cd sistema_impulso

# 2. Instalar dependencias
npm install

# 3. Levantar Supabase local (Docker) y aplicar migraciones + seed
supabase start
supabase db reset

# 4. Configurar variables de entorno
cp .env.example .env.local
#   → pegar la URL y la clave anon/publishable que muestra `supabase start`

# 5. Generar tipos de TypeScript desde el esquema
supabase gen types typescript --local > src/types/database.types.ts

# 6. Ejecutar el frontend
npm run dev

# 7. Ejecutar pruebas de base de datos
supabase test db
```

---

## Variables de entorno

Plantilla prevista para `.env.example`:

```dotenv
# ───────────────────────────────────────────────────────────────
# Sistema IMPULSO — variables PÚBLICAS del frontend (Vite)
# Copiar a .env.local y completar. NUNCA subir .env* reales a Git.
# ───────────────────────────────────────────────────────────────

# URL del proyecto Supabase (Dashboard → Project Settings → API)
VITE_SUPABASE_URL=https://<project-ref>.supabase.co

# Clave pública "anon" (o "publishable key" en el nuevo esquema de claves de Supabase).
# Es pública por diseño: la seguridad la garantizan RLS y las RPCs, no esta clave.
VITE_SUPABASE_ANON_KEY=<anon-o-publishable-key>
```

⚠️ **Reglas obligatorias:**

- **Nunca** pongas la clave `service_role` (o *secret key*) en el frontend ni en ninguna variable `VITE_*`: todo lo que empiece por `VITE_` termina incrustado en el JavaScript público.
- Los secretos del servidor (clave `service_role`, *pepper* para el hash de los códigos) se configuran **solo** como secretos de Supabase Edge Functions (`supabase secrets set ...`).
- **Nunca** subas `.env`, `.env.local` ni archivos con códigos de votación a Git. El `.gitignore` debe excluirlos desde el primer commit de código.
- Los códigos de votación generados se exportan para impresión y se guardan **fuera del repositorio**.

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
