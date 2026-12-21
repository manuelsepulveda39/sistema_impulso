/**
 * Papeleta "en vuelo" sin confirmar (ARCHITECTURE.md §10.2, idempotencia).
 *
 * Si `cast_ballot` falla SIN respuesta del servidor (corte de red, timeout), no sabemos si la
 * papeleta quedó registrada. Guardamos { pregunta, optionIds, client_request_id } en localStorage
 * para que el reintento use EXACTAMENTE la misma selección y el mismo id aunque la persona recargue
 * la página: el servidor devuelve el comprobante original (idempotent_replay) en lugar de
 * descontar otra papeleta.
 *
 * Formato v2 (multi-ganador): `optionIds: string[]` ([] = papeleta en blanco).
 * El formato v1 (`optionId`) se migra una sola vez y se borra: antes de v2 no existían opciones
 * "Voto en blanco", así que `[optionId]` es exactamente la misma papeleta.
 */
import { z } from 'zod';

const KEY = 'impulso.pendingVote.v2';
const LEGACY_KEY = 'impulso.pendingVote.v1';

const PendingVoteSchema = z.object({
  sessionTokenTail: z.string(),
  questionId: z.string(),
  optionIds: z.array(z.string()),
  requestId: z.string(),
});
export type PendingVote = z.infer<typeof PendingVoteSchema>;

const LegacyPendingVoteSchema = z.object({
  sessionTokenTail: z.string(),
  questionId: z.string(),
  optionId: z.string(),
  requestId: z.string(),
});

/** Solo los últimos caracteres del token: basta para distinguir sesiones sin duplicar el secreto. */
export const tokenTail = (token: string) => token.slice(-12);

/** Misma papeleta = mismos candidatos, sin importar el orden en que se marcaron. */
export function sameSelection(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

function migrateLegacy(): void {
  try {
    const raw = window.localStorage.getItem(LEGACY_KEY);
    if (raw === null) return;
    window.localStorage.removeItem(LEGACY_KEY);
    const legacy = LegacyPendingVoteSchema.safeParse(JSON.parse(raw));
    if (legacy.success && window.localStorage.getItem(KEY) === null) {
      const { optionId, ...rest } = legacy.data;
      window.localStorage.setItem(KEY, JSON.stringify({ ...rest, optionIds: [optionId] }));
    }
  } catch {
    // formato corrupto: ya se eliminó
  }
}

export function loadPendingVote(sessionToken: string): PendingVote | null {
  try {
    migrateLegacy();
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = PendingVoteSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    if (parsed.data.sessionTokenTail !== tokenTail(sessionToken)) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export function savePendingVote(vote: PendingVote): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(vote));
  } catch {
    // sin almacenamiento: el id sigue vivo en memoria (useCastVote)
  }
}

export function clearPendingVote(): void {
  try {
    window.localStorage.removeItem(KEY);
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    // ignorar
  }
}
