import { useEffect, useState } from 'react';
import { brandAssets } from '@/assets';
import { optionImageUrl } from '@/lib/storage';
import type { AgendaItem, ResultQuestion } from '@/lib/validation/schemas';

const num = new Intl.NumberFormat('es-CO');
const pct = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 1 });

/**
 * Contraste para video beam: sobre dorado se usa el morado profundo (≈5.7:1, AA) en lugar del
 * blanco de --color-on-gold (≈2.3:1), que se lava con la luz del proyector. El pie de resultados
 * usa el oliva oscuro (blanco ≈4.9:1).
 */

/** Cabecera común: marca a la izquierda, evento a la derecha. */
function StageHeader() {
  return (
    <header className="flex items-center justify-between px-[3cqw] pt-[2.2cqh]">
      <p className="rounded-[1cqw] border-b-[0.5cqh] border-impulso-gold-dark bg-impulso-gold px-[1.6cqw] py-[0.8cqh] font-display text-[1.9cqw] leading-none text-impulso-purple-deep uppercase">
        Sistema IMPULSO
      </p>
      <p className="text-[1.25cqw] font-bold tracking-wide text-white/85 uppercase">Asamblea Nacional de Juventudes Scout</p>
    </header>
  );
}

// ---------------------------------------------------------------------
// 1. En espera
// ---------------------------------------------------------------------
export function WaitingScreen({ voteUrl, agendaItem }: { voteUrl: string; agendaItem?: AgendaItem | null }) {
  const { heroIllustration, logos } = brandAssets;
  return (
    <div className="flex size-full flex-col items-center justify-center gap-[3cqh] px-[6cqw] text-center">
      <img src={heroIllustration.src} alt="" className="h-[30cqh] w-auto object-contain" />
      <h1 className="rounded-[1.4cqw] border-b-[0.9cqh] border-impulso-gold-dark bg-impulso-gold px-[3cqw] py-[1.4cqh] font-display text-[6cqw] leading-none text-impulso-purple-deep uppercase">
        Sistema IMPULSO
      </h1>
      <p className="font-display text-[2.6cqw] uppercase text-shadow-soft">Asamblea Nacional de Juventudes Scout</p>
      {agendaItem ? (
        <p className="max-w-[80cqw] rounded-[1cqw] bg-black/35 px-[2.4cqw] py-[1.4cqh] text-[2.2cqw] leading-snug font-bold">
          <span className="mr-[1cqw] rounded-full bg-impulso-orange px-[1cqw] py-[0.3cqh] text-[1.4cqw] font-extrabold uppercase">En curso</span>
          {agendaItem.title}
        </p>
      ) : null}
      <p className="text-[1.9cqw] font-semibold text-white/85">
        Esperando la próxima votación · ingresa en <span className="font-extrabold text-impulso-gold">{voteUrl}</span>
      </p>
      <div className="mt-[1cqh] flex items-center gap-[3cqw] rounded-[1.4cqw] border-[0.15cqw] border-white/90 px-[3cqw] py-[1.6cqh]">
        <img src={logos.scoutsColombia.src} alt={logos.scoutsColombia.alt} className="h-[9cqh] w-auto" />
        <img src={logos.redJovenes.src} alt={logos.redJovenes.alt} className="h-[9cqh] w-auto" />
        <img src={logos.antioquiaScout.src} alt={logos.antioquiaScout.alt} className="h-[9cqh] w-auto" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// 2. Votación abierta — SOLO participación (cero conteos por opción)
// ---------------------------------------------------------------------
export function OpenVoteScreen({ question, voteUrl }: { question: ResultQuestion; voteUrl: string }) {
  const enabled = question.votes_enabled ?? 0;
  const share = enabled > 0 ? Math.min(1, question.votes_cast / enabled) : 0;
  return (
    <div className="flex size-full flex-col">
      <StageHeader />
      <div className="flex flex-1 flex-col justify-center gap-[3.5cqh] px-[6cqw]">
        <p className="flex items-center gap-[1cqw] self-start rounded-full bg-impulso-orange px-[1.8cqw] py-[0.9cqh] text-[1.8cqw] font-extrabold uppercase text-shadow-soft">
          <span className="size-[1.1cqw] animate-pulse rounded-full bg-white" aria-hidden="true" />
          Votación abierta
        </p>
        <h1 className="line-clamp-3 text-[3.8cqw] leading-[1.12] font-extrabold text-balance break-words text-shadow-soft">{question.title}</h1>

        <div className="flex items-end gap-[2cqw]" aria-live="polite">
          <span className="font-display text-[13cqw] leading-[0.85] tabular-nums">{num.format(question.votes_cast)}</span>
          <span className="pb-[1.2cqh] text-[3.6cqw] leading-tight font-extrabold">
            de {num.format(enabled)}
            <span className="block text-[2.4cqw] font-bold text-white/85">han votado</span>
          </span>
        </div>

        <div className="space-y-[1cqh]">
          <div className="h-[3.2cqh] overflow-hidden rounded-full bg-black/35 ring-[0.2cqw] ring-white/20">
            <div className="h-full rounded-full bg-impulso-gold transition-[width] duration-700 ease-out" style={{ width: `${share * 100}%` }} />
          </div>
          <p className="text-[1.7cqw] font-bold text-white/85">{pct.format(share)} de participación</p>
        </div>
      </div>
      <footer className="bg-black/35 px-[6cqw] py-[2cqh] text-[1.8cqw] font-semibold">
        Vota desde tu celular en <span className="font-extrabold text-impulso-gold">{voteUrl}</span> con el código de tu delegación. Los resultados
        se revelan al cerrar la votación.
      </footer>
    </div>
  );
}

// ---------------------------------------------------------------------
// 3. Resultados revelados (closed + results_visible)
// ---------------------------------------------------------------------
export function ResultsScreen({ question }: { question: ResultQuestion }) {
  const total = question.options.reduce((s, o) => s + (o.votes ?? 0), 0);
  const max = Math.max(1, ...question.options.map((o) => o.votes ?? 0));
  const many = question.options.length > 6;
  const withPhotos = question.options.some((o) => o.image_path);

  // Revelación: las barras arrancan en 0 y crecen al montar (o al cambiar de pregunta).
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setRevealed(true), 150);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="flex size-full flex-col">
      <StageHeader />
      <div className="flex flex-1 flex-col gap-[2.4cqh] px-[5cqw] pt-[2.5cqh] pb-[2cqh]">
        <div className="space-y-[1cqh]">
          <p className="self-start text-[1.6cqw] font-extrabold tracking-wider text-impulso-gold uppercase">Resultados</p>
          <h1 className="line-clamp-2 text-[3cqw] leading-tight font-extrabold text-balance break-words text-shadow-soft">{question.title}</h1>
        </div>

        <ol className={`flex flex-1 flex-col justify-center ${many ? 'gap-[1.2cqh]' : 'gap-[2.2cqh]'}`}>
          {question.options.map((o, index) => {
            const votes = o.votes ?? 0;
            const share = total > 0 ? votes / total : 0;
            const url = optionImageUrl(o.image_path);
            const isTop = votes === max && votes > 0;
            return (
              <li key={o.id} className="flex items-center gap-[1.6cqw]">
                {withPhotos ? (
                  <span className={`${many ? 'size-[6cqh]' : 'size-[10cqh]'} shrink-0 overflow-hidden rounded-[0.8cqw] bg-black/30 ring-[0.2cqw] ring-white/30`}>
                    {url ? <img src={url} alt="" className="size-full object-cover" /> : null}
                  </span>
                ) : null}
                <div className="min-w-0 flex-1 space-y-[0.6cqh]">
                  <div className="flex items-baseline justify-between gap-[2cqw]">
                    <span className={`${many ? 'text-[1.7cqw]' : 'text-[2.2cqw]'} truncate font-extrabold text-shadow-soft`}>{o.label}</span>
                    <span className={`${many ? 'text-[1.7cqw]' : 'text-[2.2cqw]'} shrink-0 font-extrabold tabular-nums`}>
                      {num.format(votes)} <span className="text-white/75">· {pct.format(share)}</span>
                    </span>
                  </div>
                  <div className={`${many ? 'h-[2.2cqh]' : 'h-[3.4cqh]'} overflow-hidden rounded-full bg-black/35`}>
                    <div
                      className={`h-full rounded-full transition-[width] ease-out ${isTop ? 'bg-impulso-orange' : 'bg-impulso-gold'}`}
                      style={{
                        width: revealed ? `${(votes / max) * 100}%` : '0%',
                        transitionDuration: '1400ms',
                        transitionDelay: `${index * 120}ms`,
                      }}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <footer className="flex items-center justify-between bg-impulso-olive-dark px-[5cqw] py-[1.8cqh] text-[2cqw] font-extrabold text-shadow-soft">
        <span>
          {num.format(question.votes_cast)} de {num.format(question.votes_enabled ?? question.votes_cast)} votos emitidos
        </span>
        <span className="text-[1.5cqw] font-bold text-white/85">Votación cerrada · resultados oficiales</span>
      </footer>
    </div>
  );
}
