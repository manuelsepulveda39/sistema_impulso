import type { ReactNode } from 'react';
import { errorMessage } from '@/lib/errors';
import { Button } from './Button';
import { Spinner } from './Spinner';

interface StateMessageProps {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}

/** Estado vacío / informativo (centrado, mismo lenguaje visual). */
export function StateMessage({ icon, title, description, action }: StateMessageProps) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl bg-black/15 px-6 py-10 text-center">
      {icon ? <div className="text-impulso-gold [&_svg]:size-12">{icon}</div> : null}
      <h2 className="font-display text-lg uppercase">{title}</h2>
      {description ? <p className="max-w-xs text-sm leading-relaxed text-white/85">{description}</p> : null}
      {action}
    </div>
  );
}

export function LoadingState({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="flex justify-center py-16 text-white">
      <Spinner size="lg" label={label} />
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert">
      <StateMessage
        title="No pudimos cargar la información"
        description={errorMessage(error)}
        action={
          onRetry ? (
            <Button variant="gold" size="md" onClick={onRetry}>
              Reintentar
            </Button>
          ) : null
        }
      />
    </div>
  );
}

/** Aviso en línea (errores de formulario, alertas suaves). */
export function InlineAlert({ tone = 'error', children }: { tone?: 'error' | 'info' | 'success'; children: ReactNode }) {
  const styles = {
    error: 'bg-red-950/70 text-red-50 ring-red-300/40',
    info: 'bg-black/25 text-white ring-white/20',
    success: 'bg-emerald-950/70 text-emerald-50 ring-emerald-300/40',
  }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-2xl px-4 py-3 text-sm font-semibold ring-1 ${styles}`}>
      {children}
    </div>
  );
}
