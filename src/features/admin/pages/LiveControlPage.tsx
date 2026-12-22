import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';
import { ArchiveIcon, ExternalIcon, EyeIcon, EyeOffIcon, RefreshIcon, StopIcon } from '@/components/ui/Icons';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/errors';
import { useLiveChannel } from '@/lib/hooks/useLiveChannel';
import { usePolling } from '@/lib/hooks/usePolling';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import * as api from '../api/adminApi';
import type { LiveQuestion, QuestionRow } from '../api/schemas';
import { AdminPageHeader, Notice, Panel, Pill, Switch, WinnersBadge } from '../components/AdminUi';
import { tableClasses as t } from '../components/tableClasses';
import { LiveStatusPill } from '../components/LiveStatusPill';
import { PROJECTION_MODE_LABEL } from '@/lib/validation/schemas';
import { ProjectionModeCard } from '../components/ProjectionModeCard';
import { useProjectionMode } from '../hooks/useProjectionMode';
import { QuestionResultsModal } from '../components/QuestionResultsModal';
import { useQuestionLifecycle } from '../components/useQuestionLifecycle';

const num = new Intl.NumberFormat('es-CO');
const pct = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat('es-CO', { dateStyle: 'short', timeStyle: 'short' });

/** /admin — Control en vivo (vista inicial). Polling 3 s + Realtime con re-fetch al suscribirse. */
export function LiveControlPage() {
  const live = usePolling(api.getLiveParticipation, { intervalMs: 3_000 });
  const questions = usePolling(api.listQuestions, { intervalMs: 5_000 });
  const { refresh: refreshLive } = live;
  const { refresh: refreshQuestions } = questions;
  const projection = useProjectionMode();
  const { refresh: refreshProjection } = projection;

  const refreshAll = useCallback(() => {
    void refreshLive();
    void refreshQuestions();
    void refreshProjection();
  }, [refreshLive, refreshQuestions, refreshProjection]);

  // Re-fetch completo al quedar SUBSCRIBED (arranque en frío, §11) y ante cada aviso.
  const liveStatus = useLiveChannel(supabaseAdmin, { onSignal: refreshAll });
  const lifecycle = useQuestionLifecycle(refreshAll);
  const [resultsFor, setResultsFor] = useState<string | null>(null);

  const openQuestion = live.data?.[0] ?? null;
  const closed = useMemo(
    () =>
      (questions.data ?? [])
        .filter((q) => q.status === 'closed')
        .sort((a, b) => (b.closed_at ?? '').localeCompare(a.closed_at ?? '')),
    [questions.data],
  );

  return (
    <>
      <AdminPageHeader
        title="Control en vivo"
        description="Participación de la votación abierta, cierre y publicación de resultados. Abre esta vista y la proyección al menos 5 minutos antes de cada votación."
        actions={
          <>
            <LiveStatusPill status={liveStatus} />
            <Button variant="light" size="sm" icon={<RefreshIcon className="size-4" />} onClick={refreshAll}>
              Actualizar
            </Button>
            <a
              href="/proyeccion"
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-impulso-purple px-3 text-xs font-extrabold text-white uppercase hover:bg-impulso-purple-dark"
            >
              <ExternalIcon className="size-4" />
              Abrir /proyeccion
            </a>
          </>
        }
      />

      <ProjectionModeCard control={projection} />

      {/* Aviso inteligente (no bloqueante): votación abierta pero la proyección muestra la agenda. */}
      {openQuestion && projection.mode !== null && projection.mode !== 'voting' ? (
        <div role="note" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
          <span>Hay una votación abierta, pero la proyección muestra {PROJECTION_MODE_LABEL[projection.mode]}.</span>
          <Button variant="gold" size="sm" loading={projection.pending} onClick={() => void projection.setMode('voting')}>
            Mostrar votaciones
          </Button>
        </div>
      ) : null}

      {live.error && !live.data ? <Notice tone="error">{errorMessage(live.error)}</Notice> : null}
      {live.loading ? <Spinner label="Cargando participación…" className="text-impulso-purple" /> : null}

      {live.data && !openQuestion ? (
        <Notice>
          No hay ninguna votación abierta. Prepara y abre una desde <Link className="font-bold underline" to="/admin/preguntas">Preguntas y opciones</Link>.
        </Notice>
      ) : null}

      {openQuestion ? (
        <OpenQuestionPanel question={openQuestion} onClose={() => lifecycle.request('close', openQuestion)} />
      ) : null}

      <Panel title="Votaciones cerradas">
        {closed.length === 0 ? (
          <p className="text-sm text-neutral-500">Aún no hay votaciones cerradas.</p>
        ) : (
          <div className={t.wrap}>
            <table className={t.table}>
              <thead>
                <tr>
                  <th className={t.th}>Pregunta</th>
                  <th className={t.th}>Cerrada</th>
                  <th className={t.th}>Resultados públicos</th>
                  <th className={t.th}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {closed.map((q) => (
                  <ClosedRow
                    key={q.id}
                    question={q}
                    onToggle={(visible) => lifecycle.request(visible ? 'reveal' : 'hide', q)}
                    onArchive={() => lifecycle.request('archive', q)}
                    onResults={() => setResultsFor(q.id)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {lifecycle.dialog}
      {resultsFor ? <QuestionResultsModal questionId={resultsFor} onClose={() => setResultsFor(null)} /> : null}
    </>
  );
}

function OpenQuestionPanel({ question, onClose }: { question: LiveQuestion; onClose: () => void }) {
  const [onlyPending, setOnlyPending] = useState(false);
  const enabled = question.votes_enabled ?? 0;
  const share = enabled > 0 ? question.votes_cast / enabled : 0;
  const groupsDone = question.groups.filter((g) => g.votes_used >= g.votes_quota).length;
  const groups = onlyPending ? question.groups.filter((g) => g.votes_used < g.votes_quota) : question.groups;

  return (
    <Panel
      title={
        <span className="flex items-center gap-3">
          <span className="rounded-full bg-impulso-orange px-2.5 py-0.5 text-xs font-extrabold text-white uppercase">Abierta</span>
          <WinnersBadge count={question.winners_count} />
          {question.title}
        </span>
      }
      actions={
        <Button variant="danger" size="sm" icon={<StopIcon className="size-4" />} onClick={onClose}>
          Cerrar votación
        </Button>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_2fr]">
        <div className="space-y-3 rounded-2xl bg-impulso-purple-deep p-6 text-white">
          <p className="text-sm font-semibold text-white/75">
            Votos emitidos{question.winners_count > 1 ? ` (papeletas de ${question.winners_count} selecciones)` : ""}
          </p>
          <p className="font-display text-5xl leading-none">
            {num.format(question.votes_cast)} <span className="text-2xl text-white/70">de {num.format(enabled)}</span>
          </p>
          <ProgressBar value={question.votes_cast} max={enabled || 1} label="Participación" tone="gold" />
          <p className="text-sm text-white/80">
            {pct.format(share)} de participación · {groupsDone} de {question.groups.length} grupos completaron su cupo
          </p>
          {question.opened_at ? <p className="text-xs text-white/55">Abierta: {dateTime.format(new Date(question.opened_at))}</p> : null}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-bold text-neutral-700">Participación por delegación (sin información de opciones)</p>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <Switch checked={onlyPending} onChange={setOnlyPending} label="Mostrar solo pendientes" />
              Solo pendientes
            </label>
          </div>
          <div className={`${t.wrap} max-h-[420px] overflow-y-auto`}>
            <table className={t.table}>
              <thead className="sticky top-0">
                <tr>
                  <th className={t.th}>Grupo</th>
                  <th className={t.th}>Votos</th>
                  <th className={t.th}>Estado</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.id}>
                    <td className={t.td}>{g.name}</td>
                    <td className={`${t.td} w-56`}>
                      <div className="flex items-center gap-3">
                        <span className="w-14 shrink-0 font-bold tabular-nums">
                          {g.votes_used} / {g.votes_quota}
                        </span>
                        <ProgressBar value={g.votes_used} max={g.votes_quota} label={`${g.name}: ${g.votes_used} de ${g.votes_quota}`} tone="olive" className="h-2.5" />
                      </div>
                    </td>
                    <td className={t.td}>
                      {g.votes_used >= g.votes_quota ? (
                        <Pill tone="success">Completo</Pill>
                      ) : g.votes_used > 0 ? (
                        <Pill tone="warning">Parcial</Pill>
                      ) : (
                        <Pill>Sin votar</Pill>
                      )}
                    </td>
                  </tr>
                ))}
                {groups.length === 0 ? (
                  <tr>
                    <td className={t.td} colSpan={3}>
                      {onlyPending ? 'Todos los grupos completaron su cupo.' : 'No hay grupos activos.'}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Panel>
  );
}

function ClosedRow({
  question,
  onToggle,
  onArchive,
  onResults,
}: {
  question: QuestionRow;
  onToggle: (visible: boolean) => void;
  onArchive: () => void;
  onResults: () => void;
}) {
  return (
    <tr>
      <td className={`${t.td} font-semibold`}>{question.title}</td>
      <td className={t.td}>{question.closed_at ? dateTime.format(new Date(question.closed_at)) : '—'}</td>
      <td className={t.td}>
        <span className="flex items-center gap-2">
          <Switch checked={question.results_visible} onChange={onToggle} label={`Resultados públicos de ${question.title}`} />
          {question.results_visible ? <EyeIcon className="size-4 text-emerald-700" /> : <EyeOffIcon className="size-4 text-neutral-500" />}
          <span className="text-xs font-bold text-neutral-600">{question.results_visible ? 'Publicados' : 'Ocultos'}</span>
        </span>
      </td>
      <td className={t.td}>
        <span className="flex gap-2">
          <Button variant="light" size="sm" onClick={onResults}>
            Ver resultados
          </Button>
          <Button variant="light" size="sm" icon={<ArchiveIcon className="size-4" />} onClick={onArchive}>
            Archivar
          </Button>
        </span>
      </td>
    </tr>
  );
}
