import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, FullscreenIcon, LiveIcon } from '@/components/ui/Icons';
import { cn } from '@/lib/cn';
import { useLiveChannel, type LiveEvent, type LiveStatus } from '@/lib/hooks/useLiveChannel';
import { usePolling } from '@/lib/hooks/usePolling';
import { getFloorQueueState, getProjectionState, getResultsSummary } from '@/lib/rpc';
import { supabase } from '@/lib/supabase';
import type { ResultQuestion } from '@/lib/validation/schemas';
import { AgendaScreen, FloorQueueScreen, OpenVoteScreen, ResultsScreen, WaitingScreen } from '../components/ProjectionScreens';
import { ProjectionLayout } from '../layout/ProjectionLayout';

const fetchSummary = () => getResultsSummary();
/** Vista pública de la cola (sin token): nunca incluye datos de sesión. */
const fetchFloor = () => getFloorQueueState(null);

/** 'auto' = votación abierta si existe; si no, pantalla de espera. Otro valor = id de un resultado revelado. */
type Slide = 'auto' | string;

/** Avisos que cambian el modo o el punto activo. */
const PROJECTION_EVENTS = new Set(['projection_state', 'agenda']);
/** Avisos de la cola de la palabra. */
const FLOOR_EVENTS = new Set(['floor_queue', 'floor_settings']);

/**
 * /proyeccion — solo lectura, sin login (cliente público, sin sesión de Auth).
 * Datos: get_projection_state() (modo + punto activo) y get_results_summary() (el servidor
 * nunca envía conteos sin publicar) + Realtime con re-fetch al quedar SUBSCRIBED + polling
 * de respaldo cada 3 s (ambos pausados con la pestaña oculta).
 *
 * mode (v0.9.0), estricto:
 *   agenda      → Orden del día (punto activo o espera limpia), SIN datos de votación.
 *   voting      → votación abierta / resultados revelados / espera.
 *   floor_queue → Orden de la palabra (quién habla + primeros 5 en espera), SIN datos de votación.
 */
export function ProjectionPage() {
  const { data, refresh } = usePolling(fetchSummary, { intervalMs: 3_000 });
  const projection = usePolling(getProjectionState, { intervalMs: 3_000 });
  const floor = usePolling(fetchFloor, { intervalMs: 3_000 });
  const refreshProjection = projection.refresh;
  const refreshFloor = floor.refresh;
  const onSignal = useCallback(
    (reason: 'subscribed' | LiveEvent) => {
      const all = reason === 'subscribed';
      const event = all ? '' : reason.event;
      if (all || PROJECTION_EVENTS.has(event)) void refreshProjection();
      if (all || FLOOR_EVENTS.has(event)) void refreshFloor();
      // Cualquier otro aviso (participación, estado de preguntas…) refresca votaciones.
      if (all || !(PROJECTION_EVENTS.has(event) || FLOOR_EVENTS.has(event))) void refresh();
    },
    [refresh, refreshProjection, refreshFloor],
  );
  const liveStatus = useLiveChannel(supabase, { onSignal });
  // Hasta conocer el modo (primera carga) se trata como Orden del día: nunca se
  // muestra una votación que el operador no haya decidido proyectar.
  const mode = projection.data?.mode ?? 'agenda';
  const showVoting = mode === 'voting';
  const activeItem = projection.data?.active_agenda_item ?? null;

  const [slide, setSlide] = useState<Slide>('auto');
  const questions = useMemo(() => data ?? [], [data]);
  const open = questions.find((q) => q.status === 'open') ?? null;
  const revealed = useMemo(
    () =>
      questions
        .filter((q) => q.status === 'closed' && q.results_visible)
        .sort((a, b) => (a.closed_at ?? '').localeCompare(b.closed_at ?? '')),
    [questions],
  );
  useAutoSwitch(questions, setSlide);

  // Si el resultado elegido se ocultó o archivó, volver a "auto".
  const selected = slide === 'auto' ? null : (revealed.find((q) => q.id === slide) ?? null);
  const current: Slide = selected ? selected.id : 'auto';

  const order: Slide[] = useMemo(() => ['auto', ...revealed.map((q) => q.id)], [revealed]);
  const step = useCallback(
    (delta: 1 | -1) => {
      const i = Math.max(0, order.indexOf(current));
      setSlide(order[(i + delta + order.length) % order.length] ?? 'auto');
    },
    [order, current],
  );

  const voteUrl = `${window.location.host}/votar`;
  let screen;
  let screenKey: string;
  if (mode === 'floor_queue') {
    screen = <FloorQueueScreen state={floor.data ?? null} />;
    screenKey = 'floor';
  } else if (!showVoting) {
    screen = activeItem ? <AgendaScreen item={activeItem} /> : <WaitingScreen />;
    screenKey = `agenda-${activeItem?.id ?? 'none'}`;
  } else if (selected) {
    screen = <ResultsScreen key={selected.id} question={selected} />;
    screenKey = selected.id;
  } else if (open) {
    screen = <OpenVoteScreen question={open} voteUrl={voteUrl} />;
    screenKey = `open-${open.id}`;
  } else {
    screen = <WaitingScreen voteUrl={voteUrl} agendaItem={activeItem} />;
    screenKey = 'waiting';
  }

  return (
    <ProjectionLayout
      overlay={
        <Controls
          status={liveStatus}
          canStep={showVoting && order.length > 1}
          position={showVoting ? `${order.indexOf(current) + 1} / ${order.length}` : ''}
          label={mode === 'floor_queue' ? 'Orden de la palabra' : !showVoting ? 'Orden del día' : selected ? 'Resultado' : open ? 'Votación en vivo' : 'En espera'}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          onLive={() => setSlide('auto')}
        />
      }
    >
      <div key={screenKey} className="size-full animate-[impulso-fade_600ms_ease-out]">
        {screen}
      </div>
    </ProjectionLayout>
  );
}

