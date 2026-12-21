import { useEffect } from 'react';
import { HomeScreen } from '@/features/home/pages/HomePage';
import { CodeEntryForm } from './CodeEntryForm';

/**
 * Pantalla 2: el escenario de Inicio queda detrás (inerte) bajo un velo #210A38 al 84 %.
 * Compartido por /votar («VOTACIONES») y /pedir-la-palabra («PEDIR LA PALABRA»).
 */
export function CodeEntryOverlay({ notice, title }: { notice: string | null; title?: string }) {
  // Bloquea el scroll del escenario de fondo mientras el velo está abierto.
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, []);

  return (
    <>
      <div inert aria-hidden="true">
        <HomeScreen />
      </div>
      <div className="fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-impulso-night/84 backdrop-blur-[2px]">
        <div className="flex min-h-full items-center justify-center px-6 py-12">
          <CodeEntryForm notice={notice} title={title} />
        </div>
      </div>
    </>
  );
}
