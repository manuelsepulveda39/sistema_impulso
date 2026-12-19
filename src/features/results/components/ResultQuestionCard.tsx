import { DarkCard } from '@/components/brand/VoterScreen';
import { ImagePlaceholderIcon, LockIcon } from '@/components/ui/Icons';
import { OptionImage } from '@/components/ui/OptionImage';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { cn } from '@/lib/cn';
import type { ResultQuestion } from '@/lib/validation/schemas';

const numberFormat = new Intl.NumberFormat('es-CO');

/**
 * Pantalla 4 — Una pregunta en Resultados (ARCHITECTURE.md §7.4).
 * La ocultación la garantiza el SERVIDOR (sin `votes` por opción mientras no se publique);
 * esta vista además nunca dibuja opciones ni conteos si no está cerrada y publicada.
 */
export function ResultQuestionCard({ question, large = false }: { question: ResultQuestion; large?: boolean }) {
  const revealed = question.status === 'closed' && question.results_visible;
  const totalOptionVotes = question.options.reduce((sum, o) => sum + (o.votes ?? 0), 0);
  const anyImage = question.options.some((o) => o.image_path);
  const cast = numberFormat.format(question.votes_cast);
  const enabled = question.votes_enabled !== null ? numberFormat.format(question.votes_enabled) : null;
  const photo = large ? 'size-[5.5rem]' : 'size-[4.4rem]';

  return (
    <DarkCard as="article" className="space-y-5 lg:p-7">
      <header className="space-y-2.5">
        <StatusBadge question={question} />
        <h2 className="text-left text-lg leading-snug font-semibold break-words lg:text-xl">{question.title}</h2>
      </header>

      {revealed ? (
        <>
          <ul className="space-y-4">
            {question.options.map((option) => {
              const votes = option.votes ?? 0;
              return (
                <li key={option.id} className="flex items-center gap-3.5">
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
                      <span className="font-medium break-words">{option.label}</span>
                      <span className="shrink-0 font-bold tabular-nums">
                        {numberFormat.format(votes)} {votes === 1 ? 'voto' : 'votos'}
                      </span>
                    </div>
                    <ProgressBar value={votes} max={totalOptionVotes} label={`${option.label}: ${votes} votos`} tone="lime" className="h-3.5 bg-white/20" />
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-white/20 pt-4 text-center text-base">
            <strong className="font-extrabold">{cast}</strong>
            {enabled ? ` de ${enabled}` : ''} votos emitidos
          </p>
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
