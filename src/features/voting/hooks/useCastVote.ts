import { useCallback, useRef, useState } from 'react';
import { AppError } from '@/lib/errors';
import { castVote } from '@/lib/rpc';
import { newRequestId } from '@/lib/uuid';
import type { CastVoteResult } from '@/lib/validation/schemas';
import { clearPendingVote, loadPendingVote, savePendingVote, tokenTail, type PendingVote } from '../pendingVote';

export type CastVoteOutcome =
  | { kind: 'success'; result: CastVoteResult }
  | { kind: 'transport-error'; error: AppError } // sin respuesta: reintentar con el MISMO id
  | { kind: 'rejected'; error: AppError }; // respuesta definitiva del servidor

/**
 * Envío de UN voto con las reglas del contrato (ARCHITECTURE.md §7.3 y §10.2):
 *  - un `client_request_id` por intento deliberado;
 *  - tras un fallo de transporte se conserva el id (y la opción) para un reintento seguro,
 *    incluso si la página se recarga;
 *  - id nuevo solo tras un voto confirmado, un rechazo definitivo o un cambio deliberado de opción;
 *  - guarda síncrona contra doble toque (antes de que React vuelva a pintar).
 */
export function useCastVote(sessionToken: string, questionId: string) {
  const [submitting, setSubmitting] = useState(false);
  const lock = useRef(false);
  const [pending, setPending] = useState<PendingVote | null>(() => {
    const stored = loadPendingVote(sessionToken);
    return stored && stored.questionId === questionId ? stored : null;
  });

  const forgetPending = useCallback(() => {
    clearPendingVote();
    setPending(null);
  }, []);

  const submit = useCallback(
    async (optionId: string): Promise<CastVoteOutcome | null> => {
      if (lock.current) return null;
      lock.current = true;
      setSubmitting(true);

      // Mismo id SOLO si es el reintento de la misma opción sin confirmar.
      const attempt: PendingVote =
        pending && pending.optionId === optionId
          ? pending
          : { sessionTokenTail: tokenTail(sessionToken), questionId, optionId, requestId: newRequestId() };
      savePendingVote(attempt);
      setPending(attempt);

      try {
        const result = await castVote({ sessionToken, questionId, optionId, clientRequestId: attempt.requestId });
        forgetPending();
        return { kind: 'success', result };
      } catch (err) {
        const error = err instanceof AppError ? err : new AppError('UNKNOWN', { cause: err });
        if (error.isTransport) {
          return { kind: 'transport-error', error }; // se conserva `attempt`
        }
        forgetPending();
        return { kind: 'rejected', error };
      } finally {
        lock.current = false;
        setSubmitting(false);
      }
    },
    [pending, sessionToken, questionId, forgetPending],
  );

  return { submit, submitting, pending, forgetPending };
}
