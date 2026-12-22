# Runbook · Sistema IMPULSO en la Asamblea Nacional Rover

Guía operativa para el equipo de la mesa técnica. Complementa [`ARCHITECTURE.md` §14.3](../ARCHITECTURE.md) y el [`README.md`](../README.md).

**Roles sugeridos:** *Operador/a admin* (maneja `/admin`), *Operador/a proyección* (computador del video beam), *Soporte de sala* (ayuda a delegaciones con el código), *Responsable técnico* (Supabase / servidor web de Scouts de Antioquia).

---

## 1. Siete días antes

- [ ] **Supabase activo:** el proyecto de producción figura *ACTIVE_HEALTHY* en el dashboard. Si estuvo inactivo, ábrelo y haz al menos una consulta diaria (el plan gratuito pausa proyectos tras ~7 días sin actividad).
- [ ] **Límites vigentes revisados** en la página oficial de precios: conexiones Realtime simultáneas, mensajes Realtime, egress, invocaciones de Edge Functions. Comparar con el aforo esperado.
- [ ] **Prueba de estrés aprobada** (`scripts/stress-test.mjs`) contra **staging** con el esquema vigente (toda migración/función nueva va primero a staging y luego a producción). Sin ella, el sistema no se usa.
- [ ] **Hosting:** `dist/` publicado en el servidor web de Scouts de Antioquia (fallback SPA y cabeceras del README); `/`, `/votar`, `/resultados`, `/orden-del-dia`, `/pedir-la-palabra`, `/banco-proyectos`, `/admin` y `/proyeccion` cargan en el dominio final **también recargando la página**.
- [ ] **Secrets de producción:** `CODE_HMAC_SECRET` (≥ 32 caracteres) y `ALLOWED_ORIGINS` con el dominio publicado. Sign Up público **desactivado**.
- [ ] **Administradores:** cuentas creadas por invitación, fila activa en `admin_users`, contraseña fuerte; cada operador probó su login.
- [ ] **Grupos y códigos (v0.9.0: 4 dígitos):** delegaciones creadas con su `votes_allowed`. Si existen grupos creados **antes de la v0.9.0** (códigos de 8 caracteres), **regenerar el código de cada uno**: los viejos ya no funcionan. CSV descargado **una sola vez** (el código va como `="0482"` para que Excel conserve el cero), impreso en sobres por delegación y el archivo borrado o guardado cifrado. Nunca enviar códigos por grupos de chat.
- [ ] **Preguntas:** redactadas en borrador con ≥ 2 opciones y fotos revisadas en celular.
- [ ] **Orden del día** cargado.
- [ ] **Datos de prueba:** grupos `[PRUEBA…]`/`[STRESS…]` desactivados y preguntas de prueba archivadas (no se pueden borrar si tienen votos; no cuentan en totales).
- [ ] **Backup:** exportar la base (`supabase db dump` o Dashboard → Database → Backups) y guardar copia.
- [ ] **Ensayo general** con 5–10 celulares reales en una red parecida a la del recinto (abrir, votar, cerrar, revelar, proyectar).
- [ ] **Material impreso de contingencia:** papeletas físicas por pregunta prevista y planilla de conteo (ver §3).

## 2. Día del evento

### 60 minutos antes
- [ ] Probar el Wi-Fi del recinto y los datos móviles desde 2–3 celulares: abrir `/votar` y `/resultados`.
- [ ] Computador del video beam: navegador actualizado, energía conectada, suspensión de pantalla desactivada, segundo navegador instalado.
- [ ] Hotspot de respaldo (celular con plan de datos) listo para el computador admin y el del video beam.

### 15 minutos antes de **cada** votación (calentamiento obligatorio)
- [ ] Abrir **`/admin` → Control en vivo** y **`/proyeccion`** al menos **5 minutos antes** (Realtime arranca en frío y puede perder los primeros avisos; ambas vistas recargan el estado al conectarse y consultan cada 3 s).
- [ ] En `/proyeccion`: pulsar **F** (pantalla completa); comprobar el indicador inferior **«En vivo»** (si dice «Respaldo», funciona igual, con hasta 3 s de retraso).
- [ ] Confirmar en `/admin` que **no** hay otra votación abierta y que la pregunta correcta está en borrador con sus opciones.
- [ ] Anunciar a la sala: entrar a la dirección publicada → **Votaciones** → ingresar los **4 dígitos** del sobre (completos, también si empiezan por cero: `0482`).

### Qué muestra el video beam: los 3 modos (v0.9.0)
En `/admin` (Control en vivo, Moderación de palabra u Orden del día) el indicador **«Proyección mostrando: …»** dice siempre qué ve la sala. Hay dos botones **excluyentes**:

| Para mostrar | Acción en `/admin` |
|---|---|
| **Orden del día** (valor inicial) | Ambos botones apagados (apaga el que esté encendido). |
| **Votaciones** | Pulsa **«Mostrar votaciones»** (se apaga solo el otro). |
| **Orden de la palabra** | Pulsa **«Mostrar orden de la palabra»**: quién tiene el micrófono + los primeros 5 en espera y «+ N más en espera». |

