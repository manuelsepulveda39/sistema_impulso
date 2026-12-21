import { useCallback, useRef, useState } from 'react';
import { AppError } from '@/lib/errors';
import { castBallot } from '@/lib/rpc';
import { newRequestId } from '@/lib/uuid';
import type { CastVoteResult } from '@/lib/validation/schemas';
import { clearPendingVote, loadPendingVote, sameSelection, savePendingVote, tokenTail, type PendingVote } from '../pendingVote';

export type CastVoteOutcome =
  | { kind: 'success'; result: CastVoteResult }
  | { kind: 'transport-error'; error: AppError } // sin respuesta: reintentar con el MISMO id
  | { kind: 'rejected'; error: AppError }; // respuesta definitiva del servidor

/**
 * Envío de UNA papeleta (cast_ballot) con las reglas del contrato (ARCHITECTURE.md §7.3 y §10.2):
 *  - un `client_request_id` por intento deliberado;
 *  - tras un fallo de transporte se conservan el id y la selección exacta (`optionIds`) para un
 *    reintento seguro, incluso si la página se recarga;
 *  - id nuevo solo tras una papeleta confirmada, un rechazo definitivo o un cambio deliberado de
 *    selección;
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
    async (optionIds: string[]): Promise<CastVoteOutcome | null> => {
      if (lock.current) return null;
      lock.current = true;
      setSubmitting(true);

      // Mismo id SOLO si es el reintento de la misma selección sin confirmar.
      const attempt: PendingVote =
        pending && sameSelection(pending.optionIds, optionIds)
          ? pending
          : { sessionTokenTail: tokenTail(sessionToken), questionId, optionIds: [...optionIds], requestId: newRequestId() };
      savePendingVote(attempt);
      setPending(attempt);

      try {
        const result = await castBallot({
          sessionToken,
          questionId,
          optionIds: attempt.optionIds,
          clientRequestId: attempt.requestId,
        });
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
