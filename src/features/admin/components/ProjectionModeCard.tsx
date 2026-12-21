import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import type { ProjectionModeControl } from '../hooks/useProjectionMode';
import { Switch } from './AdminUi';

/**
 * Switch «Mostrar votaciones» que gobierna /proyeccion en vivo (§7.7).
 *  - false → la proyección muestra el Orden del día (punto «En curso» o espera limpia).
 *  - true  → la proyección muestra las votaciones (abierta, resultados revelados, espera).
 * `compact`: acceso rápido en la cabecera de Orden del día.
 */
export function ProjectionModeCard({ control, compact = false }: { control: ProjectionModeControl; compact?: boolean }) {
  const { showVoting, setShowVoting, pending, state, error, loading } = control;
  const active = state?.active_agenda_item ?? null;
  const known = showVoting !== null;

  const target = !known ? (
    'Consultando…'
  ) : showVoting ? (
    'Votaciones'
  ) : (
    <>
      Orden del día
      {active ? <span className="font-semibold text-neutral-600"> · «{active.title}»</span> : <span className="font-semibold text-neutral-500"> · sin punto en curso</span>}
    </>
  );

  return (
    <section
      aria-label="Control de la proyección"
      className={cn(
        'flex items-center gap-4 rounded-2xl border-2 bg-white shadow-sm',
        compact ? 'px-4 py-2.5' : 'px-5 py-4',
        showVoting ? 'border-impulso-orange/70' : 'border-impulso-purple/40',
      )}
    >
      <Switch checked={showVoting === true} onChange={(next) => void setShowVoting(next)} disabled={!known || pending} label="Mostrar votaciones" />
      <div className="min-w-0 flex-1">
        <p className={cn('font-extrabold text-impulso-ink', compact ? 'text-sm' : 'text-base')}>Mostrar votaciones</p>
        <p className={cn('truncate text-impulso-purple-deep', compact ? 'text-xs' : 'text-sm')} aria-live="polite">
          Proyección mostrando: <strong className="font-extrabold">{target}</strong>
        </p>
        {error && !state && !loading ? <p className="text-xs text-red-700">{errorMessage(error)}</p> : null}
      </div>
      {pending ? <Spinner label="Aplicando…" className="text-impulso-purple" /> : null}
    </section>
  );
}
