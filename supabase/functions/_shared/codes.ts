// Sistema IMPULSO · Códigos de votación y HMAC.
// Contrato: ARCHITECTURE.md §12.3 (v0.9.0: 4 dígitos numéricos, 0000–9999).
//
// IMPORTANTE: los prefijos de dominio ("voter-code:v1:", "login-ip:") y la
// normalización deben ser idénticos en TODAS las funciones y en seed.sql.
// El código se maneja SIEMPRE como texto: "0482" conserva el cero inicial.
//
// Riesgo aceptado: 10.000 combinaciones. Controles compensatorios:
//   · HMAC-SHA256 con CODE_HMAC_SECRET (un volcado de la BD no permite probar códigos offline);
//   · exclusión de códigos triviales (0000, 1111…9999, 1234, 4321);
//   · rate limit por IP 12 fallos/min y 50/h + alerta global (validate_voter_code);
//   · retraso fijo con jitter en cada INVALID_CODE (validate-voter-code);
//   · códigos entregados el día del evento y regenerables al instante.

export const CODE_LENGTH = 4;
export const CODE_RE = /^[0-9]{4}$/;

/** Secuencias triviales que nunca se asignan (fáciles de adivinar o de "probar primero"). */
export const TRIVIAL_CODES: ReadonlySet<string> = new Set([
  "0000", "1111", "2222", "3333", "4444", "5555", "6666", "7777", "8888", "9999", "1234", "4321",
]);

const CODE_DOMAIN = "voter-code:v1:";
const IP_DOMAIN = "login-ip:";
const encoder = new TextEncoder();

/**
 * Quita espacios y devuelve el código solo si son EXACTAMENTE 4 dígitos.
 * No acepta letras, guiones ni otras longitudes (los códigos viejos de 8 caracteres
 * quedan rechazados aquí mismo, sin consultar la BD).
 */
export function normalizeCode(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 32) return null;
  const compact = input.replace(/\s+/g, "");
  return CODE_RE.test(compact) ? compact : null;
}

export function isWellFormedCode(code: string): boolean {
  return CODE_RE.test(code);
}

/**
 * Código de 4 dígitos con CSPRNG y muestreo por rechazo sin sesgo de módulo:
 * se toma un Uint16 (0–65535) y solo se aceptan valores < 60000 (múltiplo de 10.000).
 * Nunca devuelve un código trivial ni uno de `exclude`.
 */
export function generateCode(exclude?: ReadonlySet<string>): string {
  const limit = 60_000; // 65536 - (65536 % 10000)
  for (;;) {
    const values = crypto.getRandomValues(new Uint16Array(16));
    for (const v of values) {
      if (v >= limit) continue;
      const code = String(v % 10_000).padStart(CODE_LENGTH, "0");
      if (TRIVIAL_CODES.has(code) || exclude?.has(code)) continue;
      return code;
    }
  }
}

/** Presentación: el código tal cual (4 dígitos, como texto). */
export function formatCode(code: string): string {
  return code;
}

const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  let key = keyCache.get(secret);
  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    keyCache.set(secret, key);
  }
  return key;
}

export async function hmacHex(secret: string, message: string): Promise<string> {
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(message));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Hash almacenado en voter_groups.code_hash. */
export function codeHash(secret: string, normalizedCode: string): Promise<string> {
  return hmacHex(secret, CODE_DOMAIN + normalizedCode);
}

/** Clave de rate limiting: HMAC de la IP (la IP nunca se guarda en claro). */
export function rateLimitKey(secret: string, ip: string): Promise<string> {
  return hmacHex(secret, IP_DOMAIN + ip);
}

/**
 * Genera `count` códigos distintos cuyo hash NO esté en `takenHashes` (hashes ya guardados
 * en voter_groups). Cada candidato se descarta si su HMAC ya existe: evita colisiones de
 * entrada sin calcular las 10.000 combinaciones. Devuelve [{ code, hash }].
 */
export async function generateFreeCodes(
  secret: string,
  count: number,
  takenHashes: ReadonlySet<string>,
): Promise<Array<{ code: string; hash: string }>> {
  if (count + takenHashes.size > ASSIGNABLE_CODES) throw new Error("CODE_SPACE_EXHAUSTED");
  const out: Array<{ code: string; hash: string }> = [];
  const used = new Set<string>();
  let guard = 0;
  while (out.length < count) {
    if (++guard > count * 200 + 20_000) throw new Error("CODE_SPACE_EXHAUSTED");
    const code = generateCode(used);
    used.add(code);
    const hash = await codeHash(secret, code);
    if (!takenHashes.has(hash)) out.push({ code, hash });
  }
  return out;
}

/** Códigos asignables (10.000 menos triviales). */
export const ASSIGNABLE_CODES = 10_000 - TRIVIAL_CODES.size;
