// =====================================================================
// Sistema IMPULSO · Edge Function: admin-manage-group-code
// Contrato: ARCHITECTURE.md §7.7, §9.2, §12.2, §12.3
//
// Crea grupos con código o regenera el código de un grupo. El código en
// claro se devuelve UNA sola vez (para imprimir/exportar) y nunca se guarda.
//
// Autorización (dentro de la función, aunque el gateway también verifique el JWT):
//   1. Authorization: Bearer <access_token del admin>  → auth.getUser() contra Supabase Auth.
//   2. Registro ACTIVO en admin_users                   → RPC svc_get_active_admin.
//   3. (Opcional) REQUIRE_ADMIN_MFA=true               → claim aal = aal2.
//
// POST { action: "create", groups: [{ name, votesAllowed, isActive? }] }   (1..300)
// POST { action: "regenerate", groupId }
//
// v0.9.0 · Códigos de 4 dígitos (texto, conserva ceros: "0482"). Con 10.000 combinaciones
// las colisiones son probables con 100+ grupos, así que:
//   1. se leen los hashes ya asignados (svc_taken_code_hashes) y se descartan de entrada;
//   2. si aun así PostgreSQL rechaza por code_hash (23505 → CODE_COLLISION, p. ej. dos admins
//      creando a la vez), se vuelve a leer y se reintenta hasta 25 veces;
//   3. si se agota: 409 CODE_SPACE_EXHAUSTED / 500 CODE_COLLISION (error controlado).
//
// Variables: SUPABASE_URL, clave privilegiada (ver _shared/env.ts), CODE_HMAC_SECRET,
//            ALLOWED_ORIGINS (opcional), REQUIRE_ADMIN_MFA (opcional).
// =====================================================================
import "@supabase/functions-js/edge-runtime.d.ts";
import { ConfigError, getCodeHmacSecret, requireAdminMfa } from "../_shared/env.ts";
import { errorResponse, json, preflight, readJsonBody } from "../_shared/http.ts";
import { formatCode, generateFreeCodes } from "../_shared/codes.ts";
import { createServiceClient } from "../_shared/supabase.ts";

const MAX_GROUPS_PER_REQUEST = 300;
const MAX_COLLISION_RETRIES = 25;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS_BY_RPC_ERROR: Record<string, number> = {
  INVALID_REQUEST: 400,
  GROUP_NOT_FOUND: 404,
  GROUP_NAME_TAKEN: 409,
  GROUPS_LOCKED_DURING_VOTING: 409,
};

class HttpError extends Error {
  constructor(public status: number, public code: string, public extra: Record<string, unknown> = {}) {
    super(code);
  }
}

interface GroupInput {
  name: string;
  votes_allowed: number;
  is_active: boolean;
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  try {
    const part = token.split(".")[1] ?? "";
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    return JSON.parse(atob(base64));
  } catch {
    return {};
  }
}

async function authenticateAdmin(req: Request): Promise<{ userId: string; role: string }> {
  const match = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i);
  if (!match) throw new HttpError(401, "UNAUTHENTICATED");
  const accessToken = match[1].trim();

  const supabase = createServiceClient();
  // getUser valida la firma, la expiración y que el usuario exista en Auth.
  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData?.user) throw new HttpError(401, "UNAUTHENTICATED");

  if (requireAdminMfa() && decodeJwtPayload(accessToken).aal !== "aal2") {
    throw new HttpError(403, "MFA_REQUIRED");
  }

  const { data: admin, error: adminError } = await supabase.rpc("svc_get_active_admin", {
    p_user_id: userData.user.id,
  });
  if (adminError) {
    console.error("svc_get_active_admin error:", adminError.code, adminError.message);
    throw new HttpError(500, "INTERNAL_ERROR");
  }
  if (!admin) throw new HttpError(403, "NOT_ADMIN");

  return { userId: userData.user.id, role: (admin as { role: string }).role };
}

function parseGroups(raw: unknown): GroupInput[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_GROUPS_PER_REQUEST) {
    throw new HttpError(400, "INVALID_REQUEST", { field: "groups" });
  }
  const seen = new Set<string>();
  return raw.map((item, index) => {
    const g = item as Record<string, unknown> | null;
    const name = typeof g?.name === "string" ? g.name.trim() : "";
    const votes = g?.votesAllowed;
    const isActive = g?.isActive === undefined ? true : g.isActive;
    if (name.length < 1 || name.length > 120) {
      throw new HttpError(400, "INVALID_REQUEST", { field: `groups[${index}].name` });
    }
    if (typeof votes !== "number" || !Number.isInteger(votes) || votes < 1 || votes > 50) {
      throw new HttpError(400, "INVALID_REQUEST", { field: `groups[${index}].votesAllowed` });
    }
    if (typeof isActive !== "boolean") {
      throw new HttpError(400, "INVALID_REQUEST", { field: `groups[${index}].isActive` });
    }
    const key = name.toLowerCase();
    if (seen.has(key)) throw new HttpError(400, "DUPLICATE_NAME_IN_BATCH", { name });
    seen.add(key);
    return { name, votes_allowed: votes, is_active: isActive };
  });
}

