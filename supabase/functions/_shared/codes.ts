// Sistema IMPULSO · Códigos de votación y HMAC.
// Contrato: ARCHITECTURE.md §12.3 (formato provisional D3: 8 caracteres, XXXX-XXXX).
//
// IMPORTANTE: los prefijos de dominio ("voter-code:v1:", "login-ip:") y la
// normalización deben ser idénticos en TODAS las funciones y en seed.sql.
// Cambiarlos invalida todos los códigos ya emitidos.

/** Alfabeto sin caracteres ambiguos (sin O/0, I/1/L). 31 símbolos. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 8;

const CODE_DOMAIN = "voter-code:v1:";
const IP_DOMAIN = "login-ip:";
const encoder = new TextEncoder();

/** Mayúsculas, sin espacios ni guiones. Devuelve null si la entrada no es texto razonable. */
export function normalizeCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const normalized = input.toUpperCase().replace(/[\s\-_.]/g, "");
  if (normalized.length === 0 || normalized.length > 32) return null;
  return normalized;
}

export function isWellFormedCode(code: string): boolean {
  if (code.length !== CODE_LENGTH) return false;
  for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return false;
  return true;
}

/** Código aleatorio con CSPRNG y muestreo por rechazo (sin sesgo de módulo). */
export function generateCode(length = CODE_LENGTH): string {
  const limit = 256 - (256 % CODE_ALPHABET.length);
  let out = "";
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const b of bytes) {
      if (b < limit) {
        out += CODE_ALPHABET[b % CODE_ALPHABET.length];
        if (out.length === length) break;
      }
    }
  }
  return out;
}

/** Presentación para imprimir: ABCD-EFGH. */
export function formatCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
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
