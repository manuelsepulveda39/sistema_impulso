import { useCallback, useState } from 'react';
import { usePolling } from '@/lib/hooks/usePolling';
import { PROJECTION_MODE_LABEL, type ProjectionMode } from '@/lib/validation/schemas';
import * as api from '../api/adminApi';
import { useAction } from './useAction';

/**
 * Modo de /proyeccion (projection_settings.mode) para el panel admin (v0.9.0).
 *  - Polling de respaldo cada 3 s (pausado con la pestaña oculta).
 *  - Realtime: la PÁGINA llama a `refresh()` desde su único canal (realtime-js reutiliza
 *    un canal por tópico y cliente, así que este hook no abre otro).
 *  - Cambio optimista + toast «Proyección mostrando: …».
 *  - `toggle(target)`: los botones «Mostrar votaciones» y «Mostrar orden de la palabra» son
 *    excluyentes; apagar el activo deja ambos apagados → Orden del día.
 */
export function useProjectionMode() {
  const poll = usePolling(api.getProjectionState, { intervalMs: 3_000 });
  const { run, isPending } = useAction();
  const [optimistic, setOptimistic] = useState<ProjectionMode | null>(null);
  const { refresh } = poll;

  const setMode = useCallback(
    async (next: ProjectionMode) => {
      setOptimistic(next);
      const ok = await run('projection', () => api.setProjectionMode(next), `Proyección mostrando: ${PROJECTION_MODE_LABEL[next]}.`);
      if (ok) await refresh();
      setOptimistic(null);
    },
    [run, refresh],
  );

  const mode: ProjectionMode | null = optimistic ?? poll.data?.mode ?? null;

  const toggle = useCallback(
    (target: Exclude<ProjectionMode, 'agenda'>) => setMode(mode === target ? 'agenda' : target),
    [mode, setMode],
  );

  return {
    state: poll.data,
    error: poll.error,
    loading: poll.loading,
    refresh,
    mode,
    setMode,
    toggle,
    pending: isPending('projection'),
  };
}

export type ProjectionModeControl = ReturnType<typeof useProjectionMode>;