/** Hashes de los códigos ya asignados (para no generarlos de nuevo). */
async function loadTakenHashes(): Promise<Set<string>> {
  const { data, error } = await createServiceClient().rpc("svc_taken_code_hashes");
  if (error) {
    console.error("svc_taken_code_hashes error:", error.code, error.message);
    throw new HttpError(500, "INTERNAL_ERROR");
  }
  return new Set((data as string[] | null) ?? []);
}

async function freeCodes(secret: string, count: number) {
  try {
    return await generateFreeCodes(secret, count, await loadTakenHashes());
  } catch (err) {
    if (err instanceof Error && err.message === "CODE_SPACE_EXHAUSTED") throw new HttpError(409, "CODE_SPACE_EXHAUSTED");
    throw err;
  }
}

function rpcFailure(error: { code?: string; message: string; details?: string | null }): HttpError {
  const status = STATUS_BY_RPC_ERROR[error.message];
  if (status) return new HttpError(status, error.message, error.details ? { detail: error.details } : {});
  console.error("RPC error:", error.code, error.message);
  return new HttpError(500, "INTERNAL_ERROR");
}

async function createGroups(actorId: string, groups: GroupInput[], secret: string) {
  for (let attempt = 1; attempt <= MAX_COLLISION_RETRIES; attempt++) {
    const codes = await freeCodes(secret, groups.length);
    const payload = groups.map((g, i) => ({ ...g, code_hash: codes[i].hash }));

    const { data, error } = await createServiceClient().rpc("svc_create_voter_groups", {
      p_actor_id: actorId,
      p_groups: payload,
    });
    if (error?.message === "CODE_COLLISION") continue;
    if (error) throw rpcFailure(error);

    const created = data as Array<{ id: string; name: string; votes_allowed: number; is_active: boolean }>;
    return created.map((row, i) => ({
      id: row.id,
      name: row.name,
      votesAllowed: row.votes_allowed,
      isActive: row.is_active,
      code: formatCode(codes[i].code),
    }));
  }
  throw new HttpError(500, "CODE_COLLISION");
}

async function regenerateCode(actorId: string, groupId: unknown, secret: string) {
  if (typeof groupId !== "string" || !UUID_RE.test(groupId)) {
    throw new HttpError(400, "INVALID_REQUEST", { field: "groupId" });
  }
  for (let attempt = 1; attempt <= MAX_COLLISION_RETRIES; attempt++) {
    const [{ code, hash }] = await freeCodes(secret, 1);
    const { data, error } = await createServiceClient().rpc("svc_regenerate_group_code", {
      p_actor_id: actorId,
      p_group_id: groupId,
      p_code_hash: hash,
    });
    if (error?.message === "CODE_COLLISION") continue;
    if (error) throw rpcFailure(error);

    const row = data as { id: string; name: string; code_version: number; revoked_sessions: number };
    return {
      id: row.id,
      name: row.name,
      codeVersion: row.code_version,
      revokedSessions: row.revoked_sessions,
      code: formatCode(code),
    };
  }
  throw new HttpError(500, "CODE_COLLISION");
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return preflight(req);
  if (req.method !== "POST") return errorResponse(req, 405, "METHOD_NOT_ALLOWED");

  try {
    const secret = getCodeHmacSecret();
    const admin = await authenticateAdmin(req);

    let body: Record<string, unknown>;
    try {
      body = (await readJsonBody(req, 256 * 1024)) as Record<string, unknown>;
    } catch {
      throw new HttpError(400, "INVALID_REQUEST");
    }

    switch (body?.action) {
      case "create": {
        const groups = await createGroups(admin.userId, parseGroups(body.groups), secret);
        return json(req, 200, {
          ok: true,
          action: "create",
          groups,
          notice: "Los códigos se muestran solo esta vez. Imprímelos o expórtalos ahora.",
        });
      }
      case "regenerate": {
        const group = await regenerateCode(admin.userId, body.groupId, secret);
        return json(req, 200, {
          ok: true,
          action: "regenerate",
          group,
          notice: "El código anterior dejó de funcionar y sus sesiones fueron cerradas.",
        });
      }
      default:
        throw new HttpError(400, "INVALID_ACTION");
    }
  } catch (err) {
    if (err instanceof HttpError) return errorResponse(req, err.status, err.code, err.extra);
    if (err instanceof ConfigError) {
      console.error("Configuración incompleta:", err.message);
      return errorResponse(req, 500, "SERVER_MISCONFIGURED");
    }
    console.error("admin-manage-group-code error inesperado:", err instanceof Error ? err.message : err);
    return errorResponse(req, 500, "INTERNAL_ERROR");
  }
});
