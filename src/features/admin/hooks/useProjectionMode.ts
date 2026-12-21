import { useCallback, useState } from 'react';
import { usePolling } from '@/lib/hooks/usePolling';
import * as api from '../api/adminApi';
import { useAction } from './useAction';

/**
 * Estado del switch «Mostrar votaciones» (projection_settings) para el panel admin.
 *  - Polling de respaldo cada 3 s (pausado con la pestaña oculta).
 *  - Realtime: la PÁGINA llama a `refresh()` desde su único canal (realtime-js reutiliza
 *    un canal por tópico y cliente, así que este hook no abre otro).
 *  - Cambio optimista: el switch se mueve al instante y se confirma con toast.
 */
export function useProjectionMode() {
  const poll = usePolling(api.getProjectionState, { intervalMs: 3_000 });
  const { run, isPending } = useAction();
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const { refresh } = poll;

  const setShowVoting = useCallback(
    async (next: boolean) => {
      setOptimistic(next);
      const ok = await run(
        'projection',
        () => api.setProjectionMode(next),
        next ? 'Proyección mostrando: Votaciones.' : 'Proyección mostrando: Orden del día.',
      );
      if (ok) await refresh();
      setOptimistic(null);
    },
    [run, refresh],
  );

  return {
    state: poll.data,
    error: poll.error,
    loading: poll.loading,
    refresh,
    showVoting: optimistic ?? poll.data?.show_voting ?? null,
    setShowVoting,
    pending: isPending('projection'),
  };
}

export type ProjectionModeControl = ReturnType<typeof useProjectionMode>;
