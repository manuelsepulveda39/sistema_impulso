import type { ReactNode } from 'react';
import { ChartIcon, HandIcon } from '@/components/ui/Icons';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { PROJECTION_MODE_LABEL } from '@/lib/validation/schemas';
import type { ProjectionModeControl } from '../hooks/useProjectionMode';

/**
 * Control de /proyeccion (§7.7, v0.9.0): dos botones tipo interruptor MUTUAMENTE EXCLUYENTES.
 *  - «Mostrar votaciones»          → mode = 'voting'
 *  - «Mostrar orden de la palabra» → mode = 'floor_queue'
 *  - ambos apagados                → mode = 'agenda' (Orden del día)
 * `compact`: acceso rápido en Orden del día y Moderación de palabra.
 */
export function ProjectionModeCard({ control, compact = false }: { control: ProjectionModeControl; compact?: boolean }) {
  const { mode, toggle, pending, state, error, loading } = control;
  const active = state?.active_agenda_item ?? null;
  const known = mode !== null;

  const target: ReactNode = !known ? (
    'Consultando…'
  ) : mode === 'agenda' ? (
    <>
      Orden del día
      {active ? (
        <span className="font-semibold text-neutral-600"> · «{active.title}»</span>
      ) : (
        <span className="font-semibold text-neutral-500"> · sin punto en curso</span>
      )}
    </>
  ) : (
    PROJECTION_MODE_LABEL[mode]
  );

  return (
    <section
      aria-label="Control de la proyección"
      className={cn(
        'flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border-2 bg-white shadow-sm',
        compact ? 'px-4 py-2.5' : 'px-5 py-4',
        mode === 'voting' ? 'border-impulso-orange/70' : mode === 'floor_queue' ? 'border-impulso-olive-dark/70' : 'border-impulso-purple/40',
      )}
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label="Qué muestra la proyección">
        <ModeToggle
          label="Mostrar votaciones"
          icon={<ChartIcon />}
          on={mode === 'voting'}
          tone="orange"
          disabled={!known || pending}
          compact={compact}
          onClick={() => void toggle('voting')}
        />
        <ModeToggle
          label="Mostrar orden de la palabra"
          icon={<HandIcon />}
          on={mode === 'floor_queue'}
          tone="lime"
          disabled={!known || pending}
          compact={compact}
          onClick={() => void toggle('floor_queue')}
        />
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-impulso-purple-deep', compact ? 'text-sm' : 'text-base')} aria-live="polite">
          Proyección mostrando: <strong className="font-extrabold">{target}</strong>
        </p>
        {!compact ? (
          <p className="text-xs text-neutral-500">Apaga el botón activo para volver al Orden del día.</p>
        ) : null}
        {error && !state && !loading ? <p className="text-xs text-red-700">{errorMessage(error)}</p> : null}
      </div>
      {pending ? <Spinner label="Aplicando…" className="text-impulso-purple" /> : null}
    </section>
  );
}

/** Botón-interruptor (aria-pressed) con un punto indicador encendido/apagado. */
function ModeToggle({
  label,
  icon,
  on,
  tone,
  disabled,
  compact,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  on: boolean;
  tone: 'orange' | 'lime';
  disabled: boolean;
  compact: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-2 rounded-xl border-2 font-extrabold transition-colors disabled:cursor-not-allowed disabled:opacity-60 [&_svg]:size-5',
        compact ? 'min-h-9 px-3 text-xs' : 'min-h-11 px-4 text-sm',
        on
          ? tone === 'orange'
            ? 'border-impulso-orange bg-impulso-orange text-white'
            : 'border-impulso-olive-dark bg-impulso-olive-dark text-white'
          : 'border-neutral-300 bg-white text-impulso-ink hover:bg-neutral-100',
      )}
    >
      <span className={cn('size-2.5 rounded-full', on ? 'bg-white' : 'bg-neutral-300')} aria-hidden="true" />
      {icon}
      {label}
      <span className="sr-only">{on ? ' (activo)' : ' (apagado)'}</span>
    </button>
  );
}
