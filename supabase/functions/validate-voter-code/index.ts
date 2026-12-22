// =====================================================================
// Sistema IMPULSO · Edge Function: validate-voter-code
// Contrato: ARCHITECTURE.md §7.2, §9.1, §12.3, §12.4
//
// Llamada por VOTANTES SIN CUENTA → verify_jwt = false (config.jsonc) o
//   npx supabase functions deploy validate-voter-code --no-verify-jwt
//
// POST { "code": "0482" }   (v0.9.0: exactamente 4 dígitos, como texto)
// 200  { ok: true,  session: { token, groupName, votesAllowed, expiresAt } }
// 4xx  { ok: false, error: { code: INVALID_REQUEST | INVALID_CODE | GROUP_INACTIVE | RATE_LIMITED, retryAfter? } }
//
// Variables: SUPABASE_URL, clave privilegiada (ver _shared/env.ts), CODE_HMAC_SECRET,
//            ALLOWED_ORIGINS (opcional).
// Nunca registra el código ni la IP en claro.
//
// Controles compensatorios del código de 4 dígitos (§12.4):
//   · formato distinto de ^[0-9]{4}$ → INVALID_CODE sin consultar la BD;
//   · cada INVALID_CODE espera ~350 ms (300–400 ms con jitter) antes de responder: frena
//     barridos sin retrasar los ingresos válidos;
//   · el rate limit por IP (12/min, 50/h) y la alerta global viven en validate_voter_code.
// =====================================================================
import "@supabase/functions-js/edge-runtime.d.ts";
import { ConfigError, getCodeHmacSecret } from "../_shared/env.ts";
import { clientIp, errorResponse, json, preflight, readJsonBody } from "../_shared/http.ts";
import { codeHash, normalizeCode, rateLimitKey } from "../_shared/codes.ts";
import { createServiceClient } from "../_shared/supabase.ts";

type ValidateResult =
  | { ok: true; session_token: string; group_name: string; votes_allowed: number; expires_at: string }
  | { ok: false; error: "INVALID_CODE" | "GROUP_INACTIVE" | "RATE_LIMITED"; retry_after?: number };

/** Retraso solo para fallos: 300–400 ms (jitter para no revelar nada por tiempos). */
function failureDelay(): Promise<void> {
  const jitter = crypto.getRandomValues(new Uint8Array(1))[0] % 101;
  return new Promise((resolve) => setTimeout(resolve, 300 + jitter));
}

const STATUS_BY_ERROR: Record<string, number> = {
  INVALID_CODE: 401,
  GROUP_INACTIVE: 403,
  RATE_LIMITED: 429,
};

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return preflight(req);
  if (req.method !== "POST") return errorResponse(req, 405, "METHOD_NOT_ALLOWED");

  let body: unknown;
  try {
    body = await readJsonBody(req, 2 * 1024);
  } catch {
    return errorResponse(req, 400, "INVALID_REQUEST");
  }

  const raw = (body as { code?: unknown } | null)?.code;
  if (typeof raw !== "string") return errorResponse(req, 400, "INVALID_REQUEST");
  const code = normalizeCode(raw);
  if (!code) {
    // Formato inválido (letras, guiones, código viejo de 8 caracteres…): mismo error y mismo
    // retraso que un código inexistente, sin tocar la BD.
    await failureDelay();
    return errorResponse(req, 401, "INVALID_CODE");
  }

  try {
    const secret = getCodeHmacSecret();
    const [pCodeHash, pRateKey] = await Promise.all([
      codeHash(secret, code),
      rateLimitKey(secret, clientIp(req)),
    ]);

    const { data, error } = await createServiceClient().rpc("validate_voter_code", {
      p_code_hash: pCodeHash,
      p_rate_key: pRateKey,
    });

    if (error) {
      console.error("validate_voter_code RPC error:", error.code, error.message);
      return errorResponse(req, 500, "INTERNAL_ERROR");
    }

    const result = data as ValidateResult;
    if (!result.ok) {
      const status = STATUS_BY_ERROR[result.error] ?? 400;
      if (result.error === "RATE_LIMITED") {
        const retryAfter = Math.max(1, result.retry_after ?? 60);
        return errorResponse(req, status, result.error, { retryAfter }, { "Retry-After": String(retryAfter) });
      }
      if (result.error === "INVALID_CODE") await failureDelay();
      return errorResponse(req, status, result.error);
    }

    return json(req, 200, {
      ok: true,
      session: {
        token: result.session_token,
        groupName: result.group_name,
        votesAllowed: result.votes_allowed,
        expiresAt: result.expires_at,
      },
    });
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error("Configuración incompleta:", err.message);
      return errorResponse(req, 500, "SERVER_MISCONFIGURED");
    }
    console.error("validate-voter-code error inesperado:", err instanceof Error ? err.message : err);
    return errorResponse(req, 500, "INTERNAL_ERROR");
  }
});
