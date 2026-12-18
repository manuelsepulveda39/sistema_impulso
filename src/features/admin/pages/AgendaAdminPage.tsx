import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { ArrowDownIcon, ArrowUpIcon, PencilIcon, PlusIcon, TrashIcon } from '@/components/ui/Icons';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { usePolling } from '@/lib/hooks/usePolling';
import type { AgendaStatus } from '@/lib/validation/schemas';
import * as api from '../api/adminApi';
import { AgendaFormSchema, type AgendaRow } from '../api/schemas';
import { AdminPageHeader, Field, IconButton, Notice, Panel, SelectInput, TextArea, TextInput } from '../components/AdminUi';
import { tableClasses as t } from '../components/tableClasses';
import { useAction } from '../hooks/useAction';

// Estados REALES (CHECK de agenda_items).
const STATUS: Record<AgendaStatus, { label: string; className: string }> = {
  pending: { label: 'Pendiente', className: 'bg-neutral-200 text-neutral-800' },
  in_progress: { label: 'En curso', className: 'bg-impulso-orange text-white' },
  done: { label: 'Realizado', className: 'bg-emerald-100 text-emerald-800' },
  postponed: { label: 'Aplazado', className: 'bg-amber-100 text-amber-900' },
};

/** /admin/orden-del-dia — CRUD de agenda_items con reordenamiento (admin_reorder_agenda). */
export function AgendaAdminPage() {
  const agenda = usePolling(api.listAgenda, { intervalMs: 20_000 });
  const { run, isPending } = useAction();
  const [editing, setEditing] = useState<AgendaRow | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AgendaRow | null>(null);
  const items = agenda.data ?? [];

  async function move(index: number, delta: -1 | 1) {
    const ids = items.map((i) => i.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    if (await run('reorder', () => api.reorderAgenda(ids))) void agenda.refresh();
  }

  async function setStatus(item: AgendaRow, status: AgendaStatus) {
    if (await run(`status-${item.id}`, () => api.updateAgendaItem(item.id, { status }), 'Estado actualizado.')) void agenda.refresh();
  }

  return (
    <>
      <AdminPageHeader
        title="Orden del día"
        description="Se publica de inmediato en /orden-del-dia (lectura pública). Marca «En curso» el punto que se está tratando."
        actions={
          <Button variant="gold" size="sm" icon={<PlusIcon className="size-4" />} onClick={() => setEditing('new')}>
            Nuevo punto
          </Button>
        }
      />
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
                  <th className={`${t.th} w-32`}>Horario</th>
                  <th className={`${t.th} w-48`}>Estado</th>
                  <th className={`${t.th} w-44 text-right`}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={item.id}>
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
                      <p className="font-semibold">{item.title}</p>
                      {item.description ? <p className="line-clamp-2 text-xs text-neutral-500">{item.description}</p> : null}
                    </td>
                    <td className={t.td}>{item.start_label ?? '—'}</td>
                    <td className={t.td}>
                      <select
                        aria-label={`Estado de ${item.title}`}
                        value={item.status}
                        disabled={isPending(`status-${item.id}`)}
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
                      <span className="inline-flex gap-1.5">
                        <Button variant="light" size="sm" icon={<PencilIcon className="size-4" />} onClick={() => setEditing(item)}>
                          Editar
                        </Button>
                        <IconButton label={`Eliminar ${item.title}`} onClick={() => setDeleting(item)}>
                          <TrashIcon className="size-4 text-red-700" />
                        </IconButton>
                      </span>
                    </td>
                  </tr>
                ))}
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

      {editing ? (
        <AgendaFormModal
          item={editing === 'new' ? undefined : editing}
          nextOrder={(items.at(-1)?.display_order ?? 0) + 10}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void agenda.refresh();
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
            if (ok) void agenda.refresh();
          }}
        />
      ) : null}
    </>
  );
}

function AgendaFormModal({ item, nextOrder, onClose, onSaved }: { item?: AgendaRow; nextOrder: number; onClose: () => void; onSaved: () => void }) {
  const { run, pending } = useAction();
  const [title, setTitle] = useState(item?.title ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [startLabel, setStartLabel] = useState(item?.start_label ?? '');
  const [status, setStatus] = useState<AgendaStatus>(item?.status ?? 'pending');
  const [errors, setErrors] = useState<Partial<Record<'title' | 'description' | 'start_label', string>>>({});

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = AgendaFormSchema.safeParse({ title, description, start_label: startLabel, status });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const i of parsed.error.issues) next[i.path[0] as keyof typeof errors] ??= i.message;
      return setErrors(next);
    }
    setErrors({});
    const ok = await run(
      'save',
      () => (item ? api.updateAgendaItem(item.id, parsed.data) : api.createAgendaItem(parsed.data, nextOrder)),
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
      </form>
    </Modal>
  );
}
