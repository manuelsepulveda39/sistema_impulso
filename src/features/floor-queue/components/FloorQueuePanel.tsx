import { DarkCard } from '@/components/brand/VoterScreen';
import { MicIcon } from '@/components/ui/Icons';
import { cn } from '@/lib/cn';
import type { FloorQueueState } from '@/lib/validation/schemas';
import { formatBogotaTime } from '../format';

/** Panel en vivo: quién tiene el micrófono y el orden de palabra (solo nombres de grupo). */
export function FloorQueuePanel({ state }: { state: FloorQueueState }) {
  const { speaking, queue } = state;
  return (
    <DarkCard as="section" className="flex flex-col gap-5 rounded-[28px] p-5 lg:p-6">
      <div>
        <h2 className="text-sm font-bold tracking-wide text-white/75 uppercase">En el micrófono ahora</h2>
        {speaking ? (
          <div
            className={cn(
              'mt-3 flex items-center gap-3 rounded-2xl px-4 py-3',
              speaking.is_mine ? 'bg-impulso-orange' : 'bg-white/10',
            )}
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white/15">
              <MicIcon className="size-6" />
            </span>
            <div className="min-w-0">
              <p className="text-legible truncate text-lg font-bold">{speaking.group_name}</p>
              <p className="text-xs text-white/80">
                {speaking.is_mine ? '¡Eres tú!' : 'Hablando'} · desde las {formatBogotaTime(speaking.started_at)}
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-3 rounded-2xl bg-white/5 px-4 py-3 text-white/75">Nadie hablando en este momento</p>
        )}
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-bold tracking-wide text-white/75 uppercase">Orden de palabra</h2>
          <span className="text-xs text-white/70">
            {queue.length === 1 ? '1 grupo en espera' : `${queue.length} grupos en espera`}
          </span>
        </div>
        {queue.length === 0 ? (
          <p className="mt-3 rounded-2xl bg-white/5 px-4 py-3 text-white/75">La fila está vacía.</p>
        ) : (
          <ol className="mt-3 flex max-h-[26rem] flex-col gap-2 overflow-y-auto pr-1" aria-label="Orden de palabra">
            {queue.map((item) => (
              <li
                key={item.queue_seq}
                aria-current={item.is_mine ? 'true' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-2xl px-3 py-2.5',
                  item.is_mine ? 'bg-impulso-lime text-white shadow-card' : 'bg-white/5',
                )}
              >
                <span
                  className={cn(
                    'grid size-9 shrink-0 place-items-center rounded-full text-sm font-extrabold',
                    item.is_mine ? 'bg-white text-impulso-purple-dark' : 'bg-impulso-gold text-white',
                  )}
                >
                  #{item.position}
                </span>
                <span className={cn('min-w-0 flex-1 truncate font-semibold', item.is_mine && 'text-legible')}>{item.group_name}</span>
                {item.is_mine ? (
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold text-impulso-purple-dark uppercase">Tú</span>
                ) : (
                  <span className="text-xs text-white/60 tabular-nums">{formatBogotaTime(item.requested_at)}</span>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </DarkCard>
  );
}
