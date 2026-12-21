import { DarkCard } from '@/components/brand/VoterScreen';
import { ImagePlaceholderIcon, LockIcon } from '@/components/ui/Icons';
import { OptionImage } from '@/components/ui/OptionImage';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { cn } from '@/lib/cn';
import { optionScale, selectionsTotal, splitOptions } from '@/lib/results';
import type { ResultOption, ResultQuestion } from '@/lib/validation/schemas';

const numberFormat = new Intl.NumberFormat('es-CO');

/**
 * Pantalla 4 — Una pregunta en Resultados (ARCHITECTURE.md §7.4).
 * La ocultación la garantiza el SERVIDOR (sin `votes` por opción mientras no se publique);
 * esta vista además nunca dibuja opciones ni conteos si no está cerrada y publicada.
 */
export function ResultQuestionCard({ question, large = false }: { question: ResultQuestion; large?: boolean }) {
  const revealed = question.status === 'closed' && question.results_visible;
  const multi = question.winners_count > 1;
  const anyImage = question.options.some((o) => o.image_path);
  // Multi-ganador: el "Voto en blanco" va aparte, al final, medido contra las selecciones totales.
  const { candidates, blank } = multi ? splitOptions(question.options) : { candidates: question.options, blank: null };
  const selections = numberFormat.format(selectionsTotal(question));
  const cast = numberFormat.format(question.votes_cast);
  const enabled = question.votes_enabled !== null ? numberFormat.format(question.votes_enabled) : null;
  const photo = large ? 'size-[5.5rem]' : 'size-[4.4rem]';

  return (
    <DarkCard as="article" className="space-y-5 lg:p-7">
      <header className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge question={question} />
          {multi ? (
            <span className="inline-flex rounded-full border border-white/50 px-3 py-1 text-xs font-semibold text-white/90">
              {question.winners_count} cupos a elegir
            </span>
          ) : null}
        </div>
        <h2 className="text-left text-lg leading-snug font-semibold break-words lg:text-xl">{question.title}</h2>
      </header>

      {revealed ? (
        <>
          <ul className="space-y-4">
            {candidates.map((option) => (
              <ResultRow key={option.id} option={option} question={question} anyImage={anyImage} photo={photo} />
            ))}
          </ul>
          {blank ? (
            <div className="rounded-2xl border border-dashed border-white/40 bg-white/5 p-3">
              <ul>
                <ResultRow option={blank} question={question} anyImage={anyImage} photo={photo} note={`de ${selections} selecciones totales`} />
              </ul>
            </div>
          ) : null}
          <div className="space-y-1 border-t border-white/20 pt-4 text-center">
            <p className="text-base">
              <strong className="font-extrabold">{cast}</strong>
              {enabled ? ` de ${enabled}` : ''} votos emitidos
            </p>
            {multi ? (
              <p className="text-xs text-white/75">
                {selections} selecciones en total ({question.winners_count} por voto)
              </p>
            ) : null}
          </div>
        </>
      ) : (
        <div className="space-y-3">
          <p className="text-center text-lg">
            <strong className="text-3xl font-extrabold tabular-nums">{cast}</strong>
            {enabled ? <span className="font-semibold"> de {enabled}</span> : null}{' '}
            <span className="font-medium text-white/90">{question.status === 'open' ? 'han votado' : 'votos emitidos'}</span>
          </p>
          {question.votes_enabled ? (
            <ProgressBar value={question.votes_cast} max={question.votes_enabled} label="Participación" tone="lime" className="h-3.5 bg-white/20" />
          ) : null}
          <p className="flex items-center justify-center gap-2 text-center text-xs text-white/75">
            <LockIcon className="size-4 shrink-0" />
            {question.status === 'open'
              ? 'Los resultados se revelan cuando se cierre la votación.'
              : 'Votación cerrada. Los resultados aún no han sido publicados.'}
          </p>
        </div>
      )}
    </DarkCard>
  );
}

interface ResultRowProps {
  option: ResultOption;
  question: ResultQuestion;
  anyImage: boolean;
  photo: string;
  /** Texto pequeño bajo el nombre (p. ej. escala del voto en blanco). */
  note?: string;
}

function ResultRow({ option, question, anyImage, photo, note }: ResultRowProps) {
  const votes = option.votes ?? 0;
  return (
    <li className="flex items-center gap-3.5">
      {anyImage ? (
        option.image_path ? (
          <OptionImage imagePath={option.image_path} alt={`Foto de ${option.label}`} className={cn(photo, 'ring-2 ring-white/25')} />
        ) : (
          <span className={cn(photo, 'grid shrink-0 place-items-center rounded-xl bg-impulso-purple ring-2 ring-impulso-gold/50')} aria-hidden="true">
            <ImagePlaceholderIcon className="size-1/2 text-impulso-gold" />
          </span>
        )
      ) : null}
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0">
            <span className="block font-medium break-words">{option.label}</span>
            {note ? <span className="block text-xs text-white/70">{note}</span> : null}
          </span>
          <span className="shrink-0 font-bold tabular-nums">
            {numberFormat.format(votes)} {votes === 1 ? 'voto' : 'votos'}
          </span>
        </div>
        <ProgressBar
          value={votes}
          max={optionScale(question, option)}
          label={`${option.label}: ${votes} votos`}
          tone="lime"
          className={cn('h-3.5 bg-white/20', option.is_blank && question.winners_count > 1 && 'opacity-80')}
        />
      </div>
    </li>
  );
}

function StatusBadge({ question }: { question: ResultQuestion }) {
  const isOpen = question.status === 'open';
  const label = isOpen ? 'Votación en curso' : question.results_visible ? 'Resultados publicados' : 'Pendiente de publicar';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold',
        isOpen ? 'bg-impulso-orange text-white' : question.results_visible ? 'text-legible bg-impulso-lime text-white' : 'border border-white/50 text-white/90',
      )}
    >
      {isOpen ? <span className="size-2 animate-pulse rounded-full bg-white" aria-hidden="true" /> : null}
      {label}
    </span>
  );
}
