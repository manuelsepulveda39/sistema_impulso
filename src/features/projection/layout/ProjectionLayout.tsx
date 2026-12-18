import type { CSSProperties, ReactNode } from 'react';
import { brandAssets } from '@/assets';

/**
 * Escenario 16:9 para video beam (ARCHITECTURE.md §6.3): se escala al máximo que cabe en la
 * pantalla (con bandas negras si la proporción no coincide). Todo el contenido usa unidades
 * de contenedor (cqw/cqh), así se ve igual en 1280×720, 1920×1080 o 4K.
 */
export function ProjectionLayout({ children, overlay }: { children: ReactNode; overlay?: ReactNode }) {
  const stageStyle = {
    width: 'min(100vw, calc(100dvh * 16 / 9))',
    aspectRatio: '16 / 9',
    containerType: 'size',
    '--scout-pattern-url': `url("${brandAssets.scoutPattern}")`,
  } as CSSProperties;

  return (
    <div className="fixed inset-0 grid cursor-default place-items-center overflow-hidden bg-black text-white select-none">
      <div className="relative overflow-hidden bg-scout-pattern" style={stageStyle}>
        <div className="absolute inset-0 bg-gradient-to-b from-impulso-purple-deep/30 via-transparent to-impulso-purple-deep/70" aria-hidden="true" />
        <div className="relative flex size-full flex-col">{children}</div>
        {overlay}
      </div>
    </div>
  );
}
