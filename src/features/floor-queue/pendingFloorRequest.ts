/**
 * Solicitud de palabra "en vuelo" (idempotencia, ARCHITECTURE.md §7.8).
 *
 * El `client_request_id` se guarda ANTES de llamar a `request_floor`: si la red se corta sin
 * respuesta, el reintento (o una recarga de la página) reutiliza el mismo id y el servidor
 * devuelve el turno original en lugar de crear otro. Se descarta al confirmar el turno, al
 * cancelarlo o cuando el servidor ya no lo reporta activo.
 */
import { z } from 'zod';
import { newRequestId } from '@/lib/uuid';

const KEY = 'impulso.floorRequest.v1';

const PendingSchema = z.object({ sessionTokenTail: z.string(), requestId: z.string() });

const tail = (token: string) => token.slice(-12);

export function getOrCreateFloorRequestId(sessionToken: string): string {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = PendingSchema.safeParse(JSON.parse(raw));
      if (parsed.success && parsed.data.sessionTokenTail === tail(sessionToken)) return parsed.data.requestId;
    }
  } catch {
    // almacenamiento no disponible: se genera uno nuevo
  }
  const requestId = newRequestId();
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ sessionTokenTail: tail(sessionToken), requestId }));
  } catch {
    // ignorar
  }
  return requestId;
}

export function clearFloorRequestId(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // ignorar
  }
}
