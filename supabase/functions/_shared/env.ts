// Sistema IMPULSO · Resolución de variables de entorno de Edge Functions.
// Ver ARCHITECTURE.md §14.5 (tabla de variables por función).

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function read(name: string): string | undefined {
  const value = Deno.env.get(name);
  return value && value.trim() !== "" ? value.trim() : undefined;
}

/** URL del proyecto. La inyecta Supabase automáticamente (local y nube). */
export function getSupabaseUrl(): string {
  const url = read("SUPABASE_URL");
  if (!url) throw new ConfigError("SUPABASE_URL no está definida");
  return url;
}

/**
 * Clave privilegiada (rol service_role) para llamar RPCs restringidas.
 * Orden de búsqueda:
 *   1. SUPABASE_SECRET_KEYS  → JSON {"default": "sb_secret_..."} (nuevo sistema de claves;
 *                              se usa la clave "default" o, si no existe, la primera).
 *   2. SUPABASE_SECRET_KEY   → una sola clave secreta "sb_secret_...".
 *   3. SUPABASE_SERVICE_ROLE_KEY → clave legacy (JWT service_role).
 * Nunca se registra ni se devuelve el valor.
 */
export function getPrivilegedKey(): { key: string; source: string } {
  const plural = read("SUPABASE_SECRET_KEYS");
  if (plural) {
    try {
      const parsed = JSON.parse(plural) as Record<string, unknown>;
      const candidate = typeof parsed.default === "string"
        ? parsed.default
        : Object.values(parsed).find((v): v is string => typeof v === "string");
      if (candidate) return { key: candidate, source: "SUPABASE_SECRET_KEYS" };
    } catch {
      // JSON inválido: se intenta con las variables siguientes.
    }
  }
  const singular = read("SUPABASE_SECRET_KEY");
  if (singular) return { key: singular, source: "SUPABASE_SECRET_KEY" };

  const legacy = read("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return { key: legacy, source: "SUPABASE_SERVICE_ROLE_KEY" };

  throw new ConfigError(
    "No hay clave privilegiada: se esperaba SUPABASE_SECRET_KEYS, SUPABASE_SECRET_KEY o SUPABASE_SERVICE_ROLE_KEY",
  );
}

/** Secreto (pepper) para HMAC de códigos e IPs. Configurado con `supabase secrets set`. */
export function getCodeHmacSecret(): string {
  const secret = read("CODE_HMAC_SECRET");
  if (!secret || secret.length < 32) {
    throw new ConfigError("CODE_HMAC_SECRET no está definido o tiene menos de 32 caracteres");
  }
  return secret;
}

/** Orígenes permitidos para CORS (coma separada). Vacío = "*". */
export function getAllowedOrigins(): string[] {
  return (read("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

/** Si es "true", el admin debe haber completado MFA (JWT con aal = aal2). */
export function requireAdminMfa(): boolean {
  return read("REQUIRE_ADMIN_MFA")?.toLowerCase() === "true";
}
