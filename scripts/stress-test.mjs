#!/usr/bin/env node
// =====================================================================
// Sistema IMPULSO · Prueba de estrés de votaciones (Fase 4 — ARCHITECTURE.md §15)
//
//   node scripts/stress-test.mjs                      → dry-run (por defecto, CERO peticiones)
//   node scripts/stress-test.mjs --mode=run --confirm → ejecuta contra el proyecto TEMPORAL
//
// Opciones: --groups=60 --votes-per-group=2 --wave-size=40 --readers=6
//           --label=PRUEBA-ESTRES --contention-groups=5 --idempotency-groups=5
//           --keep-groups (no desactiva los grupos al final)
//
// Multi-ganador (cast_ballot, migración 07):
//   node scripts/stress-test.mjs --mode=run --confirm --winners=5 --candidates=20 --groups=40
//   · --groups incluye 5 de contención y 5 de idempotencia (total de papeletas = groups × votes-per-group)
//   · papeletas 5/5, 3+2, 1+4, 0+5, repeticiones entre papeletas, rechazos esperados,
//     concurrencia del mismo grupo y replays; luego regresión de 1 ganador (Sí/No y con blanco).
//
// Configuración SOLO desde .env.stress / variables de entorno (ver .env.stress.example).
// Candado anti-producción: aborta ANTES de cualquier petición si el destino coincide con
// PROD_PROJECT_REF_BLOCKLIST, con VITE_SUPABASE_URL (.env/.env.local) o con el proyecto
// vinculado en supabase/.temp/project-ref.
//
// Nunca imprime tokens, contraseñas ni códigos de votación (solo viven en memoria).
// Usa fetch nativo; @supabase/supabase-js (ya instalado) solo para escuchar Realtime.
// =====================================================================
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------
// Configuración
// ---------------------------------------------------------------------
function parseEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

