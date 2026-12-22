import { useMemo, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { KeyIcon, LogoutIcon, PencilIcon, PlusIcon, TrashIcon } from '@/components/ui/Icons';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/errors';
import { usePolling } from '@/lib/hooks/usePolling';
import * as api from '../api/adminApi';
import { GroupFormSchema, type GroupRow, type IssuedCode } from '../api/schemas';
import { AdminPageHeader, Field, Notice, Panel, Pill, Switch, TextArea, TextInput } from '../components/AdminUi';
import { tableClasses as t } from '../components/tableClasses';
import { IssuedCodesModal } from '../components/IssuedCodesModal';
import { useAction } from '../hooks/useAction';

const MAX_BATCH = 300; // límite de la Edge Function

/** /admin/grupos — Grupos/delegaciones y códigos de votación. */
export function GroupsPage() {
  const groups = usePolling(api.listGroups, { intervalMs: 15_000 });
  const live = usePolling(api.getLiveParticipation, { intervalMs: 5_000 });
  const { run, runValue, isPending } = useAction();
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<GroupRow | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'regenerate' | 'revoke' | 'delete' | 'toggle'; group: GroupRow } | null>(null);
  const [issued, setIssued] = useState<IssuedCode[] | null>(null);

  const votingOpen = (live.data?.length ?? 0) > 0;
  const all = useMemo(() => groups.data ?? [], [groups.data]);
  const term = search.trim().toLocaleLowerCase('es');
  const visible = all.filter((g) => (showInactive || g.is_active) && (!term || g.name.toLocaleLowerCase('es').includes(term)));
  const activeCount = all.filter((g) => g.is_active).length;
  const totalVotes = all.filter((g) => g.is_active).reduce((s, g) => s + g.votes_allowed, 0);

  async function doConfirm() {
    if (!confirm) return;
    const { kind, group } = confirm;
    if (kind === 'regenerate') {
      const code = await runValue('confirm', () => api.regenerateGroupCode(group.id));
      setConfirm(null);
      if (code) setIssued([code]);
    } else if (kind === 'revoke') {
      await run('confirm', () => api.revokeGroupSessions(group.id), 'Sesiones cerradas: el grupo deberá ingresar el código de nuevo.');
      setConfirm(null);
    } else if (kind === 'delete') {
      await run('confirm', () => api.deleteGroup(group.id), 'Grupo eliminado.');
      setConfirm(null);
    } else {
      await run('confirm', () => api.updateGroup(group.id, { is_active: !group.is_active }), group.is_active ? 'Grupo desactivado.' : 'Grupo activado.');
      setConfirm(null);
    }
    void groups.refresh();
  }

  return (
    <>
      <AdminPageHeader
        title="Grupos y códigos"
        description="Cada delegación vota con un código único de 4 dígitos (p. ej. 0482). El código solo se muestra al crearlo o regenerarlo; en la base de datos se guarda su huella (HMAC), nunca el texto. Los grupos creados antes de la v0.9.0 (códigos de 8 caracteres) deben regenerarse: esos códigos ya no son aceptados."
        actions={
          <Button variant="gold" size="sm" icon={<PlusIcon className="size-4" />} onClick={() => setCreating(true)} disabled={votingOpen}>
            Crear grupos
          </Button>
        }
      />

      {votingOpen ? (
        <Notice tone="warning">
          Hay una votación abierta: los cupos, la activación y la creación/eliminación de grupos están bloqueados hasta cerrarla. Puedes
          editar nombres y <strong>regenerar códigos</strong> (emergencias).
        </Notice>
      ) : null}
      {groups.error && !groups.data ? <Notice tone="error">{errorMessage(groups.error)}</Notice> : null}

      <Panel
        title={`${activeCount} grupos activos · ${totalVotes} votos habilitados en total`}
        actions={
          <div className="flex items-center gap-4">
            <input
              type="search"
              aria-label="Buscar grupo"
              placeholder="Buscar grupo…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-64 rounded-xl border border-neutral-300 px-3 py-1.5 text-sm focus:border-impulso-purple focus:outline-none"
            />
            <label className="flex items-center gap-2 text-sm font-semibold text-neutral-700">
              <Switch checked={showInactive} onChange={setShowInactive} label="Mostrar desactivados" />
              Mostrar desactivados
            </label>
          </div>
        }
      >
        {groups.loading ? <Spinner label="Cargando…" className="text-impulso-purple" /> : null}
        {groups.data ? (
          <div className={t.wrap}>
            <table className={t.table}>
              <thead>
                <tr>
                  <th className={t.th}>Grupo / delegación</th>
                  <th className={t.th}>Votos habilitados</th>
                  <th className={t.th}>Activo</th>
                  <th className={t.th}>Código</th>
                  <th className={`${t.th} text-right`}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((g) => (
                  <tr key={g.id} className={g.is_active ? '' : 'bg-neutral-50 text-neutral-500'}>
                    <td className={`${t.td} font-semibold`}>{g.name}</td>
                    <td className={t.td}>{g.votes_allowed}</td>
                    <td className={t.td}>
                      <Switch
                        checked={g.is_active}
                        disabled={votingOpen}
                        onChange={() => setConfirm({ kind: 'toggle', group: g })}
                        label={`${g.is_active ? 'Desactivar' : 'Activar'} ${g.name}`}
                      />
                    </td>
                    <td className={t.td}>
                      <Pill tone="purple">versión {g.code_version}</Pill>
                    </td>
                    <td className={`${t.td} text-right`}>
                      <span className="inline-flex flex-wrap justify-end gap-1.5">
                        <Button variant="light" size="sm" icon={<PencilIcon className="size-4" />} onClick={() => setEditing(g)}>
                          Editar
                        </Button>
                        <Button variant="light" size="sm" icon={<KeyIcon className="size-4" />} onClick={() => setConfirm({ kind: 'regenerate', group: g })}>
                          Regenerar código
                        </Button>
                        <Button variant="light" size="sm" icon={<LogoutIcon className="size-4" />} onClick={() => setConfirm({ kind: 'revoke', group: g })}>
                          Cerrar sesiones
                        </Button>
                        <Button
                          variant="light"
                          size="sm"
                          icon={<TrashIcon className="size-4 text-red-700" />}
                          disabled={votingOpen}
                          onClick={() => setConfirm({ kind: 'delete', group: g })}
                        >
                          Eliminar
                        </Button>
                      </span>
                    </td>
                  </tr>
                ))}
                {visible.length === 0 ? (
                  <tr>
                    <td className={t.td} colSpan={5}>
                      {all.length === 0 ? 'Aún no hay grupos. Crea el primero.' : 'Ningún grupo coincide con el filtro.'}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>

      {creating ? (
        <CreateGroupsModal
          onClose={() => setCreating(false)}
          onCreated={(codes) => {
            setCreating(false);
            setIssued(codes);
            void groups.refresh();
          }}
        />
      ) : null}

      {editing ? (
        <EditGroupModal
          group={editing}
          locked={votingOpen}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void groups.refresh();
          }}
        />
      ) : null}

      {confirm ? (
        <ConfirmDialog
          open
          title={
            {
              regenerate: '¿Regenerar código?',
              revoke: '¿Cerrar sesiones del grupo?',
              delete: '¿Eliminar grupo?',
              toggle: confirm.group.is_active ? '¿Desactivar grupo?' : '¿Activar grupo?',
            }[confirm.kind]
          }
          message={
            {
              regenerate: (
                <p>
                  El código actual de <strong className="text-white">{confirm.group.name}</strong> dejará de funcionar de inmediato y se cerrarán
                  sus sesiones abiertas. Los votos ya emitidos se conservan. Entrega el nuevo código en persona.
                </p>
              ),
              revoke: <p>Todos los celulares de «{confirm.group.name}» deberán volver a ingresar el código (que sigue siendo el mismo).</p>,
              delete: (
                <p>
                  Solo se puede eliminar un grupo que nunca votó. Si ya votó, desactívalo en su lugar para conservar el historial.
                </p>
              ),
              toggle: confirm.group.is_active ? (
                <p>«{confirm.group.name}» no podrá votar ni contará en el total de votos habilitados de las próximas votaciones.</p>
              ) : (
                <p>«{confirm.group.name}» podrá volver a votar y contará en el total de votos habilitados.</p>
              ),
            }[confirm.kind]
          }
          confirmLabel={{ regenerate: 'Regenerar', revoke: 'Cerrar sesiones', delete: 'Eliminar', toggle: confirm.group.is_active ? 'Desactivar' : 'Activar' }[confirm.kind]}
          tone={confirm.kind === 'delete' || (confirm.kind === 'toggle' && confirm.group.is_active) ? 'danger' : 'orange'}
          loading={isPending('confirm')}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void doConfirm()}
        />
      ) : null}

      {issued ? <IssuedCodesModal codes={issued} onClose={() => setIssued(null)} /> : null}
    </>
  );
}

