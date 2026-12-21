import { useCallback, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { ArrowDownIcon, ArrowUpIcon, PencilIcon, PlayIcon, PlusIcon, ProjectorIcon, StopIcon, TrashIcon } from '@/components/ui/Icons';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { useLiveChannel } from '@/lib/hooks/useLiveChannel';
import { usePolling } from '@/lib/hooks/usePolling';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import type { AgendaStatus } from '@/lib/validation/schemas';
import * as api from '../api/adminApi';
import { AgendaFormSchema, type AgendaRow } from '../api/schemas';
import { AdminPageHeader, Field, IconButton, Notice, Panel, SelectInput, TextArea, TextInput } from '../components/AdminUi';
import { LiveStatusPill } from '../components/LiveStatusPill';
import { ProjectionModeCard } from '../components/ProjectionModeCard';
import { tableClasses as t } from '../components/tableClasses';
import { useAction } from '../hooks/useAction';
import { useProjectionMode } from '../hooks/useProjectionMode';

// Estados REALES (CHECK de agenda_items).
const STATUS: Record<AgendaStatus, { label: string; className: string }> = {
  pending: { label: 'Pendiente', className: 'bg-neutral-200 text-neutral-800' },
  in_progress: { label: 'En curso', className: 'bg-impulso-orange text-white' },
  done: { label: 'Realizado', className: 'bg-emerald-100 text-emerald-800' },
  postponed: { label: 'Aplazado', className: 'bg-amber-100 text-amber-900' },
};

const PREVIOUS_LABEL: Record<api.PreviousAgendaStatus, string> = { done: 'Realizado', pending: 'Pendiente' };

/** Petición de cambio de punto activo pendiente de confirmar (qué pasa con el anterior). */
type ActivationRequest = { kind: 'activate'; item: AgendaRow; current: AgendaRow } | { kind: 'finish'; current: AgendaRow };

/**
 * /admin/orden-del-dia — CRUD de agenda_items + punto activo ÚNICO (§7.7).
 * Solo un punto puede estar «En curso»; el cambio se hace en una sola transacción con
 * admin_set_active_agenda_item. Polling 3 s + Realtime (re-fetch al quedar SUBSCRIBED).
 */
export function AgendaAdminPage() {
  const agenda = usePolling(api.listAgenda, { intervalMs: 3_000 });
  const projection = useProjectionMode();
  const { refresh: refreshAgenda } = agenda;
  const { refresh: refreshProjection } = projection;
  const refreshAll = useCallback(() => {
    void refreshAgenda();
    void refreshProjection();
  }, [refreshAgenda, refreshProjection]);
  const liveStatus = useLiveChannel(supabaseAdmin, { onSignal: refreshAll });

  const { run, isPending, pending } = useAction();
  const [editing, setEditing] = useState<AgendaRow | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AgendaRow | null>(null);
  const [activation, setActivation] = useState<ActivationRequest | null>(null);
  const items = agenda.data ?? [];
  const current = items.find((i) => i.status === 'in_progress') ?? null;

  async function move(index: number, delta: -1 | 1) {
    const ids = items.map((i) => i.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    if (await run('reorder', () => api.reorderAgenda(ids))) refreshAll();
  }

  async function applyActive(itemId: string | null, previous: api.PreviousAgendaStatus, success: string) {
    const ok = await run('activate', () => api.setActiveAgendaItem(itemId, previous), success);
    setActivation(null);
    if (ok) refreshAll();
  }

  /** «Activar en proyección»: directo si no hay punto en curso; si lo hay, pregunta qué pasa con él. */
  function requestActivate(item: AgendaRow) {
    if (current && current.id !== item.id) setActivation({ kind: 'activate', item, current });
    else void applyActive(item.id, 'done', `«${item.title}» está en curso en la proyección.`);
  }

  async function setStatus(item: AgendaRow, status: AgendaStatus) {
    // Pasar a «En curso» SIEMPRE por la RPC atómica (nunca dos puntos activos).
    if (status === 'in_progress') return requestActivate(item);
    if (await run(`status-${item.id}`, () => api.updateAgendaItem(item.id, { status }), 'Estado actualizado.')) refreshAll();
  }

  return (
    <>
      <AdminPageHeader
        title="Orden del día"
        description="Se publica de inmediato en /orden-del-dia. Solo un punto puede estar «En curso»: es el que muestra /proyeccion cuando «Mostrar votaciones» está apagado."
        actions={
          <>
            <LiveStatusPill status={liveStatus} />
            <Button variant="gold" size="sm" icon={<PlusIcon className="size-4" />} onClick={() => setEditing('new')}>
              Nuevo punto
            </Button>
          </>
        }
      />

      {/* Acceso rápido: el operador no tiene que cambiar de pestaña en plena asamblea. */}
      <ProjectionModeCard control={projection} compact />

      {agenda.error && !agenda.data ? <Notice tone="error">{errorMessage(agenda.error)}</Notice> : null}

      <Panel>
        {agenda.loading ? <Spinner label="Cargando…" className="text-impulso-purple" /> : null}
        {agenda.data ? (
          <div className={t.wrap}>
            <table className={t.table}>
              <thead>
                <tr>
                  <th className={`${t.th} w-24`}>Orden</th>
                  <th className={t.th}>Punto</th>
                  <th className={`${t.th} w-28`}>Horario</th>
                  <th className={`${t.th} w-40`}>Estado</th>
                  <th className={`${t.th} text-right`}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => {
                  const isActive = item.status === 'in_progress';
                  return (
                    <tr key={item.id} className={cn(isActive && 'bg-impulso-orange/5')}>
                      <td className={t.td}>
                        <span className="flex items-center gap-1">
                          <span className="w-6 font-bold tabular-nums">{index + 1}</span>
                          <IconButton label="Subir" onClick={() => void move(index, -1)} disabled={isPending('reorder') || index === 0}>
                            <ArrowUpIcon className="size-4" />
                          </IconButton>
                          <IconButton label="Bajar" onClick={() => void move(index, 1)} disabled={isPending('reorder') || index === items.length - 1}>
                            <ArrowDownIcon className="size-4" />
                          </IconButton>
                        </span>
                      </td>
                      <td className={t.td}>
                        {isActive ? (
                          <span className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-impulso-orange px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-white uppercase">
                            <ProjectorIcon className="size-3.5" />
                            Activo en proyección
                          </span>
                        ) : null}
                        <p className="font-semibold">{item.title}</p>
                        {item.description ? <p className="line-clamp-2 text-xs text-neutral-500">{item.description}</p> : null}
                      </td>
                      <td className={t.td}>{item.start_label ?? '—'}</td>
                      <td className={t.td}>
                        <select
                          aria-label={`Estado de ${item.title}`}
                          value={item.status}
                          disabled={isPending(`status-${item.id}`) || isPending('activate')}
                          onChange={(e) => void setStatus(item, e.target.value as AgendaStatus)}
                          className={cn('rounded-full border-0 px-3 py-1 text-xs font-extrabold uppercase', STATUS[item.status].className)}
                        >
                          {(Object.keys(STATUS) as AgendaStatus[]).map((s) => (
                            <option key={s} value={s} className="bg-white text-impulso-ink">
                              {STATUS[s].label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className={`${t.td} text-right`}>
                        <span className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                          {isActive ? (
                            <Button
                              variant="danger"
                              size="sm"
                              icon={<StopIcon className="size-4" />}
                              disabled={pending !== null}
                              onClick={() => setActivation({ kind: 'finish', current: item })}
                            >
                              Finalizar
                            </Button>
                          ) : (
                            <Button
                              variant="gold"
                              size="sm"
                              icon={<PlayIcon className="size-4" />}
                              loading={isPending('activate') && activation === null}
                              disabled={pending !== null}
                              onClick={() => requestActivate(item)}
                            >
                              Activar en proyección
                            </Button>
                          )}
                          <Button variant="light" size="sm" icon={<PencilIcon className="size-4" />} onClick={() => setEditing(item)}>
                            Editar
                          </Button>
                          <IconButton label={`Eliminar ${item.title}`} onClick={() => setDeleting(item)}>
                            <TrashIcon className="size-4 text-red-700" />
                          </IconButton>
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {items.length === 0 ? (
                  <tr>
                    <td className={t.td} colSpan={5}>
                      Aún no hay puntos en el orden del día.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>

      {activation ? (
        <Modal
          open
          size="md"
          title={activation.kind === 'activate' ? 'Cambiar el punto en curso' : 'Finalizar punto en curso'}
          onClose={() => setActivation(null)}
          actions={
            <Button variant="ghost" size="md" onClick={() => setActivation(null)} disabled={isPending('activate')}>
              Cancelar
            </Button>
          }
        >
          <div className="space-y-4">
            {activation.kind === 'activate' ? (
              <p>
                «<strong>{activation.item.title}</strong>» pasará a estar en curso en la proyección. ¿Qué pasa con el punto actual «
                <strong>{activation.current.title}</strong>»?
              </p>
            ) : (
              <p>
                «<strong>{activation.current.title}</strong>» deja de estar en curso. La proyección mostrará la espera hasta que actives otro punto.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {(['done', 'pending'] as const).map((previous) => (
                <Button
                  key={previous}
                  variant={previous === 'done' ? 'gold' : 'outline'}
                  size="md"
                  loading={isPending('activate')}
                  onClick={() =>
                    void applyActive(
                      activation.kind === 'activate' ? activation.item.id : null,
                      previous,
                      activation.kind === 'activate'
                        ? `«${activation.item.title}» está en curso en la proyección.`
                        : `Punto marcado como ${PREVIOUS_LABEL[previous]}.`,
                    )
                  }
                >
                  {previous === 'done' ? 'Marcar como Realizado' : 'Volver a Pendiente'}
                </Button>
              ))}
            </div>
          </div>
        </Modal>
      ) : null}

      {editing ? (
        <AgendaFormModal
          item={editing === 'new' ? undefined : editing}
          current={current}
          nextOrder={(items.at(-1)?.display_order ?? 0) + 10}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refreshAll();
          }}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          open
          title="¿Eliminar punto?"
          message={<p>Se eliminará «{deleting.title}» del orden del día público.</p>}
          confirmLabel="Eliminar"
          tone="danger"
          loading={isPending('delete')}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            const ok = await run('delete', () => api.deleteAgendaItem(deleting.id), 'Punto eliminado.');
            setDeleting(null);
            if (ok) refreshAll();
          }}
        />
      ) : null}
    </>
  );
}

function AgendaFormModal({
  item,
  current,
  nextOrder,
  onClose,
  onSaved,
}: {
  item?: AgendaRow;
  /** Punto «En curso» actual (si lo hay). */
  current: AgendaRow | null;
  nextOrder: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { run, pending } = useAction();
  const [title, setTitle] = useState(item?.title ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [startLabel, setStartLabel] = useState(item?.start_label ?? '');
  const [status, setStatus] = useState<AgendaStatus>(item?.status ?? 'pending');
  const [previous, setPrevious] = useState<api.PreviousAgendaStatus>('done');
  const [errors, setErrors] = useState<Partial<Record<'title' | 'description' | 'start_label', string>>>({});

  // Marcar «En curso» con OTRO punto ya activo → cambio atómico en vez de chocar con el índice único.
  const otherActive = status === 'in_progress' && current && current.id !== item?.id ? current : null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = AgendaFormSchema.safeParse({ title, description, start_label: startLabel, status });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const i of parsed.error.issues) next[i.path[0] as keyof typeof errors] ??= i.message;
      return setErrors(next);
    }
    setErrors({});
    const values = parsed.data;
    const ok = await run(
      'save',
      async () => {
        if (!otherActive) {
          await (item ? api.updateAgendaItem(item.id, values) : api.createAgendaItem(values, nextOrder));
          return;
        }
        // 1) guarda el texto sin tocar el estado; 2) activa en una sola transacción.
        const keepStatus: AgendaStatus = item ? item.status : 'pending';
        const saved = item
          ? await api.updateAgendaItem(item.id, { ...values, status: keepStatus })
          : await api.createAgendaItem({ ...values, status: keepStatus }, nextOrder);
        await api.setActiveAgendaItem(saved.id, previous);
      },
      item ? 'Punto actualizado.' : 'Punto agregado.',
    );
    if (ok) onSaved();
  }

  return (
    <Modal
      open
      size="md"
      title={item ? 'Editar punto' : 'Nuevo punto del orden del día'}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" size="md" onClick={onClose} disabled={pending !== null}>
            Cancelar
          </Button>
          <Button variant="gold" size="md" type="submit" form="agenda-form" loading={pending !== null}>
            Guardar
          </Button>
        </>
      }
    >
      <form id="agenda-form" onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label="Título *" error={errors.title}>
          {(id, d) => <TextInput id={id} aria-describedby={d} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <Field label="Descripción (opcional)" error={errors.description}>
          {(id, d) => <TextArea id={id} aria-describedby={d} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Horario (opcional)" hint="Texto libre, p. ej. «9:00 a. m.»" error={errors.start_label}>
            {(id, d) => <TextInput id={id} aria-describedby={d} value={startLabel} maxLength={40} onChange={(e) => setStartLabel(e.target.value)} />}
          </Field>
          <Field label="Estado">
            {(id) => (
              <SelectInput id={id} value={status} onChange={(e) => setStatus(e.target.value as AgendaStatus)}>
                {(Object.keys(STATUS) as AgendaStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS[s].label}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
        </div>
        {otherActive ? (
          <fieldset className="space-y-2 rounded-xl border border-white/30 p-3 text-sm">
            <legend className="px-1 font-bold">Ya hay un punto en curso: «{otherActive.title}»</legend>
            <p className="text-white/80">Al guardar, este punto pasará a estar en curso y el actual quedará como:</p>
            <div className="flex flex-wrap gap-4">
              {(['done', 'pending'] as const).map((p) => (
                <label key={p} className="inline-flex items-center gap-2 font-semibold">
                  <input type="radio" name="previous-status" value={p} checked={previous === p} onChange={() => setPrevious(p)} className="size-4 accent-impulso-gold" />
                  {PREVIOUS_LABEL[p]}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
      </form>
    </Modal>
  );
}