function parseArgs(argv) {
  const args = {};
  for (const a of argv) {
    const m = a.match(/^--([a-z-]+)(?:=(.*))?$/);
    if (m) args[m[1]] = m[2] ?? true;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const fileEnv = parseEnvFile(resolve(ROOT, '.env.stress'));
const env = (k) => process.env[k] ?? fileEnv[k] ?? '';
const int = (k, d) => {
  const v = args[k] === undefined ? d : Number(args[k]);
  if (!Number.isInteger(v) || v < 0) fail(`--${k} debe ser un entero ≥ 0`);
  return v;
};

function fail(msg) {
  console.error(`\n✖ ${msg}\n`);
  process.exit(2);
}

const MODE = args.mode ?? 'dry-run';
if (!['dry-run', 'run'].includes(MODE)) fail('--mode debe ser dry-run o run');
if (MODE === 'run' && !args.confirm) fail('El modo run exige --confirm');

const cfg = {
  url: env('STRESS_SUPABASE_URL').replace(/\/+$/, ''),
  ref: env('STRESS_PROJECT_REF'),
  key: env('STRESS_PUBLISHABLE_KEY'),
  adminEmail: env('STRESS_ADMIN_EMAIL'),
  adminPassword: env('STRESS_ADMIN_PASSWORD'),
  blocklist: env('PROD_PROJECT_REF_BLOCKLIST')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  groups: int('groups', 60),
  votesPerGroup: int('votes-per-group', 2),
  waveSize: int('wave-size', 40),
  readers: int('readers', 6),
  contentionGroups: int('contention-groups', 5),
  idempotencyGroups: int('idempotency-groups', 5),
  label: String(args.label ?? 'PRUEBA-ESTRES').replace(/[^A-Z0-9-]/gi, ''),
  winners: Math.max(1, int('winners', 1)),
  candidates: int('candidates', 20),
  keepGroups: Boolean(args['keep-groups']),
};

// ---------------------------------------------------------------------
// Candado anti-producción (antes de CUALQUIER petición)
// ---------------------------------------------------------------------
function refFromUrl(u) {
  try {
    return new URL(u).hostname.split('.')[0];
  } catch {
    return '';
  }
}

function guard() {
  const missing = ['STRESS_SUPABASE_URL', 'STRESS_PROJECT_REF', 'STRESS_PUBLISHABLE_KEY', 'STRESS_ADMIN_EMAIL', 'STRESS_ADMIN_PASSWORD', 'PROD_PROJECT_REF_BLOCKLIST'].filter(
    (k) => !env(k),
  );
  if (missing.length) fail(`Faltan variables en .env.stress: ${missing.join(', ')}`);
  if (cfg.key.startsWith('sb_secret_')) fail('STRESS_PUBLISHABLE_KEY es una SECRET key. Usa la Publishable key.');

  const urlRef = refFromUrl(cfg.url);
  if (!/^[a-z0-9]{20}$/.test(cfg.ref)) fail('STRESS_PROJECT_REF no tiene formato de ref de Supabase.');
  if (urlRef !== cfg.ref) fail(`STRESS_SUPABASE_URL (${urlRef}) no coincide con STRESS_PROJECT_REF (${cfg.ref}).`);

  const blocked = new Set(cfg.blocklist);
  const viteRefs = ['.env', '.env.local', '.env.production']
    .map((f) => parseEnvFile(resolve(ROOT, f)).VITE_SUPABASE_URL)
    .concat(process.env.VITE_SUPABASE_URL)
    .filter(Boolean)
    .map(refFromUrl);
  const linkedPath = resolve(ROOT, 'supabase/.temp/project-ref');
  const linkedRef = existsSync(linkedPath) ? readFileSync(linkedPath, 'utf8').trim() : '';

  if (blocked.has(cfg.ref)) fail(`ABORTADO: ${cfg.ref} está en PROD_PROJECT_REF_BLOCKLIST.`);
  if (viteRefs.includes(cfg.ref)) fail(`ABORTADO: ${cfg.ref} coincide con VITE_SUPABASE_URL (proyecto de la app).`);
  if (linkedRef && linkedRef === cfg.ref) fail(`ABORTADO: ${cfg.ref} es el proyecto vinculado en supabase/.temp (producción).`);
  return { urlRef, viteRefs, linkedRef };
}

// ---------------------------------------------------------------------
// Métricas
// ---------------------------------------------------------------------
const metrics = new Map(); // op → { lat: number[], ok, codes: Map }
function record(op, ms, outcome) {
  let m = metrics.get(op);
  if (!m) metrics.set(op, (m = { lat: [], codes: new Map() }));
  m.lat.push(ms);
  m.codes.set(outcome, (m.codes.get(outcome) ?? 0) + 1);
}
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : 0);

function printMetrics() {
  console.log('\n┌─ Latencias (ms) y resultados por operación');
  const rows = [];
  for (const [op, m] of metrics) {
    const s = [...m.lat].sort((a, b) => a - b);
    rows.push({
      operación: op,
      n: s.length,
      p50: Math.round(pct(s, 50)),
      p95: Math.round(pct(s, 95)),
      p99: Math.round(pct(s, 99)),
      máx: Math.round(s.at(-1) ?? 0),
      resultados: [...m.codes].map(([k, v]) => `${k}:${v}`).join(' '),
    });
  }
  console.table(rows);
}

const checks = [];
function check(cond, label, detail) {
  checks.push({ ok: Boolean(cond), label });
  console.log(`  ${cond ? '✓' : '✗'} ${label}${!cond && detail !== undefined ? ` → ${JSON.stringify(detail).slice(0, 400)}` : ''}`);
  return Boolean(cond);
}

// ---------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------
let adminToken = '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function http(op, path, { method = 'POST', body, auth = false, headers = {}, expect } = {}) {
  const t0 = performance.now();
  let status = 0;
  let json = null;
  try {
    const res = await fetch(`${cfg.url}${path}`, {
      method,
      headers: {
        apikey: cfg.key,
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: `Bearer ${adminToken}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    status = res.status;
    const text = await res.text();
    json = text ? JSON.parse(text) : null;
  } catch (err) {
    json = { transport_error: err?.name ?? 'Error' };
  }
  const ms = performance.now() - t0;
  // Resultado: código de negocio si existe, si no el HTTP.
  const bizCode = status >= 400 ? (json?.message ?? json?.error?.code ?? json?.error_code ?? `HTTP_${status}`) : null;
  const outcome = status === 0 ? 'TRANSPORT' : bizCode && /^[A-Z_]+$/.test(bizCode) ? bizCode : status >= 400 ? `HTTP_${status}` : `HTTP_${status}`;
  record(op, ms, expect && outcome === expect ? `${outcome}(esperado)` : outcome);
  return { status, json, ms, code: bizCode };
}

const rpc = (op, fn, body, opts = {}) => http(op, `/rest/v1/rpc/${fn}`, { body, ...opts });

async function pool(items, size, worker) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(size, items.length)) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await worker(items[i], i);
      }
    }),
  );
  return results;
}

// PRNG determinista para elegir opciones (reproducible por corrida)
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

// ---------------------------------------------------------------------
// Dry-run
// ---------------------------------------------------------------------
const g = guard();
const totalGroups = cfg.groups + cfg.contentionGroups + cfg.idempotencyGroups;
const expectedVotes = cfg.groups * cfg.votesPerGroup + cfg.contentionGroups * cfg.votesPerGroup + cfg.idempotencyGroups;

console.log(`\nSistema IMPULSO · prueba de estrés · modo ${MODE.toUpperCase()}`);
console.log(`  destino: ${cfg.ref} (URL ok) · bloqueados: ${cfg.blocklist.join(', ')} · app (.env): ${g.viteRefs.join(', ') || '—'} · vinculado: ${g.linkedRef || '—'}`);
if (cfg.winners === 1) {
  console.log(`  plan: ${cfg.groups} grupos × ${cfg.votesPerGroup} votos (oleada ${cfg.waveSize}) + ${cfg.contentionGroups} grupos de contención + ${cfg.idempotencyGroups} de idempotencia`);
console.log(`        = ${totalGroups} grupos, ${expectedVotes} votos válidos esperados · ${cfg.readers} lectores públicos (7 s) + monitor admin (3 s) + 1 escucha Realtime`);
}
console.log(`  pregunta: [${cfg.label}] · grupos [STRESS-NN] · ${cfg.keepGroups ? 'se conservan los grupos' : 'los grupos se desactivan al final'}`);

if (cfg.winners > 1) {
  console.log(`  MULTI-GANADOR: winners_count=${cfg.winners}, ${cfg.candidates} candidatos + Voto en blanco · ${cfg.groups} grupos × ${cfg.votesPerGroup} papeletas = ${cfg.groups * cfg.votesPerGroup} papeletas = ${cfg.groups * cfg.votesPerGroup * cfg.winners} selecciones`);
  console.log('                 (los grupos de contención/idempotencia salen de --groups; después: regresión de 1 ganador)');
}

if (MODE === 'dry-run') {
  console.log('\n  Dry-run: no se hizo ninguna petición. Para ejecutar: node scripts/stress-test.mjs --mode=run --confirm\n');
  process.exit(0);
}
if (totalGroups > 300) fail('La Edge Function crea como máximo 300 grupos por llamada.');

// ---------------------------------------------------------------------
// RUN
// ---------------------------------------------------------------------
const runId = Date.now().toString(36).slice(-5);
const summary = { realtime: { participation: 0, question_state: 0, subscribedAt: null, leaks: 0 }, readers: { calls: 0, leaks: 0 }, admin: { calls: 0 } };
let questionId = null;
let groupIds = [];
let stopMonitors = () => {};
let rtClient = null;

async function main() {
  // 1) Login admin
  console.log('\n[1] Login admin');
  const login = await http('auth.login', '/auth/v1/token?grant_type=password', { body: { email: cfg.adminEmail, password: cfg.adminPassword } });
  if (!check(login.status === 200 && login.json?.access_token, 'login del admin temporal (token solo en memoria)', { status: login.status, code: login.json?.error_code })) return;
  adminToken = login.json.access_token;
  const isAdmin = await rpc('rpc.is_admin', 'is_admin', {}, { auth: true });
  if (!check(isAdmin.json === true, 'is_admin() = true (fila activa en admin_users)', isAdmin.json)) return;

  // Pregunta abierta previa → abortar. Preguntas de estrés cerradas previas → archivar.
  const existing = await http('rest.questions', '/rest/v1/questions?select=id,title,status&status=in.(open,closed)', { method: 'GET', auth: true });
  const open = (existing.json ?? []).filter((q) => q.status === 'open');
  if (open.length) {
    check(false, 'no hay otra votación abierta (abortando para no interferir)', open.map((q) => q.title));
    return;
  }
  for (const q of (existing.json ?? []).filter((q) => q.status === 'closed' && q.title.startsWith('[PRUEBA-ESTRES'))) {
    const r = await rpc('rpc.admin_archive_question', 'admin_archive_question', { p_question_id: q.id, p_reason: 'stress: antes de nueva corrida' }, { auth: true });
    console.log(`  · archivada pregunta previa ${q.title}: HTTP ${r.status}`);
  }

  // 2) Grupos vía Edge Function
  console.log('\n[2] Grupos [STRESS-NN] vía admin-manage-group-code');
  const pad = (n) => String(n).padStart(3, '0');
  const defs = [
    ...Array.from({ length: cfg.groups }, (_, i) => ({ kind: 'main', name: `[STRESS-${pad(i + 1)}] ${runId}` })),
    ...Array.from({ length: cfg.contentionGroups }, (_, i) => ({ kind: 'contention', name: `[STRESS-C${pad(i + 1)}] ${runId}` })),
    ...Array.from({ length: cfg.idempotencyGroups }, (_, i) => ({ kind: 'idem', name: `[STRESS-I${pad(i + 1)}] ${runId}` })),
  ];
  const created = await http('fn.admin-manage-group-code(create)', '/functions/v1/admin-manage-group-code', {
    auth: true,
    body: { action: 'create', groups: defs.map((d) => ({ name: d.name, votesAllowed: cfg.votesPerGroup })) },
  });
  if (!check(created.status === 200 && created.json?.groups?.length === defs.length, `crear ${defs.length} grupos en una llamada (${Math.round(created.ms)} ms)`, { status: created.status, code: created.code })) return;
  const groups = created.json.groups.map((g2, i) => ({ ...defs[i], id: g2.id, code: g2.code, quota: g2.votesAllowed, accepted: 0, token: null }));
  groupIds = groups.map((x) => x.id);
  check(groups.every((x) => typeof x.code === 'string' && /^[0-9]{4}$/.test(x.code)), 'todos los códigos son texto de 4 dígitos ^[0-9]{4}$ (en memoria, no se imprimen)');

  // 3) Login de votantes por lotes + inválidos
  console.log('\n[3] Login de votantes (validate-voter-code)');
  await pool(groups, 20, async (grp) => {
    const r = await http('fn.validate-voter-code(ok)', '/functions/v1/validate-voter-code', { body: { code: grp.code } });
    if (r.status === 200) grp.token = r.json.session.token;
  });
  const loggedIn = groups.filter((x) => x.token).length;
  check(loggedIn === groups.length, `${loggedIn}/${groups.length} votantes ingresaron (lotes de 20)`);
  // Inválidos aislados: cuentan para el límite 20 fallos/min y 100/h POR IP (aquí todo sale de una IP).
  // v0.9.0: 2 de formato viejo (rechazados sin tocar la BD) + 2 de 4 dígitos que no son de ningún grupo de la
  // corrida. Solo los de 4 dígitos consumen el rate limit por IP (12 fallos/min, 50/h): no superar ~10 por corrida.
  const taken = new Set(groups.map((x) => x.code));
  const bogus = ['ZZZZ-ZZZZ', 'AAAA2222', ...['9137', '6280', '3519', '8402'].filter((c) => !taken.has(c)).slice(0, 2)];
  const inv = await Promise.all(bogus.map((c) => http('fn.validate-voter-code(inválido)', '/functions/v1/validate-voter-code', { body: { code: c }, expect: 'INVALID_CODE' })));
  check(inv.every((r) => r.status === 401 && r.code === 'INVALID_CODE'), `${bogus.length} códigos inválidos → 401 INVALID_CODE (formato viejo + 4 dígitos inexistentes; rate limit por IP: 12/min, 50/h)`, inv.map((r) => r.code));

  // 4) Pregunta + 3 opciones + abrir
  console.log(`\n[4] Pregunta [${cfg.label}] con 3 opciones`);
  const qIns = await http('rest.insert(question)', '/rest/v1/questions?select=id', {
    auth: true,
    headers: { Prefer: 'return=representation' },
    body: { title: `[${cfg.label}] ${runId} · ¿Pregunta de carga?`, description: 'Generada por scripts/stress-test.mjs', display_order: 99999 },
  });
  if (!check(qIns.status === 201, 'crear pregunta (borrador)', { status: qIns.status, code: qIns.code })) return;
  questionId = qIns.json[0].id;
  const optIns = await http('rest.insert(options)', '/rest/v1/question_options?select=id,label', {
    auth: true,
    headers: { Prefer: 'return=representation' },
    body: ['Opción A', 'Opción B', 'Opción C'].map((label, i) => ({ question_id: questionId, label, display_order: (i + 1) * 10 })),
  });
  if (!check(optIns.status === 201 && optIns.json.length === 3, 'crear 3 opciones')) return;
  const options = optIns.json.map((o) => o.id);

  const groupsList = await http('rest.voter_groups', '/rest/v1/voter_groups?select=id,votes_allowed&is_active=eq.true', { method: 'GET', auth: true });
  const expectedEnabled = (groupsList.json ?? []).reduce((s, x) => s + x.votes_allowed, 0);
  const opened = await rpc('rpc.admin_open_question', 'admin_open_question', { p_question_id: questionId }, { auth: true });
  if (!check(opened.status === 200 && opened.json?.status === 'open', 'abrir votación (RPC real)', { status: opened.status, code: opened.code })) return;
  check(opened.json.votes_enabled === expectedEnabled, `snapshot de votos habilitados = suma de cupos de grupos activos (${opened.json.votes_enabled})`, { snapshot: opened.json.votes_enabled, expectedEnabled });

  // 6) Monitores (antes de la oleada)
  console.log('\n[6] Monitores: Realtime + lectores públicos + monitor admin');
  const { createClient } = await import('@supabase/supabase-js');
  rtClient = createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const channel = rtClient
    .channel('impulso:public', { config: { private: false } })
    .on('broadcast', { event: '*' }, (m) => {
      if (m.event === 'participation' && m.payload?.question_id === questionId) summary.realtime.participation++;
      if (m.event === 'question_state' && m.payload?.question_id === questionId) summary.realtime.question_state++;
      if (JSON.stringify(m.payload ?? {}).match(/"votes"|option_id|percent/)) summary.realtime.leaks++;
    });
  const subscribed = await new Promise((r) => {
    const t = setTimeout(() => r(false), 20_000);
    channel.subscribe((s) => {
      if (s === 'SUBSCRIBED') {
        clearTimeout(t);
        r(true);
      }
    });
  });
  check(subscribed, 'Realtime SUBSCRIBED antes de la oleada');
  await sleep(2500); // calentamiento (arranque en frío, §11)

  let monitoring = true;
  const leakIn = (q) => q && (q.options ?? []).some((o) => 'votes' in o || 'percent' in o || 'percentage' in o);
  const readers = Array.from({ length: cfg.readers }, async (_, i) => {
    await sleep(i * (7000 / Math.max(1, cfg.readers)));
    while (monitoring) {
      const r = await rpc('rpc.get_results_summary', 'get_results_summary', {});
      summary.readers.calls++;
      const q = (r.json ?? []).find?.((x) => x.id === questionId);
      if (q && !(q.status === 'closed' && q.results_visible) && leakIn(q)) summary.readers.leaks++;
      await sleep(7000 * (0.85 + Math.random() * 0.3));
    }
  });
  const adminMonitor = (async () => {
    while (monitoring) {
      await rpc('rpc.admin_get_live_participation', 'admin_get_live_participation', {}, { auth: true });
      summary.admin.calls++;
      await sleep(3000);
    }
  })();
  stopMonitors = async () => {
    monitoring = false;
    await Promise.allSettled([...readers, adminMonitor]);
  };

  // 5) Oleada concurrente
  console.log(`\n[5] Oleada concurrente de cast_vote (concurrencia ${cfg.waveSize})`);
  const rand = rng(parseInt(runId, 36));
  const expectedPerOption = new Map(options.map((o) => [o, 0]));
  const cast = (grp, optionId, requestId, op, expect) =>
    rpc(op, 'cast_vote', { p_session_token: grp.token, p_question_id: questionId, p_option_id: optionId, p_client_request_id: requestId }, { expect });

  const mainTasks = groups.filter((x) => x.kind === 'main').flatMap((grp) => Array.from({ length: cfg.votesPerGroup }, () => ({ grp, option: options[Math.floor(rand() * 3)] })));
  const tWave = performance.now();

  const mainRun = pool(mainTasks, cfg.waveSize, async (t) => {
    const r = await cast(t.grp, t.option, randomUUID(), 'rpc.cast_vote(oleada)');
    if (r.status === 200) {
      t.grp.accepted++;
      expectedPerOption.set(t.option, expectedPerOption.get(t.option) + 1);
    }
    return r;
  });

  // Contención: cupo+4 intentos SIMULTÁNEOS del mismo código → solo `cupo` aceptados (FOR UPDATE)
  const contentionRun = Promise.all(
    groups
      .filter((x) => x.kind === 'contention')
      .map(async (grp) => {
        const attempts = cfg.votesPerGroup + 4;
        const rs = await Promise.all(
          Array.from({ length: attempts }, (_, i) => cast(grp, options[i % 3], randomUUID(), 'rpc.cast_vote(contención)', 'NO_VOTES_REMAINING')),
        );
        rs.forEach((r, i) => {
          if (r.status === 200) {
            grp.accepted++;
            expectedPerOption.set(options[i % 3], expectedPerOption.get(options[i % 3]) + 1);
          }
        });
        return { grp, rs };
      }),
  );

  // Idempotencia: 4 envíos SIMULTÁNEOS con el MISMO client_request_id → 1 voto, mismo comprobante
  const idemRun = Promise.all(
    groups
      .filter((x) => x.kind === 'idem')
      .map(async (grp) => {
        const requestId = randomUUID();
        const rs = await Promise.all(Array.from({ length: 4 }, () => cast(grp, options[0], requestId, 'rpc.cast_vote(idempotencia)')));
        if (rs.some((r) => r.status === 200)) {
          grp.accepted++;
          expectedPerOption.set(options[0], expectedPerOption.get(options[0]) + 1);
        }
        return { grp, rs };
      }),
  );

  const [mainRes, contRes, idemRes] = await Promise.all([mainRun, contentionRun, idemRun]);
  const waveMs = performance.now() - tWave;
  const mainOk = mainRes.filter((r) => r.status === 200).length;
  const mainUnexpected = mainRes.filter((r) => r.status !== 200);
  check(mainOk === mainTasks.length, `oleada: ${mainOk}/${mainTasks.length} votos válidos aceptados en ${(waveMs / 1000).toFixed(1)} s (${(mainOk / (waveMs / 1000)).toFixed(1)} votos/s)`, mainUnexpected.slice(0, 5).map((r) => r.code ?? r.status));
  check(
    contRes.every(({ rs }) => rs.filter((r) => r.status === 200).length === cfg.votesPerGroup && rs.filter((r) => r.code === 'NO_VOTES_REMAINING').length === rs.length - cfg.votesPerGroup),
    `contención: ${cfg.contentionGroups} grupos × ${cfg.votesPerGroup + 4} intentos simultáneos → exactamente ${cfg.votesPerGroup} aceptados c/u, resto NO_VOTES_REMAINING`,
    contRes.map(({ rs }) => rs.map((r) => (r.status === 200 ? 'OK' : r.code))),
  );
  check(
    contRes.every(({ rs }) => {
      const seqs = rs.filter((r) => r.status === 200).map((r) => r.json.vote_seq).sort();
      return seqs.join(',') === Array.from({ length: cfg.votesPerGroup }, (_, i) => i + 1).join(',');
    }),
    'contención: vote_seq 1..cupo sin huecos ni duplicados',
  );
  check(
    idemRes.every(({ rs }) => rs.every((r) => r.status === 200) && new Set(rs.map((r) => r.json.receipt_code)).size === 1 && rs.filter((r) => r.json.idempotent_replay === false).length === 1),
    `idempotencia: ${cfg.idempotencyGroups} grupos × 4 envíos con el mismo client_request_id → 1 comprobante, 3 replays`,
    idemRes.map(({ rs }) => rs.map((r) => (r.status === 200 ? `${r.json.receipt_code}${r.json.idempotent_replay ? '(replay)' : ''}` : r.code))),
  );
  const replays = idemRes.flatMap(({ rs }) => rs).filter((r) => r.json?.idempotent_replay).length;

  // Por-grupo antes de cerrar (admin_get_live_participation)
  const live = await rpc('rpc.admin_get_live_participation', 'admin_get_live_participation', {}, { auth: true });
  const liveQ = (live.json ?? []).find((x) => x.id === questionId);
  const byId = new Map((liveQ?.groups ?? []).map((x) => [x.id, x]));
  check(liveQ && groups.every((grp) => byId.get(grp.id)?.votes_used === grp.accepted && grp.accepted <= byId.get(grp.id)?.votes_quota), 'ningún grupo superó su cupo efectivo y votes_used = aceptados por grupo');
  check(!JSON.stringify(liveQ ?? {}).match(/option/), 'monitor admin sin información de opciones');

  await sleep(4000); // deja llegar los últimos avisos Realtime y una vuelta de lectores
  await stopMonitors();
  check(summary.readers.leaks === 0, `lectores públicos: ${summary.readers.calls} consultas, 0 fugas de conteos con la votación abierta`, summary.readers.leaks);

  // 7) Cierre y verificación matemática
  console.log('\n[7] Cierre y verificación matemática');
  const closed = await rpc('rpc.admin_close_question', 'admin_close_question', { p_question_id: questionId }, { auth: true });
  check(closed.status === 200 && closed.json?.status === 'closed', 'cerrar votación', closed.code);
  const idemGrp = groups.find((x) => x.kind === 'idem') ?? groups[0];
  const late = await cast(idemGrp, options[1], randomUUID(), 'rpc.cast_vote(tardío)', 'QUESTION_NOT_OPEN');
  check(late.code === 'QUESTION_NOT_OPEN', 'voto tardío tras el cierre → QUESTION_NOT_OPEN', late.code ?? late.status);
  const hidden = await rpc('rpc.get_results_summary', 'get_results_summary', { p_question_id: questionId });
  check(hidden.status === 200 && !leakIn(hidden.json?.[0]), 'cerrada sin publicar: sin conteos por opción');

  const revealed = await rpc('rpc.admin_set_results_visible', 'admin_set_results_visible', { p_question_id: questionId, p_visible: true }, { auth: true });
  check(revealed.status === 200, 'revelar resultados');
  const pub = await rpc('rpc.get_results_summary', 'get_results_summary', { p_question_id: questionId });
  const pq = pub.json?.[0];
  const sumOptions = (pq?.options ?? []).reduce((s, o) => s + (o.votes ?? 0), 0);
  const acceptedTotal = groups.reduce((s, x) => s + x.accepted, 0);
  check(sumOptions === pq?.votes_cast && pq?.votes_cast === acceptedTotal && acceptedTotal === expectedVotes, `suma(votos por opción) = votes_cast = comprobantes aceptados = esperado → ${sumOptions} = ${pq?.votes_cast} = ${acceptedTotal} = ${expectedVotes}`);
  check((pq?.options ?? []).every((o) => o.votes === expectedPerOption.get(o.id)), 'conteo por opción idéntico a lo enviado y aceptado', (pq?.options ?? []).map((o) => [o.label, o.votes, expectedPerOption.get(o.id)]));
  check(closed.json?.votes_cast === acceptedTotal, 'admin_close_question.votes_cast = aceptados', closed.json?.votes_cast);
  await sleep(2500);

  summary.mainOk = mainOk;
  summary.acceptedTotal = acceptedTotal;
  summary.replays = replays;
  summary.waveMs = waveMs;
}

// ---------------------------------------------------------------------
// Escenario MULTI-GANADOR (cast_ballot, migración 07) + regresión de 1 ganador
// ---------------------------------------------------------------------
async function adminLoginAndPrecheck() {
  console.log('\n[1] Login admin');
  const login = await http('auth.login', '/auth/v1/token?grant_type=password', { body: { email: cfg.adminEmail, password: cfg.adminPassword } });
  if (!check(login.status === 200 && login.json?.access_token, 'login del admin temporal (token solo en memoria)', { status: login.status, code: login.json?.error_code })) return false;
  adminToken = login.json.access_token;
  const isAdmin = await rpc('rpc.is_admin', 'is_admin', {}, { auth: true });
  if (!check(isAdmin.json === true, 'is_admin() = true (fila activa en admin_users)', isAdmin.json)) return false;
  const existing = await http('rest.questions', '/rest/v1/questions?select=id,title,status&status=in.(open,closed)', { method: 'GET', auth: true });
  const open = (existing.json ?? []).filter((q) => q.status === 'open');
  if (open.length) {
    check(false, 'no hay otra votación abierta (abortando para no interferir)', open.map((q) => q.title));
    return false;
  }
  for (const q of (existing.json ?? []).filter((q) => q.status === 'closed' && q.title.startsWith('[PRUEBA-ESTRES'))) {
    const r = await rpc('rpc.admin_archive_question', 'admin_archive_question', { p_question_id: q.id, p_reason: 'stress: antes de nueva corrida' }, { auth: true });
    console.log(`  · archivada pregunta previa ${q.title}: HTTP ${r.status}`);
  }
  return true;
}

/** Crea una pregunta en borrador con sus opciones. optionDefs: [{label, is_blank?}] */
async function createQuestionWithOptions(title, winners, optionDefs) {
  const qIns = await http('rest.insert(question)', '/rest/v1/questions?select=id', {
    auth: true,
    headers: { Prefer: 'return=representation' },
    body: { title, description: 'Generada por scripts/stress-test.mjs', winners_count: winners, display_order: 99999 },
  });
  if (!check(qIns.status === 201, `crear pregunta «${title.slice(0, 60)}» (winners_count=${winners})`, { status: qIns.status, code: qIns.code })) return null;
  const id = qIns.json[0].id;
  const optIns = await http('rest.insert(options)', '/rest/v1/question_options?select=id,label,is_blank', {
    auth: true,
    headers: { Prefer: 'return=representation' },
    body: optionDefs.map((o, i) => ({ question_id: id, label: o.label, is_blank: Boolean(o.is_blank), display_order: o.is_blank ? 9999 : (i + 1) * 10 })),
  });
  if (!check(optIns.status === 201 && optIns.json.length === optionDefs.length, `crear ${optionDefs.length} opciones`, { status: optIns.status, code: optIns.code })) return null;
  return { id, options: optIns.json };
}

async function openAndCheckSnapshot(qid) {
  const groupsList = await http('rest.voter_groups', '/rest/v1/voter_groups?select=id,votes_allowed&is_active=eq.true', { method: 'GET', auth: true });
  const expectedEnabled = (groupsList.json ?? []).reduce((s, x) => s + x.votes_allowed, 0);
  const opened = await rpc('rpc.admin_open_question', 'admin_open_question', { p_question_id: qid }, { auth: true });
  if (!check(opened.status === 200 && opened.json?.status === 'open', 'abrir votación (RPC real)', { status: opened.status, code: opened.code })) return null;
  check(opened.json.votes_enabled === expectedEnabled, `snapshot = papeletas habilitadas (${opened.json.votes_enabled}), sin multiplicar por winners_count`, { snapshot: opened.json.votes_enabled, expectedEnabled });
  return opened.json;
}

const leakInSummary = (q) => q && ((q.options ?? []).some((o) => 'votes' in o || 'percent' in o || 'percentage' in o) || 'selections_cast' in q);

async function startRealtimeAndReaders() {
  const { createClient } = await import('@supabase/supabase-js');
  rtClient = createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const channel = rtClient
    .channel('impulso:public', { config: { private: false } })
    .on('broadcast', { event: '*' }, (m) => {
      if (m.event === 'participation' && m.payload?.question_id === questionId) summary.realtime.participation++;
      if (m.event === 'question_state' && m.payload?.question_id === questionId) summary.realtime.question_state++;
      if (JSON.stringify(m.payload ?? {}).match(/"votes"|option_id|percent|selections/)) summary.realtime.leaks++;
    });
  const subscribed = await new Promise((r) => {
    const t = setTimeout(() => r(false), 20_000);
    channel.subscribe((st) => {
      if (st === 'SUBSCRIBED') {
        clearTimeout(t);
        r(true);
      }
    });
  });
  check(subscribed, 'Realtime SUBSCRIBED antes de la oleada');
  await sleep(2500);

  let monitoring = true;
  const readers = Array.from({ length: cfg.readers }, async (_, i) => {
    await sleep(i * (7000 / Math.max(1, cfg.readers)));
    while (monitoring) {
      const r = await rpc('rpc.get_results_summary', 'get_results_summary', {});
      summary.readers.calls++;
      const q = (r.json ?? []).find?.((x) => x.id === questionId);
      if (q && !(q.status === 'closed' && q.results_visible) && leakInSummary(q)) summary.readers.leaks++;
      await sleep(7000 * (0.85 + Math.random() * 0.3));
    }
  });
  const adminMonitor = (async () => {
    while (monitoring) {
      await rpc('rpc.admin_get_live_participation', 'admin_get_live_participation', {}, { auth: true });
      summary.admin.calls++;
      await sleep(3000);
    }
  })();
  stopMonitors = async () => {
    monitoring = false;
    await Promise.allSettled([...readers, adminMonitor]);
  };
}

async function mainMulti() {
  const W = cfg.winners;
  const quota = cfg.votesPerGroup;
  const special = cfg.contentionGroups + cfg.idempotencyGroups;
  if (cfg.candidates < W + 1) fail('--candidates debe ser ≥ winners + 1 (para probar TOO_MANY_SELECTIONS).');
  if (cfg.groups < special + 6) fail(`--groups debe ser ≥ ${special + 6} (incluye contención e idempotencia).`);
  if (!(await adminLoginAndPrecheck())) return;

  // 2) Grupos
  console.log('\n[2] Grupos [STRESS-NN] vía admin-manage-group-code');
  const pad = (n) => String(n).padStart(3, '0');
  const mainCount = cfg.groups - special;
  const defs = [
    ...Array.from({ length: mainCount }, (_, i) => ({ kind: 'main', name: `[STRESS-M${pad(i + 1)}] ${runId}` })),
    ...Array.from({ length: cfg.contentionGroups }, (_, i) => ({ kind: 'contention', name: `[STRESS-MC${pad(i + 1)}] ${runId}` })),
    ...Array.from({ length: cfg.idempotencyGroups }, (_, i) => ({ kind: 'idem', name: `[STRESS-MI${pad(i + 1)}] ${runId}` })),
  ];
  const created = await http('fn.admin-manage-group-code(create)', '/functions/v1/admin-manage-group-code', {
    auth: true,
    body: { action: 'create', groups: defs.map((d) => ({ name: d.name, votesAllowed: quota })) },
  });
  if (!check(created.status === 200 && created.json?.groups?.length === defs.length, `crear ${defs.length} grupos en una llamada (${Math.round(created.ms)} ms)`, { status: created.status, code: created.code })) return;
  const groups = created.json.groups.map((g2, i) => ({ ...defs[i], id: g2.id, code: g2.code, accepted: 0, token: null }));
  groupIds = groups.map((x) => x.id);

  console.log('\n[3] Login de votantes (validate-voter-code)');
  await pool(groups, 20, async (grp) => {
    const r = await http('fn.validate-voter-code(ok)', '/functions/v1/validate-voter-code', { body: { code: grp.code } });
    if (r.status === 200) grp.token = r.json.session.token;
  });
  if (!check(groups.every((x) => x.token), `${groups.filter((x) => x.token).length}/${groups.length} votantes ingresaron`)) return;

  // 4) Pregunta multi-ganador
  console.log(`\n[4] Pregunta multi-ganador: ${W} cupos, ${cfg.candidates} candidatos + Voto en blanco`);
  const q = await createQuestionWithOptions(
    `[${cfg.label}-MULTI] ${runId} · Consejo (${W} cupos)`,
    W,
    [...Array.from({ length: cfg.candidates }, (_, i) => ({ label: `Candidato ${String(i + 1).padStart(2, '0')}` })), { label: 'Voto en blanco', is_blank: true }],
  );
  if (!q) return;
  questionId = q.id;
  const cands = q.options.filter((o) => !o.is_blank).map((o) => o.id);
  const blankId = q.options.find((o) => o.is_blank).id;
  if (!(await openAndCheckSnapshot(q.id))) return;

  const ctx = await rpc('rpc.get_voter_context', 'get_voter_context', { p_session_token: groups[0].token });
  const ctxQ = ctx.json?.open_questions?.[0];
  check(ctxQ?.winners_count === W && ctxQ.options.filter((o) => o.is_blank).length === 1, 'get_voter_context expone winners_count e is_blank');

  console.log('\n[6] Monitores: Realtime + lectores públicos + monitor admin');
  await startRealtimeAndReaders();

  const ballot = (grp, ids, requestId, op, expect) =>
    rpc(op, 'cast_ballot', { p_session_token: grp.token, p_question_id: q.id, p_option_ids: ids, p_client_request_id: requestId }, { expect });

  // 5a) Rechazos esperados (no consumen cupo)
  console.log('\n[5a] Papeletas inválidas (rechazos esperados)');
  const probe = groups[0];
  const rejects = [
    ['candidato duplicado en la papeleta', [cands[0], cands[0]], 'DUPLICATE_OPTION_IN_BALLOT'],
    [`${W + 1} candidatos en papeleta de ${W}`, cands.slice(0, W + 1), 'TOO_MANY_SELECTIONS'],
    ['opción blanca dentro de p_option_ids', [cands[0], blankId], 'INVALID_OPTION'],
    ['elemento NULL', [cands[0], null], 'INVALID_OPTION'],
    ['opción inexistente', [randomUUID()], 'INVALID_OPTION'],
  ];
  for (const [label, ids, code] of rejects) {
    const r = await ballot(probe, ids, randomUUID(), 'rpc.cast_ballot(inválida)', code);
    check(r.code === code, `${label} → ${code}`, r.code ?? r.status);
  }
  const legacy = await rpc('rpc.cast_vote(multi)', 'cast_vote', { p_session_token: probe.token, p_question_id: q.id, p_option_id: cands[0], p_client_request_id: randomUUID() }, { expect: 'USE_CAST_BALLOT' });
  check(legacy.code === 'USE_CAST_BALLOT', 'cast_vote en multi-ganador → USE_CAST_BALLOT', legacy.code ?? legacy.status);

  // 5b) Oleada
  console.log(`\n[5b] Oleada concurrente de cast_ballot (concurrencia ${cfg.waveSize})`);
  const rand = rng(parseInt(runId, 36));
  const sample = (n, must = []) => {
    const pool2 = cands.filter((c) => !must.includes(c));
    for (let i = pool2.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool2[i], pool2[j]] = [pool2[j], pool2[i]];
    }
    return [...must, ...pool2].slice(0, n);
  };
  const expected = new Map(q.options.map((o) => [o.id, 0]));
  const mix = new Map(); // "n+blancos" → papeletas aceptadas
  const accept = (grp, ids) => {
    grp.accepted++;
    for (const id of ids) expected.set(id, expected.get(id) + 1);
    expected.set(blankId, expected.get(blankId) + (W - ids.length));
    const key = `${ids.length}+${W - ids.length}`;
    mix.set(key, (mix.get(key) ?? 0) + 1);
  };
  const patterns = [W, Math.min(3, W), Math.min(1, W), 0];
  let repeatsAcross = 0;
  const mainTasks = groups
    .filter((x) => x.kind === 'main')
    .flatMap((grp, gi) => {
      const first = sample(patterns[(gi * quota) % 4]);
      return Array.from({ length: quota }, (_, b) => {
        if (b === 0) return { grp, ids: first };
        const n = patterns[(gi * quota + b) % 4];
        // Grupos pares: la papeleta siguiente repite un candidato de la primera (permitido entre papeletas).
        const must = gi % 2 === 0 && n > 0 && first.length > 0 ? [first[0]] : [];
        if (must.length) repeatsAcross++;
        return { grp, ids: sample(n, must) };
      });
    });
  const tWave = performance.now();
  const mainRun = pool(mainTasks, cfg.waveSize, async (t) => {
    const r = await ballot(t.grp, t.ids, randomUUID(), 'rpc.cast_ballot(oleada)');
    if (r.status === 200) accept(t.grp, t.ids);
    return r;
  });
  // Contención: cupo+4 papeletas SIMULTÁNEAS del mismo código → solo `cupo` aceptadas
  const contentionRun = Promise.all(
    groups
      .filter((x) => x.kind === 'contention')
      .map(async (grp) => {
        const attempts = Array.from({ length: quota + 4 }, (_, i) => sample(patterns[i % 4]));
        const rs = await Promise.all(attempts.map((ids) => ballot(grp, ids, randomUUID(), 'rpc.cast_ballot(contención)', 'NO_VOTES_REMAINING')));
        rs.forEach((r, i) => r.status === 200 && accept(grp, attempts[i]));
        return { grp, rs };
      }),
  );
  // Idempotencia: por cada papeleta, 4 envíos SIMULTÁNEOS con el mismo id (+1 replay con OTRA selección)
  const idemRun = Promise.all(
    groups
      .filter((x) => x.kind === 'idem')
      .map(async (grp) => {
        const all = [];
        for (let b = 0; b < quota; b++) {
          const requestId = randomUUID();
          const ids = sample(patterns[(b + 1) % 4]);
          const rs = await Promise.all(Array.from({ length: 4 }, () => ballot(grp, ids, requestId, 'rpc.cast_ballot(idempotencia)')));
          const other = await ballot(grp, sample(W), requestId, 'rpc.cast_ballot(replay-otra-selección)');
          if (rs.some((r) => r.status === 200)) accept(grp, ids);
          all.push({ rs, other });
        }
        return { grp, all };
      }),
  );
  const [mainRes, contRes, idemRes] = await Promise.all([mainRun, contentionRun, idemRun]);
  const waveMs = performance.now() - tWave;
  const mainOk = mainRes.filter((r) => r.status === 200).length;
  check(mainOk === mainTasks.length, `oleada: ${mainOk}/${mainTasks.length} papeletas aceptadas en ${(waveMs / 1000).toFixed(1)} s (${(mainOk / (waveMs / 1000)).toFixed(1)} papeletas/s)`, mainRes.filter((r) => r.status !== 200).slice(0, 5).map((r) => r.code ?? r.status));
  check(
    contRes.every(({ rs }) => rs.filter((r) => r.status === 200).length === quota && rs.filter((r) => r.code === 'NO_VOTES_REMAINING').length === rs.length - quota),
    `contención: ${cfg.contentionGroups} grupos × ${quota + 4} papeletas simultáneas → exactamente ${quota} aceptadas c/u, resto NO_VOTES_REMAINING`,
    contRes.map(({ rs }) => rs.map((r) => (r.status === 200 ? 'OK' : r.code))),
  );
  check(
    idemRes.every(({ all }) =>
      all.every(({ rs, other }) => rs.every((r) => r.status === 200) && new Set(rs.map((r) => r.json.receipt_code)).size === 1 && rs.filter((r) => !r.json.idempotent_replay).length === 1 && other.json?.idempotent_replay === true && other.json.receipt_code === rs[0].json.receipt_code),
    ),
    `idempotencia: ${cfg.idempotencyGroups} grupos × ${quota} papeletas × 4 envíos simultáneos (+1 con otra selección) → 1 comprobante c/u, el resto replays`,
    idemRes.map(({ all }) => all.map(({ rs, other }) => rs.map((r) => (r.status === 200 ? `${r.json.receipt_code}${r.json.idempotent_replay ? 'R' : ''}` : r.code)).concat(other.code ?? 'other'))),
  );
  check(!mainRes.concat(contRes.flatMap((c) => c.rs)).some((r) => r.status === 200 && r.json && ('option_ids' in r.json || 'blank_count' in r.json)), 'las respuestas de cast_ballot no revelan opciones ni blancos');
  const replays = idemRes.flatMap(({ all }) => all.flatMap(({ rs, other }) => [...rs, other])).filter((r) => r.json?.idempotent_replay).length;

  const live = await rpc('rpc.admin_get_live_participation', 'admin_get_live_participation', {}, { auth: true });
  const liveQ = (live.json ?? []).find((x) => x.id === q.id);
  const byId = new Map((liveQ?.groups ?? []).map((x) => [x.id, x]));
  check(liveQ && groups.every((grp) => byId.get(grp.id)?.votes_used === grp.accepted && grp.accepted <= byId.get(grp.id)?.votes_quota), 'admin: votes_used = papeletas aceptadas por grupo y ningún grupo superó su cupo');
  check(liveQ?.winners_count === W && !JSON.stringify(liveQ ?? {}).match(/option/), 'monitor admin con winners_count y sin información de opciones');

  await sleep(5000);
  await stopMonitors();
  check(summary.readers.leaks === 0, `lectores públicos: ${summary.readers.calls} consultas, 0 fugas con la votación abierta`, summary.readers.leaks);

  // 7) Cierre y verificación matemática
  console.log('\n[7] Cierre y verificación matemática');
  const closed = await rpc('rpc.admin_close_question', 'admin_close_question', { p_question_id: q.id }, { auth: true });
  check(closed.status === 200 && closed.json?.status === 'closed', 'cerrar votación', closed.code);
  const late = await ballot(groups.find((x) => x.kind === 'main'), [cands[1]], randomUUID(), 'rpc.cast_ballot(tardía)', 'QUESTION_NOT_OPEN');
  check(late.code === 'QUESTION_NOT_OPEN', 'papeleta tardía tras el cierre → QUESTION_NOT_OPEN', late.code ?? late.status);
  const hidden = await rpc('rpc.get_results_summary', 'get_results_summary', { p_question_id: q.id });
  check(hidden.status === 200 && !leakInSummary(hidden.json?.[0]), 'cerrada sin publicar: sin conteos por opción ni selections_cast');

  check((await rpc('rpc.admin_set_results_visible', 'admin_set_results_visible', { p_question_id: q.id, p_visible: true }, { auth: true })).status === 200, 'revelar resultados');
  const pq = (await rpc('rpc.get_results_summary', 'get_results_summary', { p_question_id: q.id })).json?.[0];
  const acceptedTotal = groups.reduce((s, x) => s + x.accepted, 0);
  const expectedBallots = cfg.groups * quota;
  const sumOptions = (pq?.options ?? []).reduce((s, o) => s + (o.votes ?? 0), 0);
  const receipts = closed.json?.votes_cast;
  check(
    receipts === pq?.votes_cast && pq?.votes_cast === acceptedTotal && acceptedTotal === expectedBallots,
    `comprobantes = votes_cast = papeletas aceptadas = esperado → ${receipts} = ${pq?.votes_cast} = ${acceptedTotal} = ${expectedBallots}`,
  );
  check(
    sumOptions === pq?.selections_cast && pq?.selections_cast === expectedBallots * W,
    `suma(votos por opción) = selections_cast = papeletas × ${W} → ${sumOptions} = ${pq?.selections_cast} = ${expectedBallots * W}`,
  );
  check(
    (pq?.options ?? []).every((o) => o.votes === expected.get(o.id)),
    `conteo exacto de los ${cfg.candidates} candidatos y del Voto en blanco (= enviado y aceptado)`,
    (pq?.options ?? []).filter((o) => o.votes !== expected.get(o.id)).map((o) => [o.label, o.votes, expected.get(o.id)]),
  );
  const pubCands = (pq?.options ?? []).filter((o) => !o.is_blank);
  check(pq?.options?.at(-1)?.is_blank === true && pubCands.every((o, i) => i === 0 || pubCands[i - 1].votes >= o.votes), 'orden publicado: candidatos por votos DESC y Voto en blanco al final');
  check(pubCands.every((o) => o.votes <= pq.votes_cast), 'ningún candidato supera 1 voto por papeleta (barra ≤ 100 % de votes_cast)');
  const acta = await rpc('rpc.admin_get_question_results', 'admin_get_question_results', { p_question_id: q.id }, { auth: true });
  check(acta.json?.votes_cast === acceptedTotal && acta.json?.selections_cast === acceptedTotal * W, `acta admin: votes_cast ${acta.json?.votes_cast} · selections_cast ${acta.json?.selections_cast}`);
  await sleep(3000);
  check(summary.realtime.participation === acceptedTotal, `Realtime: ${summary.realtime.participation} avisos de participación = ${acceptedTotal} papeletas (no ${acceptedTotal * W} selecciones)`, summary.realtime.participation);

  summary.multi = { W, mix: Object.fromEntries([...mix].sort()), repeatsAcross, blank: expected.get(blankId), selections: pq?.selections_cast };
  summary.mainOk = mainOk;
  summary.acceptedTotal = acceptedTotal;
  summary.replays = replays;
  summary.waveMs = waveMs;

  // 8) Regresión de 1 ganador
  console.log('\n[8] Regresión 1 ganador: Sí/No sin blanco');
  const reg = groups.filter((x) => x.kind === 'main');
  const yn = await createQuestionWithOptions(`[${cfg.label}-SINO] ${runId} · Moción Sí/No`, 1, [{ label: 'Sí' }, { label: 'No' }]);
  if (!yn) return;
  questionId = yn.id;
  const [si, no] = yn.options.map((o) => o.id);
  if (!(await openAndCheckSnapshot(yn.id))) return;
  const ynBallot = (grp, ids, op, expect) =>
    rpc(op, 'cast_ballot', { p_session_token: grp.token, p_question_id: yn.id, p_option_ids: ids, p_client_request_id: randomUUID() }, { expect });
  const empty = await ynBallot(reg[0], [], 'rpc.cast_ballot(sí/no vacía)', 'SELECTION_REQUIRED');
  check(empty.code === 'SELECTION_REQUIRED', 'Sí/No sin blanco: papeleta vacía → SELECTION_REQUIRED', empty.code ?? empty.status);
  const ynSent = { [si]: 0, [no]: 0 };
  const ynRes = await Promise.all(
    reg.slice(0, 10).map(async (grp, i) => {
      const opt = i % 3 === 0 ? no : si;
      const r = await ynBallot(grp, [opt], 'rpc.cast_ballot(sí/no)');
      if (r.status === 200) ynSent[opt]++;
      return r;
    }),
  );
  const leg = await rpc('rpc.cast_vote(1 ganador)', 'cast_vote', { p_session_token: reg[10].token, p_question_id: yn.id, p_option_id: no, p_client_request_id: randomUUID() });
  if (leg.status === 200) ynSent[no]++;
  check(ynRes.every((r) => r.status === 200) && leg.status === 200, 'Sí/No: 10 papeletas cast_ballot + 1 cast_vote (legacy) aceptadas');
  await rpc('rpc.admin_close_question', 'admin_close_question', { p_question_id: yn.id }, { auth: true });
  await rpc('rpc.admin_set_results_visible', 'admin_set_results_visible', { p_question_id: yn.id, p_visible: true }, { auth: true });
  const ynPub = (await rpc('rpc.get_results_summary', 'get_results_summary', { p_question_id: yn.id })).json?.[0];
  const ynSum = (ynPub?.options ?? []).reduce((s, o) => s + o.votes, 0);
  check(ynPub?.votes_cast === 11 && ynSum === 11 && ynPub.selections_cast === 11 && ynPub.options.every((o) => o.votes === ynSent[o.id]), `Sí/No: votes_cast = selections_cast = suma = 11 (Sí ${ynSent[si]}, No ${ynSent[no]})`, ynPub);

  console.log('\n[9] Regresión 1 ganador con Voto en blanco');
  const b1 = await createQuestionWithOptions(`[${cfg.label}-BLANCO1] ${runId} · Coordinación`, 1, [{ label: 'Candidata A' }, { label: 'Candidato B' }, { label: 'Voto en blanco', is_blank: true }]);
  if (!b1) return;
  questionId = b1.id;
  const [ca, cb] = b1.options.filter((o) => !o.is_blank).map((o) => o.id);
  const b1Blank = b1.options.find((o) => o.is_blank).id;
  if (!(await openAndCheckSnapshot(b1.id))) return;
  const b1Ballot = (grp, ids, op, expect) =>
    rpc(op, 'cast_ballot', { p_session_token: grp.token, p_question_id: b1.id, p_option_ids: ids, p_client_request_id: randomUUID() }, { expect });
  const r1 = await b1Ballot(reg[0], [], 'rpc.cast_ballot(1+blanco)');
  const r2 = await b1Ballot(reg[1], [ca], 'rpc.cast_ballot(1+blanco)');
  const r3 = await b1Ballot(reg[2], [cb], 'rpc.cast_ballot(1+blanco)');
  const r4 = await rpc('rpc.cast_vote(1+blanco)', 'cast_vote', { p_session_token: reg[3].token, p_question_id: b1.id, p_option_id: b1Blank, p_client_request_id: randomUUID() });
  const r5 = await b1Ballot(reg[4], [ca, cb], 'rpc.cast_ballot(1+blanco inválida)', 'TOO_MANY_SELECTIONS');
  const r6 = await b1Ballot(reg[4], [b1Blank], 'rpc.cast_ballot(1+blanco inválida)', 'INVALID_OPTION');
  check([r1, r2, r3, r4].every((r) => r.status === 200) && r5.code === 'TOO_MANY_SELECTIONS' && r6.code === 'INVALID_OPTION', '1 ganador con blanco: [] → blanco, [A], [B], cast_vote(blanco) OK; [A,B] → TOO_MANY_SELECTIONS; [blanco] → INVALID_OPTION', [r1, r2, r3, r4, r5, r6].map((r) => r.code ?? r.status));
  await rpc('rpc.admin_close_question', 'admin_close_question', { p_question_id: b1.id }, { auth: true });
  await rpc('rpc.admin_set_results_visible', 'admin_set_results_visible', { p_question_id: b1.id, p_visible: true }, { auth: true });
  const b1Pub = (await rpc('rpc.get_results_summary', 'get_results_summary', { p_question_id: b1.id })).json?.[0];
  const v = (id) => b1Pub?.options?.find((o) => o.id === id)?.votes;
  check(b1Pub?.votes_cast === 4 && b1Pub.selections_cast === 4 && v(b1Blank) === 2 && v(ca) === 1 && v(cb) === 1 && b1Pub.options.at(-1).is_blank, '1 ganador con blanco: votes_cast = selections_cast = 4 · blanco 2 · A 1 · B 1 · blanco al final', b1Pub);
}

async function cleanup() {
  await stopMonitors();
  if (rtClient) await rtClient.removeAllChannels().catch(() => {});
  if (!adminToken) return;
  if (!cfg.keepGroups && groupIds.length) {
    // Sin votación abierta → se pueden desactivar (no cuentan en snapshots futuros). Si quedó abierta, se cierra primero.
    if (questionId) {
      const st = await http('rest.questions', `/rest/v1/questions?select=status&id=eq.${questionId}`, { method: 'GET', auth: true });
      if (st.json?.[0]?.status === 'open') await rpc('rpc.admin_close_question', 'admin_close_question', { p_question_id: questionId }, { auth: true });
    }
    const off = await http('rest.update(groups inactive)', `/rest/v1/voter_groups?id=in.(${groupIds.join(',')})`, {
      method: 'PATCH',
      auth: true,
      headers: { Prefer: 'return=minimal' },
      body: { is_active: false },
    });
    console.log(`\n  · ${groupIds.length} grupos de estrés desactivados (HTTP ${off.status})`);
  }
}

try {
  await (cfg.winners > 1 ? mainMulti() : main());
} catch (err) {
  check(false, `excepción no controlada: ${err?.message ?? err}`);
} finally {
  await cleanup();
  printMetrics();
  console.log('\n┌─ Resumen');
  console.log(`  Realtime: participation=${summary.realtime.participation}, question_state=${summary.realtime.question_state}, fugas=${summary.realtime.leaks}`);
  console.log(`  Lectores públicos: ${summary.readers.calls} consultas, fugas=${summary.readers.leaks} · Monitor admin: ${summary.admin.calls} consultas`);
  if (summary.multi) console.log(`  Multi-ganador (W=${summary.multi.W}): mezcla n+blancos=${JSON.stringify(summary.multi.mix)} · repeticiones entre papeletas=${summary.multi.repeatsAcross} · Voto en blanco=${summary.multi.blank} · selecciones=${summary.multi.selections}`);
  if (summary.acceptedTotal !== undefined) console.log(`  Votos aceptados: ${summary.acceptedTotal} (oleada ${summary.mainOk}) · replays idempotentes: ${summary.replays}`);
  const failed = checks.filter((c) => !c.ok);
  console.log(`\n  RESULTADO: ${checks.length - failed.length}/${checks.length} comprobaciones OK${failed.length ? ` · FALLARON: ${failed.map((c) => c.label).join(' | ')}` : ''}\n`);
  process.exit(failed.length ? 1 : 0);
}
