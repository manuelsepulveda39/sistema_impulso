import { useCallback, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Modal';
import { ArchiveIcon, ArrowDownIcon, ArrowUpIcon, PencilIcon, PlayIcon, PlusIcon, StopIcon, TrashIcon } from '@/components/ui/Icons';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { useLiveChannel } from '@/lib/hooks/useLiveChannel';
import { usePolling } from '@/lib/hooks/usePolling';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import * as api from '../api/adminApi';
import type { OptionRow, QuestionRow, QuestionStatus } from '../api/schemas';
import { AdminPageHeader, IconButton, Notice, Panel, QuestionStatusBadge, Switch, WinnersBadge } from '../components/AdminUi';
import { OptionsEditor } from '../components/OptionsEditor';
import { QuestionFormModal } from '../components/QuestionFormModal';
import { QuestionResultsModal } from '../components/QuestionResultsModal';
import { useQuestionLifecycle } from '../components/useQuestionLifecycle';
import { useAction } from '../hooks/useAction';

type Filter = 'active' | QuestionStatus;
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'active', label: 'Activas' },
  { id: 'draft', label: 'Borrador' },
  { id: 'open', label: 'Abierta' },
  { id: 'closed', label: 'Cerradas' },
  { id: 'archived', label: 'Archivadas' },
];

