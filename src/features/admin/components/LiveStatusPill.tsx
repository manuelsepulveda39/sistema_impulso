import type { LiveStatus } from '@/lib/hooks/useLiveChannel';
import { cn } from '@/lib/cn';

const COPY: Record<LiveStatus, { label: string; dot: string }> = {
  live: { label: 'En vivo (Realtime)', dot: 'bg-emerald-500' },
  connecting: { label: 'Conectando…', dot: 'bg-amber-400' },
  fallback: { label: 'Respaldo (consulta cada 3 s)', dot: 'bg-amber-500' },
};

export function LiveStatusPill({ status, className }: { status: LiveStatus; className?: string }) {
  const c = COPY[status];
  return (
    <span
      role="status"
      className={cn('inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-bold text-neutral-700 ring-1 ring-neutral-200', className)}
    >
      <span className={cn('size-2 rounded-full', c.dot, status === 'live' && 'animate-pulse')} aria-hidden="true" />
      {c.label}
    </span>
  );
}
