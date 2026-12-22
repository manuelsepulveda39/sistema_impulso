import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Modal';
import { CheckIcon, HandIcon, MicIcon, PlayIcon, StopIcon, TrashIcon } from '@/components/ui/Icons';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { useLiveChannel } from '@/lib/hooks/useLiveChannel';
import { usePolling } from '@/lib/hooks/usePolling';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { formatBogotaTime, formatElapsed } from '@/features/floor-queue/format';
import * as floor from '../api/floorAdminApi';
import { PROJECTION_MODE_LABEL } from '@/lib/validation/schemas';
import { AdminPageHeader, Notice, Panel, Pill, Switch } from '../components/AdminUi';
import { ProjectionModeCard } from '../components/ProjectionModeCard';
import { useProjectionMode } from '../hooks/useProjectionMode';
import { LiveStatusPill } from '../components/LiveStatusPill';
import { tableClasses as t } from '../components/tableClasses';
import { useAction } from '../hooks/useAction';

/** Reloj de 1 s para el tiempo en micrófono (solo mientras alguien habla). */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

/**
 * /admin/pedir-la-palabra — moderación de la fila FIFO (§7.8).
 * Realtime (re-fetch al quedar SUBSCRIBED) + polling de respaldo cada 3 s.
 * «Dar la palabra» cierra el turno anterior en la MISMA transacción (un solo micrófono).
 */
