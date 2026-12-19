import { cn } from '@/lib/cn';

/**
 * Pestaña "Evalúa el Efecto WOW" — PLACEHOLDER VISUAL (solo en Inicio).
 *
 * TODO(D10 · ARCHITECTURE.md §16): definir cómo operará (formulario externo, encuesta
 * propia, enlace). Hasta entonces se renderiza con el diseño final pero SIN acción:
 * `aria-disabled` (sigue siendo enfocable y anunciado por lectores de pantalla) y sin efecto.
 */
export function WowButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      aria-disabled="true"
      title="Disponible próximamente"
      onClick={(e) => e.preventDefault()}
      className={cn(
        'flex h-28 w-[min(7.5rem,30vw)] cursor-default flex-col items-center justify-end self-end rounded-t-full bg-impulso-orange px-2 pb-[max(env(safe-area-inset-bottom),0.9rem)] text-center text-[min(13px,3.3vw)] leading-[1.12] font-extrabold text-white shadow-[0_-6px_18px_-6px_rgb(0_0_0/0.35)] lg:h-[9.5rem] lg:w-40 lg:pb-5 lg:text-[15px]',
        className,
      )}
    >
      <span>
        Evalúa el
        <br />
        Efecto WOW
      </span>
    </button>
  );
}
