import { cn } from '@/lib/cn';

/**
 * Botón "Evalua el Efecto WOW" — PLACEHOLDER VISUAL.
 *
 * TODO(D10 · ARCHITECTURE.md §16): definir cómo operará (formulario externo, encuesta
 * propia, enlace). Hasta entonces se renderiza con el diseño final pero SIN acción:
 * `aria-disabled` (sigue siendo enfocable y anunciado por lectores de pantalla) y sin onClick.
 * El texto conserva la grafía del diseño de referencia ("Evalua", sin tilde).
 */
export function WowButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      aria-disabled="true"
      title="Disponible próximamente"
      onClick={(e) => e.preventDefault()}
      className={cn(
        'cursor-not-allowed rounded-xl border-b-4 border-impulso-orange-dark bg-impulso-orange px-4 py-2 text-sm font-extrabold uppercase text-white shadow-card text-shadow-soft',
        className,
      )}
    >
      Evalua el Efecto WOW
    </button>
  );
}
