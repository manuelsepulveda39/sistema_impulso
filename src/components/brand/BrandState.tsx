import type { ReactNode } from 'react';
import { errorMessage } from '@/lib/errors';
import { Spinner } from '../ui/Spinner';
import { PillButton } from './Pill';

/** Estado vacío / informativo de votante (tarjeta morado oscuro, borde blanco). */
export function BrandMessage({ icon, title, description, action, bare = false }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode; bare?: boolean }) {
  return (
    <div
      className={
        bare
          ? 'flex flex-col items-center gap-3 px-2 py-6 text-center'
          : 'flex flex-col items-center gap-3 rounded-[24px] border-2 border-white/55 bg-impulso-purple-dark px-6 py-9 text-center shadow-float motion-safe:animate-rise'
      }
    >
      {icon ? <div className="text-impulso-gold [&_svg]:size-12">{icon}</div> : null}
      <h2 className="text-xl font-bold">{title}</h2>
      {description ? <p className="max-w-sm text-sm leading-relaxed text-white/85">{description}</p> : null}
      {action}
    </div>
  );
}

export function BrandLoading({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="flex justify-center py-14 text-white">
      <Spinner size="lg" label={label} />
    </div>
  );
}

export function BrandError({ error, onRetry, bare }: { error: unknown; onRetry?: () => void; bare?: boolean }) {
  return (
    <div role="alert">
      <BrandMessage
        bare={bare}
        title="No pudimos cargar la información"
        description={errorMessage(error)}
        action={
          onRetry ? (
            <PillButton tone="gold" size="md" onClick={onRetry}>
              Reintentar
            </PillButton>
          ) : null
        }
      />
    </div>
  );
}
