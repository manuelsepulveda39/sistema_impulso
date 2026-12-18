import { Card } from '@/components/ui/Card';
import { LockIcon } from '@/components/ui/Icons';
import { OptionImage } from '@/components/ui/OptionImage';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { cn } from '@/lib/cn';
import type { ResultQuestion } from '@/lib/validation/schemas';

const numberFormat = new Intl.NumberFormat('es-CO');
const pctFormat = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 1 });

function participationText(q: ResultQuestion) {
  const cast = numberFormat.format(q.votes_cast);
  return q.votes_enabled !== null ? `${cast} de ${numberFormat.format(q.votes_enabled)}` : cast;
}

/**
 * Pantalla 4 — Una pregunta en Resultados (ARCHITECTURE.md §7.4).
 * La ocultación la garantiza el SERVIDOR (sin `votes` por opción mientras no se publique);
 * esta vista además nunca dibuja barras por opción si `results_visible` es false.
 */
export function ResultQuestionCard({ question }: { question: ResultQuestion }) {
  const revealed = question.status === 'closed' && question.results_visible;
  const totalOptionVotes = question.options.reduce((sum, o) => sum + (o.votes ?? 0), 0);

  return (
    <Card tone="purple" as="article" className="space-y-4 p-0">
      <header className="space-y-2 rounded-t-3xl bg-impulso-olive px-5 py-4 text-on-olive">
        <StatusBadge question={question} />
        <h2 className="text-lg leading-snug font-extrabold break-words text-shadow-soft">{question.title}</h2>
        {question.description ? (
          <p className="text-sm leading-relaxed whitespace-pre-line break-words text-shadow-soft">{question.description}</p>
        ) : null}
      </header>

      <div className="space-y-4 px-5 pb-5">
        {revealed ? (
          <>
            <ul className="space-y-4">
              {question.options.map((option) => {
                const votes = option.votes ?? 0;
                const share = totalOptionVotes > 0 ? votes / totalOptionVotes : 0;
                return (
                  <li key={option.id} className="flex items-center gap-3">
                    <OptionImage imagePath={option.image_path} alt={`Foto de ${option.label}`} className="size-14" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-bold break-words">{option.label}</span>
                        <span className="shrink-0 text-sm font-extrabold">
                          {numberFormat.format(votes)} <span className="font-semibold text-white/75">· {pctFormat.format(share)}</span>
                        </span>
                      </div>
                      <ProgressBar value={votes} max={totalOptionVotes} label={`${option.label}: ${votes} votos`} />
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="rounded-2xl bg-black/20 px-4 py-3 text-center font-bold">
              {participationText(question)} votos emitidos
            </p>
          </>
        ) : (
          <div className="space-y-3 pt-1">
            <p className="text-center">
              <span className="block font-display text-4xl">{participationText(question)}</span>
              <span className="text-sm font-semibold text-white/85">
                {question.status === 'open' ? 'han votado' : 'votos emitidos'}
              </span>
            </p>
            {question.votes_enabled ? (
              <ProgressBar value={question.votes_cast} max={question.votes_enabled} label="Participación" tone="gold" />
            ) : null}
            <p className="flex items-center justify-center gap-2 text-center text-xs text-white/75">
              <LockIcon className="size-4 shrink-0" />
              {question.status === 'open'
                ? 'Los resultados se revelan cuando se cierre la votación.'
                : 'Votación cerrada. Los resultados aún no han sido publicados.'}
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

function StatusBadge({ question }: { question: ResultQuestion }) {
  const isOpen = question.status === 'open';
  const label = isOpen ? 'Votación abierta' : question.results_visible ? 'Resultados publicados' : 'Cerrada · por publicar';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold uppercase',
        isOpen ? 'bg-impulso-orange text-white' : 'bg-black/25 text-white',
      )}
    >
      {isOpen ? <span className="size-2 animate-pulse rounded-full bg-white" aria-hidden="true" /> : null}
      {label}
    </span>
  );
}
