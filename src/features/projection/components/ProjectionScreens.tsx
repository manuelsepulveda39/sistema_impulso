import { useEffect, useState } from 'react';
import { brandAssets } from '@/assets';
import { optionPercent, selectionsTotal, splitOptions } from '@/lib/results';
import { optionImageUrl } from '@/lib/storage';
import type { AgendaItem, FloorQueueState, ResultOption, ResultQuestion } from '@/lib/validation/schemas';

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
      <p className="text-[1.25cqw] font-bold tracking-wide text-white/85 uppercase">Asamblea Nacional Rover</p>
    </header>
  );
}

// ---------------------------------------------------------------------
// 1. En espera
// ---------------------------------------------------------------------
/**
 * Identidad + logos. `voteUrl` presente → modo Votaciones (invita a ingresar el código);
 * sin `voteUrl` → espera limpia del modo Orden del día (no menciona votaciones).
 */
export function WaitingScreen({ voteUrl, agendaItem }: { voteUrl?: string; agendaItem?: AgendaItem | null }) {
  const { heroIllustration, logos } = brandAssets;
  return (
    <div className="flex size-full flex-col items-center justify-center gap-[3cqh] px-[6cqw] text-center">
      <img src={heroIllustration.src} alt="" className="h-[30cqh] w-auto object-contain" />
      <h1 className="rounded-[1.4cqw] border-b-[0.9cqh] border-impulso-gold-dark bg-impulso-gold px-[3cqw] py-[1.4cqh] font-display text-[6cqw] leading-none text-impulso-purple-deep uppercase">
        Sistema IMPULSO
      </h1>
      <p className="font-display text-[2.6cqw] uppercase text-shadow-soft">Asamblea Nacional Rover</p>
      {agendaItem ? (
        <p className="max-w-[80cqw] rounded-[1cqw] bg-black/35 px-[2.4cqw] py-[1.4cqh] text-[2.2cqw] leading-snug font-bold">
          <span className="mr-[1cqw] rounded-full bg-impulso-orange px-[1cqw] py-[0.3cqh] text-[1.4cqw] font-extrabold uppercase">En curso</span>
          {agendaItem.title}
        </p>
      ) : null}
      {voteUrl ? (
        <p className="text-[1.9cqw] font-semibold text-white/85">
          Esperando la próxima votación · ingresa en <span className="font-extrabold text-impulso-gold">{voteUrl}</span>
        </p>
      ) : null}
      <div className="mt-[1cqh] flex items-center gap-[3cqw] rounded-[1.4cqw] border-[0.15cqw] border-white/90 px-[3cqw] py-[1.6cqh]">
        <img src={logos.scoutsColombia.src} alt={logos.scoutsColombia.alt} className="h-[9cqh] w-auto" />
        <img src={logos.redJovenes.src} alt={logos.redJovenes.alt} className="h-[9cqh] w-auto" />
        <img src={logos.antioquiaScout.src} alt={logos.antioquiaScout.alt} className="h-[9cqh] w-auto" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Orden del día (show_voting = false): punto activo en tipografía gigante.
// NUNCA muestra preguntas, contadores ni resultados.
// ---------------------------------------------------------------------
export function AgendaScreen({ item }: { item: AgendaItem }) {
  const { logos } = brandAssets;
  return (
    <div className="flex size-full flex-col">
      <StageHeader />
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-[3cqh] px-[6cqw]">
        <div className="flex flex-wrap items-center gap-[1.4cqw]">
          <p className="font-display text-[2.2cqw] tracking-wide text-impulso-gold uppercase text-shadow-soft">Orden del día</p>
          <p className="flex items-center gap-[0.9cqw] rounded-full bg-impulso-orange px-[1.8cqw] py-[0.9cqh] text-[1.8cqw] font-extrabold uppercase text-shadow-soft">
            <span className="size-[1cqw] animate-pulse rounded-full bg-white" aria-hidden="true" />
            En curso
          </p>
          {item.start_label ? (
            <p className="rounded-full border-[0.2cqw] border-white/80 px-[1.6cqw] py-[0.8cqh] text-[1.8cqw] font-extrabold">{item.start_label}</p>
          ) : null}
        </div>
        <h1 className="line-clamp-3 text-[5.4cqw] leading-[1.08] font-extrabold text-balance break-words text-shadow-soft">{item.title}</h1>
        {item.description ? (
          <p className="line-clamp-4 max-w-[80cqw] rounded-[1.2cqw] border-[0.15cqw] border-white/40 bg-impulso-purple-dark/80 px-[2.2cqw] py-[2cqh] text-[2.3cqw] leading-snug font-semibold whitespace-pre-line text-white/95">
            {item.description}
          </p>
        ) : null}
      </div>
      <div className="flex items-center justify-center gap-[3cqw] pb-[3cqh]">
        <img src={logos.scoutsColombia.src} alt={logos.scoutsColombia.alt} className="h-[7cqh] w-auto" />
        <img src={logos.redJovenes.src} alt={logos.redJovenes.alt} className="h-[6cqh] w-auto" />
        <img src={logos.antioquiaScout.src} alt={logos.antioquiaScout.alt} className="h-[7cqh] w-auto" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Orden de la palabra (mode = 'floor_queue'): quién habla + primeros 5 en espera.
// NUNCA muestra preguntas, contadores ni resultados de votaciones.
// ---------------------------------------------------------------------
const FLOOR_VISIBLE = 5;

export function FloorQueueScreen({ state }: { state: FloorQueueState | null }) {
  const speaking = state?.speaking ?? null;
  const waiting = [...(state?.queue ?? [])].sort((a, b) => a.queue_seq - b.queue_seq);
  const visible = waiting.slice(0, FLOOR_VISIBLE);
  const waitingCount = Math.max(state?.waiting_count ?? 0, waiting.length);
  const more = waitingCount - visible.length;
  const isOpen = state?.is_open ?? false;

  return (
    <div className="flex size-full flex-col">
      <StageHeader />
      <div className="flex min-h-0 flex-1 flex-col gap-[2cqh] px-[5cqw] pt-[1.6cqh] pb-[3.5cqh]">
        <div className="flex items-center gap-[1.4cqw]">
          <p className="font-display text-[2.4cqw] tracking-wide text-impulso-gold uppercase text-shadow-soft">Orden de la palabra</p>
          {state ? (
            <p
              className={
                isOpen
                  ? 'rounded-full border-[0.15cqw] border-impulso-lime px-[1.2cqw] py-[0.5cqh] text-[1.2cqw] font-extrabold text-impulso-lime uppercase'
                  : 'rounded-full border-[0.15cqw] border-white/50 px-[1.2cqw] py-[0.5cqh] text-[1.2cqw] font-extrabold text-white/70 uppercase'
              }
            >
              {isOpen ? 'Abierta' : 'Cerrada'}
            </p>
          ) : null}
        </div>

        {/* En el micrófono */}
        <section
          aria-label="En el micrófono ahora"
          className={
            speaking
              ? 'shrink-0 rounded-[1.6cqw] border-[0.3cqw] border-impulso-orange bg-impulso-purple-dark/90 px-[3cqw] py-[2.2cqh] shadow-card'
              : 'shrink-0 rounded-[1.6cqw] border-[0.2cqw] border-dashed border-white/40 bg-black/20 px-[3cqw] py-[2.2cqh]'
          }
        >
          <p className="flex items-center gap-[0.9cqw] text-[1.6cqw] font-extrabold tracking-wide text-impulso-gold uppercase">
            {speaking ? <span className="size-[1.1cqw] animate-pulse rounded-full bg-impulso-orange" aria-hidden="true" /> : null}
            {speaking ? 'En el micrófono ahora' : 'Micrófono disponible'}
          </p>
          <p
            className={
              speaking
                ? 'mt-[0.6cqh] line-clamp-2 pb-[0.4cqh] text-[4.4cqw] leading-[1.15] font-extrabold break-words text-white text-shadow-soft'
                : 'mt-[1cqh] text-[2.6cqw] font-bold text-white/70'
            }
          >
            {speaking ? speaking.group_name : 'Esperando al siguiente grupo'}
          </p>
        </section>

        {/* En espera */}
        <section aria-label="En espera" className="flex min-h-0 flex-1 flex-col gap-[1.2cqh]">
          <p className="shrink-0 text-[1.5cqw] font-extrabold tracking-wide text-white/80 uppercase">En espera</p>
          {visible.length === 0 ? (
            <p className="grid flex-1 place-items-center rounded-[1.4cqw] bg-black/20 text-[2.4cqw] font-bold text-white/75">
              {speaking ? 'No hay más grupos en espera' : 'Nadie ha pedido la palabra aún'}
            </p>
          ) : (
            <ol className="flex min-h-0 flex-col gap-[1cqh] overflow-hidden">
              {visible.map((r, i) => (
                <li key={r.queue_seq} className="flex shrink-0 items-center gap-[1.8cqw] rounded-[1.2cqw] bg-[#461472] px-[2cqw] py-[0.9cqh] shadow-card">
                  <span className="w-[4.5cqw] font-display text-[2.5cqw] leading-none text-impulso-gold">#{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-[2.3cqw] leading-tight font-extrabold text-white">{r.group_name}</span>
                </li>
              ))}
            </ol>
          )}
          {more > 0 ? (
            <p className="shrink-0 text-center text-[1.9cqw] font-extrabold text-impulso-gold">+ {num.format(more)} más en espera</p>
          ) : null}
        </section>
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
        <div className="flex flex-wrap items-center gap-[1.2cqw]">
          <p className="flex items-center gap-[1cqw] rounded-full bg-impulso-orange px-[1.8cqw] py-[0.9cqh] text-[1.8cqw] font-extrabold uppercase text-shadow-soft">
            <span className="size-[1.1cqw] animate-pulse rounded-full bg-white" aria-hidden="true" />
            Votación abierta
          </p>
          {question.winners_count > 1 ? (
            <p className="rounded-full border-[0.2cqw] border-white/80 px-[1.6cqw] py-[0.8cqh] text-[1.7cqw] font-extrabold uppercase">
              Elección de {question.winners_count} ganadores
            </p>
          ) : null}
        </div>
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
/** Densidad según cantidad de opciones: 1 columna (≤ 6), 2 (7–14), 3 compactas (15+). */
function densityFor(count: number) {
  if (count >= 15) return { cols: 3, text: 'text-[1.2cqw]', bar: 'h-[1.3cqh]', photo: 'size-[4.6cqh]', gap: 'gap-x-[2.2cqw] gap-y-[0.9cqh]' } as const;
  if (count >= 7) return { cols: 2, text: 'text-[1.55cqw]', bar: 'h-[1.8cqh]', photo: 'size-[6cqh]', gap: 'gap-x-[3cqw] gap-y-[1.2cqh]' } as const;
  return { cols: 1, text: 'text-[2.2cqw]', bar: 'h-[3.4cqh]', photo: 'size-[10cqh]', gap: 'gap-[2.2cqh]' } as const;
}

type Density = ReturnType<typeof densityFor>;

export function ResultsScreen({ question }: { question: ResultQuestion }) {
  const multi = question.winners_count > 1;
  const { candidates, blank } = multi ? splitOptions(question.options) : { candidates: question.options, blank: null };
  const density = densityFor(question.options.length);
  const withPhotos = question.options.some((o) => o.image_path);
  const rows = Math.ceil(candidates.length / density.cols);

  // 1 ganador (sin cambios): ancho relativo al líder y % sobre el total.
  // Multi-ganador: candidatos sobre papeletas y blanco sobre selecciones (nunca > 100 %).
  const total = question.options.reduce((s, o) => s + (o.votes ?? 0), 0);
  const max = Math.max(1, ...candidates.map((o) => o.votes ?? 0));
  // Multi-ganador: se resaltan los X más votados (incluye empates en el corte).
  const cutoff = multi ? (candidates[Math.min(question.winners_count, candidates.length) - 1]?.votes ?? 0) : max;
  const measure = (o: ResultOption) => {
    const votes = o.votes ?? 0;
    if (!multi) return { share: total > 0 ? votes / total : 0, width: (votes / max) * 100 };
    const percent = optionPercent(question, o);
    return { share: percent / 100, width: percent };
  };

  // Revelación: las barras arrancan en 0 y crecen al montar (o al cambiar de pregunta).
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setRevealed(true), 150);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="flex size-full flex-col">
      <StageHeader />
      <div className="flex min-h-0 flex-1 flex-col gap-[2cqh] px-[5cqw] pt-[2.2cqh] pb-[1.8cqh]">
        <div className="space-y-[0.8cqh]">
          <p className="flex items-center gap-[1.2cqw] text-[1.6cqw] font-extrabold tracking-wider text-impulso-gold uppercase">
            Resultados
            {multi ? (
              <span className="rounded-full border-[0.15cqw] border-white/70 px-[1cqw] py-[0.3cqh] text-[1.2cqw] text-white">
                {question.winners_count} cupos a elegir
              </span>
            ) : null}
          </p>
          <h1 className={`${density.cols > 1 ? 'line-clamp-1 text-[2.5cqw]' : 'line-clamp-2 text-[3cqw]'} leading-tight font-extrabold text-balance break-words text-shadow-soft`}>
            {question.title}
          </h1>
        </div>

        <ol
          className={`grid min-h-0 flex-1 content-center ${density.gap} ${density.cols > 1 ? 'grid-flow-col' : ''}`}
          style={{
            gridTemplateColumns: `repeat(${density.cols}, minmax(0, 1fr))`,
            gridTemplateRows: density.cols > 1 ? `repeat(${rows}, auto)` : undefined,
          }}
        >
          {candidates.map((o, index) => {
            const votes = o.votes ?? 0;
            const { share, width } = measure(o);
            return (
              <ResultBar
                key={o.id}
                option={o}
                density={density}
                withPhoto={withPhotos}
                share={share}
                width={revealed ? width : 0}
                highlight={votes > 0 && (multi ? votes >= cutoff : votes === max)}
                delay={index * (density.cols > 1 ? 50 : 120)}
              />
            );
          })}
        </ol>

        {blank ? (
          <div className="rounded-[1cqw] border-[0.15cqw] border-dashed border-white/50 bg-black/20 px-[1.6cqw] py-[1cqh]">
            <ul>
              <ResultBar
                option={blank}
                density={densityFor(Math.min(question.options.length, 14))}
                withPhoto={false}
                share={measure(blank).share}
                width={revealed ? measure(blank).width : 0}
                highlight={false}
                delay={candidates.length * 50}
                note={`de ${num.format(selectionsTotal(question))} selecciones`}
                muted
              />
            </ul>
          </div>
        ) : null}
      </div>
      <footer className="flex items-center justify-between bg-impulso-olive-dark px-[5cqw] py-[1.8cqh] text-[2cqw] font-extrabold text-shadow-soft">
        <span>
          {num.format(question.votes_cast)} de {num.format(question.votes_enabled ?? question.votes_cast)} votos emitidos
          {multi ? (
            <span className="ml-[1.4cqw] text-[1.4cqw] font-bold text-white/85">
              · {num.format(selectionsTotal(question))} selecciones ({question.winners_count} por voto)
            </span>
          ) : null}
        </span>
        <span className="text-[1.5cqw] font-bold text-white/85">Votación cerrada · resultados oficiales</span>
      </footer>
    </div>
  );
}

interface ResultBarProps {
  option: ResultOption;
  density: Density;
  withPhoto: boolean;
  share: number;
  /** Ancho de la barra en % (0 antes de la animación de revelado). */
  width: number;
  highlight: boolean;
  delay: number;
  note?: string;
  muted?: boolean;
}

function ResultBar({ option, density, withPhoto, share, width, highlight, delay, note, muted = false }: ResultBarProps) {
  const url = optionImageUrl(option.image_path);
  return (
    <li className="flex min-w-0 items-center gap-[1.2cqw]">
      {withPhoto ? (
        <span className={`${density.photo} shrink-0 overflow-hidden rounded-[0.8cqw] bg-black/30 ring-[0.2cqw] ring-white/30`}>
          {url ? <img src={url} alt="" className="size-full object-cover" /> : null}
        </span>
      ) : null}
      <div className="min-w-0 flex-1 space-y-[0.5cqh]">
        <div className="flex items-baseline justify-between gap-[1.4cqw]">
          <span className={`${density.text} truncate font-extrabold text-shadow-soft`}>
            {option.label}
            {note ? <span className="ml-[0.8cqw] text-[0.75em] font-bold text-white/70">{note}</span> : null}
          </span>
          <span className={`${density.text} shrink-0 font-extrabold tabular-nums`}>
            {num.format(option.votes ?? 0)} <span className="text-white/75">· {pct.format(share)}</span>
          </span>
        </div>
        <div className={`${density.bar} overflow-hidden rounded-full bg-black/35`}>
          <div
            className={`h-full rounded-full transition-[width] ease-out ${muted ? 'bg-white/70' : highlight ? 'bg-impulso-orange' : 'bg-impulso-gold'}`}
            style={{ width: `${Math.min(100, width)}%`, transitionDuration: '1400ms', transitionDelay: `${delay}ms` }}
          />
        </div>
      </div>
    </li>
  );
}