function CreateGroupsModal({ onClose, onCreated }: { onClose: () => void; onCreated: (codes: IssuedCode[]) => void }) {
  const { runValue, pending } = useAction();
  const [names, setNames] = useState('');
  const [votes, setVotes] = useState('2');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const lines = names
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return setError('Escribe al menos un nombre.');
    if (lines.length > MAX_BATCH) return setError(`Máximo ${MAX_BATCH} grupos por vez.`);
    const parsed = lines.map((name) => GroupFormSchema.safeParse({ name, votes_allowed: votes }));
    const bad = parsed.findIndex((p) => !p.success);
    if (bad >= 0) {
      const issue = parsed[bad]!.error?.issues[0];
      return setError(`Línea ${bad + 1}: ${issue?.message ?? 'dato inválido'}`);
    }
    const seen = new Set<string>();
    for (const l of lines) {
      const k = l.toLocaleLowerCase('es');
      if (seen.has(k)) return setError(`«${l}» está repetido.`);
      seen.add(k);
    }
    setError(null);
    const codes = await runValue('create', () => api.createGroups(lines.map((name) => ({ name, votesAllowed: Number(votes) }))));
    if (codes) onCreated(codes);
  }

  const count = names.split(/\r?\n/).filter((l) => l.trim()).length;

  return (
    <Modal
      open
      size="md"
      title="Crear grupos"
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" size="md" onClick={onClose} disabled={pending !== null}>
            Cancelar
          </Button>
          <Button variant="gold" size="md" type="submit" form="create-groups" loading={pending !== null} loadingText="Generando códigos…">
            {count > 1 ? `Crear ${count} grupos` : 'Crear grupo'}
          </Button>
        </>
      }
    >
      <form id="create-groups" onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label="Nombre del grupo / delegación (uno por línea)" hint="Puedes pegar una lista desde Excel. Máximo 300 por vez.">
          {(id, d) => <TextArea id={id} aria-describedby={d} rows={6} value={names} onChange={(e) => setNames(e.target.value)} placeholder={'Región Antioquia Scout\nRegión Bogotá'} />}
        </Field>
        <Field label="Votos habilitados por grupo" hint="Entre 1 y 50. Se puede cambiar después (si no hay votación abierta).">
          {(id, d) => <TextInput id={id} aria-describedby={d} type="number" min={1} max={50} value={votes} onChange={(e) => setVotes(e.target.value)} />}
        </Field>
        {error ? <p className="rounded-xl bg-red-900/60 px-4 py-2 text-sm font-semibold">{error}</p> : null}
        <p className="text-xs text-white/70">Al crear, verás los códigos una sola vez para copiarlos o descargarlos.</p>
      </form>
    </Modal>
  );
}