export function FloorModerationPage() {
  const queue = usePolling(floor.getFloorQueue, { intervalMs: 3_000 });
  const { refresh } = queue;
  const projection = useProjectionMode();
  const { refresh: refreshProjection } = projection;
  const onSignal = useCallback(() => {
    void refresh();
    void refreshProjection();
  }, [refresh, refreshProjection]);
  const liveStatus = useLiveChannel(supabaseAdmin, { onSignal });
  const { run, isPending, pending } = useAction();
  const [confirmClear, setConfirmClear] = useState(false);

  const data = queue.data;
  const speaking = data?.speaking ?? null;
  const next = data?.waiting[0] ?? null;
  const now = useNow(Boolean(speaking));
  // Desfase reloj local ↔ servidor (el tiempo en micrófono usa la hora del servidor).
  const skew = useMemo(() => (data && queue.updatedAt ? Date.parse(data.server_now) - queue.updatedAt : 0), [data, queue.updatedAt]);

  async function act(key: string, fn: () => Promise<unknown>, success?: string) {
    if (await run(key, fn, success)) void refresh();
  }

  return (
    <>
      <AdminPageHeader
        title="Pedir la palabra"
        description="Moderación de la fila de intervenciones. El orden es el de llegada al servidor (queue_seq) y solo un grupo puede tener el micrófono a la vez."
        actions={<LiveStatusPill status={liveStatus} />}
      />

      <ProjectionModeCard control={projection} compact />

      {/* Aviso discreto: alguien tiene la palabra pero la proyección muestra otra cosa. */}
      {queue.data?.speaking && projection.mode !== null && projection.mode !== 'floor_queue' ? (
        <div role="note" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900">
          <span>Hay un grupo con la palabra, pero la proyección muestra {PROJECTION_MODE_LABEL[projection.mode]}.</span>
          <Button variant="light" size="sm" loading={projection.pending} onClick={() => void projection.setMode('floor_queue')}>
            Mostrar orden de la palabra
          </Button>
        </div>
      ) : null}

      {queue.loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : null}
      {!data && queue.error ? <Notice tone="error">{errorMessage(queue.error)}</Notice> : null}

      {data ? (
        <>
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <Panel title="Recepción de solicitudes">
              <div className="flex flex-wrap items-center gap-4">
                <Switch
                  checked={data.is_open}
                  label="Aceptar solicitudes"
                  disabled={isPending('open')}
                  onChange={(open) =>
                    void act('open', () => floor.setFloorOpen(open), open ? 'La fila está abierta a nuevas solicitudes.' : 'La fila quedó cerrada para nuevas solicitudes.')
                  }
                />
                <span className="font-bold">Aceptar solicitudes</span>
                <span
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-extrabold uppercase',
                    data.is_open ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-200 text-neutral-700',
                  )}
                >
                  {data.is_open ? 'Abierta' : 'Cerrada'}
                </span>
              </div>
              <p className="mt-3 text-sm text-neutral-600">
                Cerrada: nadie nuevo entra a la fila, pero quienes ya esperan conservan su turno.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-neutral-50 px-4 py-3">
                <p className="text-sm">
                  <span className="text-3xl font-extrabold text-impulso-purple-deep tabular-nums">{data.waiting.length}</span>{' '}
                  {data.waiting.length === 1 ? 'grupo en espera' : 'grupos en espera'}
                </p>
                <Button
                  variant="light"
                  size="sm"
                  icon={<TrashIcon className="size-4" />}
                  disabled={!speaking && data.waiting.length === 0}
                  onClick={() => setConfirmClear(true)}
                >
                  Limpiar fila
                </Button>
              </div>
            </Panel>

            <Panel title="En el micrófono">
              {speaking ? (
                <div className="flex flex-wrap items-center gap-5 rounded-2xl bg-impulso-purple-deep p-5 text-white">
                  <span className="grid size-16 place-items-center rounded-full bg-impulso-orange shadow-card">
                    <MicIcon className="size-8" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold tracking-wide text-impulso-gold uppercase">Turno #{speaking.queue_seq}</p>
                    <p className="text-2xl leading-tight font-extrabold break-words">{speaking.group_name}</p>
                    <p className="text-sm text-white/75">
                      Desde las {formatBogotaTime(speaking.started_at)} ·{' '}
                      <span className="font-bold text-white tabular-nums">{formatElapsed(speaking.started_at, now, skew)}</span> en micrófono
                    </p>
                  </div>
                  <Button
                    variant="olive"
                    size="md"
                    icon={<StopIcon className="size-4" />}
                    loading={isPending(`done-${speaking.id}`)}
                    onClick={() => void act(`done-${speaking.id}`, () => floor.advanceFloorRequest(speaking.id, 'mark_done'), 'Turno finalizado.')}
                  >
                    Finalizar turno
                  </Button>
                </div>
              ) : (
                <p className="rounded-2xl bg-neutral-50 px-4 py-6 text-center text-neutral-600">Nadie tiene la palabra en este momento.</p>
              )}

              <Button
                variant="orange"
                size="xl"
                className="mt-5 w-full"
                icon={<PlayIcon className="size-6" />}
                disabled={!next || pending !== null}
                loading={next ? isPending(`start-${next.id}`) : false}
                onClick={() =>
                  next && void act(`start-${next.id}`, () => floor.advanceFloorRequest(next.id, 'start_speaking'), `${next.group_name} tiene la palabra.`)
                }
              >
                {next ? `Dar palabra al siguiente: ${next.group_name}` : 'No hay grupos en espera'}
              </Button>
            </Panel>
          </div>

          <Panel title="Cola en espera">
            {data.waiting.length === 0 ? (
              <p className="flex items-center gap-2 py-4 text-neutral-600">
                <HandIcon className="size-5" />
                {data.is_open ? 'Nadie ha pedido la palabra todavía.' : 'La fila está cerrada y vacía.'}
              </p>
            ) : (
              <div className={t.wrap}>
                <table className={t.table}>
                  <thead>
                    <tr>
                      <th className={cn(t.th, 'w-16')}>#</th>
                      <th className={t.th}>Grupo</th>
                      <th className={t.th}>Hora exacta (servidor)</th>
                      <th className={cn(t.th, 'text-right')}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.waiting.map((item) => (
                      <tr key={item.id} className={item.position === 1 ? 'bg-impulso-gold/10' : undefined}>
                        <td className={cn(t.td, 'text-lg font-extrabold text-impulso-purple-deep tabular-nums')}>{item.position}</td>
                        <td className={cn(t.td, 'font-bold')}>{item.group_name}</td>
                        <td className={cn(t.td, 'tabular-nums')}>{formatBogotaTime(item.requested_at)}</td>
                        <td className={cn(t.td, 'whitespace-nowrap text-right')}>
                          <div className="inline-flex gap-2">
                            <Button
                              variant="gold"
                              size="sm"
                              icon={<PlayIcon className="size-4" />}
                              disabled={pending !== null}
                              loading={isPending(`start-${item.id}`)}
                              onClick={() =>
                                void act(`start-${item.id}`, () => floor.advanceFloorRequest(item.id, 'start_speaking'), `${item.group_name} tiene la palabra.`)
                              }
                            >
                              Dar la palabra
                            </Button>
                            <Button
                              variant="light"
                              size="sm"
                              disabled={pending !== null}
                              loading={isPending(`cancel-${item.id}`)}
                              onClick={() => void act(`cancel-${item.id}`, () => floor.advanceFloorRequest(item.id, 'cancel'), 'Turno retirado de la fila.')}
                            >
                              Quitar
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Historial reciente (hoy)">
            {data.history.length === 0 ? (
              <p className="py-2 text-sm text-neutral-600">Sin turnos atendidos todavía.</p>
            ) : (
              <div className={t.wrap}>
                <table className={t.table}>
                  <thead>
                    <tr>
                      <th className={t.th}>Turno</th>
                      <th className={t.th}>Grupo</th>
                      <th className={t.th}>Estado</th>
                      <th className={t.th}>Pidió</th>
                      <th className={t.th}>Habló</th>
                      <th className={t.th}>Cierre</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.history.map((item) => (
                      <tr key={item.id}>
                        <td className={cn(t.td, 'tabular-nums text-neutral-500')}>#{item.queue_seq}</td>
                        <td className={cn(t.td, 'font-semibold')}>{item.group_name}</td>
                        <td className={t.td}>
                          {item.status === 'done' ? (
                            <Pill tone="success">
                              <CheckIcon className="mr-1 size-3.5" /> Atendido
                            </Pill>
                          ) : (
                            <Pill>Cancelado</Pill>
                          )}
                        </td>
                        <td className={cn(t.td, 'tabular-nums')}>{formatBogotaTime(item.requested_at)}</td>
                        <td className={cn(t.td, 'tabular-nums')}>
                          {item.started_at && item.resolved_at ? formatElapsed(item.started_at, Date.parse(item.resolved_at)) : '—'}
                        </td>
                        <td className={cn(t.td, 'tabular-nums')}>{formatBogotaTime(item.resolved_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      ) : null}

      <ConfirmDialog
        open={confirmClear}
        title="¿Limpiar la fila?"
        message="Se cancelarán todos los turnos en espera y, si hay alguien hablando, también su turno. Úsalo al iniciar un nuevo bloque de debate."
        confirmLabel="Limpiar fila"
        tone="danger"
        loading={isPending('clear')}
        onConfirm={async () => {
          await act('clear', async () => {
            const res = await floor.clearFloorQueue();
            return res;
          }, 'Fila limpiada.');
          setConfirmClear(false);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </>
  );
}