/** /admin/preguntas — Preguntas, opciones (con foto) y ciclo de vida. */
export function QuestionsPage() {
  const questions = usePolling(api.listQuestions, { intervalMs: 10_000 });
  const options = usePolling(api.listOptions, { intervalMs: 10_000 });
  const live = usePolling(api.getLiveParticipation, { intervalMs: 5_000 });
  const { refresh: rq } = questions;
  const { refresh: ro } = options;
  const { refresh: rl } = live;
  const refreshAll = useCallback(() => {
    void rq();
    void ro();
    void rl();
  }, [rq, ro, rl]);
  useLiveChannel(supabaseAdmin, { onSignal: refreshAll });

  const lifecycle = useQuestionLifecycle(refreshAll);
  const { run, isPending } = useAction();
  const [filter, setFilter] = useState<Filter>('active');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<QuestionRow | 'new' | null>(null);
  const [deleting, setDeleting] = useState<QuestionRow | null>(null);
  const [resultsFor, setResultsFor] = useState<string | null>(null);

  const all = useMemo(() => questions.data ?? [], [questions.data]);
  const optionsByQuestion = useMemo(() => {
    const map = new Map<string, OptionRow[]>();
    for (const o of options.data ?? []) map.set(o.question_id, [...(map.get(o.question_id) ?? []), o]);
    return map;
  }, [options.data]);
  const votesOpen = new Map((live.data ?? []).map((q) => [q.id, q.votes_cast]));

  const visible = all.filter((q) => (filter === 'active' ? q.status !== 'archived' : q.status === filter));
  const selected = all.find((q) => q.id === selectedId) ?? null;
  const counts = (f: Filter) => all.filter((q) => (f === 'active' ? q.status !== 'archived' : q.status === f)).length;
  const nextOrder = (all.reduce((m, q) => Math.max(m, q.display_order), 0) || 0) + 10;

  async function move(index: number, delta: -1 | 1) {
    const ids = visible.map((q) => q.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    // Se reordena la lista visible y se dejan las demás detrás, en su orden actual.
    const rest = all.filter((q) => !ids.includes(q.id)).map((q) => q.id);
    if (await run('reorder', () => api.reorderQuestions([...ids, ...rest]))) void rq();
  }

  return (
    <>
      <AdminPageHeader
        title="Preguntas y opciones"
        description="Ciclo de vida: Borrador → Abierta → Cerrada → Archivada. Una pregunta con votos no se edita ni se elimina: archívala y crea una nueva."
        actions={
          <Button variant="gold" size="sm" icon={<PlusIcon className="size-4" />} onClick={() => setEditing('new')}>
            Nueva pregunta
          </Button>
        }
      />

      {questions.error && !questions.data ? <Notice tone="error">{errorMessage(questions.error)}</Notice> : null}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filtrar por estado">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              'rounded-full px-4 py-1.5 text-sm font-bold',
              filter === f.id ? 'bg-impulso-purple text-white' : 'bg-white text-neutral-700 ring-1 ring-neutral-200 hover:bg-neutral-50',
            )}
          >
            {f.label} <span className="opacity-70">({counts(f.id)})</span>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Listado">
          {questions.loading ? <Spinner label="Cargando…" className="text-impulso-purple" /> : null}
          {questions.data && visible.length === 0 ? <p className="text-sm text-neutral-500">No hay preguntas en este filtro.</p> : null}
          <ol className="space-y-2">
            {visible.map((q, index) => (
              <li key={q.id}>
                <div
                  className={cn(
                    'flex items-center gap-3 rounded-xl border p-3 transition-colors',
                    selectedId === q.id ? 'border-impulso-purple bg-impulso-purple/5' : 'border-neutral-200 bg-white hover:bg-neutral-50',
                  )}
                >
                  <button type="button" onClick={() => setSelectedId(q.id)} className="min-w-0 flex-1 space-y-1 text-left">
                    <span className="flex items-center gap-2">
                      <QuestionStatusBadge status={q.status} />
                      <WinnersBadge count={q.winners_count} />
                      {q.status === 'closed' && q.results_visible ? <span className="text-xs font-bold text-emerald-700">Publicada</span> : null}
                    </span>
                    <span className="block truncate font-bold">{q.title}</span>
                    <span className="block text-xs text-neutral-500">
                      {(optionsByQuestion.get(q.id) ?? []).length} opciones · orden {q.display_order}
                      {q.max_votes_per_group ? ` · tope ${q.max_votes_per_group} votos` : ''}
                    </span>
                  </button>
                  <div className="flex shrink-0 flex-col gap-1">
                    <IconButton label="Subir" onClick={() => void move(index, -1)} disabled={isPending('reorder') || index === 0}>
                      <ArrowUpIcon className="size-4" />
                    </IconButton>
                    <IconButton label="Bajar" onClick={() => void move(index, 1)} disabled={isPending('reorder') || index === visible.length - 1}>
                      <ArrowDownIcon className="size-4" />
                    </IconButton>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </Panel>

        {selected ? (
          <QuestionDetail
            key={selected.id}
            question={selected}
            options={optionsByQuestion.get(selected.id) ?? []}
            votesCast={votesOpen.get(selected.id) ?? 0}
            onEdit={() => setEditing(selected)}
            onDelete={() => setDeleting(selected)}
            onLifecycle={(a) => lifecycle.request(a, selected)}
            onResults={() => setResultsFor(selected.id)}
            onChanged={refreshAll}
          />
        ) : (
          <Panel>
            <p className="text-sm text-neutral-500">Selecciona una pregunta del listado para ver y editar sus opciones.</p>
          </Panel>
        )}
      </div>

      {editing ? (
        <QuestionFormModal
          question={editing === 'new' ? undefined : editing}
          defaultOrder={nextOrder}
          onClose={() => setEditing(null)}
          onSaved={(q) => {
            setEditing(null);
            setSelectedId(q.id);
            setFilter((f) => (f === 'active' || f === q.status ? f : 'active'));
            refreshAll();
          }}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          open
          title="¿Eliminar pregunta en borrador?"
          message={<p>Se eliminará «{deleting.title}» con sus opciones y fotos. Esta acción no se puede deshacer.</p>}
          confirmLabel="Eliminar"
          tone="danger"
          loading={isPending('delete')}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            const paths = (optionsByQuestion.get(deleting.id) ?? []).map((o) => o.image_path).filter((p): p is string => Boolean(p));
            const ok = await run('delete', () => api.deleteQuestion(deleting.id, paths), 'Pregunta eliminada.');
            setDeleting(null);
            if (ok) {
              setSelectedId(null);
              refreshAll();
            }
          }}
        />
      ) : null}

      {lifecycle.dialog}
      {resultsFor ? <QuestionResultsModal questionId={resultsFor} onClose={() => setResultsFor(null)} /> : null}
    </>
  );
}

