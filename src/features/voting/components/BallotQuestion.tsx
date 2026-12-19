import { useId, useState } from 'react';
import { BrandAlert as InlineAlert } from '@/components/brand/BrandAlert';
import { PillButton } from '@/components/brand/Pill';
import { CheckCircleIcon } from '@/components/ui/Icons';
import { cn } from '@/lib/cn';
import type { AppError } from '@/lib/errors';
import { errorMessage } from '@/lib/errors';
import type { CastVoteResult, OpenQuestion } from '@/lib/validation/schemas';
import { useCastVote } from '../hooks/useCastVote';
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

/** Pantalla 3 — Papeleta de UNA pregunta, multi-voto 1 por 1 (ARCHITECTURE.md §7.3). */
export function BallotQuestion({ question, sessionToken, groupVotesAllowed, onRefresh, onSessionEnded }: BallotQuestionProps) {
  const groupName = useId();
  const { submit, submitting, pending } = useCastVote(sessionToken, question.id);
  // Si hay un voto sin confirmar (corte de red / recarga), se preselecciona su opción.
  const [selected, setSelected] = useState<string | null>(() => pending?.optionId ?? null);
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
  const switchingAwayFromPending = pending !== null && selected !== null && selected !== pending.optionId;

  async function onVote() {
    if (!selected || finished) return;
    setFeedback(null);
    const outcome = await submit(selected);
    if (!outcome) return; // doble toque ignorado

    if (outcome.kind === 'success') {
      setLastResult(outcome.result);
      setSelected(null); // evita reenviar la misma opción por accidente
      onRefresh();
      return;
    }

    if (outcome.kind === 'transport-error') {
      setFeedback({
        tone: 'error',
        text: `${errorMessage(outcome.error)} Tu voto pudo no haberse registrado: pulsa VOTAR de nuevo sin cambiar la opción (es seguro, no se contará dos veces).`,
      });
      return;
    }

    const { error } = outcome;
    if (error.endsSession) {
      onSessionEnded(error);
      return;
    }
    setFeedback({ tone: 'error', text: errorMessage(error) });
    if (error.code === 'NO_VOTES_REMAINING' || error.code === 'QUESTION_NOT_OPEN' || error.code === 'INVALID_OPTION') {
      setSelected(null);
      onRefresh();
    }
  }

  const longText = question.title.length + (question.description?.length ?? 0) > 180;
  const manyOptions = question.options.length >= 4;

  return (
    <section aria-labelledby={`${groupName}-title`} className="space-y-5 lg:space-y-6">
      {/* Avance del grupo en ESTA pregunta (solo cuando aporta información). */}
      {!finished && (used > 0 || question.votes_quota !== groupVotesAllowed) ? (
        <p aria-live="polite" className="mx-auto w-fit rounded-full border-[1.5px] border-white/70 bg-impulso-purple-dark/70 px-4 py-1.5 text-sm font-semibold">
          {used > 0
            ? `Te quedan ${remaining} de ${question.votes_quota} ${question.votes_quota === 1 ? 'voto' : 'votos'}`
            : `En esta pregunta: ${question.votes_quota} ${question.votes_quota === 1 ? 'voto' : 'votos'}`}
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
        </div>
      </div>

      {finished ? (
        <div role="status" className="flex flex-col items-center gap-3 rounded-[24px] border-2 border-impulso-lime bg-impulso-purple-dark px-5 py-6 motion-safe:animate-rise">
          <CheckCircleIcon className="size-12 text-impulso-lime" />
          <p className="text-xl font-extrabold">¡Participación completa!</p>
          <p className="text-sm leading-relaxed text-white/85">
            Tu grupo usó sus {question.votes_quota} {question.votes_quota === 1 ? 'voto' : 'votos'} en esta pregunta. Los
            resultados se publicarán cuando la mesa cierre la votación.
          </p>
        </div>
      ) : (
        <fieldset className="space-y-3" disabled={submitting}>
          <legend className="mb-3 w-full text-sm text-white/85">
            Elige <strong className="font-semibold">una</strong> opción y pulsa VOTAR{used > 0 ? ' (puedes repetir opción o elegir otra)' : ''}.
          </legend>
          <div className={cn('grid gap-3.5 px-1', manyOptions && 'lg:grid-cols-2 lg:gap-4')}>
            {question.options.map((option) => (
              <OptionCard
                key={option.id}
                option={option}
                name={groupName}
                checked={selected === option.id}
                disabled={submitting}
                onSelect={(id) => {
                  setSelected(id);
                  if (feedback?.tone === 'error' && !pending) setFeedback(null);
                }}
              />
            ))}
          </div>
        </fieldset>
      )}

      {switchingAwayFromPending ? (
        <InlineAlert tone="info">
          Cambiaste de opción respecto al voto sin confirmar. Si ese voto sí llegó al servidor, este contará como un voto
          adicional.
        </InlineAlert>
      ) : null}

      {feedback ? <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert> : null}

      {!finished ? (
        <PillButton
          tone="orange"
          size="xl"
          className="w-full lg:mx-auto lg:flex lg:max-w-md"
          onClick={onVote}
          disabled={!selected}
          loading={submitting}
          loadingText="Enviando…"
        >
          Votar
        </PillButton>
      ) : null}
    </section>
  );
}
