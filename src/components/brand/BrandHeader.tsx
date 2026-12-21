import { brandAssets, illustrations, type IllustrationKey } from '@/assets';
import { cn } from '@/lib/cn';

interface BrandHeaderProps {
  /** Ilustración de la pantalla; sin ella se muestra solo el banner. */
  illustration?: IllustrationKey;
  /** `lg`: Inicio en escritorio (ilustración grande y expresiva). */
  size?: 'md' | 'lg';
  /** Inicio en escritorio: escala ilustración y banner con la altura del viewport (sin scroll). */
  fitViewport?: boolean;
  className?: string;
}

/**
 * Cabecera firma: ilustración centrada que "aterriza" sobre el banner dorado
 * "Sistema IMPULSO". El banner YA viene inclinado y con la mano en el archivo
 * oficial → no se rota de nuevo; solo se le da profundidad con drop-shadow.
 * El banner va por encima (z-10) para que el texto nunca quede tapado.
 */
export function BrandHeader({ illustration, size = 'md', fitViewport = false, className }: BrandHeaderProps) {
  const art = illustration ? illustrations[illustration] : null;
  const { banner } = brandAssets;
  return (
    <header className={cn('flex flex-col items-center', className)}>
      {art ? (
        <img
          src={art.src}
          alt={art.alt}
          width={art.width}
          height={art.height}
          fetchPriority="high"
          decoding="async"
          className={cn(
            'relative w-auto object-contain',
            // cn() no fusiona clases: una sola altura lg: por variante.
            size === 'lg'
              ? fitViewport
                ? 'h-[clamp(11rem,52vw,15rem)] lg:h-[clamp(9rem,27vh,22rem)]'
                : 'h-[clamp(11rem,52vw,15rem)] lg:h-[clamp(17rem,38vh,23rem)]'
              : 'h-[clamp(9.5rem,44vw,12rem)] lg:h-48',
          )}
        />
      ) : null}
      <h1 className={cn('relative z-10 w-full', art ? '-mt-[7%] lg:-mt-10' : 'pt-2', size === 'lg' ? (fitViewport ? 'max-w-[23rem] lg:max-w-[min(34rem,56vh)]' : 'max-w-[23rem] lg:max-w-[34rem]') : 'max-w-[21rem] lg:max-w-[24rem]')}>
        <img
          src={banner.src}
          alt={banner.alt}
          width={banner.width}
          height={banner.height}
          decoding="async"
          className="h-auto w-full drop-shadow-[0_10px_14px_rgb(0_0_0/0.32)]"
        />
      </h1>
    </header>
  );
}