- Si hay una votación abierta y la proyección muestra otra cosa, Control en vivo muestra un aviso amarillo con **«Mostrar votaciones»**. En Moderación de palabra, si alguien tiene la palabra y la proyección muestra otra cosa, aparece un aviso discreto con **«Mostrar orden de la palabra»**.
- El cambio llega a `/proyeccion` en ~1 s (Realtime) o ≤ 3 s (respaldo).

### Entre votaciones (Orden del día en el video beam)
- Con **ambos botones apagados**, `/proyeccion` muestra el punto **«En curso»** del Orden del día.
- `/admin` → **Orden del día** → **«Activar en proyección»** en el punto que empieza (el anterior pasa a *Realizado* o *Pendiente*, a elección). Al terminar, **«Finalizar»**. Solo puede haber un punto en curso.

### Durante la votación
1. `/admin` → Preguntas → **Abrir votación** (los cupos de grupos quedan congelados mientras esté abierta) → Control en vivo → pulsar **«Mostrar votaciones»** (si se olvida, aparece un aviso amarillo con botón rápido).
2. Seguir la participación «X de Y» y la tabla por delegación (filtro «Solo pendientes»).
3. Delegación con problemas de código → **Grupos y códigos → Regenerar código** (funciona con la votación abierta; el código anterior deja de servir y sus sesiones se cierran). Entregar el nuevo en persona. **Ante cualquier sospecha de filtración** (un código visto por otra delegación, sobre abierto, foto compartida) **regenerar de inmediato** ese código.
4. **Cerrar votación** cuando corresponda → revisar «Ver resultados» → interruptor **Resultados públicos** para revelar en `/proyeccion` y `/resultados`. Al terminar de mostrar resultados, apagar **«Mostrar votaciones»** para volver al Orden del día (o pulsar «Mostrar orden de la palabra» si sigue un debate).
5. Si una pregunta salió mal **con votos**: cerrarla, **archivarla** (con motivo) y crear una nueva. Los votos nunca se editan ni se borran.

## 3. Plan B ante fallos

| Síntoma | Acción inmediata |
|---|---|
| Indicador de proyección en «Respaldo» | Nada: sigue actualizando cada 3 s. Si persiste > 2 min, recargar la pestaña. |
| Wi-Fi del recinto caído | Pedir a la sala usar **datos móviles**. Computadores admin/proyección → hotspot de respaldo. Los votos con corte de red se reintentan solos con el mismo `client_request_id` (no se duplican). |
| Muchos «Demasiados intentos» (429) al ingresar códigos | Toda la sala puede compartir **una** IP pública: el límite (v0.9.0) cuenta **solo códigos incorrectos**, **12 por minuto y 50 por hora por IP** (los correctos no consumen cupo). Es estricto porque un código de 4 dígitos es fácil de adivinar a fuerza de intentos. Pedir verificar los 4 dígitos antes de reintentar; esperar el tiempo indicado (< 1 min); **plan B: datos móviles** (otra IP) o que la mesa ingrese el código en un celular propio. |
| Alerta `voter_login.failure_spike` en `audit_log` | Más de 60 códigos incorrectos por minuto entre todas las IPs (posible barrido). No bloquea a nadie. Revisar si es la sala equivocándose (avisar en voz alta el formato) o un intento de adivinar: **regenerar los códigos** de las delegaciones que aún no han votado y vigilar. Consulta: `select created_at, details from audit_log where action = 'voter_login.failure_spike' order by created_at desc limit 10;` |
| Sesión del votante perdida | Volver a ingresar el mismo código (sirve toda la jornada). Los votos ya emitidos se conservan y el cupo restante se respeta. |
| Supabase caído o pausado (todo falla) | Responsable técnico revisa *status.supabase.com* y el dashboard (restaurar proyecto pausado puede tardar minutos). Si no se recupera en ~10 min → **votación física**: papeletas impresas, conteo por dos personas, registro en acta. Si la pregunta estaba abierta en el sistema, se **archiva** con motivo «votación trasladada a papel». |
| Servidor web caído | Servir `dist/` desde un computador en la red local (`npx vite preview --host`) y compartir la IP, o usar el despliegue de respaldo si se configuró. |
| Video beam / computador de proyección falla | Mostrar resultados desde `/resultados` en otro equipo o leerlos desde `/admin` → «Ver resultados». |

## 4. Cierre post-asamblea

- [ ] Cerrar y, si aplica, archivar todas las preguntas; verificar que ninguna quede `open`.
- [ ] Exportar resultados para el acta (`/admin` → «Ver resultados» de cada pregunta) y un **dump completo** de la base.
- [ ] Desactivar todos los grupos (los códigos impresos dejan de servir).
- [ ] Revocar o desactivar en `admin_users` las cuentas de operadores temporales; cambiar contraseñas de las que se conserven.
- [ ] Destruir sobres y CSV de códigos sobrantes.
- [ ] Revisar `audit_log` en busca de acciones inesperadas y anotar incidentes y aprendizajes para la próxima asamblea.
- [ ] **Conservar staging** (entorno permanente de pruebas): desactivar sus grupos de prueba y archivar preguntas abiertas; no borrarlo. Recordar que se pausa tras ~7 días sin uso.