function QuestionDetail({
  question: q,
  options,
  votesCast,
  onEdit,
  onDelete,
  onLifecycle,
  onResults,
  onChanged,
}: {
  question: QuestionRow;
  options: OptionRow[];
  votesCast: number;
  onEdit: () => void;
  onDelete: () => void;
  onLifecycle: (a: 'open' | 'close' | 'reveal' | 'hide' | 'archive') => void;
  onResults: () => void;
  onChanged: () => void;
}) {
  const isDraft = q.status === 'draft';
  const openWithVotes = q.status === 'open' && votesCast > 0;
  const multi = q.winners_count > 1;
  const candidateCount = options.filter((o) => !o.is_blank).length;
  const hasBlank = options.some((o) => o.is_blank);
  // Misma regla que admin_open_question (la BD la vuelve a verificar).
  const openBlocker = multi
    ? !hasBlank
      ? 'Falta la opción "Voto en blanco": agrégala en la lista de opciones.'
      : candidateCount < 1
        ? 'Agrega al menos 1 candidato además del "Voto en blanco".'
        : null
    : options.length < 2
      ? 'Agrega al menos 2 opciones para poder abrir la votación.'
      : null;
  // Edición de contenido: borrador, o abierta mientras NO tenga votos (la BD lo vuelve a verificar).
  const canEditContent = isDraft || (q.status === 'open' && !openWithVotes);

  return (
    <Panel
      title={
        <span className="flex flex-wrap items-center gap-2">
          <QuestionStatusBadge status={q.status} />
          <WinnersBadge count={q.winners_count} />
          <span className="break-words">{q.title}</span>
        </span>
      }
      actions={
        <>
          {canEditContent ? (
            <Button variant="light" size="sm" icon={<PencilIcon className="size-4" />} onClick={onEdit}>
              Editar
            </Button>
          ) : null}
          {isDraft ? (
            <>
              <Button variant="orange" size="sm" icon={<PlayIcon className="size-4" />} onClick={() => onLifecycle('open')} disabled={openBlocker !== null}>
                Abrir votación
              </Button>
              <Button variant="light" size="sm" icon={<ArchiveIcon className="size-4" />} onClick={() => onLifecycle('archive')}>
                Archivar
              </Button>
              <Button variant="light" size="sm" icon={<TrashIcon className="size-4 text-red-700" />} onClick={onDelete}>
                Eliminar
              </Button>
            </>
          ) : null}
          {q.status === 'open' ? (
            <Button variant="danger" size="sm" icon={<StopIcon className="size-4" />} onClick={() => onLifecycle('close')}>
              Cerrar votación
            </Button>
          ) : null}
          {q.status === 'closed' ? (
            <Button variant="light" size="sm" icon={<ArchiveIcon className="size-4" />} onClick={() => onLifecycle('archive')}>
              Archivar
            </Button>
          ) : null}
          {q.status === 'closed' || q.status === 'archived' ? (
            <Button variant="light" size="sm" onClick={onResults}>
              Ver resultados
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-5">
        {isDraft && openBlocker ? <Notice tone="warning">{openBlocker}</Notice> : null}
        {q.status === 'open' && !openWithVotes ? (
          <Notice tone="warning">Votación abierta sin votos aún: todavía puedes corregir textos y fotos. En cuanto llegue el primer voto, quedará bloqueada.</Notice>
        ) : null}
        {openWithVotes ? (
          <Notice tone="warning">
            Tiene {votesCast} {votesCast === 1 ? 'voto' : 'votos'}: la edición está bloqueada. Si hay un error, ciérrala, archívala y crea una nueva.
          </Notice>
        ) : null}
        {q.status === 'closed' ? (
          <div className="flex items-center justify-between gap-4 rounded-xl bg-neutral-50 p-4 ring-1 ring-neutral-200">
            <div>
              <p className="font-bold">Resultados públicos</p>
              <p className="text-sm text-neutral-600">
                {q.results_visible ? 'Visibles en /resultados y en la proyección.' : 'Ocultos: el público solo ve la participación.'}
              </p>
            </div>
            <Switch checked={q.results_visible} onChange={(v) => onLifecycle(v ? 'reveal' : 'hide')} label="Resultados públicos" />
          </div>
        ) : null}
        {q.status === 'closed' || q.status === 'archived' ? (
          <Notice>Pregunta {q.status === 'closed' ? 'cerrada' : 'archivada'}: solo lectura.</Notice>
        ) : null}

        {q.description ? <p className="text-sm leading-relaxed whitespace-pre-line text-neutral-700">{q.description}</p> : null}

        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 xl:grid-cols-5">
          <Meta label="Ganadores por voto" value={multi ? `${q.winners_count} (hasta ${q.winners_count} candidatos)` : '1'} />
          <Meta label="Tope por grupo" value={q.max_votes_per_group ? `${q.max_votes_per_group} votos` : 'Cupo del grupo'} />
          <Meta label="Votos habilitados" value={q.total_votes_enabled_snapshot?.toString() ?? '—'} />
          <Meta label="Orden" value={String(q.display_order)} />
          <Meta label="Opciones" value={String(options.length)} />
        </dl>

        <div className="space-y-2">
          <h3 className="text-sm font-extrabold tracking-wide text-neutral-600 uppercase">Opciones</h3>
          <OptionsEditor questionId={q.id} winnersCount={q.winners_count} options={options} canEdit={canEditContent} canAddRemove={isDraft} onChanged={onChanged} />
        </div>
      </div>
    </Panel>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-neutral-50 p-3 ring-1 ring-neutral-200">
      <dt className="text-xs font-bold text-neutral-500">{label}</dt>
      <dd className="font-extrabold text-impulso-ink">{value}</dd>
    </div>
  );
}
