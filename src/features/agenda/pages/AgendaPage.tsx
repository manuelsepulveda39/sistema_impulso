import { BrandError, BrandLoading, BrandMessage } from '@/components/brand/BrandState';
import { SecondaryScreen } from '@/components/brand/SecondaryScreen';
import { AgendaIcon } from '@/components/ui/Icons';
import { cn } from '@/lib/cn';
import { usePolling } from '@/lib/hooks/usePolling';
import { getAgenda } from '@/lib/rpc';
import type { AgendaItem, AgendaStatus } from '@/lib/validation/schemas';

// Estados REALES de agenda_items (CHECK en 20261218120000_core_schema.sql).
const STATUS: Record<AgendaStatus, { label: string; className: string }> = {
  pending: { label: 'Pendiente', className: 'border border-white/55 text-white/90' },
  in_progress: { label: 'En curso', className: 'bg-impulso-orange text-white' },
  done: { label: 'Realizado', className: 'text-legible bg-impulso-lime text-white' },
  postponed: { label: 'Aplazado', className: 'bg-impulso-gold/25 text-impulso-gold ring-1 ring-impulso-gold/60' },
};

/** /orden-del-dia — lectura pública directa de agenda_items (única tabla con SELECT anónimo). */
export function AgendaPage() {
  const { data, error, loading, refresh } = usePolling(getAgenda, { intervalMs: 30_000 });

  return (
    <SecondaryScreen title="Orden del día">
      {loading ? <BrandLoading label="Cargando orden del día…" /> : null}
      {!data && error ? <BrandError error={error} onRetry={() => void refresh()} /> : null}
      {data && data.length === 0 ? (
        <BrandMessage icon={<AgendaIcon />} title="Sin puntos publicados" description="La mesa publicará aquí el orden del día." />
      ) : null}
      {data && data.length > 0 ? (
        <ol className="space-y-3">
          {data.map((item, index) => (
            <AgendaRow key={item.id} item={item} index={index + 1} />
          ))}
        </ol>
      ) : null}
    </SecondaryScreen>
  );
}

function AgendaRow({ item, index }: { item: AgendaItem; index: number }) {
  const status = STATUS[item.status];
  const active = item.status === 'in_progress';
  return (
    <li
      aria-current={active ? 'step' : undefined}
      className={cn(
        'flex gap-4 rounded-[24px] border-2 bg-impulso-purple-dark p-4 shadow-float motion-safe:animate-rise lg:p-5',
        active ? 'border-impulso-orange' : 'border-white/55',
        item.status === 'done' && 'opacity-80',
      )}
    >
      <span className="text-legible grid size-10 shrink-0 place-items-center rounded-full bg-impulso-gold text-lg font-extrabold text-white">
        {index}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('rounded-full px-2.5 py-0.5 text-[0.7rem] font-bold uppercase', status.className)}>
            {status.label}
          </span>
          {item.start_label ? <span className="text-xs font-bold text-impulso-gold">{item.start_label}</span> : null}
        </div>
        <h2 className={cn('font-bold leading-snug break-words', item.status === 'done' && 'line-through decoration-white/50')}>
          {item.title}
        </h2>
        {item.description ? (
          <p className="text-sm leading-relaxed whitespace-pre-line break-words text-white/80">{item.description}</p>
        ) : null}
      </div>
    </li>
  );
}
