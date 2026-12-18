import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';

/** Topic público de Broadcast emitido por los triggers de la BD (ARCHITECTURE.md §11). */
export const PUBLIC_TOPIC = 'impulso:public';

export type LiveStatus = 'connecting' | 'live' | 'fallback';

export interface LiveEvent {
  event: 'participation' | 'question_state' | string;
  payload: Record<string, unknown>;
}

interface Options {
  /** Se llama ante cada evento y al quedar SUBSCRIBED (re-fetch completo). Con antirrebote. */
  onSignal: (reason: 'subscribed' | LiveEvent) => void;
  debounceMs?: number;
  enabled?: boolean;
}

/**
 * Suscripción a Realtime Broadcast con la resiliencia exigida por la Fase 1 (§11):
 *  - al quedar `SUBSCRIBED` se pide SIEMPRE el estado completo (en el arranque en frío se
 *    pierden los primeros avisos);
 *  - Realtime es una mejora: el polling de respaldo de cada vista sigue activo;
 *  - los avisos se agrupan (antirrebote) para no disparar una consulta por cada voto.
 */
export function useLiveChannel(client: SupabaseClient, { onSignal, debounceMs = 400, enabled = true }: Options): LiveStatus {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const onSignalRef = useRef(onSignal);

  useEffect(() => {
    onSignalRef.current = onSignal;
  }, [onSignal]);

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    let lastEvent: LiveEvent | null = null;

    const fire = (reason: 'subscribed' | LiveEvent) => {
      if (reason !== 'subscribed') lastEvent = reason;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        onSignalRef.current(reason === 'subscribed' ? 'subscribed' : (lastEvent ?? reason));
        lastEvent = null;
      }, reason === 'subscribed' ? 0 : debounceMs);
    };

    const channel = client
      .channel(PUBLIC_TOPIC, { config: { private: false } })
      .on('broadcast', { event: '*' }, (message) => {
        fire({ event: String(message.event), payload: (message.payload ?? {}) as Record<string, unknown> });
      })
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') {
          setStatus('live');
          fire('subscribed');
        } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') {
          setStatus('fallback');
        }
      });

    return () => {
      window.clearTimeout(timer);
      void client.removeChannel(channel);
    };
  }, [client, debounceMs, enabled]);

  return status;
}
