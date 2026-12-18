import { useCallback, useEffect, useRef, useState } from 'react';

export interface PollingState<T> {
  data: T | undefined;
  error: unknown;
  /** Primera carga en curso (aún sin datos). */
  loading: boolean;
  /** Fecha de la última respuesta correcta. */
  updatedAt: number | null;
  /** Fuerza una consulta inmediata. */
  refresh: () => Promise<void>;
}

interface PollingOptions {
  /** Intervalo base en ms (ARCHITECTURE.md §11: 5–10 s para votantes). */
  intervalMs?: number;
  enabled?: boolean;
}

/**
 * Polling ligero con:
 *  - pausa cuando `document.visibilityState !== 'visible'` y consulta inmediata al volver;
 *  - jitter aleatorio (±20 %) para no sincronizar cientos de celulares;
 *  - backoff exponencial ante errores (máx. 60 s);
 *  - sin solapar peticiones.
 */
export function usePolling<T>(fetcher: () => Promise<T>, { intervalMs = 7_000, enabled = true }: PollingOptions = {}): PollingState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const fetcherRef = useRef(fetcher);
  const inFlight = useRef(false);
  const failures = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const mounted = useRef(true);

  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);

  const run = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const result = await fetcherRef.current();
      if (!mounted.current) return;
      failures.current = 0;
      setData(result);
      setError(null);
      setUpdatedAt(Date.now());
    } catch (err) {
      if (!mounted.current) return;
      failures.current += 1;
      setError(err);
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    if (!enabled) return;

    const schedule = () => {
      window.clearTimeout(timer.current);
      if (document.visibilityState !== 'visible') return;
      const backoff = Math.min(intervalMs * 2 ** failures.current, 60_000);
      const jitter = backoff * (0.8 + Math.random() * 0.4);
      timer.current = window.setTimeout(async () => {
        await run();
        schedule();
      }, jitter);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void run().then(schedule);
      } else {
        window.clearTimeout(timer.current);
      }
    };

    void run().then(schedule);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mounted.current = false;
      window.clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, intervalMs, run]);

  return { data, error, loading: data === undefined && error === null, updatedAt, refresh: run };
}
