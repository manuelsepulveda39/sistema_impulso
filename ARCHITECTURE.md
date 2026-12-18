# ARCHITECTURE.md — Sistema IMPULSO

> **Documento vivo y contrato de arquitectura.** Es la fuente de verdad para todo el desarrollo del Sistema IMPULSO, ya lo hagan personas o asistentes de IA (Claude Code, Codex). Cualquier cambio de diseño se registra aquí **antes** de implementarlo y se anota en el [Registro de cambios](#17-registro-de-cambios-del-documento).

| Campo | Valor |
|---|---|
| Sistema | Sistema IMPULSO |
| Evento | Asamblea Nacional de Juventudes Scout — Scouts de Colombia / Red de Jóvenes - Scouts de Colombia |
| Equipo | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
| Fase actual | **Fase 0 — Contrato técnico** (sin código fuente todavía) |
| Presupuesto de infraestructura | **$0 USD** (planes gratuitos que no entren en suspensión durante el evento) |
| Zona horaria de referencia | `America/Bogota` (UTC−5). La base de datos guarda todo en `timestamptz` (UTC). |

---

## Índice

1. [Objetivo y alcance](#1-objetivo-y-alcance)
2. [Principios de arquitectura](#2-principios-de-arquitectura)
3. [Stack tecnológico y justificación](#3-stack-tecnológico-y-justificación)
4. [Vista general del sistema](#4-vista-general-del-sistema)
5. [Estructura del repositorio](#5-estructura-del-repositorio)
6. [Modos de interfaz y rutas](#6-modos-de-interfaz-y-rutas)
7. [Flujo de pantallas y reglas funcionales](#7-flujo-de-pantallas-y-reglas-funcionales)
8. [Modelo de datos](#8-modelo-de-datos)
9. [API de servidor: RPCs y Edge Functions](#9-api-de-servidor-rpcs-y-edge-functions)
10. [Concurrencia y votación en vivo](#10-concurrencia-y-votación-en-vivo)
11. [Tiempo real y actualización de datos](#11-tiempo-real-y-actualización-de-datos)
12. [Seguridad](#12-seguridad)
13. [Guía visual (tokens provisionales)](#13-guía-visual-tokens-provisionales)
14. [Operación y despliegue](#14-operación-y-despliegue)
15. [Hoja de ruta y pruebas obligatorias](#15-hoja-de-ruta-y-pruebas-obligatorias)
16. [Decisiones abiertas / Por confirmar](#16-decisiones-abiertas--por-confirmar)
17. [Registro de cambios del documento](#17-registro-de-cambios-del-documento)

---

## 1. Objetivo y alcance

Plataforma web para la Asamblea Nacional de Juventudes Scout que permite:

| Módulo | Descripción | Fase |
|---|---|---|
| Votaciones en vivo | Rovers y futuros nómadas votan por grupo/delegación con un código único y un cupo configurable de votos (`votes_allowed`). | 1–2 |
| Resultados | Consulta de votaciones cerradas y publicadas; durante la votación solo se ve la participación global. | 1–2 |
| Orden del día | Lectura pública de los puntos de la agenda y su estado. | 2 |
| Panel administrador | Gestión de agenda, grupos, códigos, preguntas, opciones, ciclo de vida y monitoreo. | 3 |
| Proyección | Vista 16:9 de solo lectura para video beam. | 3 |
| Pedir la palabra | Cola de intervenciones ordenada por hora del servidor. | 5 |
| Banco de proyectos | Repositorio de consulta con filtros y fichas/PDF. | 5 |
| "Evalua el Efecto WOW" | Botón visible pero **inactivo** (placeholder). | 5 |

**Fuera de alcance por ahora:** cuentas de usuario para votantes, voto nominal (ver [§16](#16-decisiones-abiertas--por-confirmar)), aplicaciones nativas, pagos, notificaciones push.

---

## 2. Principios de arquitectura

1. **El servidor es la autoridad.** Toda regla crítica (cupos, estado de la pregunta, visibilidad de resultados, orden de la cola) se valida en PostgreSQL. La UI solo refleja; nunca decide.
2. **Deny-by-default.** RLS habilitado en todas las tablas. El rol `anon` no lee ni escribe tablas sensibles: solo ejecuta RPCs explícitamente autorizadas.
3. **Sin servidor propio.** No hay backend monolítico ni contenedores que "duerman". La lógica vive en funciones `PL/pgSQL` (`SECURITY DEFINER`) y, cuando se necesita algo externo (rate limiting, secretos), en Supabase Edge Functions.
4. **Idempotencia.** Toda escritura del votante lleva un `client_request_id` (UUID). Reintentos por mala señal nunca descuentan votos dobles.
5. **Ligero para datos móviles.** Bundle pequeño, imágenes WebP comprimidas en cliente, sin librerías de gráficas innecesarias, polling con pausa cuando la pestaña no está visible.
6. **Modular y predecible (apto para IA).** Arquitectura por funcionalidades con fronteras claras, contratos Zod, tipos generados desde el esquema y convenciones fijas (ver [§5.3](#53-convenciones-para-desarrollo-asistido-por-ia)).
7. **Ensayado antes del evento.** Ninguna versión llega a la asamblea sin superar la prueba de estrés de la Fase 4.

---

## 3. Stack tecnológico y justificación

| Capa | Tecnología | Justificación |
|---|---|---|
| Frontend | **React + TypeScript + Vite** | SPA rápida de compilar, tipado estricto que reduce errores en desarrollo asistido por IA, ecosistema amplio. Vite produce bundles pequeños y permite agregar PWA (`vite-plugin-pwa`) de forma opcional. |
| Estilos | **Tailwind CSS** | Tokens de diseño centralizados (paleta Scout), mobile-first nativo (`sm:`/`md:`/`lg:`), CSS final mínimo por purga de clases. |
| Barras de resultados | **CSS/Tailwind nativo** | Barras de progreso animadas con `width` + `transition`: cero dependencias y cero KB extra. **Recharts** solo si en el futuro se requieren gráficas adicionales (se cargaría con import dinámico, únicamente en la ruta que lo use). |
| Validaciones | **Zod** | Un solo contrato para validar formularios y **también las respuestas** de RPCs (nunca se confía ciegamente en la forma de los datos recibidos). |
| Estado de servidor *(recomendado, por confirmar)* | TanStack Query | Polling controlado, reintentos, caché y pausa automática en segundo plano sin escribir esa lógica a mano. |
| Ruteo *(recomendado)* | React Router | Layouts anidados para los tres modos de interfaz y carga diferida (`lazy`) de `/admin` y `/proyeccion`, para que el votante no descargue código de administración. |
| Base de datos | **Supabase (PostgreSQL)** | Transacciones ACID, bloqueos por fila, constraints e índices: exactamente lo que exige un sistema de votación concurrente. Plan gratuito suficiente para el volumen esperado. |
| Lógica crítica | **RPC PL/pgSQL `SECURITY DEFINER`** | La lógica de votación corre dentro de la misma transacción que los datos: atomicidad garantizada, sin viajes de red intermedios, sin servidor adicional. |
| Lógica externa | **Supabase Edge Functions (Deno/TS)** | Rate limiting del ingreso de códigos, acceso a secretos (pepper de hashing) y operaciones que requieran `service_role` sin exponerla al navegador. |
| Tiempo real | **Supabase Realtime (Broadcast)** + polling ligero | Broadcast para admin y proyección (pocas conexiones); polling de 5–10 s para votantes, para no agotar el cupo de conexiones concurrentes del plan gratuito (ver [§11](#11-tiempo-real-y-actualización-de-datos)). |
| Archivos | **Supabase Storage** | Bucket `option-images` (fotos de candidatos/opciones) y bucket futuro `project-docs`. Imágenes comprimidas en cliente a **WebP ≤ ~600×600 px** antes de subir. |
| Autenticación admin | **Supabase Auth** (correo + contraseña, MFA TOTP recomendado) + tabla `admin_users` | Autenticación gestionada; la autorización real se verifica en RLS/RPC contra `admin_users`. |
| Autenticación votante | **Código único por grupo/delegación** → token de sesión opaco | Sin cuentas ni contraseñas: el código se entrega personalmente a cada delegación. |
| Hosting frontend | **Cloudflare Pages** (preferido) o Vercel | CDN global, HTTPS, despliegue desde GitHub, sin "sleep". Se prefiere Cloudflare Pages por ancho de banda generoso en plan gratuito y porque las condiciones del plan Hobby de Vercel restringen ciertos usos; verificar términos vigentes antes de decidir. |

**Descartado explícitamente:** backends gratuitos tipo Render/Railway free que suspenden el contenedor en frío (latencia de arranque de 30–60 s en plena votación = inaceptable), colas externas (RabbitMQ/Redis, ver [§10.1](#101-por-qué-no-se-necesita-una-cola-externa)) y librerías de gráficas en el bundle inicial.

---

## 4. Vista general del sistema

```text
            ┌──────────────────────────────────────────────────────────┐
            │      Cloudflare Pages / Vercel (SPA estática + CDN)      │
            │  /  /votar  /resultados  /orden-del-dia  ...  (móvil)    │
            │  /admin/*  (escritorio)      /proyeccion  (16:9)         │
            └───────────────┬───────────────────────┬──────────────────┘
                            │ HTTPS (supabase-js)   │ WebSocket (Realtime)
            ┌───────────────▼───────────────────────▼──────────────────┐
            │                        SUPABASE                          │
            │  ┌──────────────┐  ┌──────────────┐  ┌────────────────┐  │
            │  │ Edge Function│  │  PostgREST   │  │ Realtime       │  │
            │  │ voter-login  │  │  /rpc/*      │  │ Broadcast      │  │
            │  │ (rate limit, │  │  (anon solo  │  │ (admin +       │  │
            │  │  pepper)     │  │  RPC permit.)│  │  proyección)   │  │
            │  └──────┬───────┘  └──────┬───────┘  └───────▲────────┘  │
            │         │ service_role    │                  │ trigger   │
            │  ┌──────▼─────────────────▼──────────────────┴────────┐  │
            │  │ PostgreSQL: tablas con RLS deny-by-default         │  │
            │  │ RPCs SECURITY DEFINER: cast_vote, get_results_...  │  │
            │  └────────────────────────────────────────────────────┘  │
            │  ┌────────────────────────┐   ┌────────────────────────┐ │
            │  │ Auth (admins + MFA)    │   │ Storage: option-images │ │
            │  └────────────────────────┘   └────────────────────────┘ │
            └──────────────────────────────────────────────────────────┘
```

**Flujo de voto (resumen):** código → Edge Function `voter-login` (rate limit + validación) → token de sesión opaco en `sessionStorage` → RPC `cast_vote` por cada voto individual → comprobante corto.

---

## 5. Estructura del repositorio

### 5.1 Árbol planeado

```text
sistema_impulso/
├── ARCHITECTURE.md            # Este documento (contrato)
├── README.md
├── .env.example               # Variables públicas del frontend (sin secretos)
├── public/                    # Favicons, manifest PWA (opcional), assets estáticos
├── src/
│   ├── app/                   # Router, providers, layouts
│   │   ├── router.tsx
│   │   ├── providers.tsx
│   │   └── layouts/
│   │       ├── MobileVoterLayout.tsx
│   │       ├── AdminDesktopLayout.tsx
│   │       └── ProjectionLayout.tsx
│   ├── assets/                # Logos, trama Scout, ilustraciones (SVG/WebP)
│   ├── components/ui/         # Componentes base con diseño Scout
│   │                          # (Button, IconButton, Modal, Spinner, ProgressBar, Card, Toast…)
│   ├── lib/
│   │   ├── supabase.ts        # Cliente único de Supabase
│   │   ├── rpc.ts             # Envoltorios tipados de RPCs + parseo Zod de respuestas
│   │   ├── errors.ts          # Mapeo de códigos de error de servidor → mensajes en español
│   │   ├── image/             # Compresión/redimensionado a WebP en cliente
│   │   ├── validation/        # Esquemas Zod compartidos
│   │   └── voterSession.ts    # Lectura/escritura del token en sessionStorage
│   ├── features/
│   │   ├── home/              # Pantalla principal Sistema IMPULSO
│   │   ├── voting/            # Ingreso de código, sesión de votante, papeleta multi-voto
│   │   ├── results/           # Resultados en scroll (ocultos mientras está abierta)
│   │   ├── agenda/            # Orden del día (lectura pública)
│   │   ├── floor-queue/       # Pedir la palabra (Fase 5)
│   │   ├── projects/          # Banco de proyectos (Fase 5)
│   │   ├── projection/        # Vista 16:9 para video beam
│   │   └── admin/             # Panel desktop-first protegido por Supabase Auth
│   ├── types/
│   │   └── database.types.ts  # Generado con `supabase gen types typescript` (no editar a mano)
│   └── main.tsx
├── supabase/
│   ├── config.toml
│   ├── migrations/            # SQL versionado (Fase 1)
│   ├── seed.sql               # Datos de prueba (nunca códigos reales)
│   ├── tests/                 # Pruebas pgTAP: doble voto, cupos, visibilidad, RLS
│   └── functions/
│       └── voter-login/       # Edge Function: rate limit + validate_voter_code
└── scripts/
    └── stress/                # Prueba de estrés de cast_vote (Fase 4)
```

### 5.2 Estructura interna de cada feature

```text
features/<feature>/
├── index.ts         # API pública del módulo (único punto de import desde fuera)
├── routes.tsx       # Rutas/páginas que expone el módulo
├── api.ts           # Llamadas a RPCs vía lib/rpc.ts (nunca supabase.from() en features públicas)
├── schemas.ts       # Esquemas Zod del módulo
├── hooks/           # useXxx (TanStack Query u hooks propios)
├── components/      # Componentes exclusivos del módulo
└── pages/           # Pantallas
```

### 5.3 Convenciones para desarrollo asistido por IA

- **Este documento manda.** Si una implementación contradice `ARCHITECTURE.md`, se corrige el código o se actualiza primero el documento (con registro de cambios).
- **Un feature no importa archivos internos de otro feature**; solo su `index.ts`. Lo compartido sube a `components/ui` o `lib`.
- **Features públicas (votante/proyección) no usan `supabase.from(...)`**: solo RPCs envueltas en `lib/rpc.ts`. Solo `features/admin` puede leer tablas directamente, y siempre bajo RLS de administrador.
- **Toda respuesta de RPC se valida con Zod** antes de llegar a la UI.
- **Errores de servidor con códigos estables** (`NO_VOTES_REMAINING`, etc., ver [§9.3](#93-códigos-de-error-estables)); el frontend traduce códigos, nunca parsea mensajes.
- **Tipos de BD generados**, nunca escritos a mano.
- **Toda migración es nueva**: no se editan migraciones ya aplicadas en el proyecto remoto.
- TypeScript en modo `strict`; nombres de código en inglés, textos de UI en español.

---

## 6. Modos de interfaz y rutas

| Modo | Rutas | Enfoque | Layout |
|---|---|---|---|
| **Votantes** | `/`, `/votar`, `/resultados`, `/orden-del-dia`, `/pedir-la-palabra`, `/banco-proyectos` | **Mobile-first**. En computador se presenta como columna centrada (máx. ~480 px) sobre el fondo morado, conservando la identidad visual. | `MobileVoterLayout` |
| **Administrador** | `/admin/login`, `/admin` (resumen), `/admin/agenda`, `/admin/grupos`, `/admin/preguntas`, `/admin/preguntas/:id`, `/admin/monitor`, `/admin/palabra` (F5), `/admin/proyectos` (F5) | **Desktop-first**: barra lateral, tablas de datos, modales ágiles, controles en vivo. Usable en tablet; no optimizado para celular. | `AdminDesktopLayout` |
| **Proyección** | `/proyeccion` (opcional `/proyeccion/:questionId`) | **16:9 panorámico**, solo lectura, tipografía gigante, sin interacción. Pensado para 1920×1080 y escalado con unidades `vw`/`vh`. | `ProjectionLayout` |

- `/admin` y `/proyeccion` se cargan con `React.lazy` para no aumentar el bundle del votante.
- Las rutas de admin están protegidas en el frontend **solo por UX**; la protección real está en RLS/RPC ([§12](#12-seguridad)).
- `/pedir-la-palabra` y `/banco-proyectos` muestran un estado "Próximamente" hasta la Fase 5.

---

## 7. Flujo de pantallas y reglas funcionales

### 7.1 Pantalla 1 — Inicio (`/`)

- Fondo morado con trama decorativa de símbolos Scout tenues, ilustración superior y banner **"Sistema IMPULSO"**.
- Fila de 4 botones de ícono:
  1. **Votaciones** (urna) → `/votar`
  2. **Orden del día** (libreta/reloj) → `/orden-del-dia`
  3. **Pedir la palabra** (mano) → `/pedir-la-palabra`
  4. **Banco de proyectos** (carpeta/bombillo) → `/banco-proyectos`
- Subtítulo **"Asamblea Nacional de Juventudes Scout"**.
- Botón principal inferior: **RESULTADOS** → `/resultados`. *Nombre estandarizado: se descarta la etiqueta "INFORMES" de un borrador previo.*
- Logos de Scouts de Colombia y Red de Jóvenes - Scouts de Colombia.
- Pie dorado con crédito **"Desarrollado por la Comisión Regional de Proyectos de la Región Antioquia Scout 2026"**, logo Antioquia Scout y botón naranja **"Evalua el Efecto WOW"**.
- **"Evalua el Efecto WOW"**: renderizado visualmente pero **inactivo** (`aria-disabled="true"`, sin navegación, `// TODO(WOW): definir funcionamiento — ver ARCHITECTURE.md §16`). Puede mostrar un toast "Próximamente".

### 7.2 Pantalla 2 — Ingreso de código (`/votar`)

- Overlay/pantalla **"VOTACIONES"** con campo "Ingresa tu código de votación" y botón **INGRESAR**.
- El campo normaliza la entrada: mayúsculas, sin espacios ni guiones, teclado apropiado (`autocapitalize="characters"`, `autocomplete="off"`, `inputmode` según formato del código).
- El código se valida **en servidor** (Edge Function `voter-login`). Si es válido, se guarda en `sessionStorage` (clave `impulso.voter`):
  ```json
  { "token": "<opaco>", "groupName": "Región Antioquia Scout", "votesAllowed": 2, "expiresAt": "<ISO>" }
  ```
  **El código en sí nunca se almacena en el navegador.**
- El mismo código sirve para todas las preguntas de la jornada (cada una con su propio cupo `votes_allowed`).
- Si ya hay sesión válida, `/votar` salta directo a la papeleta de la pregunta abierta (o a un estado "No hay votaciones abiertas en este momento").
- Opción visible **"Cambiar código / Salir"**: revoca el token en servidor (`logout_voter`) y limpia `sessionStorage`. Útil en dispositivos compartidos.
- Errores: código inválido, grupo inactivo, demasiados intentos (`RATE_LIMITED`, con tiempo de espera).

### 7.3 Pantalla 3 — Papeleta de votación

Contenido:

- "Esta Votando **{nombre del grupo/región}**".
- **Votos Habilitados: XX** y **votos restantes para esta pregunta**.
- Texto de la pregunta (puede ser extenso: tipografía legible, `line-height` amplio, scroll natural; nunca truncar sin opción de ver completo).
- Opciones seleccionables (texto + imagen opcional, `loading="lazy"`), selección única tipo radio con área táctil ≥ 44 px.
- Botones **VOTAR** (naranja), **Regresar** y **Resultados**.

**Regla crítica de multi-voto:**

1. Cada grupo tiene `votes_allowed` (ej. 2).
2. Se envía **un voto a la vez**: la persona selecciona **una** opción y pulsa VOTAR → consume 1 voto.
3. Puede volver a votar (por la misma opción o por otra, si `allow_repeat_option = true`) hasta agotar su cupo **para esa pregunta**.
4. Tras cada envío exitoso:
   - Confirmación con comprobante corto: **"Voto 1 de 2 registrado · Comprobante K7P-4QX"**.
   - Se **limpia la selección** para evitar reenviar la misma opción por accidente.
   - Se actualizan los votos restantes con el valor **devuelto por el servidor** (no calculado en cliente).
   - La sesión sigue activa.
5. Con 0 votos restantes: VOTAR queda bloqueado y se muestra "Completaste tu participación en esta pregunta", manteniendo botones a **Resultados** e **Inicio**.

**Botón defensivo:**

- Al pulsar VOTAR: deshabilitar inmediatamente, mostrar spinner y generar `client_request_id = crypto.randomUUID()` **por cada intento deliberado** (nueva pulsación tras un resultado = nuevo UUID).
- Si la red falla sin respuesta, el **reintento automático reutiliza el mismo `client_request_id`**; el servidor responde idempotentemente con el comprobante original y nunca descuenta dos veces.
- Si la pregunta se cierra mientras la persona está en la papeleta, el servidor responde `QUESTION_NOT_OPEN` y la UI lo explica.

### 7.4 Pantalla 4 — Resultados (`/resultados`)

- Scroll vertical con las preguntas en estado `open` o `closed` (las `draft` y `archived` no se muestran al público), ordenadas por `display_order`.
- **Regla crítica de visibilidad, aplicada en servidor:**
  - Mientras `status = 'open'` **o** `results_visible = false`: la RPC **no devuelve conteos por opción** en ningún campo. Solo participación global: *"38 de 55 votos emitidos"*. Las opciones pueden listarse sin conteos ni porcentajes.
  - Solo si `status = 'closed'` **y** `results_visible = true`: se devuelven todas las opciones con foto opcional, conteo exacto, porcentaje (para la barra) y resumen total (*"55 de 55 votos emitidos"*).
- `results_visible` se controla desde `/admin` con un botón explícito **"Revelar resultados"**; por defecto `false`.
- Barras de progreso con CSS/Tailwind (`transition-[width] duration-700`), respetando `prefers-reduced-motion`.

### 7.5 Orden del día (`/orden-del-dia`)

Lista pública de solo lectura de `agenda_items` ordenada por `display_order`, con estado visual (pendiente, en curso, finalizado, aplazado) y horario opcional (`start_label`, texto libre como "9:30 a. m.").

### 7.6 Proyección (`/proyeccion`)

- Muestra la pregunta activa en grande y el contador gigante en vivo **"38 de 55 han votado"**.
- Al cerrar y publicar: transición/revelación animada de resultados (barras que crecen en secuencia).
- Sin controles; la pantalla obedece al estado del servidor (el admin decide qué se revela).
- Usa **las mismas RPCs públicas** que los votantes: la proyección nunca tiene acceso privilegiado.
- *Por confirmar:* qué muestra cuando no hay pregunta activa (agenda actual, logo, última pregunta publicada).

### 7.7 Panel administrador (`/admin`, desktop-first)

| Sección | Funciones |
|---|---|
| **Orden del día** | CRUD de puntos, reordenamiento (arrastrar o subir/bajar), estado y horario opcional. |
| **Grupos / Delegaciones** | Nombre, `votes_allowed`, estado activo; generación masiva, regeneración individual, impresión/exportación (CSV/PDF imprimible) de códigos **en el momento de crearlos** (después no se pueden recuperar). |
| **Preguntas y opciones** | Crear, editar, eliminar. **Bloqueo estricto** de edición/eliminación si la pregunta tiene votos (lo impone la BD); si hubo un error en una pregunta con votos se **archiva** y se crea otra. Subida de foto opcional por opción (WebP comprimido → Storage). Ciclo de vida `draft → open → closed → archived` y botón explícito "Revelar resultados". |
| **Monitoreo en vivo** | Participación X de Y por pregunta abierta, vía Realtime Broadcast. Sin conteos por opción mientras está abierta (el admin tampoco los ve en la UI hasta cerrar, para evitar filtraciones por pantalla compartida). |
| **Pedir la palabra** (F5) | Moderación de la cola: siguiente, en uso de la palabra, atendido, cancelar. |

**Ciclo de vida de una pregunta:**

```text
 draft ──abrir──► open ──cerrar──► closed ──revelar──► closed + results_visible
   │                                  │
   └──eliminar (sin votos)            └──archivar──► archived
 (cualquier estado con votos solo puede pasar a archived; nunca se borra)
```

Las transiciones se hacen **solo vía RPCs de admin** que validan el estado de origen; no se permite `UPDATE` directo de `status`.

---

## 8. Modelo de datos

> Especificación conceptual. La migración ejecutable se escribe en la Fase 1 y debe respetar este contrato. Todas las PK son `uuid` con `gen_random_uuid()` (no secuenciales, para no filtrar orden ni volumen). Todas las fechas son `timestamptz`.

### 8.1 Diagrama de relaciones

```text
auth.users 1──1 admin_users

voter_groups 1──* voter_sessions
voter_groups 1──* ballot_receipts *──1 questions
                                       questions 1──* question_options
                                       questions 1──* votes *──1 question_options
                    (votes NO referencia a voter_groups: voto secreto)

agenda_items           (independiente)
floor_requests  *──1 voter_groups, *──0..1 agenda_items   (Fase 5)
projects               (independiente, Fase 5)
voter_login_attempts   (soporte de rate limiting)
```

### 8.2 Tablas núcleo

#### `admin_users`

| Columna | Tipo | Notas |
|---|---|---|
| `user_id` | uuid PK | FK → `auth.users(id)` ON DELETE CASCADE |
| `full_name` | text not null | |
| `role` | text not null default `'admin'` | CHECK in (`'owner'`, `'admin'`, `'moderator'`) — `moderator` solo para cola de palabra (F5) |
| `is_active` | boolean not null default true | |
| `created_at` | timestamptz default now() | |

Función auxiliar `is_admin()` (`SECURITY DEFINER`, `STABLE`) que verifica `auth.uid()` en `admin_users` con `is_active = true`. Se usa en todas las políticas RLS de admin.

#### `voter_groups`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `name` | text not null UNIQUE | Ej. "Región Antioquia Scout" |
| `code_hash` | text not null UNIQUE | **HMAC-SHA256(código normalizado, pepper secreto)**. Ver [§12.3](#123-códigos-de-votación) |
| `code_version` | int not null default 1 | Se incrementa al regenerar el código → invalida sesiones previas |
| `votes_allowed` | smallint not null | CHECK `votes_allowed BETWEEN 1 AND 50` |
| `is_active` | boolean not null default true | |
| `created_at`, `updated_at` | timestamptz | `updated_at` por trigger |

- **Jamás** se guarda el código en texto plano. Se muestra/exporta solo al crearlo o regenerarlo.
- Sin `SELECT` público. El admin lee la tabla sin la columna `code_hash` (vista `admin_voter_groups_v` o `REVOKE` por columna).

#### `voter_sessions` (recomendada)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `voter_group_id` | uuid not null | FK → `voter_groups(id)` ON DELETE CASCADE |
| `token_hash` | text not null UNIQUE | SHA-256 del token opaco (el token real solo existe en el navegador) |
| `code_version` | int not null | Copia de `voter_groups.code_version` al crear la sesión |
| `created_at` | timestamptz default now() | |
| `expires_at` | timestamptz not null | TTL recomendado: **14 h** (una jornada) |
| `last_seen_at` | timestamptz | Actualizado como máximo cada pocos minutos (evitar escrituras por cada lectura) |
| `revoked_at` | timestamptz null | `logout_voter` o revocación admin |

Índice: `(voter_group_id)`.

**¿Por qué token de sesión y no reenviar el código en cada petición?**

- El código (secreto de larga vida, impreso en papel) viaja por la red **una sola vez**; luego circula un token de corta vida.
- Es **revocable** individualmente (Salir, dispositivo perdido) sin regenerar el código del grupo.
- Regenerar el código (`code_version++`) invalida de golpe todas las sesiones del grupo.
- El rate limiting se concentra en un único punto (login); `cast_vote` no necesita volver a validar el código ni calcular HMAC.
- Permite métricas de sesiones activas por grupo (útil para soporte en sala).

Una sesión es válida si: existe `token_hash`, `revoked_at IS NULL`, `expires_at > now()`, `code_version` coincide con el del grupo y el grupo está `is_active`.

#### `questions`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `title` | text not null | |
| `description` | text null | Texto extenso permitido |
| `status` | text not null default `'draft'` | CHECK in (`'draft'`, `'open'`, `'closed'`, `'archived'`) |
| `results_visible` | boolean not null default false | Solo puede ser `true` si `status = 'closed'` (CHECK) |
| `allow_repeat_option` | boolean not null default true | Si `false`: un grupo no puede votar dos veces la misma opción (ver nota en [§10.2](#102-flujo-transaccional-de-cast_vote)) |
| `total_votes_enabled_snapshot` | int null | Suma de `votes_allowed` de grupos activos, congelada al abrir y recalculada/confirmada al cerrar |
| `display_order` | int not null default 0 | |
| `opened_at`, `closed_at` | timestamptz null | |
| `created_at`, `updated_at` | timestamptz | |

- CHECK: `results_visible = false OR status = 'closed'`. (Al archivar, `results_visible` vuelve a `false`, o la regla se amplía si se decide mostrar archivadas.)
- Índice: `(status, display_order)`.
- *Opcional por decidir:* índice único parcial `ON questions ((true)) WHERE status = 'open'` para garantizar **una sola pregunta abierta a la vez** (ver [§16](#16-decisiones-abiertas--por-confirmar)).
- **Snapshot:** el denominador histórico ("55 de 55") se lee siempre de `total_votes_enabled_snapshot`; cambios posteriores en grupos o cupos no alteran preguntas cerradas.
- Trigger: rechaza `UPDATE` de `title`, `description`, `allow_repeat_option` y `DELETE` si existen filas en `ballot_receipts` para la pregunta (`ERRCODE` → `QUESTION_HAS_VOTES`).

#### `question_options`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `question_id` | uuid not null | FK → `questions(id)` ON DELETE CASCADE (solo aplica si no hay votos) |
| `label` | text not null | |
| `image_url` | text null | Ruta en bucket `option-images` |
| `display_order` | int not null default 0 | |

- `UNIQUE (question_id, id)` → permite FK compuesta desde `votes` que **garantiza a nivel de BD que la opción pertenece a la pregunta**.
- Índice `(question_id, display_order)`.
- Mismo trigger de bloqueo: no se inserta, edita ni elimina una opción si la pregunta tiene votos o no está en `draft` (*por confirmar si se permite corregir ortografía de `label` en `open` sin votos*).

#### `ballot_receipts` (auditoría y control de cupo)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `question_id` | uuid not null | FK → `questions(id)` ON DELETE RESTRICT |
| `voter_group_id` | uuid not null | FK → `voter_groups(id)` ON DELETE RESTRICT |
| `vote_seq` | smallint not null | CHECK `vote_seq >= 1` |
| `client_request_id` | uuid not null | **UNIQUE** |
| `receipt_code` | text not null | Comprobante corto legible (ej. `K7P-4QX`), aleatorio, alfabeto sin ambigüedad |
| `submitted_at` | timestamptz not null default now() | |

- **NO** existe `UNIQUE (question_id, voter_group_id)` (rompería el multi-voto).
- **SÍ:** `UNIQUE (question_id, voter_group_id, vote_seq)` — última barrera contra votos por encima del cupo incluso ante un error de lógica — y `UNIQUE (client_request_id)` — idempotencia.
- Índices: el UNIQUE compuesto ya sirve para contar por `(question_id, voter_group_id)`; índice adicional `(question_id)` para participación global.
- **No contiene `option_id`**: registra *que* el grupo votó, no *qué* votó.
- Si `allow_repeat_option = false` se llega a usar, se requiere la tabla auxiliar descrita en [§10.2](#102-flujo-transaccional-de-cast_vote).

#### `votes` (papeleta anónima)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | Aleatorio (nunca secuencial) |
| `question_id` | uuid not null | |
| `option_id` | uuid not null | FK compuesta `(question_id, option_id)` → `question_options(question_id, id)` |
| `created_at` | timestamptz | Ver nota de anonimato abajo |

- **Sin `voter_group_id`**: voto secreto por defecto.
- Índice `(question_id, option_id)` para el conteo agregado.
- **Nota de anonimato:** si `votes.created_at` y `ballot_receipts.submitted_at` tienen precisión de microsegundos, ambas filas se pueden correlacionar trivialmente. Mitigación en Fase 1: `votes.created_at` se trunca (p. ej. a la hora) o se omite, y la tabla no se expone a nadie salvo RPC de agregación. Ver límites de este anonimato en [§12.5](#125-alcance-real-del-voto-secreto).

#### `agenda_items`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `title` | text not null | |
| `description` | text null | |
| `start_label` | text null | Horario libre ("9:30 a. m.") |
| `status` | text not null default `'pending'` | CHECK in (`'pending'`, `'in_progress'`, `'done'`, `'postponed'`) |
| `display_order` | int not null | Índice `(display_order)` |
| `created_at`, `updated_at` | timestamptz | |

Lectura pública (RLS `SELECT` para `anon`), escritura solo admin.

#### `voter_login_attempts` (soporte de rate limiting)

| Columna | Tipo | Notas |
|---|---|---|
| `bucket_key` | text | Hash de IP (y opcionalmente huella de dispositivo); nunca la IP en claro |
| `window_start` | timestamptz | Ventana fija (p. ej. 1 min / 15 min) |
| `attempts` | int | |
| PK | `(bucket_key, window_start)` | Limpieza periódica de ventanas antiguas |

Solo accesible por `service_role` (Edge Function).

### 8.3 Tablas de fases futuras (esquema conceptual, no se migran en Fase 1)

#### `floor_requests` — Pedir la palabra

| Columna | Notas |
|---|---|
| `id` uuid PK | |
| `voter_group_id` uuid FK | Grupo que solicita |
| `voter_session_id` uuid FK null | Sesión desde la que se pidió |
| `speaker_name` text | Nombre de quien intervendrá |
| `topic` text null | Tema breve |
| `agenda_item_id` uuid FK null | Punto del orden del día |
| `status` text | `waiting` → `speaking` → `attended` / `cancelled` |
| `created_at` timestamptz default **now() del servidor** | **Único criterio de orden** (nunca hora del cliente) |
| `called_at`, `finished_at` timestamptz | |
| `handled_by` uuid FK → `admin_users` | |

- Índice `(status, created_at, id)`; desempate determinista por `id`.
- Índice único parcial `(voter_group_id) WHERE status IN ('waiting','speaking')` → una solicitud activa por grupo (*por confirmar*).
- Inserción solo vía RPC `request_floor(p_session_token, …)`; moderación vía RPC de admin.

#### `projects` — Banco de proyectos

| Columna | Notas |
|---|---|
| `id` uuid PK | |
| `title`, `summary` text | |
| `region`, `category` text | Filtros |
| `year` int | Filtro |
| `tags` text[] | Índice GIN |
| `cover_image_path`, `document_path` text | Bucket `project-docs` |
| `is_published` boolean | Solo publicados son visibles al público |
| `created_at`, `updated_at` | |

---

## 9. API de servidor: RPCs y Edge Functions

### 9.1 Públicas (votante y proyección)

| Nombre | Tipo | Ejecuta | Descripción |
|---|---|---|---|
| `voter-login` | Edge Function | público | Normaliza el código, aplica rate limiting, calcula HMAC con el pepper secreto y llama a `validate_voter_code` con `service_role`. Devuelve token opaco + datos del grupo. |
| `validate_voter_code(p_code_hash, p_user_agent)` | RPC | **solo `service_role`** | Busca el grupo por `code_hash`, verifica `is_active`, crea `voter_sessions` y retorna `{ token, group_name, votes_allowed, expires_at }`. `REVOKE EXECUTE` a `anon` y `authenticated` para que el rate limit no se pueda saltar llamando la RPC directo. |
| `get_voter_context(p_session_token)` | RPC | `anon` | Valida la sesión y devuelve grupo, `votes_allowed` y, para cada pregunta abierta, `votes_used`/`votes_remaining`. |
| `cast_vote(p_session_token, p_question_id, p_option_id, p_client_request_id)` | RPC | `anon` | Voto individual atómico e idempotente ([§10.2](#102-flujo-transaccional-de-cast_vote)). |
| `logout_voter(p_session_token)` | RPC | `anon` | Marca `revoked_at`. |
| `get_public_questions()` | RPC | `anon` | Preguntas `open`/`closed` con opciones (sin conteos). |
| `get_results_summary(p_question_id uuid default null)` | RPC | `anon` | Participación de todas (o una) pregunta pública; conteos por opción **solo** si `closed` y `results_visible`. |
| `get_agenda()` | RPC o `SELECT` con RLS | `anon` | Orden del día. |

### 9.2 Administración (requieren `is_admin()`)

`admin_create_groups(jsonb)` (devuelve los códigos en claro **una única vez**), `admin_regenerate_code(p_group_id)`, `admin_update_group(...)`, `admin_open_question(p_id)`, `admin_close_question(p_id)`, `admin_set_results_visible(p_id, p_visible)`, `admin_archive_question(p_id)`, `admin_reorder_agenda(jsonb)`, `admin_get_live_participation()`. Las operaciones CRUD simples (agenda, opciones en `draft`) pueden hacerse con `supabase.from()` bajo RLS de admin.

> La generación de códigos y el HMAC requieren el pepper; por eso `admin_create_groups` y `admin_regenerate_code` se exponen a través de una Edge Function de admin (verifica JWT + `is_admin()`), o el pepper se guarda en **Supabase Vault** y la RPC lo lee internamente. Decisión de implementación de la Fase 1; en ningún caso el pepper llega al navegador.

### 9.3 Códigos de error estables

Las RPCs lanzan errores con mensaje = código estable (y `ERRCODE` personalizado, p. ej. clase `P0001` con `HINT`). El frontend los traduce en `lib/errors.ts`.

| Código | Significado | Mensaje UI sugerido |
|---|---|---|
| `INVALID_CODE` | Código inexistente | "El código no es válido. Verifícalo con tu delegación." |
| `RATE_LIMITED` | Demasiados intentos | "Demasiados intentos. Espera {n} segundos." |
| `INVALID_SESSION` | Token inexistente, revocado o de una versión anterior del código | "Tu sesión no es válida. Ingresa tu código de nuevo." |
| `SESSION_EXPIRED` | TTL vencido | "Tu sesión expiró. Ingresa tu código de nuevo." |
| `GROUP_INACTIVE` | Grupo desactivado | "Este código está deshabilitado. Comunícate con la mesa." |
| `QUESTION_NOT_OPEN` | Pregunta no abierta | "Esta votación no está abierta." |
| `INVALID_OPTION` | La opción no pertenece a la pregunta | "Opción no válida." |
| `NO_VOTES_REMAINING` | Cupo agotado | "Ya usaste todos tus votos en esta pregunta." |
| `REPEAT_OPTION_NOT_ALLOWED` | `allow_repeat_option = false` y ya votó esa opción | "Ya votaste por esta opción." |
| `REQUEST_ID_CONFLICT` | `client_request_id` existe pero de otro grupo/pregunta | "Error de envío, intenta de nuevo." |
| `QUESTION_HAS_VOTES` | Edición/eliminación bloqueada | "La pregunta ya tiene votos: archívala y crea una nueva." |
| `INVALID_TRANSITION` | Cambio de estado no permitido | "Transición de estado no permitida." |
| `NOT_ADMIN` | Sin permisos | "No autorizado." |

### 9.4 Contrato de respuesta de `cast_vote`

```json
{
  "receipt_code": "K7P-4QX",
  "vote_seq": 1,
  "votes_allowed": 2,
  "votes_remaining": 1,
  "server_time": "2026-…T…Z",
  "idempotent_replay": false
}
```

---

## 10. Concurrencia y votación en vivo

### 10.1 Por qué no se necesita una cola externa

- PostgreSQL ya resuelve concurrencia con **transacciones ACID, bloqueos por fila y constraints**. Cada voto es una transacción corta (decenas de milisegundos); cientos de votos simultáneos se ejecutan en paralelo y solo se serializan los que compiten por el **mismo grupo**.
- Una cola (RabbitMQ/Redis) añadiría infraestructura que **no cabe en $0**, otro punto de falla y, sobre todo, **voto asíncrono**: la persona no sabría en el momento si su voto quedó registrado. Aquí la respuesta es síncrona y con comprobante.
- La única "cola" real del sistema es **Pedir la palabra**, y es simplemente una tabla ordenada por `created_at` del servidor.
- Escala esperada: cientos de votantes, del orden de miles de votos en toda la jornada → volumen trivial para PostgreSQL. El cuello de botella real son los **límites del plan gratuito** (conexiones, CPU del cómputo compartido), por eso la prueba de estrés de la Fase 4 es obligatoria.

### 10.2 Flujo transaccional de `cast_vote`

`cast_vote(p_session_token text, p_question_id uuid, p_option_id uuid, p_client_request_id uuid)` — `SECURITY DEFINER`, `SET search_path = ''` (o `public, pg_temp` explícito), una sola transacción:

1. **Validar sesión:** `token_hash = sha256(p_session_token)`, no revocada, no expirada, `code_version` vigente, grupo `is_active`. Si no → `INVALID_SESSION` / `SESSION_EXPIRED` / `GROUP_INACTIVE`. Se obtiene `v_group_id`.
2. **Idempotencia (lectura rápida):** si `p_client_request_id` ya existe en `ballot_receipts`:
   - si pertenece al mismo grupo y pregunta → retornar el **comprobante original** (`idempotent_replay = true`) sin descontar otro voto;
   - si no → `REQUEST_ID_CONFLICT`.
3. **Bloquear el grupo:** `SELECT votes_allowed FROM voter_groups WHERE id = v_group_id FOR UPDATE;`
   Serializa únicamente las peticiones simultáneas **del mismo grupo/código** (p. ej. dos celulares de la misma delegación) sin frenar a los demás.
4. **Re-verificar idempotencia tras el lock.** Dos reintentos con el mismo `client_request_id` pueden pasar el paso 2 a la vez; el segundo debe volver a mirar después de obtener el lock. Como red de seguridad adicional, una `unique_violation` sobre `client_request_id` se captura y se resuelve como en el paso 2.
5. **Validar pregunta y opción:** la pregunta existe y `status = 'open'` (→ `QUESTION_NOT_OPEN`); `p_option_id` pertenece a `p_question_id` (→ `INVALID_OPTION`; la FK compuesta de `votes` lo garantiza también).
6. **Verificar cupo:** `v_used := count(*) FROM ballot_receipts WHERE question_id = … AND voter_group_id = …` (usa el índice único). Si `v_used >= votes_allowed` → `NO_VOTES_REMAINING`.
   - **Nota `allow_repeat_option = false`:** como `ballot_receipts` no guarda la opción (para no romper el secreto), esta regla requiere una tabla auxiliar `ballot_option_marks(question_id, voter_group_id, option_hash)` con `option_hash = HMAC(option_id, sal por pregunta)` y `UNIQUE (question_id, voter_group_id, option_hash)`. Debilita parcialmente el secreto, por lo que **no se implementa en la Fase 1** salvo que se confirme la necesidad.
7. **Insertar** en `ballot_receipts` (`vote_seq = v_used + 1`, `receipt_code` aleatorio) y en `votes` (sin referencia al grupo), dentro de la misma transacción.
8. **Retornar** `receipt_code`, `vote_seq`, `votes_allowed`, `votes_remaining = votes_allowed − vote_seq`, `server_time`.

Garantías finales a nivel de BD, independientes de la lógica: `UNIQUE (question_id, voter_group_id, vote_seq)`, `UNIQUE (client_request_id)`, FK compuesta opción↔pregunta y CHECK de estados.

### 10.3 Evitar el "hot row" del contador global

- **No** existe una fila contador global (`questions.votes_cast += 1`): todas las transacciones competirían por esa fila y se serializarían, convirtiéndola en el cuello de botella.
- La participación se calcula con **lecturas agregadas indexadas** (`count(*) FROM ballot_receipts WHERE question_id = …`, índice `(question_id)`) y los resultados con `count(*) … GROUP BY option_id` sobre `(question_id, option_id)`. Con miles de filas, estas consultas tardan milisegundos.
- Se exponen mediante `get_results_summary()`; la frecuencia de consulta se controla desde el cliente (polling 2–10 s) y, para admin/proyección, con Broadcast ([§11](#11-tiempo-real-y-actualización-de-datos)).
- Si la prueba de estrés lo exigiera: caché de resumen con vigencia de 2–3 s (tabla `results_cache` actualizada como máximo una vez por ventana) — no se implementa salvo evidencia.

### 10.4 Cambios de grupos durante una votación abierta

`total_votes_enabled_snapshot` se congela al abrir la pregunta. Para que el denominador y los cupos sean coherentes, **mientras exista una pregunta `open` se bloquea** (trigger) la modificación de `votes_allowed`, `is_active` y la creación/eliminación de grupos. Al cerrar, el snapshot se confirma. *Alternativa a evaluar si se necesita flexibilidad:* tabla `question_group_quotas` con el cupo congelado por pregunta.

---

## 11. Tiempo real y actualización de datos

| Cliente | Mecanismo | Frecuencia | Motivo |
|---|---|---|---|
| Votantes (celulares) | **Polling** de `get_results_summary` / `get_voter_context` | 5–10 s con *jitter* aleatorio, solo con la pestaña visible (Page Visibility API), *backoff* ante errores | Cientos de celulares con WebSocket abierto podrían agotar el límite de conexiones Realtime concurrentes del plan gratuito. |
| `/proyeccion` | **Realtime Broadcast** (canal `participation:{question_id}`) + polling de respaldo cada 5 s | Evento por voto (o agrupado) | Una sola pantalla; requiere sensación "en vivo". |
| `/admin/monitor` | **Realtime Broadcast** (canal privado de admin) | Evento por voto | Pocas conexiones. |

- El Broadcast se emite desde la BD (trigger `AFTER INSERT` en `ballot_receipts` con `realtime.send(...)`) y **solo lleva participación** (`votes_cast`, `votes_enabled`), nunca conteos por opción mientras la pregunta está abierta.
- Los cambios de estado (`open`, `closed`, `results_visible`) también se emiten por Broadcast para que la proyección dispare la animación de revelación.
- Canales de admin: privados con políticas RLS sobre `realtime.messages` restringidas a `is_admin()`.
- Si hay degradación de Realtime, todos los clientes siguen funcionando por polling: **Realtime es una mejora, no una dependencia**.

---

## 12. Seguridad

### 12.1 RLS y privilegios

- RLS **habilitado en todas las tablas**, sin políticas permisivas por defecto (deny-by-default).
- `anon` **no** tiene `SELECT`/`INSERT`/`UPDATE`/`DELETE` sobre `voter_groups`, `voter_sessions`, `ballot_receipts`, `votes`, `voter_login_attempts`, `admin_users`. Toda interacción pasa por RPCs `SECURITY DEFINER` con `GRANT EXECUTE` explícito; al resto de funciones se les hace `REVOKE EXECUTE ... FROM public, anon`.
- Lectura pública directa permitida solo en: `agenda_items` y, en Fase 5, `projects WHERE is_published`.
- Funciones `SECURITY DEFINER` siempre con `search_path` fijo y nombres calificados por esquema.
- Considerar mover las RPCs internas a un esquema no expuesto por PostgREST y exponer solo las públicas.

### 12.2 Administradores

- Supabase Auth (correo + contraseña) con **MFA TOTP** recomendado; registro público deshabilitado (los admins se invitan).
- Políticas y RPCs de admin verifican `is_admin()` (y, si se habilita MFA obligatorio, `auth.jwt()->>'aal' = 'aal2'`).
- Ocultar `/admin` en el frontend **no** es seguridad; la seguridad está en la BD.
- La clave `service_role` (o *secret key*) **nunca** va al frontend, al repositorio ni a variables `VITE_*`. Solo vive en los secretos de Edge Functions.

### 12.3 Códigos de votación

- Generados con CSPRNG, alfabeto sin caracteres ambiguos (sin `O/0`, `I/1/L`), p. ej. `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (31 símbolos). Con 8 caracteres ≈ 8,5 × 10¹¹ combinaciones (formato final en [§16](#16-decisiones-abiertas--por-confirmar)).
- Se almacenan como **HMAC-SHA256 con pepper secreto** (no SHA-256 simple): es determinista (permite búsqueda indexada por `code_hash`) y, si la base se filtrara, sin el pepper no se pueden probar códigos por fuerza bruta offline. No se usa bcrypt/argon2 con sal por fila porque impediría la búsqueda directa.
- Normalización idéntica en generación y validación (mayúsculas, sin espacios/guiones).
- Regenerar un código incrementa `code_version` e invalida todas las sesiones del grupo.

### 12.4 Rate limiting

- Edge Function `voter-login`: límite por hash de IP (p. ej. 10 intentos/min y 30/15 min), registrado en `voter_login_attempts`. Respuesta `RATE_LIMITED` con `retry_after`.
- **Riesgo de NAT compartida:** en el auditorio muchos celulares pueden salir por la **misma IP pública** (Wi-Fi del evento). Los umbrales deben calibrarse para no bloquear a toda la sala; se combina con un límite por huella de dispositivo y la alta entropía del código es la defensa principal.
- `cast_vote` no necesita rate limit fuerte: exige un token válido y el cupo es finito.

### 12.5 Alcance real del voto secreto

- El diseño separa *quién votó* (`ballot_receipts`) de *qué se votó* (`votes`), sin FK entre ellas, con IDs aleatorios y marcas de tiempo truncadas. Esto garantiza el secreto **frente al público, los votantes y la interfaz de administración** (que nunca expone tablas crudas).
- **Limitación honesta:** quien tenga acceso de superusuario a PostgreSQL podría correlacionar ambas inserciones (misma transacción, metadatos internos como `xmin`, orden físico, logs). Mitigaciones: mínimo de personas con acceso al proyecto Supabase, sin acceso SQL directo durante el evento, logs de sentencias desactivados para estas tablas. Si la asamblea exige garantías criptográficas más fuertes, se requiere otro diseño (fuera del presupuesto y alcance actual).
- En multi-voto, el secreto es **por grupo/delegación** (el código es del grupo, no de la persona).

### 12.6 Storage

- Bucket `option-images`: **lectura pública**; `INSERT`/`UPDATE`/`DELETE` solo para `is_admin()` mediante políticas en `storage.objects`.
- Restricciones del bucket: `allowed_mime_types = ['image/webp', 'image/jpeg', 'image/png']` (preferido `image/webp`), `file_size_limit` ≈ **300 KB**.
- Compresión en cliente antes de subir: `createImageBitmap` + `<canvas>`/`OffscreenCanvas` → `toBlob('image/webp', ~0.8)`, máx. **600×600 px**. Nombres de archivo `{question_id}/{option_id}-{uuid}.webp` (evita colisiones y caché obsoleta).
- Bucket futuro `project-docs` (PDF): lectura pública solo de documentos publicados; escritura admin.

### 12.7 Frontend

- Sin `dangerouslySetInnerHTML` con contenido de la BD (preguntas y opciones se renderizan como texto).
- Cabeceras de seguridad en el hosting (`_headers` de Cloudflare Pages): `Content-Security-Policy` limitada al dominio de Supabase, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'` (excepto si la proyección se embebiera).
- `sessionStorage` solo guarda el token de sesión, nunca el código.

---

## 13. Guía visual (tokens provisionales)

> **Valores aproximados observados en los diseños de referencia. Deben verificarse y ajustarse contra el archivo oficial de diseño o el manual de marca de Scouts de Colombia antes de la Fase 2.**

| Token (Tailwind) | HEX aprox. | Uso |
|---|---|---|
| `impulso-purple` | `#612296` | Fondo principal, con trama de símbolos Scout tenues |
| `impulso-gold` | `#B8934A` | Botones principales, banner, pie de página |
| `impulso-olive` | `#9BA417` | Tarjeta de pregunta, opciones, cintillo de resultados |
| `impulso-orange` | `#EC5823` | CTA críticos: VOTAR, "Evalua el Efecto WOW" |
| `impulso-white` | `#FFFFFF` | Tipografía principal de alto contraste |

**Accesibilidad — contraste WCAG (cálculo preliminar con los HEX aproximados):**

| Combinación | Contraste aprox. | AA texto normal (4.5:1) | AA texto grande (3:1) |
|---|---|---|---|
| Blanco sobre morado `#612296` | ~9.6:1 | ✅ | ✅ |
| Blanco sobre naranja `#EC5823` | ~3.5:1 | ❌ | ✅ |
| Blanco sobre verde oliva `#9BA417` | ~2.7:1 | ❌ | ❌ |
| Blanco sobre dorado `#B8934A` | ~2.3:1 | ❌ | ❌ |

**Implicaciones:** texto blanco sobre dorado y verde oliva **no cumple AA** ni siquiera en tamaño grande, crítico en auditorios muy iluminados y en proyección. Opciones: usar texto oscuro (morado o casi negro) sobre esos fondos, definir variantes más oscuras (`impulso-gold-700`, `impulso-olive-700`) para fondos con texto, o reservar dorado/oliva para bordes y superficies decorativas. Texto sobre naranja: solo en tamaño grande/negrita (≥ 18,66 px negrita), como el botón VOTAR.

Otras pautas: mobile-first, áreas táctiles ≥ 44×44 px, foco visible, `prefers-reduced-motion`, tipografía *por confirmar* (servida localmente o con `font-display: swap` para no bloquear el render con datos móviles), assets en SVG (logos, íconos) y WebP (ilustraciones, trama).

---

## 14. Operación y despliegue

### 14.1 Entornos

| Entorno | Uso |
|---|---|
| Local | `supabase start` (Docker) + `npm run dev`. Datos de `seed.sql`. |
| Staging *(recomendado)* | Proyecto Supabase gratuito separado para la prueba de estrés y ensayos. |
| Producción | Proyecto Supabase del evento + Cloudflare Pages desde la rama `main`. |

> El plan gratuito de Supabase limita el número de proyectos activos por organización; verificar disponibilidad para staging + producción.

### 14.2 Límites del plan gratuito (verificar valores vigentes antes del evento)

Referencias aproximadas que **cambian con el tiempo** y deben confirmarse en la página oficial de precios de Supabase: base de datos ~500 MB, Storage ~1 GB, egress ~5 GB/mes, conexiones Realtime concurrentes ~200, mensajes Realtime ~2 M/mes, invocaciones de Edge Functions ~500 K/mes, cómputo compartido de baja capacidad. **Pausa automática tras ~7 días sin actividad.**

### 14.3 Checklist previo al evento (obligatorio)

**Semana previa**
- [ ] Verificar en el dashboard que el proyecto Supabase de producción está **activo** (no pausado). Si estuvo pausado, restaurarlo con antelación (la restauración puede tardar).
- [ ] Generar actividad periódica durante los días previos (ensayos, consultas) para evitar la pausa por inactividad.
- [ ] Revisar **límites vigentes** del plan gratuito (conexiones Realtime, egress, cómputo) frente al número real de asistentes.
- [ ] Ejecutar la **prueba de estrés** (Fase 4) contra staging con la versión final.
- [ ] Generar e imprimir códigos de votación; entregarlos en sobres por delegación. Archivo de códigos guardado fuera del repositorio y destruido tras el evento.
- [ ] Verificar que los admins tienen acceso y MFA configurado.
- [ ] Cargar agenda, preguntas (en `draft`) y fotos de opciones; verificar peso de imágenes.

**Día del evento**
- [ ] **Backup** previo (`supabase db dump` / `pg_dump`) — el plan gratuito no ofrece restauración puntual (PITR).
- [ ] Probar en sala: Wi-Fi del evento + datos móviles, proyector en 16:9, un voto de prueba en una pregunta de ensayo que luego se **archiva**.
- [ ] Confirmar que no hay grupos ni cupos pendientes de modificar (quedan bloqueados mientras haya una pregunta abierta).
- [ ] Mesa de soporte con un admin para regenerar códigos o revocar sesiones.

**Después del evento**
- [ ] Backup final y exportación de resultados (CSV/PDF) para el acta.
- [ ] Desactivar todos los grupos/códigos y revocar sesiones.

### 14.4 Despliegue

- Frontend: Cloudflare Pages conectado a GitHub; `main` → producción, ramas → *preview deployments*. Variables `VITE_*` configuradas en el panel del hosting.
- Base de datos: migraciones con Supabase CLI (`supabase db push`) desde una máquina de confianza; nunca cambios manuales en el dashboard sin migración equivalente.
- Edge Functions: `supabase functions deploy`; secretos con `supabase secrets set` (pepper, etc.).
- **Congelamiento de cambios** (*freeze*) al menos 48 h antes del evento; solo correcciones críticas.

---

## 15. Hoja de ruta y pruebas obligatorias

| Fase | Entregables | Criterio de salida |
|---|---|---|
| **Fase 0 — Contrato técnico** *(actual)* | `ARCHITECTURE.md` + `README.md` | Documento revisado por la comisión; decisiones abiertas críticas resueltas o asumidas explícitamente. |
| **Fase 1 — Base de datos Supabase** | Migraciones SQL (tablas, constraints, índices, triggers), RLS, buckets y políticas de Storage, RPCs `validate_voter_code`, `cast_vote`, `get_results_summary`, `get_voter_context`, `logout_voter` y RPCs de admin del ciclo de vida, Edge Function `voter-login`, `seed.sql`, tipos generados. **Pruebas pgTAP:** doble voto, exceso de cupo, idempotencia por `client_request_id`, opción de otra pregunta, pregunta no abierta, ocultamiento de conteos mientras está abierta, RLS de `anon` sobre cada tabla sensible, bloqueo de edición con votos. | `supabase test db` en verde. Prueba de concurrencia básica (N transacciones paralelas del mismo grupo) sin votos por encima del cupo. |
| **Fase 2 — MVP votantes** | Pantallas 1 a 4 fieles al diseño, Orden del día de solo lectura, sesión temporal en `sessionStorage`, polling con pausa en segundo plano, mapeo de errores. | Flujo completo probado en celulares Android/iOS de gama baja y en red 3G/4G simulada; bundle inicial objetivo < 200 KB gzip. |
| **Fase 3 — Admin + Proyección** | `/admin` desktop-first (agenda, grupos y códigos, preguntas/opciones con WebP, ciclo de vida, revelar resultados, monitoreo en vivo) y `/proyeccion` 16:9 con contador y revelación animada. | Ensayo completo de una sesión de votación de punta a punta con proyector real. |
| **Fase 4 — Prueba de estrés (obligatoria)** | Script en `scripts/stress/` (k6, Artillery o Node con concurrencia controlada) contra **staging**. | Ver criterios abajo. **Sin Fase 4 aprobada no se usa el sistema en la asamblea.** |
| **Fase 5 — Módulos futuros** | Pedir la palabra, Banco de proyectos, integración de "Evalua el Efecto WOW". | Según definición de cada módulo. |

**Escenarios de la prueba de estrés (Fase 4):**

1. 200–500 peticiones simultáneas a `cast_vote` desde grupos distintos.
2. Múltiples peticiones **en paralelo con el mismo código/sesión** (simula varios celulares de una delegación).
3. Reintentos con el **mismo `client_request_id`** (simula mala señal).
4. Códigos inválidos en ráfaga contra `voter-login` (verifica rate limiting sin bloquear tráfico legítimo de la misma IP).
5. Polling simultáneo de `get_results_summary` desde todos los clientes simulados durante la votación.

**Criterios de aceptación:**

- `count(votes)` = `count(ballot_receipts)` por pregunta, y coinciden con los envíos exitosos reportados por el script.
- Ningún grupo supera `votes_allowed` en ninguna pregunta.
- Los reintentos idempotentes no generan filas adicionales.
- Ningún conteo por opción aparece en respuestas de red mientras la pregunta está abierta.
- Latencia p95 de `cast_vote` < 1 s y tasa de error no controlada = 0 %.
- Sin agotamiento de conexiones (PostgREST/Realtime) bajo la carga esperada × 1,5.

---

## 16. Decisiones abiertas / Por confirmar

| # | Decisión | Supuesto actual | Impacto si cambia | Debe resolverse antes de |
|---|---|---|---|---|
| D1 | **Voto secreto vs. voto nominal** | Secreto por defecto (`votes` sin grupo). | Voto nominal requiere `option_id` en `ballot_receipts` (o FK de `votes` al grupo) y otra política de visibilidad. | **Fase 1** |
| D2 | **Número de asistentes/grupos simultáneos** y si un código puede usarse desde **varios celulares a la vez** | Sí se permite; `FOR UPDATE` serializa con seguridad. | Si se exige un solo dispositivo: invalidar sesiones previas al crear una nueva. Afecta umbrales de rate limit y dimensionamiento Realtime. | Fase 1 |
| D3 | **Formato de códigos** (longitud, alfabeto, política de regeneración) | 8 caracteres, alfabeto sin ambigüedad, presentados como `XXXX-XXXX`; regeneración solo por admin con invalidación de sesiones. | Afecta entropía, umbrales de rate limit y diseño de impresión. | Fase 1 |
| D4 | **Regla de `votes_allowed`**: solo por grupo o con tope por pregunta | Solo por grupo. | Añadir `questions.max_votes_per_group` (nullable) y usar `LEAST(votes_allowed, max_votes_per_group)` en `cast_vote` y en el snapshot. Es barato añadirlo desde la Fase 1. | **Fase 1** |
| D5 | **¿Una sola pregunta abierta a la vez?** | Recomendado sí (simplifica papeleta y proyección). | Si hay varias simultáneas, la papeleta necesita selector de pregunta y la proyección un modo multi-pregunta. | Fase 1 |
| D6 | **Cambios de grupos/cupos con una pregunta abierta** | Bloqueados por trigger. | Si se requiere flexibilidad: tabla `question_group_quotas` congelada por pregunta. | Fase 1 |
| D7 | **Unidad del contador de participación**: votos emitidos/habilitados vs. grupos que votaron/total | "X de Y **votos** emitidos" (suma de cupos). | Mostrar "grupos que han votado" requiere una consulta distinta; ambas son baratas. Definir el texto exacto de proyección. | Fase 2 |
| D8 | **`allow_repeat_option = false`** | No se usa (siempre `true`). | Requiere tabla auxiliar que debilita parcialmente el secreto ([§10.2](#102-flujo-transaccional-de-cast_vote)). | Fase 1 |
| D9 | **Persistencia de sesión**: `sessionStorage` vs. `localStorage` | `sessionStorage` (por pestaña; se pierde al cerrar la pestaña o si el navegador la descarta). | Algunos navegadores móviles descartan pestañas en segundo plano → la persona debe reingresar el código. `localStorage` con TTL corto es más cómodo pero menos seguro en dispositivos compartidos. | Fase 2 |
| D10 | **Funcionamiento del botón "Evalua el Efecto WOW"** | Visible e inactivo. | Puede ser un enlace externo (formulario) o un módulo interno con tabla propia. | Fase 5 |
| D11 | **Paleta HEX oficial, tipografías y assets** (SVG/WebP finales) | Tokens aproximados de [§13](#13-guía-visual-tokens-provisionales). | Ajuste de tokens Tailwind; posible cambio de colores de texto por contraste. | Fase 2 |
| D12 | **Visibilidad de preguntas archivadas** | No se muestran al público. | Ajustar RPC y CHECK de `results_visible`. | Fase 2 |
| D13 | **Contenido de `/proyeccion` sin pregunta activa** | Logo + punto actual del orden del día. | Solo UI. | Fase 3 |
| D14 | **Hosting definitivo** (Cloudflare Pages vs. Vercel) | Cloudflare Pages. | Configuración de cabeceras y despliegue. | Fase 2 |
| D15 | **Conectividad del recinto** (Wi-Fi del evento, cobertura móvil, NAT compartida) | Desconocida. | Umbrales de rate limit, intervalo de polling y plan de contingencia (p. ej. mesa de votación asistida). | Fase 4 |

---

## 17. Registro de cambios del documento

| Fecha | Versión | Cambio | Autor |
|---|---|---|---|
| 2026-12-18 | 0.1.0 | Versión inicial del contrato de arquitectura (Fase 0). | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
