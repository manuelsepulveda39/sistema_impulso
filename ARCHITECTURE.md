# ARCHITECTURE.md — Sistema IMPULSO

> **Documento vivo y contrato de arquitectura.** Es la fuente de verdad para todo el desarrollo del Sistema IMPULSO, ya lo hagan personas o asistentes de IA (Claude Code, Codex). Cualquier cambio de diseño se registra aquí **antes** de implementarlo y se anota en el [Registro de cambios](#17-registro-de-cambios-del-documento).

| Campo | Valor |
|---|---|
| Sistema | Sistema IMPULSO |
| Evento | Asamblea Nacional Rover — Scouts de Colombia / Red de Jóvenes - Scouts de Colombia |
| Equipo | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
| Fase actual | **v0.9.0 — Fases 0 a 5 construidas, probadas manualmente y listas.** Fase 6 (v0.9.0): proyección con 3 modos + códigos de grupo de **4 dígitos** (migración 12 + redespliegue de ambas Edge Functions), probada en **staging** `tsdlzsizxqkgkiqeotqc` y pendiente de aprobación para producción `sistema_impulso`. **Fase 7 (última): despliegue web en servidores de Scouts de Antioquia** ([§14.4](#144-despliegue)). |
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

Plataforma web para la Asamblea Nacional Rover que permite:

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
            │  │ validate-    │  │  /rpc/*      │  │ Broadcast      │  │
            │  │ voter-code + │  │  (anon solo  │  │ (admin +       │  │
            │  │ admin-manage-│  │  RPC permit.)│  │  proyección)   │  │
            │  │ group-code   │  │              │  │                │  │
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

**Flujo de voto (resumen):** código → Edge Function `validate-voter-code` (rate limit + HMAC + validación) → token de sesión opaco en `localStorage` → RPC `cast_vote` por cada voto individual → comprobante corto.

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
│   │   └── voterSession.ts    # Lectura/escritura del token en localStorage (D9)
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
│   ├── config.jsonc           # Config del CLI (formato JSONC del CLI v3; equivale al antiguo config.toml)
│   ├── migrations/            # SQL versionado (Fase 1) — ver §8.3
│   ├── seed.sql               # Datos de prueba SOLO locales (nunca códigos reales)
│   ├── tests/database/        # Pruebas pgTAP: doble voto, cupos, visibilidad, RLS
│   └── functions/
│       ├── .env.example       # Secretos locales de funciones (copiar a functions/.env)
│       ├── _shared/           # env, CORS/HTTP, códigos + HMAC, cliente privilegiado
│       ├── validate-voter-code/      # Votantes: rate limit + HMAC + validate_voter_code
│       └── admin-manage-group-code/  # Admin: crear grupos / regenerar códigos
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
| **Votantes** | `/`, `/votar`, `/resultados`, `/orden-del-dia`, `/pedir-la-palabra`, `/banco-proyectos`, `/banco-proyectos/:id` | **Mobile-first**. En computador se presenta como columna centrada (máx. ~480 px) sobre el fondo morado, conservando la identidad visual. | `MobileVoterLayout` |
| **Administrador** | `/admin/login`, `/admin` (resumen), `/admin/agenda`, `/admin/grupos`, `/admin/preguntas`, `/admin/preguntas/:id`, `/admin` (Control en vivo), `/admin/pedir-la-palabra` (v0.8.0), `/admin/proyectos` (v0.8.0) | **Desktop-first**: barra lateral, tablas de datos, modales ágiles, controles en vivo. Usable en tablet; no optimizado para celular. | `AdminDesktopLayout` |
| **Proyección** | `/proyeccion` (opcional `/proyeccion/:questionId`) | **16:9 panorámico**, solo lectura, tipografía gigante, sin interacción. Pensado para 1920×1080 y escalado con unidades `vw`/`vh`. | `ProjectionLayout` |

- `/admin` y `/proyeccion` se cargan con `React.lazy` para no aumentar el bundle del votante.
- Las rutas de admin están protegidas en el frontend **solo por UX**; la protección real está en RLS/RPC ([§12](#12-seguridad)).
- **v0.8.0:** `/pedir-la-palabra` ([§7.8](#78-pedir-la-palabra-pedir-la-palabra-v080)), `/banco-proyectos` y `/banco-proyectos/:id` ([§7.9](#79-banco-de-proyectos-banco-proyectos-v080)) son módulos completos, cada uno en su propio chunk lazy. Admin: `/admin/pedir-la-palabra` y `/admin/proyectos`.

---

## 7. Flujo de pantallas y reglas funcionales

### 7.1 Pantalla 1 — Inicio (`/`)

- Fondo morado con trama decorativa de símbolos Scout tenues, ilustración superior y banner **"Sistema IMPULSO"**.
- Fila de 4 botones de ícono:
  1. **Votaciones** (urna) → `/votar`
  2. **Orden del día** (libreta/reloj) → `/orden-del-dia`
  3. **Pedir la palabra** (mano) → `/pedir-la-palabra`
  4. **Banco de proyectos** (carpeta/bombillo) → `/banco-proyectos`
- Subtítulo **"Asamblea Nacional Rover"** (antes "Asamblea Nacional de Juventudes Scout"; cambio de nombre del evento en v0.7.0).
- Botón principal inferior: **RESULTADOS** → `/resultados`. *Nombre estandarizado: se descarta la etiqueta "INFORMES" de un borrador previo.*
- Logos de Scouts de Colombia y Red de Jóvenes - Scouts de Colombia (recuadro con fondo morado oscuro translúcido para separarlos de la trama).
- **Escritorio (v0.7.0):** toda la pantalla, incluido el pie dorado con "Evalúa el Efecto WOW" y el logo Antioquia Scout, cabe en el viewport **sin scroll** desde 1366×768: ilustración, banner y casillas doradas se dimensionan con la altura del viewport (`vh`). El panel de los 4 accesos lleva fondo `#461472` al 65 % con desenfoque.
- **Trama de fondo:** mosaico **continuo** (`src/assets/bg/bg-trama-scout-seamless.webp`, 1200 px → 600 css px) generado por `scripts/build-seamless-pattern.mjs` a partir de los motivos oficiales. El mosaico original de Canva amontonaba los motivos en los bordes y dejaba un hueco central, lo que al repetirse producía bandas vacías y costuras.
- Pie dorado con crédito **"Desarrollado por la Comisión Regional de Proyectos de la Región Antioquia Scout 2026"**, logo Antioquia Scout y botón naranja **"Evalua el Efecto WOW"**.
- **"Evalua el Efecto WOW"**: renderizado visualmente pero **inactivo** (`aria-disabled="true"`, sin navegación, `// TODO(WOW): definir funcionamiento — ver ARCHITECTURE.md §16`). Puede mostrar un toast "Próximamente".

### 7.2 Pantalla 2 — Ingreso de código (`/votar`)

- Overlay/pantalla **"VOTACIONES"** con campo "Ingresa tu código de 4 dígitos" y botón **INGRESAR**.
- **v0.9.0:** el código son **4 dígitos** (`0000`–`9999`, tratado siempre como texto: `0482` conserva el cero). Campo con `inputMode="numeric"`, `pattern="[0-9]*"`, `maxLength={4}`, `autoComplete="one-time-code"`; al escribir o pegar se eliminan los caracteres que no son dígitos. Zod exige `^[0-9]{4}$` antes de llamar al servidor.
- El código se valida **en servidor** (Edge Function `validate-voter-code`). Si es válido, se guarda en `localStorage` (clave `impulso.voter.v1`, decisión D9):
  ```json
  { "token": "<opaco>", "groupName": "Región Antioquia Scout", "votesAllowed": 2, "expiresAt": "<ISO>" }
  ```
  **El código en sí nunca se almacena en el navegador.** La sesión vale hasta `expiresAt` (TTL de 14 h en servidor); si el servidor responde `INVALID_SESSION`/`SESSION_EXPIRED`/`GROUP_INACTIVE`, el cliente la borra y vuelve al campo de código.
- Voto sin confirmar por corte de red: se guarda `{ pregunta, opción, client_request_id }` en `localStorage` (`impulso.pendingVote.v1`) para reintentar con el **mismo** id aunque se recargue la página (§10.2).
- El mismo código sirve para todas las preguntas de la jornada (cada una con su propio cupo `votes_allowed`).
- Si ya hay sesión válida, `/votar` salta directo a la papeleta de la pregunta abierta (o a un estado "No hay votaciones abiertas en este momento").
- Opción visible **"Cambiar código / Salir"**: revoca el token en servidor (`logout_voter`) y limpia `localStorage` (sesión y voto pendiente). Útil en dispositivos compartidos.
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

#### 7.3.1 Elecciones de múltiples ganadores (v0.6.0)

Cada pregunta tiene `winners_count` (**x ≥ 1**, por defecto 1):

- Cada voto del cupo efectivo de un grupo (`LEAST(votes_allowed, max_votes_per_group)`) es **una papeleta completa**, enviada con `cast_ballot`.
- En cada papeleta se eligen **n candidatos distintos** (no blanco), `0 ≤ n ≤ x`; está **prohibido repetir** un candidato dentro de la misma papeleta (sí entre papeletas distintas del mismo grupo).
- Las **x − n** selecciones restantes las registra el servidor como **"Voto en blanco"**: la única opción con `is_blank = true` de la pregunta (índice único parcial). El cliente **nunca** envía la opción blanca.
- **x = 1 sin opción blanca** (Sí/No): exactamente 1 opción (`[]` → `SELECTION_REQUIRED`). **x = 1 con opción blanca:** 1 candidato, o `[]` = 1 voto en blanco.
- **x > 1:** para abrir se exige exactamente 1 opción blanca (`MISSING_BLANK_OPTION`) y al menos 1 candidato (`NOT_ENOUGH_OPTIONS`). Con x = 1 se mantiene el mínimo de 2 opciones.
- `total_votes_enabled_snapshot` y `votes_cast` cuentan **papeletas** (`ballot_receipts`), nunca filas de `votes`. Las selecciones totales (`selections_cast` = `votes_cast × x`) solo se publican junto con los conteos.
- **UI (x > 1):** "Escoge hasta X opciones" en la banda oliva, contador "n de X elegidas · (X − n) en blanco", candidatos con toggle (al llegar a X las demás se apagan: "Ya elegiste X de X. Desmarca una para cambiar."), filtro por nombre desde 8 candidatos, panel "Voto en blanco" con "Votar todo en blanco" y **modal de confirmación obligatorio** (candidatos + "(X − n) Votos en blanco") antes de enviar. Con x = 1 la papeleta es la de siempre (la opción blanca, si existe, se muestra como una opción más y se envía como `[]`).
- **Reintento:** el voto pendiente se guarda como `{ questionId, optionIds[], requestId }` (`impulso.pendingVote.v2`; el formato v1 se migra y se borra). El reintento reutiliza exactamente la misma selección y el mismo `client_request_id`.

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
- **Multi-ganador (x > 1):** etiqueta "X cupos a elegir"; candidatos ordenados por votos con barra escalada contra `votes_cast` (máximo 1 por papeleta, nunca > 100 %); "Voto en blanco" aparte, al final, con barra contra `selections_cast` ("de Y selecciones totales"); pie "X de Y votos emitidos" + "Z selecciones en total (X por voto)". Mientras no se publique: solo participación, igual que con x = 1.
- Barras de progreso con CSS/Tailwind (`transition-[width] duration-700`), respetando `prefers-reduced-motion`.

### 7.5 Orden del día (`/orden-del-dia`)

Lista pública de solo lectura de `agenda_items` ordenada por `display_order`, con estado visual (pendiente, en curso, finalizado, aplazado) y horario opcional (`start_label`, texto libre como "9:30 a. m.").

### 7.6 Proyección (`/proyeccion`)

- Muestra la pregunta activa en grande y el contador gigante en vivo **"38 de 55 han votado"**.
- Al cerrar y publicar: transición/revelación animada de resultados (barras que crecen en secuencia).
- Multi-ganador: badge "Elección de X ganadores" con la votación abierta; en resultados, 1 columna hasta 6 opciones, 2 columnas de 7 a 14 y 3 columnas compactas desde 15 (p. ej. 20 candidatos + blanco), con las mismas escalas de §7.4 y los X más votados resaltados.
- La pantalla obedece al estado del servidor (el admin decide qué se revela); controles discretos solo para pantalla completa y para recorrer resultados ya publicados.
- Usa **las mismas RPCs públicas** que los votantes: la proyección nunca tiene acceso privilegiado.
- **Modo de proyección (v0.9.0, `projection_settings.mode`):** la pantalla sigue el modo **estrictamente**:
  - `agenda` → **Orden del día**: punto `in_progress` en tipografía gigante (`start_label` + `title` + `description`) con la etiqueta **EN CURSO**; sin punto activo, espera limpia (*Sistema IMPULSO · Asamblea Nacional Rover* + logos). **Nunca** muestra preguntas, contadores ni resultados.
  - `voting` → **Votaciones**: votación abierta, resultados publicados o espera (con el punto en curso como contexto).
  - `floor_queue` → **Orden de la palabra**: etiqueta «ORDEN DE LA PALABRA» con badge Abierta/Cerrada; «En el micrófono ahora» con el grupo en grande (o «Micrófono disponible»); los **primeros 5** en espera por `queue_seq` ASC, numerados #1–#5 (tarjetas `#461472`, número dorado `#c39551`, texto blanco); «+ N más en espera» si hay más de 5; vacío: «Nadie ha pedido la palabra aún». **Nunca** muestra datos de votaciones.
  - Mientras no se conoce el modo (primera carga) se trata como `agenda`. Transición con *fade* al cambiar.
  - Datos: `get_projection_state()` + `get_results_summary()` + `get_floor_queue_state(NULL)` (vista pública, sin token); Realtime (`projection_state`, `agenda`, `participation`/`question_state`, `floor_queue`, `floor_settings`) con re-fetch al quedar `SUBSCRIBED` + polling de respaldo cada 3 s (pausado con la pestaña oculta).

### 7.7 Panel administrador (`/admin`, desktop-first)

| Sección | Funciones |
|---|---|
| **Orden del día** | CRUD de puntos, reordenamiento (subir/bajar), estado y horario opcional. **Un único punto «En curso»** (índice único en BD): botón «Activar en proyección» / badge «ACTIVO EN PROYECCIÓN» + «Finalizar»; el cambio de punto es atómico (`admin_set_active_agenda_item`) y el anterior pasa a *Realizado* o *Pendiente* según elija el operador. Acceso rápido al control de proyección (indicador + los dos botones). |
| **Control de proyección** (v0.9.0) | Dos botones-interruptor **mutuamente excluyentes** (`aria-pressed`): **«Mostrar votaciones»** (`voting`) y **«Mostrar orden de la palabra»** (`floor_queue`); apagar el activo deja ambos apagados → `agenda`. Indicador siempre visible «Proyección mostrando: Orden del día / Votaciones / Orden de la palabra». Destacado en Control en vivo, mini control en Moderación de palabra y en Orden del día. Avisos no bloqueantes: votación abierta y `mode ≠ voting` → «Hay una votación abierta, pero la proyección muestra {modo}» + «Mostrar votaciones»; alguien con la palabra y `mode ≠ floor_queue` → aviso discreto + «Mostrar orden de la palabra». Cambio optimista con toast; sincronizado por Realtime `projection_state` (re-fetch al `SUBSCRIBED`) + polling 3 s. |
| **Grupos / Delegaciones** | Nombre, `votes_allowed`, estado activo; generación masiva, regeneración individual, impresión/exportación (CSV) de códigos **en el momento de crearlos** (después no se pueden recuperar). v0.9.0: el modal de única vez muestra los 4 dígitos en grande; el CSV escribe el código como `="0482"` para que Excel conserve el cero inicial; aviso de que los grupos con códigos de 8 caracteres deben regenerarse. |
| **Preguntas y opciones** | Crear, editar, eliminar. **Bloqueo estricto** de edición/eliminación si la pregunta tiene votos (lo impone la BD); si hubo un error en una pregunta con votos se **archiva** y se crea otra. Subida de foto opcional por opción (WebP comprimido → Storage). Ciclo de vida `draft → open → closed → archived` y botón explícito "Revelar resultados". |
| **Monitoreo en vivo** | Participación X de Y por pregunta abierta, vía Realtime Broadcast. Sin conteos por opción mientras está abierta (el admin tampoco los ve en la UI hasta cerrar, para evitar filtraciones por pantalla compartida). |
| **Pedir la palabra** (v0.8.0) | `/admin/pedir-la-palabra`: switch «Aceptar solicitudes» (Abierta/Cerrada), contador en espera, «Limpiar fila» (con confirmación), tarjeta «En el micrófono» con tiempo transcurrido y «Finalizar turno», botón grande «Dar palabra al siguiente», tabla «Cola en espera» (#, grupo, hora exacta del servidor, «Dar la palabra» / «Quitar») e «Historial reciente» del día. Realtime + polling 3 s. |
| **Banco de proyectos** (v0.8.0) | `/admin/proyectos`: tabla con búsqueda, filtro publicado/borrador, portada, iniciativa, n.º de fotos y líderes, estado, orden (subir/bajar) y acciones Editar / Publicar-Ocultar / Ver en público / Eliminar. Formulario con Iniciativa, Objetivos y Necesidades (obligatorios), editor dinámico de líderes y contactos (validación Zod por tipo), hasta 6 imágenes (arrastrar o elegir, compresión WebP full + thumb, vista previa, reordenar —la primera es la portada—, texto alternativo, quitar), orden y switch Publicado. Borrar proyecto o imagen borra también sus archivos. |

**Ciclo de vida de una pregunta:**

```text
 draft ──abrir──► open ──cerrar──► closed ──revelar──► closed + results_visible
   │                                  │
   └──eliminar (sin votos)            └──archivar──► archived
 (cualquier estado con votos solo puede pasar a archived; nunca se borra)
```

Las transiciones se hacen **solo vía RPCs de admin** que validan el estado de origen; no se permite `UPDATE` directo de `status`.

### 7.8 Pedir la palabra (`/pedir-la-palabra`, v0.8.0)

- **Sesión:** la misma del votante (`impulso.voter.v1`). Sin sesión se muestra el mismo velo de código de `/votar` con el título «PEDIR LA PALABRA» (`validate-voter-code`); al ingresar, la sesión sirve para ambas vistas.
- **Datos:** `get_floor_queue_state(token)` con **polling cada 6 s** (pausado con la pestaña oculta) + botón «Actualizar ahora». **Sin WebSockets para votantes** (cientos de celulares).
- **Orden:** exclusivamente `queue_seq` (identity asignada por el servidor al insertar; sin empates, ni siquiera en el mismo milisegundo). Nunca la hora del cliente.
- **4 estados de la tarjeta principal:** *Listo* (mano con pulso + botón naranja «PEDIR LA PALABRA») · *En espera* (medalla dorada `#N`, «Hay X grupos antes que tú», «Pedido a las HH:MM:SS» en America/Bogota, «Cancelar mi turno» con confirmación) · *¡Es tu turno!* (resplandor naranja/lima; anillo estático con `prefers-reduced-motion`) · *Fila cerrada* (si el grupo ya esperaba, conserva su posición).
- **Panel en vivo:** «En el micrófono ahora» y «Orden de palabra» (`#1…`), con el propio grupo resaltado en lima y la etiqueta «Tú». En escritorio, 2 columnas.
- **Idempotencia:** el `client_request_id` se guarda en localStorage (`impulso.floorRequest.v1`) **antes** de llamar a `request_floor`; tras un corte de red se reutiliza (el servidor devuelve el mismo turno con `idempotent_replay`). Se descarta al confirmar, al cancelar o cuando el servidor ya no reporta un turno activo.
- Un grupo tiene como máximo **un turno activo** (`waiting`/`speaking`); al pasar a `done`/`cancelled` puede volver a pedir. Quien está hablando no puede cancelarse: lo cierra el moderador.
- Datos públicos: solo nombres de grupo, posiciones y horas. Nunca `code_hash`, tokens, ids de grupos ni `client_request_id`.

### 7.9 Banco de proyectos (`/banco-proyectos`, v0.8.0)

- **Listado:** paginado con `range()` (`PAGE_SIZE = 12`) y botón dorado «Cargar más proyectos» con «Mostrando X de Y» (sin scroll infinito). Solo trae lo que pinta la tarjeta: `initiative`, `objectives_excerpt` (240 caracteres, columna generada), `leaders`, la **miniatura** de la primera imagen (`cover:project_images(thumb_path)` con orden y `limit 1` en la tabla referenciada) y el **conteo** de fotos.
- **Búsqueda:** en servidor, con antirrebote de 300 ms, **sin tildes ni mayúsculas** (`search_text` normalizado por trigger + índice trigram; el cliente normaliza igual y elimina comodines de LIKE). Pastilla con el total («18 iniciativas»).
- **Tarjeta:** portada 16:10 *lazy* con degradado, insignia 📷 N si hay más de una foto, marcador `icon-proyectos` sin fotos, título y extracto en 2 líneas, hasta 2 líderes + «+N más», «Ver proyecto →».
- **Detalle `/banco-proyectos/:id`:** «← Volver al banco», «Compartir» (Web Share API o copiar enlace), galería con *scroll-snap* (deslizar), flechas y miniaturas en escritorio y visor a pantalla completa (Esc, ×, ← →), tarjetas Objetivos (acento lima) y Necesidades (acento dorado) que respetan saltos de línea, líderes como chips y contactos **saneados** con botón Copiar.
- **Contactos saneados (nunca un href escrito tal cual):** WhatsApp → `https://wa.me/<dígitos>` (10 dígitos que empiezan por 3 → +57), teléfono → `tel:`, correo → `mailto:` validado, Instagram → `https://instagram.com/<usuario>`, web → solo `http(s)`; `javascript:`, `data:`, etc. se descartan (y la BD los rechaza con un CHECK).
- **Caché:** 60 s en memoria en el cliente (`src/features/projects/api/`); el panel /admin la invalida al editar. **Sin Realtime.**
- **Imágenes:** `compressProjectImage(file)` → par WebP (respaldo JPEG) *full* ≤ 1200 px (objetivo < 220 KB) + *thumb* ≤ 480 px (objetivo < 55 KB), mismo formato; rutas `projects/{projectId}/{uuid}-full.webp` y `-thumb.webp`, `cacheControl 31536000`. Máximo 6 por proyecto (trigger en BD).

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
| `allow_repeat_option` | boolean not null default true | Si `false`: un grupo no puede votar dos veces la misma opción (ver nota en [§10.2](#102-flujo-transaccional-de-cast_vote)). **Fase 1: CHECK `allow_repeat_option = true`** hasta implementar D8, para que la regla nunca se ignore en silencio. |
| `max_votes_per_group` | smallint null | D4: tope opcional por pregunta (1–50). Cupo efectivo = `LEAST(votes_allowed, max_votes_per_group)`. Solo editable en `draft`. |
| `winners_count` | integer not null default 1 | v0.6.0: selecciones por papeleta (x). CHECK 1–50. Solo editable en `draft` y bloqueado con votos ([§7.3.1](#731-elecciones-de-múltiples-ganadores-v060)). |
| `total_votes_enabled_snapshot` | int null | Suma de cupos efectivos de grupos activos, congelada al abrir y recalculada/confirmada al cerrar |
| `display_order` | int not null default 0 | |
| `opened_at`, `closed_at` | timestamptz null | |
| `created_at`, `updated_at` | timestamptz | |

- CHECK: `results_visible = false OR status = 'closed'`. (Al archivar, `results_visible` vuelve a `false`, o la regla se amplía si se decide mostrar archivadas.)
- Índice: `(status, display_order)`.
- **Implementado (D5):** índice único parcial `questions_single_open_uidx ON questions ((true)) WHERE status = 'open'` → **una sola pregunta abierta a la vez**. Se elimina con una migración si la asamblea decide lo contrario.
- **Snapshot:** el denominador histórico ("55 de 55") se lee siempre de `total_votes_enabled_snapshot`; cambios posteriores en grupos o cupos no alteran preguntas cerradas.
- Trigger `questions_guard`: solo permite las transiciones `draft→open`, `draft→archived`, `open→closed`, `closed→archived`; rechaza editar `title`, `description`, `allow_repeat_option`, `max_votes_per_group`, `winners_count` y el `DELETE` si existen filas en `ballot_receipts` (`QUESTION_HAS_VOTES`); en `closed`/`archived` el contenido no se edita (`QUESTION_NOT_EDITABLE`).
- Privilegios de columna: el admin solo inserta/actualiza `id, title, description, allow_repeat_option, max_votes_per_group, winners_count, display_order`; `status`, `results_visible`, snapshot y fechas cambian **solo** por RPC `admin_*`.

#### `question_options`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `question_id` | uuid not null | FK → `questions(id)` ON DELETE CASCADE (solo aplica si no hay votos) |
| `label` | text not null | |
| `image_path` | text null | Ruta del objeto **dentro** del bucket `option-images` (no URL completa; el frontend arma la URL pública). Sin `/` inicial ni `..` |
| `display_order` | int not null default 0 | |
| `is_blank` | boolean not null default false | v0.6.0: "Voto en blanco". Índice único parcial `question_options_single_blank_uidx (question_id) WHERE is_blank` → máximo 1 por pregunta. Solo se marca/desmarca en `draft`. |

- `UNIQUE (question_id, id)` → permite FK compuesta desde `votes` que **garantiza a nivel de BD que la opción pertenece a la pregunta**.
- Índice `(question_id, display_order)`.
- Trigger `question_options_guard`: altas y bajas solo con la pregunta en `draft`; `label`/`image_path`/orden editables en `draft` u `open` **mientras no haya votos** (corrección de erratas); nada se toca si hay votos.
- El admin puede enviar el `id` al insertar (permite subir la foto a `{question_id}/{option_id}-{uuid}.webp` antes de crear la fila).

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
| `created_at` | timestamptz | **Truncado a la hora (UTC)**: `date_trunc('hour', now(), 'UTC')` |

- **Sin `voter_group_id`**: voto secreto por defecto.
- **Sin UNIQUE sobre `(question_id, option_id)`**: una papeleta multi-ganador inserta `winners_count` filas (p. ej. 0 + 5 = cinco filas del "Voto en blanco"). La migración 07 verifica que no exista ningún índice único extra.
- Índice `(question_id, option_id)` para el conteo agregado.
- **Nota de anonimato:** si `votes.created_at` y `ballot_receipts.submitted_at` tuvieran precisión de microsegundos, ambas filas se correlacionarían trivialmente. Por eso `votes.created_at` se guarda truncado a la hora y la tabla no se expone a nadie salvo RPC de agregación. Ver límites de este anonimato en [§12.5](#125-alcance-real-del-voto-secreto).
- `votes` y `ballot_receipts` son **inmutables**: triggers rechazan `UPDATE`, `DELETE` y `TRUNCATE` para cualquier rol (`IMMUTABLE_RECORD`).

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

- **v0.7.0:** índice único parcial `agenda_items_single_active_uidx` → como máximo **un** punto `in_progress` (también contra escrituras directas del formulario: `23505`, que el frontend traduce como `AGENDA_ACTIVE_CONFLICT`). Trigger por sentencia `agenda_items_broadcast` → aviso Realtime `agenda` ante cualquier cambio.

#### `projection_settings` (v0.7.0, fila única; `mode` desde v0.9.0)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | smallint PK default 1 | CHECK (`id = 1`) |
| `mode` | text not null default `'agenda'` | **v0.9.0.** CHECK `mode IN ('agenda','voting','floor_queue')`. Fuente de verdad del modo de `/proyeccion`. |
| `show_voting` | boolean **GENERATED ALWAYS AS (`mode = 'voting'`) STORED** | Compatibilidad: nunca se desincroniza ni se escribe. Dependencias revisadas: trigger `projection_settings_broadcast` (recreado), `get_projection_state()` (la sigue devolviendo), pgTAP 03 y el frontend (ahora leen `mode`). |
| `updated_at` | timestamptz not null default now() | |

RLS habilitado y **sin grants ni políticas**: nadie la lee ni la escribe directamente. Lectura pública solo vía `get_projection_state()`; escritura solo vía `admin_set_projection_mode()`. Trigger `projection_settings_broadcast` → aviso `projection_state`.

#### `voter_login_attempts` (soporte de rate limiting)

| Columna | Tipo | Notas |
|---|---|---|
| `bucket_key` | text | HMAC-SHA256 de la IP (`login-ip:<ip>`) con `CODE_HMAC_SECRET`; nunca la IP en claro |
| `window_start` | timestamptz | Ventana fija de 1 minuto |
| `attempts` | int | Solo intentos **fallidos** (`INVALID_CODE`) |
| PK | `(bucket_key, window_start)` | Limpieza oportunista de ventanas > 2 h |

Solo accesible dentro de `validate_voter_code` (service_role).

#### `audit_log` (acciones administrativas)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `actor_id` | uuid null | `auth.uid()` del admin (o el `p_actor_id` que pasa la Edge Function) |
| `action` | text | `question.open`, `question.close`, `question.reveal`, `question.hide`, `question.archive`, `group.create`, `group.regenerate_code`, `group.revoke_sessions` |
| `entity`, `entity_id` | text, uuid | |
| `details` | jsonb | Nunca contiene códigos ni opciones votadas |
| `created_at` | timestamptz | |

Lectura solo para admins (RLS); escritura solo desde RPCs.

### 8.3 Migraciones de la Fase 1

| Archivo (`supabase/migrations/`) | Contenido |
|---|---|
| `20261218120000_core_schema.sql` | pgcrypto, deny-by-default de privilegios futuros, esquema `app_private` y helpers, todas las tablas, constraints e índices. |
| `20261218120100_integrity_rules.sql` | Triggers de ciclo de vida, bloqueo de edición con votos, congelamiento de grupos (D6) e inmutabilidad. |
| `20261218120200_voter_rpcs.sql` | `validate_voter_code`, `get_voter_context`, `cast_vote`, `logout_voter`, `get_results_summary`. |
| `20261218120300_admin_rpcs.sql` | `is_admin`, `admin_*` y `svc_*`. |
| `20261218120400_security_rls.sql` | RLS en todas las tablas, privilegios por columna y `GRANT EXECUTE` mínimos. |
| `20261218120500_storage_realtime.sql` | Bucket `option-images` + políticas; Broadcast desde triggers. |
| `20261221120000_multi_winner_ballots.sql` | **v0.6.0** · `questions.winners_count`, `question_options.is_blank` (+ índice único parcial), guardas actualizadas, `admin_open_question` con validación por `winners_count`, nueva `cast_ballot`, `cast_vote` delegado (`USE_CAST_BALLOT` si x > 1), `get_voter_context` / `get_results_summary` / `admin_get_live_participation` / `admin_get_question_results` con `winners_count`, `is_blank` y `selections_cast`. Aplicada en staging y en producción. |
| `20261223120000_floor_queue.sql` | **v0.8.0** · Pedir la palabra: `floor_settings` (singleton) + `floor_requests` (FIFO por `queue_seq`, índices únicos parciales), RPCs públicas `get_floor_queue_state` / `request_floor` / `cancel_my_floor_request` y de admin `admin_get_floor_queue` / `admin_set_floor_open` / `admin_advance_floor_request` / `admin_clear_floor_queue`, avisos `floor_queue` y `floor_settings`. **Solo staging.** |
| `20261223120100_projects_bank.sql` | **v0.8.0** · Banco de proyectos: `pg_trgm`, `projects` (+ `search_text`, `objectives_excerpt`, CHECK de líderes/contactos), `project_images` (máx. 6), RLS, `admin_reorder_projects` / `admin_reorder_project_images`, bucket público `project-images` (512 KB, webp/jpeg/png) con escritura solo admin. **Solo staging.** |
| `20261223120200_projects_bank_public_policies.sql` | **v0.8.0** · Corrección detectada por pgTAP: la política SELECT compartida llamaba a `is_admin()`, que `anon` no puede ejecutar (42501). Se separan las políticas de lectura por rol. **Solo staging.** |
| `20261222120000_projection_agenda_control.sql` | **v0.7.0** · saneamiento + índice único parcial de punto `in_progress`, RPC `admin_set_active_agenda_item`, trigger de aviso `agenda`, tabla singleton `projection_settings` (RLS sin grants) + `get_projection_state` / `admin_set_projection_mode` + aviso `projection_state`. Aplicada en staging y en producción. |
| `20261224120000_projection_modes_numeric_codes.sql` | **v0.9.0** · `projection_settings.mode` (3 modos) con `show_voting` generada; `admin_set_projection_mode(p_mode text)` (se **retira** la firma booleana); `get_projection_state()` y aviso `projection_state` con `mode`. Códigos de 4 dígitos: `validate_voter_code` recreada con **12 fallos/min y 50/h por IP** y alerta global `voter_login.failure_spike` en `audit_log` (≥ 60 fallos/min entre todas las IPs, una fila por minuto, sin bloqueo); índice `voter_login_attempts(window_start)`; `svc_taken_code_hashes()` (solo `service_role`). **Solo staging.** |

El esquema `app_private` **no** está en `api.schemas`: PostgREST no lo expone.

### 8.4 Tablas de la Fase 5 (v0.8.0, migraciones 09–11)

#### `floor_settings` (fila única)

| Columna | Notas |
|---|---|
| `id` smallint PK default 1, `CHECK (id = 1)` | Fila única |
| `is_open` boolean default `true` | ¿Se reciben nuevas solicitudes? |
| `updated_at` timestamptz | |

#### `floor_requests` — Pedir la palabra

| Columna | Notas |
|---|---|
| `id` uuid PK | |
| `queue_seq` bigint `GENERATED ALWAYS AS IDENTITY` UNIQUE | **Único criterio de orden** (FIFO exacto, sin empates) |
| `voter_group_id` uuid FK → `voter_groups` `ON DELETE CASCADE` | Grupo que solicita |
| `client_request_id` uuid UNIQUE | Idempotencia (doble clic / corte de red) |
| `status` text | `waiting` → `speaking` → `done` / `cancelled` |
| `requested_at` timestamptz default **now() del servidor** | |
| `started_at`, `resolved_at` timestamptz null | |

- Índices: único parcial `(voter_group_id) WHERE status IN ('waiting','speaking')` (un turno activo por grupo), único parcial `((true)) WHERE status = 'speaking'` (un solo micrófono) y `(status, queue_seq)`.
- Ambas tablas con RLS **sin políticas ni grants**: todo pasa por RPC `SECURITY DEFINER`. No se bloquea `voter_groups` (sin contención con `cast_ballot`); las carreras las resuelven los índices únicos (`23505` → `ALREADY_IN_QUEUE` o *replay*).

#### `projects` — Banco de proyectos

| Columna | Notas |
|---|---|
| `id` uuid PK | |
| `initiative` text (3–180) | Título de la iniciativa |
| `objectives`, `needs` text (1–6000) | Se muestran respetando saltos de línea |
| `leaders` jsonb `[{name, role?}]` | ≤ 20; validado por CHECK (`app_private.valid_project_leaders`) |
| `contacts` jsonb `[{type, label?, value}]` | ≤ 20; `type` ∈ whatsapp, phone, email, instagram, web, other; sin esquemas peligrosos (CHECK) |
| `is_published` boolean default `true` | El público solo ve lo publicado |
| `display_order` int | |
| `objectives_excerpt` text **generada** | `left(objectives, 240)` para las tarjetas |
| `search_text` text | Mantenido por trigger: minúsculas y sin tildes de iniciativa, objetivos, necesidades y nombres de líderes; índice GIN trigram (`pg_trgm` en `extensions`) |
| `created_at`, `updated_at` (trigger) | |

- Índice `(is_published, display_order, created_at desc)`.

#### `project_images`

| Columna | Notas |
|---|---|
| `id` uuid PK | |
| `project_id` uuid FK `ON DELETE CASCADE` | |
| `image_path`, `thumb_path` text | Rutas dentro del bucket `project-images` |
| `alt_text` text null (≤ 200) | |
| `display_order` int | La primera es la portada |
| `created_at` | |

- Índice `(project_id, display_order)`; trigger: máximo **6** imágenes por proyecto (`TOO_MANY_PROJECT_IMAGES`).
- RLS: `anon` ve solo proyectos publicados y sus imágenes (políticas sin `is_admin()`, migración 11); `authenticated` ve lo publicado o todo si es admin; escritura solo admin. **Sin Realtime.**

---|---|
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
| `validate-voter-code` | Edge Function (`verify_jwt = false`) | público | `POST { code }` (v0.9.0: texto de exactamente 4 dígitos; otro formato → 401 `INVALID_CODE` **sin consultar la BD**; cada `INVALID_CODE` espera 300–400 ms). Normaliza el código, calcula `HMAC(código)` y `HMAC(IP)` con `CODE_HMAC_SECRET` y llama a `validate_voter_code` con la clave privilegiada. Responde `{ ok, session: { token, groupName, votesAllowed, expiresAt } }` o `{ ok: false, error: { code, retryAfter? } }` (401 `INVALID_CODE`, 403 `GROUP_INACTIVE`, 429 `RATE_LIMITED` + `Retry-After`). |
| `validate_voter_code(p_code_hash, p_rate_key)` | RPC | **solo `service_role`** | Aplica el rate limit, busca el grupo por `code_hash`, verifica `is_active`, crea `voter_sessions` y retorna jsonb `{ ok, session_token, group_name, votes_allowed, expires_at }`. Devuelve los errores como datos (no excepciones) para que el intento fallido quede registrado. `REVOKE EXECUTE` a `anon`/`authenticated`: el rate limit y el HMAC no se pueden saltar. |
| `get_voter_context(p_session_token)` | RPC | `anon` | Valida la sesión y devuelve `group_name`, `votes_allowed`, `session_expires_at` y `open_questions[]` con `votes_quota`, `votes_used`, `votes_remaining` y opciones (sin conteos). |
| `cast_ballot(p_session_token, p_question_id, p_option_ids uuid[], p_client_request_id)` | RPC | `anon` | **v0.6.0.** Una papeleta completa, atómica e idempotente: 1 fila en `ballot_receipts` + `winners_count` filas en `votes` (n candidatos + x − n blancos). Valida NULL/duplicados/opción blanca/cantidad ([§10.2](#102-flujo-transaccional-de-cast_vote)). Responde solo datos del comprobante. |
| `cast_vote(p_session_token, p_question_id, p_option_id, p_client_request_id)` | RPC | `anon` | Compatibilidad: con `winners_count = 1` delega en `cast_ballot` (opción blanca → `[]`); con `winners_count > 1` → `USE_CAST_BALLOT`. |
| `logout_voter(p_session_token)` | RPC | `anon` | Marca `revoked_at` (silencioso si el token no existe). |
| `get_results_summary(p_question_id uuid default null)` | RPC | `anon` | Preguntas `open`/`closed` con participación (`votes_cast` = papeletas, `votes_enabled`, `groups_voted`), `winners_count` y opciones (con `is_blank`); el campo `votes` por opción y `selections_cast` **solo** aparecen si `closed` y `results_visible` (publicadas: candidatos por votos DESC y blanco al final). Sirve a `/resultados` y `/proyeccion`. |
| `get_projection_state()` | RPC | `anon` | **v0.7.0 / v0.9.0.** `{ mode, show_voting, updated_at, active_agenda_item }` (`mode` ∈ `agenda`, `voting`, `floor_queue`; punto `in_progress` o `null`). Sin datos de votos. Los datos de la cola para `/proyeccion` salen de `get_floor_queue_state(NULL)`. |
| `agenda_items` | `SELECT` directo con RLS | `anon` | Orden del día. |
| `get_floor_queue_state(p_session_token default null)` | RPC | `anon` | **v0.8.0.** `{ is_open, server_now, session_valid, group_name, speaking{queue_seq, group_name, started_at, is_mine}, waiting_count, queue[{position, queue_seq, group_name, requested_at, is_mine}], my_request{id, queue_seq, status, position, requested_at, started_at} }`. `session_valid`: `null` sin token, `false` si no sirve. |
| `request_floor(p_session_token, p_client_request_id)` | RPC | `anon` | **v0.8.0.** Idempotente → `{ ok, idempotent_replay, request{…, position} }`. Errores: `FLOOR_QUEUE_CLOSED`, `ALREADY_IN_QUEUE` (DETAIL = posición), `REQUEST_ID_CONFLICT`, errores de sesión. |
| `cancel_my_floor_request(p_session_token)` | RPC | `anon` | **v0.8.0.** Solo el turno propio en `waiting`. `FLOOR_ALREADY_SPEAKING` / `NO_ACTIVE_FLOOR_REQUEST`. |
| `projects`, `project_images` | `SELECT` directo con RLS | `anon` | **v0.8.0.** Solo proyectos publicados y sus imágenes; búsqueda con `ilike` sobre `search_text`. |

### 9.2 Administración

**RPCs (usuario autenticado; cada una verifica `is_admin()` y lanza `NOT_ADMIN`):**
`admin_open_question(id)`, `admin_close_question(id)`, `admin_set_results_visible(id, visible)`, `admin_archive_question(id, reason?)`, `admin_get_live_participation()`, `admin_get_question_results(id)` (solo `closed`/`archived`), `admin_revoke_group_sessions(group_id)`, `admin_reorder_agenda(ids[])`, `admin_reorder_questions(ids[])`, `admin_reorder_options(question_id, ids[])`, **v0.7.0:** `admin_set_active_agenda_item(item_id \| null, previous_status = 'done')` (atómica, serializada con *advisory lock*; `previous_status` ∈ `done`, `pending`; `null` solo desactiva) y `admin_set_projection_mode(p_mode text)` (**v0.9.0**: `agenda` \| `voting` \| `floor_queue`, otro valor → `INVALID_PROJECTION_MODE`; la firma booleana de v0.7.0 se retiró). Ambas registran en `audit_log`. **v0.8.0:** `admin_get_floor_queue()` (`is_open`, `speaking`, `waiting` en orden de `queue_seq` con hora exacta del servidor, `history` = últimos 20 turnos `done`/`cancelled` del día en America/Bogota), `admin_set_floor_open(is_open)`, `admin_advance_floor_request(request_id, action)` con `action` ∈ `start_speaking` (cierra el turno anterior como `done` en la misma transacción; *advisory lock*), `mark_done`, `cancel` (errores `INVALID_FLOOR_ACTION`, `INVALID_FLOOR_TRANSITION`, `FLOOR_REQUEST_NOT_FOUND`), `admin_clear_floor_queue()` (`waiting`/`speaking` → `cancelled`), `admin_reorder_projects(ids[])` y `admin_reorder_project_images(project_id, ids[])`. Las de la fila registran en `audit_log`.

**CRUD directo con `supabase.from()` bajo RLS de admin:** agenda, `projects` y `project_images` (v0.8.0), preguntas y opciones (con los límites de columna y los triggers de §8.2), y `voter_groups` (solo `name`, `votes_allowed`, `is_active`; al leer, pedir columnas explícitas: `code_hash` no es legible y `select('*')` falla).

**Edge Function `admin-manage-group-code`** (los códigos requieren el pepper, que solo vive en Edge Functions; no se usa Vault):

| Acción | Cuerpo | Respuesta |
|---|---|---|
| Crear grupos (1–300, atómico) | `{ action: "create", groups: [{ name, votesAllowed, isActive? }] }` | `{ ok, groups: [{ id, name, votesAllowed, isActive, code: "0482" }] }` |
| Regenerar código | `{ action: "regenerate", groupId }` | `{ ok, group: { id, name, codeVersion, revokedSessions, code } }` |

La función valida **ella misma** el `Authorization: Bearer <access_token>` con `auth.getUser()`, exige fila activa en `admin_users` (RPC `svc_get_active_admin`) y, si `REQUIRE_ADMIN_MFA=true`, el claim `aal = aal2`. Luego llama a `svc_create_voter_groups` / `svc_regenerate_group_code` (solo `service_role`). **v0.9.0:** antes de generar lee `svc_taken_code_hashes()` y descarta todo candidato cuyo HMAC ya exista; si aun así PostgreSQL rechaza por `code_hash` (`23505` → `CODE_COLLISION`, p. ej. dos admins a la vez) vuelve a leer y reintenta hasta **25** veces; si se agota responde `409 CODE_SPACE_EXHAUSTED` o `500 CODE_COLLISION` (error controlado). Los códigos en claro se devuelven **una sola vez** con `Cache-Control: no-store`.

### 9.3 Códigos de error estables

Las RPCs lanzan `RAISE EXCEPTION '<CÓDIGO>' USING ERRCODE = 'P0001'` (a veces con `DETAIL` en español). PostgREST lo devuelve como HTTP 400 con `{ "code": "P0001", "message": "<CÓDIGO>" }`; supabase-js lo expone en `error.message`. Las Edge Functions responden `{ ok: false, error: { code } }`. El frontend traduce **códigos**, nunca mensajes, en `lib/errors.ts`.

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
| `DUPLICATE_OPTION_IN_BALLOT` | Candidato repetido dentro de una papeleta | "No puedes marcar el mismo candidato dos veces." |
| `TOO_MANY_SELECTIONS` | Más candidatos que `winners_count` | "Marcaste más opciones de las permitidas." |
| `SELECTION_REQUIRED` | Papeleta vacía en una pregunta de 1 ganador sin opción blanca | "Debes elegir una opción." |
| `MISSING_BLANK_OPTION` | x > 1 sin exactamente 1 opción "Voto en blanco" (al abrir o al votar) | "Falta la opción «Voto en blanco»." |
| `NOT_ENOUGH_OPTIONS` | x > 1 sin ningún candidato además del blanco | "Agrega al menos 1 candidato." |
| `USE_CAST_BALLOT` | `cast_vote` sobre una pregunta multi-ganador (cliente desactualizado) | "La papeleta cambió. Recarga la página." |
| `REPEAT_OPTION_NOT_ALLOWED` | `allow_repeat_option = false` y ya votó esa opción | "Ya votaste por esta opción." |
| `REQUEST_ID_CONFLICT` | `client_request_id` existe pero de otro grupo/pregunta | "Error de envío, intenta de nuevo." |
| `QUESTION_HAS_VOTES` | Edición/eliminación bloqueada | "La pregunta ya tiene votos: archívala y crea una nueva." |
| `INVALID_TRANSITION` | Cambio de estado no permitido | "Transición de estado no permitida." |
| `NOT_ADMIN` | Sin permisos | "No autorizado." |
| `INVALID_REQUEST` | Parámetros ausentes o mal formados | "Solicitud no válida." |
| `QUESTION_NOT_FOUND` | La pregunta no existe | "La pregunta no existe." |
| `QUESTION_NEEDS_OPTIONS` | Abrir con menos de 2 opciones | "Agrega al menos 2 opciones antes de abrir." |
| `ANOTHER_QUESTION_OPEN` | Ya hay una votación abierta (D5) | "Cierra la votación abierta antes de abrir otra." |
| `NO_ACTIVE_GROUPS` | No hay grupos activos al abrir | "No hay grupos activos habilitados para votar." |
| `QUESTION_NOT_EDITABLE` | Contenido bloqueado por estado | "Esta pregunta ya no se puede editar." |
| `QUESTION_NOT_CLOSED` | Resultados de admin pedidos con la pregunta abierta | "Cierra la votación para ver los resultados." |
| `GROUPS_LOCKED_DURING_VOTING` | Cambio de cupos/grupos con votación abierta (D6) | "Cierra la votación antes de modificar grupos o cupos." |
| `GROUP_NAME_TAKEN` | Nombre de grupo repetido | "Ya existe un grupo con ese nombre." |
| `GROUP_NOT_FOUND` | Grupo inexistente | "El grupo no existe." |
| `CODE_COLLISION` | Colisión de hash al generar códigos (v0.9.0: la función descarta hashes existentes y reintenta hasta 25 veces) | "No se pudo generar el código, intenta de nuevo." |
| `CODE_SPACE_EXHAUSTED` | v0.9.0 · no quedan códigos de 4 dígitos libres para el lote pedido (9 988 asignables) | "No quedan códigos disponibles para tantos grupos." |
| `IMMUTABLE_RECORD` | Intento de modificar votos/comprobantes | — (no debería verse en la UI) |
| `INVALID_PREVIOUS_STATUS` | `p_previous_status` distinto de `done` / `pending` | "El punto anterior solo puede pasar a Realizado o Pendiente." |
| `AGENDA_ITEM_NOT_FOUND` | El punto a activar no existe | "El punto del orden del día ya no existe. Recarga la lista." |
| `INVALID_PROJECTION_MODE` | modo nulo o distinto de `agenda`, `voting`, `floor_queue` (v0.9.0) | "Modo de proyección no válido." |
| `FLOOR_QUEUE_CLOSED` | v0.8.0 · la fila no acepta solicitudes | "La fila de palabra está cerrada por el momento." |
| `ALREADY_IN_QUEUE` | v0.8.0 · el grupo ya tiene un turno activo (DETAIL = posición o `speaking`) | "Tu grupo ya está en la fila de palabra." (el cliente recarga y muestra el turno) |
| `FLOOR_ALREADY_SPEAKING` | v0.8.0 · cancelar mientras se habla | "Ya tienes la palabra: el moderador cerrará tu turno al terminar." |
| `NO_ACTIVE_FLOOR_REQUEST` | v0.8.0 · cancelar sin turno en espera | "Tu grupo no tiene un turno en espera." |
| `FLOOR_REQUEST_NOT_FOUND` / `INVALID_FLOOR_TRANSITION` / `INVALID_FLOOR_ACTION` | v0.8.0 · moderación sobre un turno que cambió | "Ese turno cambió de estado. Recarga la fila." |
| `TOO_MANY_PROJECT_IMAGES` | v0.8.0 · 7.ª imagen de un proyecto | "Cada proyecto admite como máximo 6 imágenes." |
| `AGENDA_ACTIVE_CONFLICT` (cliente) | `23505` sobre `agenda_items_single_active_uidx` | "Ya hay otro punto «En curso». Usa «Activar en proyección»…" |
| `UNAUTHENTICATED` / `MFA_REQUIRED` | Edge Function de admin sin JWT válido / sin aal2 | "Inicia sesión de nuevo." / "Completa la verificación en dos pasos." |
| `INVALID_ACTION`, `DUPLICATE_NAME_IN_BATCH` | Edge Function de admin: acción desconocida / nombres repetidos en el lote | "Solicitud no válida." / "Hay nombres repetidos en la lista." |
| `SERVER_MISCONFIGURED`, `INTERNAL_ERROR`, `METHOD_NOT_ALLOWED` | Fallos de configuración o del servidor | "Error del servidor. Avisa a la mesa técnica." |

### 9.4 Contrato de respuesta de `cast_ballot` / `cast_vote`

```json
{
  "ok": true,
  "receipt_code": "K7P-4QX",
  "question_id": "…",
  "vote_seq": 1,
  "votes_allowed": 2,
  "votes_remaining": 1,
  "submitted_at": "2026-…T…Z",
  "server_time": "2026-…T…Z",
  "idempotent_replay": false
}
```

La respuesta (incluida la de un replay) **no** contiene las opciones elegidas ni la cantidad de blancos. `votes_allowed` es el **cupo efectivo** de la pregunta (`LEAST(votes_allowed, max_votes_per_group)`) y `votes_remaining` se recalcula en servidor (también en un reintento idempotente).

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
5. **Validar pregunta y opción:** `SELECT … FROM questions WHERE id = … FOR SHARE` → existe y `status = 'open'` (→ `QUESTION_NOT_OPEN`); `p_option_id` pertenece a `p_question_id` (→ `INVALID_OPTION`; la FK compuesta de `votes` lo garantiza también). El `FOR SHARE` hace que `admin_close_question` (que toma `FOR UPDATE`) espere a los votos en curso y que los votos posteriores vean la pregunta ya cerrada: no hay votos "después del cierre".
6. **Verificar cupo:** `v_used := count(*) FROM ballot_receipts WHERE question_id = … AND voter_group_id = …` (usa el índice único). Si `v_used >= LEAST(votes_allowed, max_votes_per_group)` → `NO_VOTES_REMAINING`.
   - **Nota `allow_repeat_option = false`:** como `ballot_receipts` no guarda la opción (para no romper el secreto), esta regla requiere una tabla auxiliar `ballot_option_marks(question_id, voter_group_id, option_hash)` con `option_hash = HMAC(option_id, sal por pregunta)` y `UNIQUE (question_id, voter_group_id, option_hash)`. Debilita parcialmente el secreto, por lo que **no se implementa en la Fase 1** salvo que se confirme la necesidad.
7. **Insertar** en `ballot_receipts` (`vote_seq = v_used + 1`, `receipt_code` aleatorio) y en `votes` (sin referencia al grupo), dentro de la misma transacción.
8. **Retornar** `receipt_code`, `vote_seq`, `votes_allowed`, `votes_remaining = votes_allowed − vote_seq`, `server_time`.

**`cast_ballot` (v0.6.0)** sigue exactamente los pasos 1–8 con la papeleta `p_option_ids` en lugar de una opción: tras el bloqueo y la re-verificación de idempotencia valida, en orden, elementos NULL (`INVALID_OPTION`), duplicados (`DUPLICATE_OPTION_IN_BALLOT`), `n ≤ winners_count` (`TOO_MANY_SELECTIONS`), pertenencia y `is_blank = false` de cada candidato (`INVALID_OPTION`) y, si `x − n > 0`, la existencia de la opción blanca (`MISSING_BLANK_OPTION` / `SELECTION_REQUIRED`). Inserta 1 comprobante y `x` filas de `votes` en la misma transacción; no actualiza `questions`. El aviso Realtime de participación sale del trigger de `ballot_receipts`: **1 por papeleta**, no por selección.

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
| `/proyeccion` | **Realtime Broadcast** (tópico público `impulso:public`) + polling de respaldo cada 5 s | Evento por voto | Una sola pantalla; requiere sensación "en vivo". |
| `/admin` (Control en vivo) | **Realtime Broadcast** (mismo tópico) + `admin_get_live_participation()` para el detalle por grupo | Evento por voto | Pocas conexiones. |
| `/pedir-la-palabra` (votantes) | **Polling** de `get_floor_queue_state` | 6 s (pausado con la pestaña oculta) + botón «Actualizar ahora» | Igual que el resto de vistas de votante: sin WebSockets. |
| `/admin/pedir-la-palabra` | **Realtime** (`floor_queue`, `floor_settings`) + polling 3 s | Evento por cambio de la fila | Moderación en vivo. |
| `/banco-proyectos` | Consulta bajo demanda + caché de 60 s | — | Contenido casi estático: **sin Realtime**. |

- El Broadcast se emite desde la BD con `realtime.send(payload, event, 'impulso:public', false)`:
  - `participation` (trigger `AFTER INSERT` en `ballot_receipts`) → `{ question_id, votes_cast, votes_enabled, groups_voted }`;
  - `question_state` (trigger en cambios de `status`/`results_visible`) → `{ question_id, status, results_visible }`, para que la proyección dispare la revelación y luego pida `get_results_summary`;
  - **v0.7.0** `agenda` (trigger por sentencia en `agenda_items`: crear, editar texto, estado, reordenar, eliminar) → `{ active_item_id }`;
  - **v0.7.0 / v0.9.0** `projection_state` (trigger en `projection_settings`) → `{ mode, show_voting, updated_at }`;
  - **v0.8.0** `floor_queue` (trigger por sentencia en `floor_requests`) → `{ waiting_count, speaking_seq }` y `floor_settings` → `{ is_open, updated_at }`. **El payload es solo una pista:** se calcula dentro de cada transacción, así que con solicitudes simultáneas puede llegar desfasado o desordenado (en la prueba de 20 simultáneas el último aviso decía 17). El admin **no** usa esos números: cada aviso solo dispara un re-fetch de `admin_get_floor_queue()`.
- Un cliente de supabase-js reutiliza **un canal por tópico**: cada página abre una sola suscripción a `impulso:public` y reparte los avisos (p. ej. `/proyeccion` refresca el modo ante `agenda`/`projection_state`, la cola ante `floor_queue`/`floor_settings` y el resumen ante el resto).
- **Nunca** se emiten conteos por opción. Como el contenido es público, el tópico es público (`private = false`): suscribirse requiere solo la Publishable key. Si en el futuro se emiten datos sensibles, crear un tópico privado con políticas RLS sobre `realtime.messages` restringidas a `is_admin()`.
- `realtime.send` se ejecuta dentro de un bloque que captura errores: **si Realtime falla, el voto no se revierte**.
- Si hay degradación de Realtime, todos los clientes siguen funcionando por polling: **Realtime es una mejora, no una dependencia**.
- **Arranque en frío (observado en la prueba en la nube del 2026-12-18):** la primera suscripción del día "despierta" Realtime (partición diaria de `realtime.messages` + replicación). Los mensajes emitidos en el primer ~1–2 s se pierden: se perdió la apertura y no se entregaron 2 avisos de participación, aunque la BD sí los generó. Con Realtime "caliente" la entrega es fiable. Por eso: al recibir `SUBSCRIBED`, el cliente **siempre** vuelve a pedir el estado completo (`get_results_summary`) y mantiene el polling de respaldo; y `/proyeccion` y `/admin` (Control en vivo) se abren minutos antes de cada votación.

---

## 12. Seguridad

### 12.1 RLS y privilegios

- RLS **habilitado en todas las tablas**, sin políticas permisivas por defecto (deny-by-default).
- `anon` **no** tiene `SELECT`/`INSERT`/`UPDATE`/`DELETE` sobre `voter_groups`, `voter_sessions`, `ballot_receipts`, `votes`, `voter_login_attempts`, `admin_users`. Toda interacción pasa por RPCs `SECURITY DEFINER` con `GRANT EXECUTE` explícito; al resto de funciones se les hace `REVOKE EXECUTE ... FROM public, anon`.
- Lectura pública directa permitida solo en: `agenda_items` y (v0.8.0) `projects WHERE is_published` + `project_images` de proyectos publicados. Las políticas de `anon` **no** llaman a `is_admin()` (sin `EXECUTE` para `anon`).
- Funciones `SECURITY DEFINER` siempre con `search_path` fijo y nombres calificados por esquema.
- Helpers internos en el esquema `app_private` (no expuesto por PostgREST, sin `USAGE` para `anon`/`authenticated`). Los triggers que consultan otras tablas son `SECURITY DEFINER` para funcionar aunque el admin no tenga acceso a `ballot_receipts`.
- `ALTER DEFAULT PRIVILEGES` revoca de `anon`/`authenticated` (y `EXECUTE` de `PUBLIC`) los privilegios por defecto de Supabase sobre objetos **futuros**: cada tabla o función nueva exige `GRANT` explícito en su migración.
- Privilegios por columna: el admin no puede leer `voter_groups.code_hash` ni escribir `questions.status`/`results_visible`/snapshot.

### 12.2 Administradores

- Supabase Auth (correo + contraseña) con **MFA TOTP** recomendado; registro público deshabilitado (los admins se invitan).
- Políticas y RPCs de admin verifican `is_admin()`. La Edge Function `admin-manage-group-code` valida el token con Auth y el registro activo en `admin_users` dentro de la propia función, y exige `aal2` si `REQUIRE_ADMIN_MFA=true`. *Pendiente:* exigir `aal2` también en `is_admin()` cuando se confirme que el plan permite MFA TOTP.
- Ocultar `/admin` en el frontend **no** es seguridad; la seguridad está en la BD.
- La clave `service_role` (o *secret key*) **nunca** va al frontend, al repositorio ni a variables `VITE_*`. Solo vive en los secretos de Edge Functions.

### 12.3 Códigos de votación

- **v0.9.0: 4 dígitos numéricos (`0000`–`9999`), siempre como texto** (`0482` conserva el cero inicial en BD, API, CSV y pantalla). Generados con CSPRNG (`crypto.getRandomValues`) y muestreo por rechazo sin sesgo de módulo; **nunca** se asignan los triviales `0000`, `1111`…`9999`, `1234`, `4321` (9 988 códigos asignables).
- Se almacenan como **HMAC-SHA256 con pepper secreto** (`CODE_HMAC_SECRET`, obligatorio): determinista (búsqueda indexada por `code_hash`) y, si la base se filtrara, sin el pepper no se pueden probar códigos offline. No se usa bcrypt/argon2 con sal por fila porque impediría la búsqueda directa.
- Normalización idéntica en generación y validación: se quitan los espacios y se exige `^[0-9]{4}$` (sin letras, guiones ni otras longitudes). Los códigos de 8 caracteres anteriores quedan rechazados por formato: **tras desplegar v0.9.0 hay que regenerar los códigos de todos los grupos existentes.**
- Mensaje firmado: `HMAC-SHA256(CODE_HMAC_SECRET, "voter-code:v1:" + código)`; IP: `HMAC-SHA256(CODE_HMAC_SECRET, "login-ip:" + ip)`. Implementado una sola vez en `supabase/functions/_shared/codes.ts` (pruebas: `codes.test.ts`). Se conserva el prefijo `v1`: el cambio de formato ya invalida los códigos viejos y no hace falta rotar el secreto. **Cambiar el secreto o el prefijo invalida todos los códigos emitidos.**
- Regenerar un código incrementa `code_version` e invalida todas las sesiones del grupo.

### 12.4 Código de 4 dígitos: riesgo aceptado y controles compensatorios (v0.9.0)

**Riesgo aceptado.** 10 000 combinaciones es poco frente a los 8,5 × 10¹¹ del formato anterior: con ~100–300 grupos activos, un intento al azar acierta con probabilidad ~1–3 %. La comisión lo acepta por usabilidad (dictado en voz alta, teclado numérico, entrega en sala) y porque un código solo permite votar el cupo del grupo durante la jornada. Se compensa con:

| Control | Dónde | Valor |
|---|---|---|
| Formato estricto | `validate-voter-code` | `^[0-9]{4}$`; otro formato → `INVALID_CODE` sin consultar la BD |
| Retraso en fallos | `validate-voter-code` | 300–400 ms (con jitter) en **cada** `INVALID_CODE`; los ingresos válidos no esperan |
| Rate limit por IP (solo fallos) | `validate_voter_code` | **12 por minuto y 50 por hora** por `HMAC(IP)`; `RATE_LIMITED` + `Retry-After` |
| Alerta global | `validate_voter_code` | ≥ **60 fallos/min** entre todas las IPs → `audit_log` `voter_login.failure_spike` (`{minute, failures, threshold}`, una fila por minuto). **No** bloquea ni añade latencia a los ingresos válidos |
| HMAC con pepper | BD | un volcado de `voter_groups` no permite recuperar códigos |
| Operación | runbook | códigos entregados el día del evento; regeneración inmediata ante sospecha de filtración (revoca sesiones) |

- **Por qué 12/50:** un barrido de las 10 000 combinaciones desde una IP tardaría ≥ 200 h al ritmo de 50/h, mientras que en un auditorio con Wi-Fi compartido (muchos celulares tras **una** IP pública) los ingresos correctos no consumen cupo y 12 errores por minuto cubren a varias delegaciones equivocándose a la vez. **Plan B** si el Wi-Fi del evento se bloquea por errores ajenos: usar **datos móviles** (otra IP) o esperar el `Retry-After` (< 1 min); la mesa puede ingresar el código en un celular propio.
- La IP se toma del primer valor de `x-forwarded-for`, que un atacante podría falsificar para rotar de bucket: por eso existe la alerta **global** (no depende de la IP) y el retraso por intento.
- `cast_vote` / `cast_ballot` no necesitan rate limit fuerte: exigen un token válido y el cupo es finito.

### 12.5 Alcance real del voto secreto

- El diseño separa *quién votó* (`ballot_receipts`) de *qué se votó* (`votes`), sin FK entre ellas, con IDs aleatorios y marcas de tiempo truncadas. Esto garantiza el secreto **frente al público, los votantes y la interfaz de administración** (que nunca expone tablas crudas).
- **Limitación honesta:** quien tenga acceso de superusuario a PostgreSQL podría correlacionar ambas inserciones (misma transacción, metadatos internos como `xmin`, orden físico, logs). Mitigaciones: mínimo de personas con acceso al proyecto Supabase, sin acceso SQL directo durante el evento, logs de sentencias desactivados para estas tablas. Si la asamblea exige garantías criptográficas más fuertes, se requiere otro diseño (fuera del presupuesto y alcance actual).
- En multi-voto, el secreto es **por grupo/delegación** (el código es del grupo, no de la persona).

### 12.6 Storage

- Bucket `option-images`: **lectura pública**; `INSERT`/`UPDATE`/`DELETE` solo para `is_admin()` mediante políticas en `storage.objects`.
- Restricciones del bucket: `allowed_mime_types = ['image/webp', 'image/jpeg', 'image/png']` (preferido `image/webp`), `file_size_limit` ≈ **300 KB**.
- Compresión en cliente antes de subir: `createImageBitmap` + `<canvas>`/`OffscreenCanvas` → `toBlob('image/webp', ~0.8)`, máx. **600×600 px**. Nombres de archivo `{question_id}/{option_id}-{uuid}.webp` (evita colisiones y caché obsoleta).
- **v0.8.0** Bucket `project-images`: **lectura pública**, escritura solo admin (4 políticas con `is_admin()`), `file_size_limit` **512 KB**, webp/jpeg/png. Par *full* (≤ 1200 px) + *thumb* (≤ 480 px) por imagen en `projects/{project_id}/{uuid}-full|thumb.webp`, `cacheControl 31536000`. Nota: el bucket es público, así que la URL de una foto de un **borrador** es accesible si alguien conoce la ruta (UUID no adivinable); la fila en `project_images` sí está oculta por RLS.
- Bucket futuro `project-docs` (PDF): lectura pública solo de documentos publicados; escritura admin.

### 12.7 Frontend

- Sin `dangerouslySetInnerHTML` con contenido de la BD (preguntas y opciones se renderizan como texto).
- Cabeceras de seguridad en el hosting (`_headers` de Cloudflare Pages): `Content-Security-Policy` limitada al dominio de Supabase, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'` (excepto si la proyección se embebiera).
- `localStorage` solo guarda el token de sesión (y un voto pendiente sin confirmar), nunca el código. En dispositivos compartidos, usar "Cambiar código / Salir".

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
| Staging *(permanente)* | Proyecto Supabase gratuito separado (`sistema-impulso-stress`): prueba de estrés, ensayos y primer destino de toda migración/función nueva antes de producción. |
| Producción | Proyecto Supabase del evento (`sistema_impulso`) + frontend estático en los **servidores web de Scouts de Antioquia** (alternativas: Cloudflare Pages / Vercel). |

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
- [ ] Abrir `/proyeccion` y `/admin` (Control en vivo) al menos 5 minutos antes de la primera votación (Realtime en frío, ver §11).
- [ ] Verificar que los grupos/preguntas `[PRUEBA-NUBE]` de los ensayos estén desactivados/archivados (los votos de prueba son inmutables y no se borran; no afectan denominadores ni resultados públicos).
- [ ] Mesa de soporte con un admin para regenerar códigos o revocar sesiones.

**Después del evento**
- [ ] Backup final y exportación de resultados (CSV/PDF) para el acta.
- [ ] Desactivar todos los grupos/códigos y revocar sesiones.

### 14.4 Despliegue

- **Frontend (Fase 7, última):** `npm run build` → `dist/` publicado en los servidores web de Scouts de Antioquia (Nginx, Apache/cPanel o IIS) con HTTPS, **fallback SPA** a `/index.html`, cabeceras equivalentes a `public/_headers` (nosniff, `Referrer-Policy`, `X-Frame-Options: DENY` + `frame-ancestors 'none'`, caché inmutable en `/assets/*`, `index.html` sin caché larga), `ALLOWED_ORIGINS` con el dominio real y **prueba de humo** en ese dominio (recarga de cada ruta, login de votante con 4 dígitos, `/admin`, `/proyeccion` en los 3 modos, sin errores CORS). Configuraciones de ejemplo en el README. Variables de build: solo `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`. Alternativas opcionales: Cloudflare Pages (`_redirects`/`_headers` incluidos) o Vercel (`vercel.json`).
- Base de datos: migraciones con Supabase CLI (`npx supabase db push --remote`; en el CLI v3 sin `--remote` apunta a la BD local) desde una máquina de confianza; nunca cambios manuales en el dashboard sin migración equivalente. Revisar antes con `npx supabase db push --remote --dry-run`.
- Edge Functions (la configuración de `supabase/config.jsonc` se aplica al desplegar):
  ```bash
  npx supabase functions deploy validate-voter-code --no-verify-jwt   # votantes sin cuenta
  npx supabase functions deploy admin-manage-group-code               # verify_jwt = true
  ```
  `--no-verify-jwt` es redundante con `"verify_jwt": false` del config, pero explícito. **v0.9.0:** la migración 12 y **ambas** funciones se despliegan juntas (la función nueva de grupos usa `svc_taken_code_hashes()`; la migración retira la firma booleana del modo de proyección que usaba el panel anterior). En el CLI 3.7 conviene añadir `--use-api` (empaqueta en el servidor, sin Docker). Si tras desplegar el gateway rechazara tokens válidos de admin (401 "Invalid JWT", posible con claves de firma asimétricas), redesplegar `admin-manage-group-code` con `--no-verify-jwt`: la función ya valida el token y `admin_users` por sí misma.
- Secretos: `npx supabase secrets set NOMBRE=valor` (no se suben al repo). `CODE_HMAC_SECRET` ya está configurado en la nube.
- **Congelamiento de cambios** (*freeze*) al menos 48 h antes del evento; solo correcciones críticas.

### 14.5 Variables de entorno de las Edge Functions

Supabase inyecta automáticamente `SUPABASE_URL` y las claves del proyecto en cada función desplegada. La clave **privilegiada** (rol `service_role`) se resuelve en `supabase/functions/_shared/env.ts` en este orden, usando la primera que exista:

| Orden | Variable | Formato | Cuándo existe |
|---|---|---|---|
| 1 | `SUPABASE_SECRET_KEYS` | JSON `{"default": "sb_secret_…"}` (se usa `default` o la primera) | Proyectos con el sistema nuevo de claves (Publishable/Secret) |
| 2 | `SUPABASE_SECRET_KEY` | `sb_secret_…` | Variante de una sola clave |
| 3 | `SUPABASE_SERVICE_ROLE_KEY` | JWT legacy `service_role` | Proyectos con claves legacy |

| Función | `SUPABASE_URL` | Clave privilegiada (tabla anterior) | `CODE_HMAC_SECRET` | `ALLOWED_ORIGINS` | `REQUIRE_ADMIN_MFA` |
|---|---|---|---|---|---|
| `validate-voter-code` | ✅ automática | ✅ para `validate_voter_code` | ✅ obligatoria (≥ 32 caracteres) | opcional | — |
| `admin-manage-group-code` | ✅ automática | ✅ para `auth.getUser`, `svc_get_active_admin`, `svc_*` | ✅ obligatoria | opcional | opcional (`true` exige `aal2`) |

**Antes de desplegar, confirmar en el panel:** *Project Settings → API Keys* (que exista una Secret key `default`, o la `service_role` legacy) y *Edge Functions → Secrets* (que `CODE_HMAC_SECRET` figure en la lista y que `SUPABASE_URL` y la clave privilegiada aparezcan como variables por defecto). Sin la clave privilegiada o sin `CODE_HMAC_SECRET`, las funciones responden `500 SERVER_MISCONFIGURED` (sin exponer detalles) y lo registran en sus logs.

Para desarrollo local: `supabase/functions/.env` (copiado de `.env.example`, ignorado por Git) con un `CODE_HMAC_SECRET` **distinto** del de producción, igual al usado en `supabase/seed.sql`.

---

## 15. Hoja de ruta y pruebas obligatorias

| Fase | Entregables | Criterio de salida |
|---|---|---|
| **Fase 0 — Contrato técnico** ✅ | `ARCHITECTURE.md` + `README.md` | Documento revisado por la comisión; decisiones abiertas críticas resueltas o asumidas explícitamente. |
| **Fase 1 — Base de datos Supabase** ✅ *probada manualmente* | Migraciones SQL (tablas, constraints, índices, triggers), RLS, buckets y políticas de Storage, RPCs de votante y de admin, Edge Functions `validate-voter-code` y `admin-manage-group-code`, `seed.sql`, tipos generados, pgTAP. | `supabase test db` en verde; concurrencia básica sin votos sobre el cupo. |
| **Fase 2 — MVP votantes** ✅ *probada manualmente* | Pantallas 1 a 4 fieles al diseño, papeleta multi-voto y multi-ganador (v0.6.0), Orden del día, sesión en `localStorage` (D9), polling con pausa en segundo plano, mapeo de errores. | Flujo completo en celulares; bundle inicial objetivo < 200 KB gzip (actual ≈ 111 KB gzip de JS principal). |
| **Fase 3 — Admin + Proyección** ✅ *probada manualmente* | `/admin` desktop-first y `/proyeccion` 16:9; control de proyección y punto activo del Orden del día (v0.7.0). | Ensayo de punta a punta con proyector. |
| **Fase 4 — Prueba de estrés (obligatoria)** ✅ | `scripts/stress-test.mjs` contra **staging** (60×2, 150×2, multi-ganador 40×2). | Aprobada: sin errores no controlados, conteos exactos. **Repetir con la versión final antes del evento.** |
| **Fase 5 — Pedir la palabra y Banco de proyectos (v0.8.0)** ✅ *probada manualmente* | Fila FIFO de intervenciones con moderación; banco de proyectos con listado, búsqueda, detalle con galería y CRUD admin. | pgTAP 39/39 + 24/24; 20 solicitudes simultáneas en vivo con FIFO exacto. Pendiente: «Evalua el Efecto WOW» (D10). |
| **Fase 6 — v0.9.0: proyección 3 modos + códigos de 4 dígitos** 🔧 | Migración 12, `_shared/codes.ts` + ambas Edge Functions, `ProjectionModeCard` con dos botones excluyentes, pantalla «Orden de la palabra» en `/proyeccion`, campo numérico de 4 dígitos, CSV con ceros, docs y runbook. | En staging: pgTAP 01–06 **215/215**, Deno 6/6, en vivo **45/45** (formatos, ceros, retraso, regeneración, rate limit 429, 3 modos + Realtime, top 5 + «+ 2 más»). Pendiente: producción + regenerar códigos. |
| **Fase 7 — Despliegue web en servidores de Scouts de Antioquia** (última) | `dist/` en el servidor institucional con fallback SPA, cabeceras, HTTPS y `ALLOWED_ORIGINS` ([§14.4](#144-despliegue)). | Prueba de humo en el dominio real + ensayo general en sala; congelamiento 48 h antes del evento. |

**Escenarios de la prueba de estrés (Fase 4):**

1. 200–500 peticiones simultáneas a `cast_vote` desde grupos distintos.
2. Múltiples peticiones **en paralelo con el mismo código/sesión** (simula varios celulares de una delegación).
3. Reintentos con el **mismo `client_request_id`** (simula mala señal).
4. Códigos inválidos en ráfaga contra `validate-voter-code` (verifica rate limiting —12/min, 50/h por IP desde v0.9.0— sin bloquear tráfico legítimo de la misma IP).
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
| D3 | **Formato de códigos** | ✅ **Resuelta (v0.9.0): 4 dígitos numéricos** como texto, sin triviales; regeneración solo por admin con invalidación de sesiones; riesgo aceptado con controles compensatorios ([§12.4](#124-código-de-4-dígitos-riesgo-aceptado-y-controles-compensatorios-v090)). | Volver a un formato largo solo exige cambiar `_shared/codes.ts`, el campo del votante y regenerar códigos. | — |
| D4 | **Regla de `votes_allowed`**: solo por grupo o con tope por pregunta | **Implementado de forma opcional:** `questions.max_votes_per_group` (NULL = solo cupo del grupo). | Si nunca se usa, basta dejarlo en NULL. | Confirmar uso en Fase 3 |
| D5 | **¿Una sola pregunta abierta a la vez?** | **Implementado: sí** (índice único parcial `questions_single_open_uidx`). | Si hay varias simultáneas, la papeleta necesita selector de pregunta y la proyección un modo multi-pregunta. | Fase 1 |
| D6 | **Cambios de grupos/cupos con una pregunta abierta** | **Implementado:** bloqueados por trigger (`GROUPS_LOCKED_DURING_VOTING`); regenerar códigos sí está permitido. | Si se requiere flexibilidad: tabla `question_group_quotas` congelada por pregunta. | Fase 1 |
| D7 | **Unidad del contador de participación**: votos emitidos/habilitados vs. grupos que votaron/total | "X de Y **votos** emitidos" (suma de cupos). | Mostrar "grupos que han votado" requiere una consulta distinta; ambas son baratas. Definir el texto exacto de proyección. | Fase 2 |
| D8 | **`allow_repeat_option = false`** | **Bloqueado por CHECK** (siempre `true`) hasta implementar `ballot_option_marks`. | Requiere tabla auxiliar que debilita parcialmente el secreto ([§10.2](#102-flujo-transaccional-de-cast_vote)). | Fase 1 |
| D9 | **Persistencia de sesión**: `sessionStorage` vs. `localStorage` | ✅ **Resuelta (Fase 2): `localStorage`** con la expiración del servidor (14 h) + botón "Cambiar código / Salir" que revoca en servidor. | Algunos navegadores móviles descartan pestañas en segundo plano → la persona debe reingresar el código. `localStorage` con TTL corto es más cómodo pero menos seguro en dispositivos compartidos. | Fase 2 |
| D10 | **Funcionamiento del botón "Evalua el Efecto WOW"** | Visible e inactivo. | Puede ser un enlace externo (formulario) o un módulo interno con tabla propia. | Fase 5 |
| D11 | **Paleta HEX oficial, tipografías y assets** (SVG/WebP finales) | Tokens aproximados de [§13](#13-guía-visual-tokens-provisionales). | Ajuste de tokens Tailwind; posible cambio de colores de texto por contraste. | Fase 2 |
| D12 | **Visibilidad de preguntas archivadas** | No se muestran al público. | Ajustar RPC y CHECK de `results_visible`. | Fase 2 |
| D13 | **Contenido de `/proyeccion` sin pregunta activa** | ✅ **Implementado:** logos + punto «En curso» del orden del día + instrucción para votar. | Solo UI. | Fase 3 |
| D14 | **Hosting definitivo** | ✅ **Servidores web de Scouts de Antioquia** (Fase 7); Cloudflare Pages / Vercel como alternativas. | Configuración de fallback SPA y cabeceras según el servidor (README). | Fase 7 |
| D15 | **Conectividad del recinto** (Wi-Fi del evento, cobertura móvil, NAT compartida) | Desconocida. | Umbrales de rate limit, intervalo de polling y plan de contingencia (p. ej. mesa de votación asistida). | Fase 4 |

---

## 17. Registro de cambios del documento

| Fecha | Versión | Cambio | Autor |
|---|---|---|---|
| 2026-12-18 | 0.1.0 | Versión inicial del contrato de arquitectura (Fase 0). | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
| 2026-12-18 | 0.2.0 | Fase 1 local: 6 migraciones, pgTAP, Edge Functions `validate-voter-code` (reemplaza el nombre provisional `voter-login`) y `admin-manage-group-code`, `config.jsonc` (CLI v3), Publishable key, tabla `audit_log`, `image_url` → `image_path`, se elimina `get_public_questions` (cubierta por `get_results_summary`), D4/D5/D6/D8 aplicadas, §14.5 variables de Edge Functions. | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
| 2026-12-18 | 0.2.1 | Fase 1 desplegada: `db push` de las 6 migraciones y despliegue de ambas Edge Functions. Prueba E2E en la nube (permisos, códigos, sesión, 6 votos simultáneos → 2 aceptados, idempotencia, visibilidad, Realtime). Nota de arranque en frío de Realtime (§11) y checklist (§14.3). | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
| 2026-12-18 | 0.3.0 | Fase 2: SPA de votantes (Vite 8, React 19, React Router 7, Tailwind 4, Zod 4, supabase-js 2). D9 resuelta a `localStorage`; voto pendiente persistido para reintentos idempotentes; rutas con carga diferida; tokens en `src/index.css`; assets provisionales en `src/assets/`. | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
| 2026-12-18 | 0.4.0 | Fase 3: panel `/admin` desktop-first (login Supabase Auth + verificación `is_admin()`/`admin_users`; control en vivo con `admin_get_live_participation`; preguntas/opciones con foto WebP ≤600 px en `option-images` y borrado de archivos sin uso; grupos y códigos de única vez con CSV en memoria; orden del día) y `/proyeccion` 16:9 (espera / abierta / resultados, Realtime + re-fetch al suscribirse + polling 3 s). Clientes Supabase separados: público sin sesión y admin con `storageKey` `impulso-admin-auth`. Ajustes al contrato: la RPC de monitoreo es `admin_get_live_participation` (no `get_admin_live_stats`); `question_options` no tiene `description`; revelar/ocultar solo en `closed` (archivar fuerza `results_visible=false`); crear grupos queda bloqueado con votación abierta (regenerar sí). | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
| 2026-12-18 | 0.5.0 | Fase 4: preparación de Cloudflare Pages (`_redirects`, `_headers`, runbook) y prueba de estrés real en staging (60×2 y 150×2, sin errores). Identidad visual oficial en las pantallas de votantes. `tsdlzsizxqkgkiqeotqc` queda como staging permanente. | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
| 2026-12-21 | 0.9.0 | **Previa al despliegue web.** Fases 0–5 marcadas como probadas manualmente; fases reordenadas: la **Fase 7 (última) es el despliegue web en servidores de Scouts de Antioquia** (Cloudflare/Vercel quedan como alternativas). **Proyección con 3 modos** (migración 12): `projection_settings.mode` ∈ `agenda`/`voting`/`floor_queue`, `show_voting` generada, `admin_set_projection_mode(p_mode text)` (firma booleana retirada), `get_projection_state`/aviso `projection_state` con `mode`; admin con dos botones excluyentes «Mostrar votaciones» / «Mostrar orden de la palabra» y avisos; `/proyeccion` con pantalla «Orden de la palabra» (micrófono + top 5 + «+ N más»). **Códigos de grupo de 4 dígitos** (D3 resuelta) con controles compensatorios: formato estricto sin consultar la BD, retraso de 300–400 ms en cada fallo, rate limit 12/min y 50/h por IP, alerta global ≥ 60 fallos/min en `audit_log`, generación sin triviales que evita hashes existentes (`svc_taken_code_hashes`) con hasta 25 reintentos. Staging: pgTAP 215/215, Deno 6/6, en vivo 45/45. | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
| 2026-12-21 | 0.8.0 | **Fase 5: Pedir la palabra y Banco de proyectos** (migraciones 09–11, solo staging). Fila FIFO por `queue_seq` con idempotencia, un turno activo por grupo y un solo micrófono; moderación con «Dar la palabra» atómico. Banco de proyectos con `search_text` sin tildes (pg_trgm), extracto generado, CHECK de líderes/contactos, máx. 6 imágenes, bucket `project-images`. Migración 11 corrige la política SELECT de `anon` (no puede ejecutar `is_admin()`). Frontend: `/pedir-la-palabra`, `/banco-proyectos`, `/banco-proyectos/:id`, `/admin/pedir-la-palabra`, `/admin/proyectos` en chunks lazy. | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
| 2026-12-21 | 0.7.0 | **Control de proyección y Orden del día activo** (migración 08, solo staging): un único punto `in_progress` (índice único + `admin_set_active_agenda_item` atómica), `projection_settings` + `get_projection_state` / `admin_set_projection_mode`, avisos Realtime `agenda` y `projection_state`. `/proyeccion` obedece a «Mostrar votaciones» (Orden del día vs. votaciones); admin con switch, aviso de votación abierta no proyectada y acciones «Activar en proyección» / «Finalizar». Inicio en escritorio sin scroll (tamaños en `vh`), trama continua sin costuras, logo Red de Jóvenes recortado. Evento renombrado a **Asamblea Nacional Rover**. pgTAP 33/33 + 41/41 + 36/36 y prueba Realtime en vivo 27/27 en staging. | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
| 2026-12-21 | 0.6.0 | **Elecciones de múltiples ganadores** (migración 07, solo staging): `winners_count`, `is_blank`, RPC `cast_ballot` (papeleta completa con blancos automáticos), `cast_vote` delegado / `USE_CAST_BALLOT`, `selections_cast` en resultados, nuevos códigos de error (§9.3). Frontend: papeleta multi-selección con confirmación, resultados y proyección con escalas papeletas/selecciones y layout de 1–3 columnas, admin con "Cantidad de ganadores por voto" y gestión de "Voto en blanco". pgTAP 33/33 + 41/41 y estrés multi-ganador 47/47 en staging. | Comisión Regional de Proyectos — Región Antioquia Scout 2026 |
