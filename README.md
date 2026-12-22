# Sistema IMPULSO

**Plataforma web de votaciones en vivo para la Asamblea Nacional Rover**
Scouts de Colombia · Red de Jóvenes - Scouts de Colombia

Sistema IMPULSO permite que rovers y futuros nómadas voten en tiempo real durante la asamblea nacional usando un código por grupo/delegación. También permite consultar resultados de votaciones cerradas, revisar el orden del día, pedir la palabra y consultar el banco de proyectos.

> 📐 **La fuente de verdad técnica es [`ARCHITECTURE.md`](./ARCHITECTURE.md).** Antes de implementar cualquier cosa (personas o asistentes de IA), léelo. Si algo debe cambiar, se actualiza primero ese documento.

---

## Estado actual

| Fase | Descripción | Estado |
|---|---|---|
| 0 | Contrato técnico (`ARCHITECTURE.md` + `README.md`) | ✅ Completada |
| 1 | Base de datos Supabase: migraciones, RLS, Storage, RPCs, Edge Functions, pruebas SQL | ✅ Completada · probada manualmente |
| 2 | MVP votantes: Inicio, código, papeleta multi-voto y multi-ganador, resultados, orden del día | ✅ Completada · probada manualmente |
| 3 | Panel `/admin` (escritorio) + vista `/proyeccion` (16:9) | ✅ Completada · probada manualmente |
| 4 | Prueba de estrés obligatoria (staging) | ✅ Aprobada (135 y 315 votos, 25/25 c/u; multi-ganador 47/47) |
| 5 | Pedir la palabra + Banco de proyectos (v0.8.0) | ✅ Completada · probada manualmente |
| **6** | **v0.9.0** · proyección con 3 modos (Orden del día / Votaciones / Orden de la palabra) + códigos de **4 dígitos** | 🔧 **Actual:** probado en **staging** (pgTAP 215/215, Deno 6/6, en vivo 45/45); pendiente aplicar en producción ([pasos](#pasar-la-v090-a-producción)) |
| 7 | **Despliegue web en servidores de Scouts de Antioquia** (fase final) | ⏳ Pendiente · ver [Despliegue web](#despliegue-web-en-servidores-de-scouts-de-antioquia-fase-final) |

**Fases 0 a 5 construidas, probadas manualmente y listas.** La v0.9.0 está probada en staging y espera aprobación para producción; el último paso es publicar el frontend en los servidores de Scouts de Antioquia.

> ⚠️ **v0.9.0 cambia el formato de los códigos de votación a 4 dígitos (`0000`–`9999`).** Los códigos de 8 caracteres (`XXXX-XXXX`) emitidos antes **dejan de funcionar** en cuanto se redespliega `validate-voter-code`: hay que **regenerar el código de cada grupo existente** desde `/admin/grupos` y entregar los nuevos.

---

## Funcionalidades principales

- **Votaciones en vivo con multi-voto:** cada grupo tiene un cupo (`votes_allowed`) y vota **una opción a la vez** hasta agotarlo, con comprobante por cada voto ("Voto 1 de 2 registrado").
- **Elecciones de múltiples ganadores (v0.6.0):** cada pregunta define `winners_count` (X). Cada voto del cupo es **una papeleta** donde se marcan hasta X candidatos distintos; lo no usado se suma automáticamente a la opción **"Voto en blanco"** (`is_blank`). Se envía con la RPC `cast_ballot`, con confirmación previa en pantalla. Ver [ARCHITECTURE.md §7.3.1](ARCHITECTURE.md#731-elecciones-de-múltiples-ganadores-v060).
- **Proyección con 3 modos (v0.9.0):** dos botones excluyentes del admin, **«Mostrar votaciones»** y **«Mostrar orden de la palabra»**, deciden qué muestra `/proyeccion`; con ambos apagados se proyecta el **Orden del día** (punto «En curso» en grande). En el modo Orden de la palabra se ve quién tiene el micrófono y los primeros 5 en espera («+ N más en espera»). Solo puede haber **un punto «En curso»**; se cambia con «Activar en proyección» (atómico). Ver [ARCHITECTURE.md §7.6](ARCHITECTURE.md#76-proyección-proyeccion).
- **Pedir la palabra (v0.8.0):** con el mismo código de votación, cada delegación pide un turno desde el celular y ve su posición (`#3`), quién tiene el micrófono y el orden completo. El orden es el de llegada al servidor (sin empates) y la mesa modera desde `/admin/pedir-la-palabra` («Dar palabra al siguiente», «Finalizar turno», abrir/cerrar la fila). Ver [ARCHITECTURE.md §7.8](ARCHITECTURE.md#78-pedir-la-palabra-pedir-la-palabra-v080).
- **Banco de proyectos (v0.8.0):** listado público de iniciativas (12 por página, búsqueda sin tildes), detalle con galería de fotos, objetivos, necesidades, líderes y contactos seguros; la mesa lo administra en `/admin/proyectos` (borradores, hasta 6 fotos optimizadas por proyecto). Ver [ARCHITECTURE.md §7.9](ARCHITECTURE.md#79-banco-de-proyectos-banco-proyectos-v080).
- **Ingreso sin cuentas:** cada delegación usa un **código de 4 dígitos** (p. ej. `0482`) entregado personalmente el día del evento. El servidor solo guarda su HMAC, limita los intentos fallidos por IP (12/min, 50/h), retrasa cada código incorrecto y alerta si hay un barrido masivo ([§12.4](ARCHITECTURE.md#124-código-de-4-dígitos-riesgo-aceptado-y-controles-compensatorios-v090)).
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
| Hosting | Servidores web de Scouts de Antioquia (estático: Nginx/Apache/IIS); alternativas: Cloudflare Pages o Vercel |
| Presupuesto | **$0 USD** — solo planes gratuitos sin suspensión durante el evento |

Justificación completa de cada elección: [`ARCHITECTURE.md` §3](./ARCHITECTURE.md#3-stack-tecnológico-y-justificación).

---

## Estructura de carpetas

```text
sistema_impulso/
├── ARCHITECTURE.md        # Contrato de arquitectura (fuente de verdad)
├── README.md
├── .env.example           # Plantilla de variables públicas del frontend (Publishable key)
├── .gitignore / .gitattributes
├── public/
├── src/
│   ├── app/               # Router (rutas lazy) y layouts (MobileVoterLayout; Admin/Projection en Fase 3)
│   ├── assets/            # Slots de marca PROVISIONALES (logos, trama, ilustración) — ver src/assets/README.md
│   ├── components/ui/     # Componentes base con diseño Scout
│   ├── lib/               # Cliente Supabase, rpc.ts (RPCs + Zod), errores, sesión (localStorage), polling, URLs de Storage
│   ├── features/
│   │   ├── home/          # Pantalla principal
│   │   ├── voting/        # Código, sesión y papeleta multi-voto
│   │   ├── results/       # Resultados (ocultos mientras la votación está abierta)
│   │   ├── agenda/        # Orden del día
│   │   ├── floor-queue/   # Pedir la palabra (Fase 5)
│   │   ├── projects/      # Banco de proyectos (Fase 5)
│   │   ├── projection/    # Vista 16:9 para video beam
│   │   └── admin/         # Panel administrador (desktop-first)
│   ├── types/             # database.types.ts (generado: npm run gen:types) + alias de dominio
│   └── index.css          # Tokens visuales (@theme de Tailwind v4): ÚNICO lugar de colores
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
└── scripts/stress-test.mjs # Prueba de estrés de votaciones (Fase 4)
```

### Rutas

| Modo | Rutas |
|---|---|
| Votantes (mobile-first) | `/` · `/votar` · `/resultados` · `/orden-del-dia` · `/pedir-la-palabra` · `/banco-proyectos` · `/banco-proyectos/:id` |
| Administrador (desktop-first) | `/admin` (control en vivo) · `/admin/preguntas` · `/admin/grupos` · `/admin/orden-del-dia` · `/admin/pedir-la-palabra` · `/admin/proyectos` · `/admin/login` |
| Proyección (16:9) | `/proyeccion` |

---

## Prerrequisitos locales

- **Node.js 20.19+** (recomendado: LTS vigente) y **npm** (gestor oficial del proyecto: hay `package-lock.json`; no usar pnpm/yarn para no mezclar lockfiles).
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
#   Código de prueba del seed: 4827 (2 votos) · 7391 (1 voto) · 5164 (grupo inactivo)
```

Para crear un administrador local: crear el usuario en Studio (`http://127.0.0.1:54323` → *Authentication*) e insertar su UUID en `public.admin_users` (ver el final de `supabase/seed.sql`).

### Frontend (Fase 2 — disponible)

```bash
npm install
cp .env.example .env.local     # pegar URL y Publishable key (nube: Dashboard → API Keys; local: npx supabase status)
npm run dev                    # http://localhost:5173  (también expuesto en la red local para probar desde el celular)
```

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo de Vite con recarga en caliente |
| `npm run build` | Verificación de tipos (`tsc -b`) + build de producción en `dist/` |
| `npm run preview` | Sirve `dist/` localmente para revisar el build |
| `npm run typecheck` | Solo verificación de tipos |
| `npm run lint` | ESLint (TypeScript + reglas de hooks de React) |
| `npm run gen:types` | Regenera `src/types/database.types.ts` desde el proyecto **en la nube** (tras cada migración) |

> **Probar desde un celular en la misma Wi-Fi:** abre `http://<IP-de-tu-PC>:5173`. Funciona todo el flujo; la app usa un respaldo para generar UUID porque `crypto.randomUUID()` solo existe en HTTPS/localhost.

### Usar el panel `/admin`

1. Crea el administrador (sección «Crear el primer administrador»).
2. Abre `http://localhost:5173/admin` (o `/admin` en el dominio publicado) e inicia sesión con correo y contraseña. No hay registro público: si la cuenta no tiene una fila **activa** en `admin_users`, el panel cierra la sesión y lo explica.
3. Flujo típico de una votación:
   - **Grupos y códigos** → «Crear grupos» (uno o muchos, pegando una lista). Los códigos de **4 dígitos** se muestran **una sola vez**: cópialos o descarga el CSV antes de cerrar la ventana (en el CSV van como `="0482"` para que Excel no borre el cero inicial). Si alguien pierde su código: «Regenerar código» (funciona incluso con una votación abierta).
   - **Preguntas y opciones** → «Nueva pregunta», agrega ≥ 2 opciones (foto opcional: se convierte a WebP ≤ 600×600 en el navegador) → «Abrir votación».
   - **Control en vivo** → pulsa **«Mostrar votaciones»** para que el video beam pase a la votación (si hay una votación abierta y la proyección muestra otra cosa, aparece un aviso con botón rápido) → participación «X de Y» y tabla por delegación → «Cerrar votación» → interruptor «Resultados públicos» para revelar → vuelve a pulsar «Mostrar votaciones» (apagar) para regresar al Orden del día.
   - Si hubo un error en una pregunta con votos: ciérrala, **archívala** y crea una nueva (los votos nunca se editan ni se borran).
4. **Orden del día** → CRUD, subir/bajar y estado (Pendiente, En curso, Realizado, Aplazado). **«Activar en proyección»** pone un punto «En curso» (si ya había otro, eliges si pasa a *Realizado* o *Pendiente*); el punto activo lleva el badge «ACTIVO EN PROYECCIÓN» y el botón **«Finalizar»**. Solo un punto puede estar en curso (lo garantiza la base de datos). El control de proyección (indicador «Proyección mostrando: …» y los dos botones) también está aquí como acceso rápido.

5. **Pedir la palabra** → mini control de proyección («Mostrar orden de la palabra»; si alguien tiene la palabra y la proyección muestra otra cosa, aparece un aviso discreto), interruptor «Aceptar solicitudes» (cerrada: nadie nuevo entra, pero quien esperaba conserva su lugar), **«Dar palabra al siguiente»** (cierra al que estaba hablando en la misma operación), «Finalizar turno», «Dar la palabra» / «Quitar» por fila y «Limpiar fila» para iniciar un nuevo bloque de debate. Se actualiza en vivo (Realtime + respaldo cada 3 s).
6. **Banco de proyectos** → «Nuevo proyecto»: Iniciativa, Objetivos y Necesidades (obligatorios), líderes y contactos (WhatsApp, teléfono, correo, Instagram, web u otro; se validan por tipo), hasta 6 fotos (se optimizan en el navegador; la primera es la portada), orden y switch **Publicado** (apagado = borrador solo visible para admins). «Ocultar»/«Publicar», «Ver» y «Eliminar» (borra también las fotos).

> La sesión del admin vive en su propia clave (`impulso-admin-auth`) y **nunca** viaja en las llamadas de `/votar` ni `/proyeccion` (cliente público sin sesión). Aun así, para ensayar como votante en el mismo computador es más claro usar una **ventana de incógnito**.

### Usar la proyección `/proyeccion`

- Ábrela en el computador conectado al video beam (no requiere login) y pulsa **F** o el botón de pantalla completa (los controles aparecen al mover el mouse).
- Sigue estrictamente el modo elegido en `/admin` (**Proyección mostrando: …**):
  - **Orden del día** (ambos botones apagados, valor inicial): el punto «En curso» en tipografía gigante, o una espera limpia. **No** muestra preguntas, contadores ni resultados.
  - **Votaciones** («Mostrar votaciones»): **En espera** → **Votación abierta** (contador gigante «X de Y han votado», sin conteos por opción) → **Resultados** cuando se publican (revelación animada).
  - **Orden de la palabra** («Mostrar orden de la palabra»): «En el micrófono ahora» con el grupo en grande (o «Micrófono disponible»), los **primeros 5** en espera numerados #1–#5 y «+ N más en espera»; si nadie pidió la palabra, «Nadie ha pedido la palabra aún». **No** muestra datos de votaciones.
- **←/→** recorren los resultados publicados (modo Votaciones); **L** vuelve a la vista en vivo. El punto inferior derecho indica «En vivo» (Realtime) o «Respaldo» (consulta cada 3 s).

> ⏰ **Abre `/admin` (Control en vivo) y `/proyeccion` al menos 5 minutos antes de cada votación.** La primera conexión del día a Realtime arranca en frío y puede perder los primeros avisos; ambas vistas recargan el estado completo al conectarse y mantienen consulta de respaldo cada 3 s.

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

## Despliegue web en servidores de Scouts de Antioquia (fase final)

La app es un sitio **estático** (SPA): `npm run build` genera `dist/` y cualquier servidor web lo puede publicar. El backend sigue en Supabase.

1. **Build** con las variables del proyecto **de producción** (solo estas dos; nunca la secret/service_role key):
   ```bash
   VITE_SUPABASE_URL=https://<ref-produccion>.supabase.co \
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_... \
   npm ci && npm run build        # → dist/ (index.html + assets/ con hash)
   ```
2. **Subir `dist/`** completo a la raíz del sitio (o subcarpeta, ajustando `base` en `vite.config.ts`). HTTPS obligatorio.
3. **Fallback SPA** (toda ruta desconocida → `/index.html`, para que `/votar`, `/admin`, `/proyeccion` funcionen al recargar) y **cabeceras** equivalentes a `public/_headers`:
   - **Nginx:**
     ```nginx
     location / { try_files $uri $uri/ /index.html; }
     location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
     add_header X-Content-Type-Options nosniff always;
     add_header Referrer-Policy strict-origin-when-cross-origin always;
     add_header X-Frame-Options DENY always;
     add_header Content-Security-Policy "frame-ancestors 'none'" always;
     ```
   - **Apache / cPanel** (`.htaccess` en la carpeta de `dist/`, requiere `mod_rewrite` y `mod_headers`):
     ```apache
     RewriteEngine On
     RewriteCond %{REQUEST_FILENAME} !-f
     RewriteCond %{REQUEST_FILENAME} !-d
     RewriteRule ^ index.html [L]
     Header always set X-Content-Type-Options "nosniff"
     Header always set Referrer-Policy "strict-origin-when-cross-origin"
     Header always set X-Frame-Options "DENY"
     Header always set Content-Security-Policy "frame-ancestors 'none'"
     ```
   - **IIS** (`web.config`): regla *URL Rewrite* con condiciones `IsFile`/`IsDirectory` negadas → `/index.html`, y las mismas cabeceras en `<httpProtocol><customHeaders>`.
   - `index.html` **sin caché larga** (`no-cache`) para que cada despliegue llegue de inmediato; `/assets/*` con caché inmutable.
4. **Supabase (producción)** → *Edge Functions → Secrets*: `ALLOWED_ORIGINS` con el dominio exacto (p. ej. `https://impulso.antioquiascout.org`); sin él las funciones aceptan cualquier origen. *Authentication → URL Configuration*: el dominio como *Site URL*; *Sign In / Providers*: **Allow new users to sign up = desactivado**.
5. **Prueba de humo en el dominio real:** abrir `/`, `/votar` (ingresar con un código de prueba de 4 dígitos), recargar en `/resultados`, `/orden-del-dia`, `/pedir-la-palabra` y `/banco-proyectos` (el fallback debe responder), iniciar sesión en `/admin`, abrir `/proyeccion` y alternar los 3 modos; revisar en las DevTools que no haya errores CORS ni 404 de `/assets`.
6. Revisar los límites **vigentes** del plan gratuito de Supabase (Realtime, egress, invocaciones de Edge Functions, pausa por inactividad) antes del evento.

**Alternativas opcionales:** *Cloudflare Pages* (build `npm run build`, salida `dist`; `public/_redirects` y `public/_headers` ya incluidos) o *Vercel* (`vercel.json` con `{"rewrites":[{"source":"/(.*)","destination":"/index.html"}]}` y las cabeceras en `headers`).

Operación el día del evento: **[`docs/RUNBOOK_ASAMBLEA.md`](./docs/RUNBOOK_ASAMBLEA.md)**.

## Pasar la v0.9.0 a producción

### Migraciones pendientes en producción

| Migración | Versión | Estado |
|---|---|---|
| `20261221120000_multi_winner_ballots.sql` | 0.6.0 · elecciones de múltiples ganadores (`cast_ballot`) | ✅ Aplicada en producción y staging (pgTAP 33/33 + 41/41, estrés multi-ganador 47/47, regresión 25/25) |
| `20261222120000_projection_agenda_control.sql` | 0.7.0 · punto activo único + «Mostrar votaciones» (`projection_settings`) | ✅ Aplicada en producción y staging (pgTAP 36/36, Realtime en vivo 27/27) |
| `20261223120000_floor_queue.sql` | 0.8.0 · Pedir la palabra (`floor_settings`, `floor_requests`, RPCs) | ⏳ **Solo staging** (pgTAP 39/39, 20 solicitudes simultáneas en vivo) |
| `20261223120100_projects_bank.sql` | 0.8.0 · Banco de proyectos (`projects`, `project_images`, bucket `project-images`) | ⏳ **Solo staging** (pgTAP 24/24, paginación/búsqueda/Storage en vivo) |
| `20261223120200_projects_bank_public_policies.sql` | 0.8.0 · políticas de lectura de `anon` separadas (corrección) | ⏳ **Solo staging** |
| `20261224120000_projection_modes_numeric_codes.sql` | 0.9.0 · `projection_settings.mode` (3 modos) + controles del código de 4 dígitos | ⏳ **Solo staging** (pgTAP 06 42/42 + regresión 01–05, en vivo 45/45) |

> Si las tres migraciones `20261223…` ya se aplicaron en producción junto con la Fase 5, el `--dry-run` listará solo la `20261224120000`. **El `--dry-run` manda:** debe mostrar únicamente migraciones ⏳ de esta tabla, en orden.

Para producción (`sistema_impulso`), **solo con aprobación de la comisión**, sin ninguna votación abierta y **antes** de entregar códigos:

```bash
cat supabase/.temp/project-ref                                   # debe ser el ref de producción (sistema_impulso)
npx supabase db push --remote --dry-run                          # revisar la lista (ver nota de la tabla)
npx supabase db push --remote                                    # aplica las migraciones pendientes
npx supabase functions deploy validate-voter-code --no-verify-jwt --use-api
npx supabase functions deploy admin-manage-group-code --use-api
npm run gen:types                                                # deben salir idénticos a los de staging
```

**Migración y las DOS Edge Functions van juntas:** la migración retira `admin_set_projection_mode(boolean)` y la función nueva `admin-manage-group-code` usa `svc_taken_code_hashes()`, que solo existe tras la migración. Después, en la misma ventana:

1. Publicar el frontend nuevo (ver [Despliegue web](#despliegue-web-en-servidores-de-scouts-de-antioquia-fase-final)): el panel anterior llama a la firma vieja del modo de proyección.
2. **Regenerar el código de TODOS los grupos existentes** en `/admin/grupos` («Regenerar código», o recrearlos) y descargar el CSV: los códigos de 8 caracteres ya no se aceptan.
3. Abrir `/proyeccion` y alternar los 3 modos desde `/admin` para confirmar.

## Prueba de estrés (Fase 4)

Se ejecuta **solo contra el proyecto de staging** (mismo esquema: migraciones + Edge Functions), nunca contra producción.

### Entorno permanente de staging

El proyecto Supabase de pruebas (`sistema-impulso-stress`, ref en `.env.stress`) **se conserva como staging permanente**:

- Toda migración o Edge Function nueva se despliega **primero en staging** (`--remote=<ref-staging>`), se prueba ahí (incluida la prueba de estrés si toca votaciones) y **después** en producción (`sistema_impulso`, proyecto vinculado).
- Las credenciales siguen separadas: `.env`/`.env.local` → producción (app); `.env.stress` → staging (scripts). Nunca mezclarlas.
- Staging también es plan gratuito: si queda ~7 días sin uso se pausa; reactivarlo desde el dashboard antes de cada ronda de pruebas.

1. Copia `.env.stress.example` → `.env.stress` (ignorado por Git) y complétalo con la URL, ref y publishable key de staging, su admin de pruebas y `PROD_PROJECT_REF_BLOCKLIST` con el ref de producción.
2. `node scripts/stress-test.mjs` → **dry-run** (por defecto): valida configuración y candados, no hace peticiones.
3. `node scripts/stress-test.mjs --mode=run --confirm --groups=60 --votes-per-group=2 --wave-size=40` → corrida real.

El script aborta antes de cualquier petición si el destino coincide con la lista bloqueada, con `VITE_SUPABASE_URL` (`.env`/`.env.local`) o con el proyecto vinculado en `supabase/.temp/`. Prueba: oleada concurrente de `cast_vote`, intentos simultáneos del mismo código (`FOR UPDATE` → `NO_VOTES_REMAINING`), reintentos con el mismo `client_request_id` (mismo comprobante), lectores de `get_results_summary` sin fugas, monitor `admin_get_live_participation`, escucha Realtime, voto tardío y verificación matemática. Reporta p50/p95/p99/máx. por operación. Al final desactiva los grupos `[STRESS-…]`.

**Multi-ganador:** `node scripts/stress-test.mjs --mode=run --confirm --winners=5 --candidates=20 --groups=40 --votes-per-group=2 --wave-size=40` → 80 papeletas / 400 selecciones con combinaciones 5/5, 3+2, 1+4, 0+5, repeticiones entre papeletas, rechazos esperados (`DUPLICATE_OPTION_IN_BALLOT`, `TOO_MANY_SELECTIONS`, blanco dentro de `p_option_ids`, `USE_CAST_BALLOT`), contención e idempotencia; verifica `comprobantes = votes_cast`, `suma = selections_cast = papeletas × X`, conteo exacto por opción, 1 aviso Realtime por papeleta y, al final, la regresión de 1 ganador (Sí/No y con blanco). Los grupos de contención/idempotencia salen de `--groups`.

> Desde una sola IP local, `validate-voter-code` tolera **12 fallos/min y 50/h** (v0.9.0; solo cuentan los códigos de 4 dígitos inexistentes, los de formato inválido se rechazan sin tocar la BD). El script envía 2 de formato viejo + 2 de 4 dígitos por corrida: no encadenar más de ~2 corridas por minuto desde la misma IP.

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

- `main` = rama estable desplegada en producción (servidores de Scouts de Antioquia). No se hace push directo a `main` durante fases activas.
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

Hay decisiones abiertas que la comisión debe confirmar (voto secreto vs. nominal, tope de votos por pregunta, entre otras; el formato de códigos quedó decidido en v0.9.0: 4 dígitos). Ver [`ARCHITECTURE.md` §16](./ARCHITECTURE.md#16-decisiones-abiertas--por-confirmar).

---

## Créditos

Desarrollado por la **Comisión Regional de Proyectos de la Región Antioquia Scout 2026**
para la **Asamblea Nacional Rover** — **Scouts de Colombia** y **Red de Jóvenes - Scouts de Colombia**.

Los logos, nombres e identidad visual de Scouts de Colombia, la Red de Jóvenes y la Región Antioquia Scout pertenecen a sus respectivas instituciones y se usan exclusivamente para este evento.