function EditGroupModal({ group, locked, onClose, onSaved }: { group: GroupRow; locked: boolean; onClose: () => void; onSaved: () => void }) {
  const { run, pending } = useAction();
  const [name, setName] = useState(group.name);
  const [votes, setVotes] = useState(String(group.votes_allowed));
  const [errors, setErrors] = useState<{ name?: string; votes_allowed?: string }>({});

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = GroupFormSchema.safeParse({ name, votes_allowed: votes });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const i of parsed.error.issues) next[i.path[0] as keyof typeof errors] ??= i.message;
      return setErrors(next);
    }
    setErrors({});
    const patch: { name?: string; votes_allowed?: number } = {};
    if (parsed.data.name !== group.name) patch.name = parsed.data.name;
    if (!locked && parsed.data.votes_allowed !== group.votes_allowed) patch.votes_allowed = parsed.data.votes_allowed;
    if (Object.keys(patch).length === 0) return onClose();
    if (await run('save', () => api.updateGroup(group.id, patch), 'Grupo actualizado.')) onSaved();
  }

  return (
    <Modal
      open
      size="md"
      title="Editar grupo"
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" size="md" onClick={onClose} disabled={pending !== null}>
            Cancelar
          </Button>
          <Button variant="gold" size="md" type="submit" form="edit-group" loading={pending !== null}>
            Guardar
          </Button>
        </>
      }
    >
      <form id="edit-group" onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label="Nombre" error={errors.name}>
          {(id, d) => <TextInput id={id} aria-describedby={d} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field
          label="Votos habilitados"
          hint={locked ? 'Bloqueado: hay una votación abierta.' : 'Entre 1 y 50.'}
          error={errors.votes_allowed}
        >
          {(id, d) => (
            <TextInput id={id} aria-describedby={d} type="number" min={1} max={50} disabled={locked} value={votes} onChange={(e) => setVotes(e.target.value)} />
          )}
        </Field>
      </form>
    </Modal>
  );
}
