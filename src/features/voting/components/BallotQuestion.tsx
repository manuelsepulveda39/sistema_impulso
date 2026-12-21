import { useId, useMemo, useState } from 'react';
import { BrandAlert as InlineAlert } from '@/components/brand/BrandAlert';
import { PillButton } from '@/components/brand/Pill';
import { CheckCircleIcon } from '@/components/ui/Icons';
import { Modal } from '@/components/ui/Modal';
import { OptionImage } from '@/components/ui/OptionImage';
import { cn } from '@/lib/cn';
import type { AppError } from '@/lib/errors';
import { errorMessage } from '@/lib/errors';
import type { BallotOption, CastVoteResult, OpenQuestion } from '@/lib/validation/schemas';
import { useCastVote } from '../hooks/useCastVote';
import { sameSelection } from '../pendingVote';
import { OptionCard } from './OptionCard';
import { VoteReceipt } from './VoteReceipt';

interface BallotQuestionProps {
  question: OpenQuestion;
  sessionToken: string;
  /** Cupo del grupo ("Votos Habilitados"); si la pregunta tiene un tope menor se avisa. */
  groupVotesAllowed: number;
  /** Pide al servidor el contexto actualizado (votos restantes, estado de la pregunta). */
  onRefresh: () => void;
  /** La sesión dejó de ser válida en el servidor. */
  onSessionEnded: (error: AppError) => void;
}

type Feedback = { tone: 'error' | 'info'; text: string } | null;

/** Errores definitivos tras los que la selección ya no sirve y conviene recargar la papeleta. */
const RESET_CODES = new Set(['NO_VOTES_REMAINING', 'QUESTION_NOT_OPEN', 'INVALID_OPTION', 'USE_CAST_BALLOT', 'MISSING_BLANK_OPTION']);

/** A partir de cuántos candidatos se ofrece el filtro rápido por nombre. */
const FILTER_THRESHOLD = 8;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/**
 * Pantalla 3 — Papeleta de UNA pregunta (ARCHITECTURE.md §7.3).
 *  - Cada voto del cupo = 1 papeleta, enviada con cast_ballot.
 *  - winners_count = 1: elige una opción (la opción "Voto en blanco", si existe, se envía como []).
 *  - winners_count > 1: multi-selección de hasta X candidatos distintos; el servidor completa
 *    los X − n restantes como voto en blanco. Confirmación obligatoria antes de enviar.
 */
