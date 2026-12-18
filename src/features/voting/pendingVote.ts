/**
 * Voto "en vuelo" sin confirmar (ARCHITECTURE.md §10.2, idempotencia).
 *
 * Si `cast_vote` falla SIN respuesta del servidor (corte de red, timeout), no sabemos si el
 * voto quedó registrado. Guardamos { pregunta, opción, client_request_id } en localStorage
 * para que el reintento use el MISMO id aunque la persona recargue la página: el servidor
 * devuelve el comprobante original (idempotent_replay) en lugar de descontar otro voto.
 */
import { z } from 'zod';

const KEY = 'impulso.pendingVote.v1';

const PendingVoteSchema = z.object({
  sessionTokenTail: z.string(),
  questionId: z.string(),
  optionId: z.string(),
  requestId: z.string(),
});
export type PendingVote = z.infer<typeof PendingVoteSchema>;

/** Solo los últimos caracteres del token: basta para distinguir sesiones sin duplicar el secreto. */
export const tokenTail = (token: string) => token.slice(-12);

export function loadPendingVote(sessionToken: string): PendingVote | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = PendingVoteSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.sessionTokenTail !== tokenTail(sessionToken)) return null;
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
  } catch {
    // ignorar
  }
}