/**
 * Cambios automáticos de pantalla mientras se proyecta:
 *  - al PUBLICARSE un resultado (oculto → visible) se muestra con su animación de revelación;
 *  - al ABRIRSE una votación nueva se vuelve a la vista en vivo.
 * En la primera carga no se fuerza nada.
 */
function useAutoSwitch(questions: ResultQuestion[], setSlide: (s: Slide) => void) {
  const previous = useRef<Map<string, { status: string; visible: boolean }> | null>(null);
  useEffect(() => {
    if (questions.length === 0 && previous.current === null) return;
    const next = new Map(questions.map((q) => [q.id, { status: q.status, visible: q.results_visible }]));
    const prev = previous.current;
    previous.current = next;
    if (!prev) return;
    for (const q of questions) {
      const before = prev.get(q.id);
      if (q.status === 'open' && before?.status !== 'open') {
        setSlide('auto');
        return;
      }
      if (q.status === 'closed' && q.results_visible && !before?.visible) {
        setSlide(q.id);
        return;
      }
    }
  }, [questions, setSlide]);
}

const STATUS_COPY: Record<LiveStatus, { label: string; dot: string }> = {
  live: { label: 'En vivo', dot: 'bg-emerald-400' },
  connecting: { label: 'Conectando…', dot: 'bg-amber-300' },
  fallback: { label: 'Respaldo (3 s)', dot: 'bg-amber-400' },
};

/** Controles discretos: aparecen al mover el mouse y se ocultan a los 3 s. Teclado: ← → F L. */
function Controls({
  status,
  canStep,
  position,
  label,
  onPrev,
  onNext,
  onLive,
}: {
  status: LiveStatus;
  canStep: boolean;
  position: string;
  label: string;
  onPrev: () => void;
  onNext: () => void;
  onLive: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }, []);

  useEffect(() => {
    const show = () => {
      setVisible(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setVisible(false), 3000);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') onNext();
      else if (e.key === 'ArrowLeft') onPrev();
      else if (e.key.toLowerCase() === 'f') toggleFullscreen();
      else if (e.key.toLowerCase() === 'l') onLive();
      else return;
      show();
    };
    window.addEventListener('mousemove', show);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousemove', show);
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(timer.current);
    };
  }, [onNext, onPrev, onLive, toggleFullscreen]);

  const s = STATUS_COPY[status];
  const btn = 'grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/25 disabled:opacity-30 [&_svg]:size-5';

  return (
    <>
      {/* Indicador permanente y muy sutil del estado de conexión */}
      <span className="absolute right-[1cqw] bottom-[1cqh] flex items-center gap-1.5 text-[0.8cqw] font-semibold text-white/45" role="status">
        <span className={cn('size-[0.6cqw] rounded-full', s.dot)} aria-hidden="true" />
        {s.label}
      </span>

      <div
        className={cn(
          'absolute top-3 right-3 flex items-center gap-2 rounded-full bg-black/70 px-3 py-2 text-sm text-white shadow-card backdrop-blur transition-opacity duration-300',
          visible ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <span className="px-2 font-semibold">
          {label}
          {position ? ` · ${position}` : ''}
        </span>
        <button type="button" className={btn} onClick={onPrev} disabled={!canStep} aria-label="Anterior (←)" title="Anterior (←)">
          <ChevronLeftIcon />
        </button>
        <button type="button" className={btn} onClick={onNext} disabled={!canStep} aria-label="Siguiente (→)" title="Siguiente (→)">
          <ChevronRightIcon />
        </button>
        <button type="button" className={btn} onClick={onLive} aria-label="Volver a la vista en vivo (L)" title="Vista en vivo (L)">
          <LiveIcon />
        </button>
        <button type="button" className={btn} onClick={toggleFullscreen} aria-label="Pantalla completa (F)" title="Pantalla completa (F)">
          <FullscreenIcon />
        </button>
      </div>
    </>
  );
}
