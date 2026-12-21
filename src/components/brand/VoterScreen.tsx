import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { BrandFooter } from './BrandFooter';

/**
 * Estructura de toda vista de votante: contenido + pie dorado diagonal al fondo
 * (flex vertical min-h-dvh + mt-auto en el pie → nunca tapa contenido al hacer scroll).
 */
export function VoterScreen({
  children,
  wow = false,
  fitViewport = false,
  className,
}: {
  children: ReactNode;
  wow?: boolean;
  /** Escritorio: márgenes verticales en vh para que la vista quepa sin scroll (Inicio). */
  fitViewport?: boolean;
  className?: string;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <main
        className={cn(
          'mx-auto flex w-full max-w-[30rem] flex-1 flex-col gap-6 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-10 motion-safe:animate-rise lg:max-w-6xl lg:px-8',
          fitViewport ? 'lg:pt-[3vh] lg:pb-[4vh]' : 'lg:pt-8 lg:pb-14',
          className,
        )}
      >
        {children}
      </main>
      <BrandFooter wow={wow} />
    </div>
  );
}

/** Tarjeta morado oscuro con borde blanco translúcido (resultados, agenda, avisos). */
export function DarkCard({ children, className, as: Tag = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'article' | 'section' | 'li' }) {
  return (
    <Tag className={cn('rounded-[24px] border-2 border-white/55 bg-impulso-purple-dark p-5 shadow-float motion-safe:animate-rise', className)}>{children}</Tag>
  );
}
