import { brandAssets } from '@/assets';
import { cn } from '@/lib/cn';
import { WowButton } from '@/features/home/components/WowButton';

/**
 * Pie dorado diagonal (TODAS las vistas de votante). El borde superior sube de
 * izquierda a derecha (clip-path con pendiente proporcional al ancho, tope 72 px).
 * La pestaña naranja "Evalúa el Efecto WOW" va SOLO en Inicio (`wow`), centrada,
 * pegada al borde inferior y sobresaliendo por encima de la línea inclinada.
 */
export function BrandFooter({ wow = false }: { wow?: boolean }) {
  const { antioquiaScout } = brandAssets.logos;
  return (
    <footer className="relative mt-auto w-full text-white [--slope:min(9vw,72px)]">
      {/* Fondo dorado recortado (el contenido no se recorta, así la pestaña WOW sobresale). */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-impulso-gold [clip-path:polygon(0_var(--slope),100%_0,100%_100%,0_100%)]"
      />
      <div
        className={cn(
          'relative mx-auto grid max-w-6xl items-end gap-3 px-4 pt-[calc(var(--slope)+0.75rem)] pb-[max(env(safe-area-inset-bottom),0.9rem)] lg:px-8 lg:pb-5',
          wow ? 'grid-cols-[1fr_auto_1fr]' : 'grid-cols-[1fr_auto]',
        )}
      >
        <p className="text-legible text-[min(11px,2.5vw)] leading-[1.18] font-semibold whitespace-nowrap lg:text-[13px]">
          Desarrollado por la
          <br />
          Comisión Regional de
          <br />
          Proyectos de la Región
          <br />
          <span className="font-bold">Antioquia Scout 2026</span>
        </p>
        {/* Hueco central del ancho de la pestaña (la pestaña va fuera del flujo para sobresalir). */}
        {wow ? <span aria-hidden="true" className="w-[min(7.5rem,30vw)] lg:w-40" /> : null}
        <img
          src={antioquiaScout.src}
          alt={antioquiaScout.alt}
          width={antioquiaScout.width}
          height={antioquiaScout.height}
          loading="lazy"
          decoding="async"
          className="h-auto w-[min(7.25rem,27vw)] justify-self-end lg:w-40"
        />
      </div>
      {wow ? <WowButton className="absolute bottom-0 left-1/2 -translate-x-1/2" /> : null}
    </footer>
  );
}