export function BallotQuestion({ question, sessionToken, groupVotesAllowed, onRefresh, onSessionEnded }: BallotQuestionProps) {
  const groupName = useId();
  const winners = question.winners_count;
  const multi = winners > 1;
  const candidates = useMemo(() => question.options.filter((o) => !o.is_blank), [question.options]);
  const blankOption = useMemo(() => question.options.find((o) => o.is_blank) ?? null, [question.options]);

  const { submit, submitting, pending } = useCastVote(sessionToken, question.id);

  // Si hay una papeleta sin confirmar (corte de red / recarga) se restaura EXACTAMENTE su selección.
  const [single, setSingle] = useState<string | null>(() => {
    if (!pending || multi) return null;
    return pending.optionIds[0] ?? blankOption?.id ?? null;
  });
  const [picked, setPicked] = useState<string[]>(() => (pending && multi ? pending.optionIds : []));
  const [allBlank, setAllBlank] = useState(() => Boolean(pending && multi && pending.optionIds.length === 0));
  const [confirming, setConfirming] = useState(false);
  const [filter, setFilter] = useState('');
  const [lastResult, setLastResult] = useState<CastVoteResult | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(() =>
    pending
      ? { tone: 'info', text: 'Tu último voto no alcanzó a confirmarse. Pulsa VOTAR para confirmarlo: es seguro, no se contará dos veces.' }
      : null,
  );

  // El cupo de una pregunta abierta no cambia (grupos congelados, D6) y los votos usados solo
  // crecen: el mínimo entre el contexto (polling) y el último comprobante es siempre el dato vigente.
  const remaining = Math.min(question.votes_remaining, lastResult ? lastResult.votes_remaining : Infinity);
  const used = question.votes_quota - remaining;
  const finished = remaining <= 0;

  /** Papeleta lista para enviar (null = aún no hay una elección deliberada). */
  const ballotIds: string[] | null = multi
    ? picked.length > 0 || allBlank
      ? picked
      : null
    : single === null
      ? null
      : single === blankOption?.id
        ? []
        : [single];
  const blanks = multi ? winners - picked.length : 0;
  const full = multi && picked.length >= winners;
  const switchingAwayFromPending = pending !== null && ballotIds !== null && !sameSelection(pending.optionIds, ballotIds);

  function clearSelection() {
    setSingle(null);
    setPicked([]);
    setAllBlank(false);
    setFilter('');
  }

  function onPickChange() {
    if (feedback?.tone === 'error' && !pending) setFeedback(null);
  }

  function toggleCandidate(id: string) {
    setAllBlank(false);
    setPicked((current) => {
      if (current.includes(id)) return current.filter((x) => x !== id);
      if (current.length >= winners) return current; // cupo de la papeleta lleno
      return [...current, id];
    });
    onPickChange();
  }

  function toggleAllBlank() {
    if (allBlank) {
      setAllBlank(false);
    } else {
      setPicked([]);
      setAllBlank(true);
    }
    onPickChange();
  }

  async function send(optionIds: string[]) {
    setFeedback(null);
    const outcome = await submit(optionIds);
    if (!outcome) return; // doble toque ignorado
    setConfirming(false);

    if (outcome.kind === 'success') {
      setLastResult(outcome.result);
      clearSelection(); // evita reenviar la misma papeleta por accidente
      onRefresh();
      return;
    }

    if (outcome.kind === 'transport-error') {
      setFeedback({
        tone: 'error',
        text: `${errorMessage(outcome.error)} Tu voto pudo no haberse registrado: pulsa VOTAR de nuevo sin cambiar la selección (es seguro, no se contará dos veces).`,
      });
      return;
    }

    const { error } = outcome;
    if (error.endsSession) {
      onSessionEnded(error);
      return;
    }
    setFeedback({ tone: 'error', text: errorMessage(error) });
    if (RESET_CODES.has(error.code)) {
      clearSelection();
      onRefresh();
    }
  }

  function onVote() {
    if (!ballotIds || finished) return;
    if (multi) setConfirming(true);
    else void send(ballotIds);
  }

  const longText = question.title.length + (question.description?.length ?? 0) > 180;
  const visibleCandidates = useMemo(() => {
    const term = normalize(filter.trim());
    return term ? candidates.filter((o) => normalize(o.label).includes(term) || picked.includes(o.id)) : candidates;
  }, [candidates, filter, picked]);
  const pickedOptions = candidates.filter((o) => picked.includes(o.id));

  return (
    <section aria-labelledby={`${groupName}-title`} className="space-y-5 lg:space-y-6">
      {/* Avance del grupo en ESTA pregunta (solo cuando aporta información). */}
      {!finished && (used > 0 || question.votes_quota !== groupVotesAllowed) ? (
        <p aria-live="polite" className="mx-auto w-fit rounded-full border-[1.5px] border-white/70 bg-impulso-purple-dark/70 px-4 py-1.5 text-sm font-semibold">
          {used > 0
            ? `Te quedan ${remaining} de ${plural(question.votes_quota, 'voto', 'votos')}`
            : `En esta pregunta: ${plural(question.votes_quota, 'voto', 'votos')}`}
        </p>
      ) : null}

      {lastResult ? <VoteReceipt result={lastResult} /> : null}

      <p className="text-lg font-bold lg:text-xl">Pregunta:</p>

      {/* Banda verde oliva: en móvil rompe el marco y va de borde a borde de la pantalla. */}
      <div className="text-legible relative left-1/2 w-screen -translate-x-1/2 bg-impulso-olive px-5 py-5 text-white shadow-card lg:static lg:-mx-[4.25rem] lg:w-auto lg:translate-x-0 lg:rounded-2xl lg:px-12 lg:py-7">
        <div className="mx-auto max-w-[30rem] space-y-2 lg:max-w-none">
          <h2 id={`${groupName}-title`} className={cn('leading-snug font-semibold text-balance break-words', longText ? 'text-base lg:text-lg' : 'text-lg lg:text-2xl')}>
            {question.title}
          </h2>
          {question.description ? (
            <p className={cn('leading-relaxed font-normal whitespace-pre-line break-words', longText ? 'text-sm lg:text-base' : 'text-base')}>{question.description}</p>
          ) : null}
          {multi ? (
            <p className="pt-1 text-sm font-bold tracking-wide uppercase lg:text-base">Escoge hasta {plural(winners, 'opción', 'opciones')}</p>
          ) : null}
        </div>
      </div>

      {finished ? (
        <div role="status" className="flex flex-col items-center gap-3 rounded-[24px] border-2 border-impulso-lime bg-impulso-purple-dark px-5 py-6 motion-safe:animate-rise">
          <CheckCircleIcon className="size-12 text-impulso-lime" />
          <p className="text-xl font-extrabold">¡Participación completa!</p>
          <p className="text-sm leading-relaxed text-white/85">
            Tu grupo usó sus {plural(question.votes_quota, 'voto', 'votos')} en esta pregunta. Los resultados se publicarán
            cuando la mesa cierre la votación.
          </p>
        </div>
      ) : multi ? (
        <fieldset className="space-y-4" disabled={submitting}>
          <legend className="sr-only">Escoge hasta {plural(winners, 'candidato', 'candidatos')}</legend>

          {/* Contador dinámico de la papeleta */}
          <div aria-live="polite" className="sticky top-2 z-20 mx-auto flex w-fit flex-wrap items-center justify-center gap-x-2 rounded-full border-[1.5px] border-white/80 bg-impulso-purple-dark/95 px-4 py-2 text-sm font-semibold shadow-float backdrop-blur-sm lg:text-base">
            <span>
              <strong className="font-extrabold tabular-nums">{picked.length}</strong> de {winners} elegidas
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-white/85">
              <strong className="font-extrabold tabular-nums">{blanks}</strong> en blanco
            </span>
          </div>

          {candidates.length >= FILTER_THRESHOLD ? (
            <label className="block">
              <span className="sr-only">Buscar candidato por nombre</span>
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Buscar candidato…"
                autoComplete="off"
                className="min-h-12 w-full rounded-full border-[1.5px] border-white/70 bg-impulso-purple-dark/60 px-5 text-base text-white placeholder:text-white/60 placeholder:italic focus:border-white focus:outline-none"
              />
            </label>
          ) : null}

          {full ? (
            <p role="status" className="text-center text-sm font-medium text-white/90">
              Ya elegiste {winners} de {winners}. Desmarca una para cambiar.
            </p>
          ) : null}

          <div className={cn('grid gap-3.5 px-1', candidates.length >= 4 && 'lg:grid-cols-2 lg:gap-4')}>
            {visibleCandidates.map((option) => (
              <OptionCard
                key={option.id}
                type="checkbox"
                option={option}
                name={groupName}
                checked={picked.includes(option.id)}
                blocked={full}
                disabled={submitting}
                onSelect={toggleCandidate}
              />
            ))}
            {visibleCandidates.length === 0 ? (
              <p className="text-center text-sm text-white/80 lg:col-span-2">Ningún candidato coincide con «{filter}».</p>
            ) : null}
          </div>

          <BlankPanel
            option={blankOption}
            blanks={blanks}
            winners={winners}
            allBlank={allBlank}
            disabled={submitting}
            onToggle={toggleAllBlank}
          />
        </fieldset>
      ) : (
        <fieldset className="space-y-3" disabled={submitting}>
          <legend className="mb-3 w-full text-sm text-white/85">
            Elige <strong className="font-semibold">una</strong> opción y pulsa VOTAR{used > 0 ? ' (puedes repetir opción o elegir otra)' : ''}.
          </legend>
          <div className={cn('grid gap-3.5 px-1', question.options.length >= 4 && 'lg:grid-cols-2 lg:gap-4')}>
            {question.options.map((option) => (
              <OptionCard
                key={option.id}
                option={option}
                name={groupName}
                checked={single === option.id}
                disabled={submitting}
                onSelect={(id) => {
                  setSingle(id);
                  onPickChange();
                }}
              />
            ))}
          </div>
        </fieldset>
      )}

      {switchingAwayFromPending ? (
        <InlineAlert tone="info">
          Cambiaste la selección respecto al voto sin confirmar. Si ese voto sí llegó al servidor, este contará como un voto
          adicional.
        </InlineAlert>
      ) : null}

      {feedback ? <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert> : null}

      {!finished ? (
        <div className="space-y-2">
          <PillButton
            tone="orange"
            size="xl"
            className="w-full lg:mx-auto lg:flex lg:max-w-md"
            onClick={onVote}
            disabled={!ballotIds}
            loading={submitting && !confirming}
            loadingText="Enviando…"
          >
            Votar
          </PillButton>
          {multi && !ballotIds ? (
            <p className="text-center text-xs text-white/75">Marca al menos un candidato o elige «Votar todo en blanco».</p>
          ) : null}
        </div>
      ) : null}

      {multi ? (
        <Modal
          open={confirming}
          title="Confirma tu voto"
          onClose={() => {
            if (!submitting) setConfirming(false);
          }}
          actions={
            <>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={submitting}
                className="press min-h-12 rounded-full border-2 border-white/80 px-5 font-bold text-white disabled:opacity-60"
              >
                Volver a revisar
              </button>
              <PillButton tone="orange" onClick={() => ballotIds && void send(ballotIds)} loading={submitting} loadingText="Enviando…">
                Confirmar voto
              </PillButton>
            </>
          }
        >
          <p className="mb-3 text-sm text-white/80">
            Voto {used + 1} de {question.votes_quota} · {question.title}
          </p>
          {pickedOptions.length > 0 ? (
            <ul className="space-y-2">
              {pickedOptions.map((o) => (
                <li key={o.id} className="flex items-center gap-2.5 rounded-2xl bg-impulso-lime/90 px-3 py-2 font-bold text-white">
                  <CheckCircleIcon className="size-5 shrink-0" />
                  <span className="text-legible break-words">{o.label}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {blanks > 0 ? (
            <p className="mt-2 rounded-2xl border-2 border-white/70 px-3 py-2 font-bold">
              {blanks} {blanks === 1 ? 'Voto en blanco' : 'Votos en blanco'}
            </p>
          ) : null}
          <p className="mt-3 text-xs text-white/70">Al confirmar, esta papeleta no se puede modificar.</p>
        </Modal>
      ) : null}
    </section>
  );
}

interface BlankPanelProps {
  option: BallotOption | null;
  blanks: number;
  winners: number;
  allBlank: boolean;
  disabled: boolean;
  onToggle: () => void;
}

/** "Voto en blanco" en multi-ganador: muestra los blancos automáticos y permite votar todo en blanco. */
function BlankPanel({ option, blanks, winners, allBlank, disabled, onToggle }: BlankPanelProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[24px] border-2 border-dashed border-white/80 bg-impulso-purple-dark/80 px-4 py-3.5 lg:flex-nowrap">
      {option?.image_path ? <OptionImage imagePath={option.image_path} alt="" className="size-12 ring-2 ring-white/60" /> : null}
      <div className="min-w-0 flex-1">
        <p className="font-bold">{option?.label ?? 'Voto en blanco'}</p>
        <p className="text-sm text-white/85">
          {blanks > 0
            ? `${plural(blanks, 'voto', 'votos')} en blanco ${blanks === 1 ? 'automático' : 'automáticos'}`
            : 'Sin votos en blanco en esta papeleta'}
        </p>
      </div>
      <button
        type="button"
        aria-pressed={allBlank}
        onClick={onToggle}
        disabled={disabled}
        className={cn(
          'press min-h-11 w-full rounded-full border-2 border-white px-4 text-sm font-bold sm:w-auto',
          allBlank ? 'bg-white text-impulso-purple-dark' : 'text-white hover:bg-white/10',
        )}
      >
        {allBlank ? `✓ Todo en blanco (${winners})` : 'Votar todo en blanco'}
      </button>
    </div>
  );
}
