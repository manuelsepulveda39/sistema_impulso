import { useId, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { BallotBoxIcon, ChartIcon, CheckCircleIcon } from '@/components/ui/Icons';
import { InlineAlert } from '@/components/ui/StateMessage';
import type { AppError } from '@/lib/errors';
import { errorMessage } from '@/lib/errors';
import type { CastVoteResult, OpenQuestion } from '@/lib/validation/schemas';
import { useCastVote } from '../hooks/useCastVote';
import { OptionCard } from './OptionCard';
import { VoteReceipt } from './VoteReceipt';

interface BallotQuestionProps {
  question: OpenQuestion;
  sessionToken: string;
  /** Pide al servidor el contexto actualizado (votos restantes, estado de la pregunta). */
  onRefresh: () => void;
  /** La sesión dejó de ser válida en el servidor. */
  onSessionEnded: (error: AppError) => void;
}

type Feedback = { tone: 'error' | 'info'; text: string } | null;

/** Pantalla 3 — Papeleta de UNA pregunta, multi-voto 1 por 1 (ARCHITECTURE.md §7.3). */
export function BallotQuestion({ question, sessionToken, onRefresh, onSessionEnded }: BallotQuestionProps) {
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

  return (
    <section aria-labelledby={`${groupName}-title`} className="space-y-4">
      {/* Pregunta (puede ser extensa: sin altura fija, rompe palabras largas) */}
      <Card tone="olive" as="article" className="space-y-2">
        <p className="text-xs font-bold tracking-wider uppercase opacity-90">Pregunta</p>
        <h2 id={`${groupName}-title`} className="text-xl leading-snug font-extrabold break-words text-shadow-soft">
          {question.title}
        </h2>
        {question.description ? (
          <p className="text-base leading-relaxed whitespace-pre-line break-words text-shadow-soft">{question.description}</p>
        ) : null}
      </Card>

      <div className="flex items-center justify-between gap-3 rounded-2xl bg-black/20 px-4 py-3" aria-live="polite">
        <span className="text-sm font-semibold">Votos en esta pregunta</span>
        <span className="font-display text-lg">
          {remaining} <span className="text-sm font-sans font-bold text-white/75">de {question.votes_quota} disponibles</span>
        </span>
      </div>

      {lastResult ? <VoteReceipt result={lastResult} /> : null}

      {finished ? (
        <div role="status" className="flex flex-col items-center gap-3 rounded-3xl bg-black/20 px-5 py-6 text-center">
          <CheckCircleIcon className="size-12 text-impulso-gold" />
          <p className="font-display text-lg uppercase">¡Participación completa!</p>
          <p className="text-sm leading-relaxed text-white/85">
            Tu grupo usó sus {question.votes_quota} {question.votes_quota === 1 ? 'voto' : 'votos'} en esta pregunta. Los
            resultados se publicarán cuando la mesa cierre la votación.
          </p>
        </div>
      ) : (
        <fieldset className="space-y-3" disabled={submitting}>
          <legend className="mb-2 text-sm font-semibold text-white/85">
            Selecciona <strong>una</strong> opción y pulsa VOTAR{used > 0 ? ' (puedes repetir opción o elegir otra)' : ''}.
          </legend>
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
        <Button
          variant="orange"
          size="xl"
          className="w-full"
          onClick={onVote}
          disabled={!selected}
          loading={submitting}
          loadingText="Enviando voto…"
          icon={<BallotBoxIcon className="size-7" />}
        >
          Votar
        </Button>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <ButtonLink to="/" variant="outline" size="md">
          Regresar
        </ButtonLink>
        <ButtonLink to="/resultados" variant="gold" size="md" icon={<ChartIcon className="size-5" />}>
          Resultados
        </ButtonLink>
      </div>
    </section>
  );
}
