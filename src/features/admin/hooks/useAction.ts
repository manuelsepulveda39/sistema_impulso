import { useCallback, useState } from 'react';
import { errorMessage } from '@/lib/errors';
import { useToast } from '../components/toastContext';

/**
 * Ejecuta una acción de admin con estado "en curso" y aviso de error en español.
 * Devuelve true si terminó bien (para cerrar modales, recargar, etc.).
 */
export function useAction() {
  const toast = useToast();
  const [pending, setPending] = useState<string | null>(null);

  const run = useCallback(
    async (key: string, fn: () => Promise<unknown>, successMessage?: string): Promise<boolean> => {
      setPending(key);
      try {
        await fn();
        if (successMessage) toast.show(successMessage, 'success');
        return true;
      } catch (error) {
        console.error(error);
        toast.show(errorMessage(error), 'error');
        return false;
      } finally {
        setPending(null);
      }
    },
    [toast],
  );

  /** Igual que run, pero devuelve el valor (o null si falló). */
  const runValue = useCallback(
    async <T,>(key: string, fn: () => Promise<T>, successMessage?: string): Promise<T | null> => {
      let value: T | null = null;
      const ok = await run(
        key,
        async () => {
          value = await fn();
        },
        successMessage,
      );
      return ok ? value : null;
    },
    [run],
  );

  return { run, runValue, pending, isPending: (key: string) => pending === key };
}
