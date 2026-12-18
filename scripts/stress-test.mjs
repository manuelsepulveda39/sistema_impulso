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
console.log(`  plan: ${cfg.groups} grupos × ${cfg.votesPerGroup} votos (oleada ${cfg.waveSize}) + ${cfg.contentionGroups} grupos de contención + ${cfg.idempotencyGroups} de idempotencia`);
console.log(`        = ${totalGroups} grupos, ${expectedVotes} votos válidos esperados · ${cfg.readers} lectores públicos (7 s) + monitor admin (3 s) + 1 escucha Realtime`);
console.log(`  pregunta: [${cfg.label}] · grupos [STRESS-NN] · ${cfg.keepGroups ? 'se conservan los grupos' : 'los grupos se desactivan al final'}`);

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
  check(groups.every((x) => /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(x.code)), 'todos los códigos con formato XXXX-XXXX (en memoria, no se imprimen)');

  // 3) Login de votantes por lotes + inválidos
  console.log('\n[3] Login de votantes (validate-voter-code)');
  await pool(groups, 20, async (grp) => {
    const r = await http('fn.validate-voter-code(ok)', '/functions/v1/validate-voter-code', { body: { code: grp.code } });
    if (r.status === 200) grp.token = r.json.session.token;
  });
  const loggedIn = groups.filter((x) => x.token).length;
  check(loggedIn === groups.length, `${loggedIn}/${groups.length} votantes ingresaron (lotes de 20)`);
  // Inválidos aislados: cuentan para el límite 20 fallos/min y 100/h POR IP (aquí todo sale de una IP).
  const bogus = ['ZZZZ-ZZZZ', 'AAAA-2222', 'HHHH-7777', 'QQQQ-9999'];
  const inv = await Promise.all(bogus.map((c) => http('fn.validate-voter-code(inválido)', '/functions/v1/validate-voter-code', { body: { code: c }, expect: 'INVALID_CODE' })));
  check(inv.every((r) => r.status === 401 && r.code === 'INVALID_CODE'), `${bogus.length} códigos inválidos → 401 INVALID_CODE (consumen cupo del rate limit por IP: 20/min, 100/h)`, inv.map((r) => r.code));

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
  await main();
} catch (err) {
  check(false, `excepción no controlada: ${err?.message ?? err}`);
} finally {
  await cleanup();
  printMetrics();
  console.log('\n┌─ Resumen');
  console.log(`  Realtime: participation=${summary.realtime.participation}, question_state=${summary.realtime.question_state}, fugas=${summary.realtime.leaks}`);
  console.log(`  Lectores públicos: ${summary.readers.calls} consultas, fugas=${summary.readers.leaks} · Monitor admin: ${summary.admin.calls} consultas`);
  if (summary.acceptedTotal !== undefined) console.log(`  Votos aceptados: ${summary.acceptedTotal} (oleada ${summary.mainOk}) · replays idempotentes: ${summary.replays}`);
  const failed = checks.filter((c) => !c.ok);
  console.log(`\n  RESULTADO: ${checks.length - failed.length}/${checks.length} comprobaciones OK${failed.length ? ` · FALLARON: ${failed.map((c) => c.label).join(' | ')}` : ''}\n`);
  process.exit(failed.length ? 1 : 0);
}
