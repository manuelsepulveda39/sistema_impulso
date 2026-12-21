import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { BrandHeader } from '@/components/brand/BrandHeader';
import { BrandError, BrandLoading } from '@/components/brand/BrandState';
import { PillLink, TitlePill } from '@/components/brand/Pill';
import { VoterScreen } from '@/components/brand/VoterScreen';
import { ArrowLeftIcon, RefreshIcon } from '@/components/ui/Icons';
import { CodeEntryOverlay } from '@/features/voting/components/CodeEntryOverlay';
import { LeaveSessionButton } from '@/features/voting/components/VoterSessionBar';
import { clearPendingVote } from '@/features/voting/pendingVote';
import { AppError, errorMessage } from '@/lib/errors';
import { usePolling } from '@/lib/hooks/usePolling';
import { cancelMyFloorRequest, getFloorQueueState, requestFloor } from '@/lib/rpc';
import { clearVoterSession, useVoterSession, type VoterSession } from '@/lib/voterSession';
import { FloorQueuePanel } from '../components/FloorQueuePanel';
import { FloorStatusCard } from '../components/FloorStatusCard';
import { clearFloorRequestId, getOrCreateFloorRequestId } from '../pendingFloorRequest';

const timeFormat = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/**
 * /pedir-la-palabra — fila FIFO de intervenciones (ARCHITECTURE.md §7.8).
 * Sin sesión: el mismo velo de código de /votar (la sesión sirve para ambas vistas).
 * Con sesión: polling 6 s (pausado si la pestaña no está visible). Sin WebSockets para votantes.
 */
export function FloorQueuePage() {
  const session = useVoterSession();
  const [notice, setNotice] = useState<string | null>(null);

  const endSession = useCallback((message: string) => {
    setNotice(message);
    clearPendingVote();
    clearFloorRequestId();
    clearVoterSession();
  }, []);

  if (!session) return <CodeEntryOverlay notice={notice} title="Pedir la palabra" />;

  return <FloorQueue key={session.token} session={session} onSessionEnded={endSession} />;
}

function FloorQueue({ session, onSessionEnded }: { session: VoterSession; onSessionEnded: (message: string) => void }) {
  const fetchState = useCallback(() => getFloorQueueState(session.token), [session.token]);
  const { data, error, loading, updatedAt, refresh } = usePolling(fetchState, { intervalMs: 6_000 });
  const [requesting, setRequesting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Sesión expirada / revocada / grupo desactivado → volver limpiamente al campo de código.
  useEffect(() => {
    if (data?.session_valid === false) onSessionEnded(errorMessage(new AppError('INVALID_SESSION')));
  }, [data?.session_valid, onSessionEnded]);

  // El servidor ya no reporta un turno activo (atendido, cancelado por el moderador o fila limpiada):
  // se descarta el id en vuelo para que la próxima solicitud sea un turno nuevo.
  useEffect(() => {
    if (data && !data.my_request && !requesting) clearFloorRequestId();
  }, [data, requesting]);

  async function handleRequest() {
    setActionError(null);
    setRequesting(true);
    const requestId = getOrCreateFloorRequestId(session.token);
    try {
      await requestFloor(session.token, requestId);
      clearFloorRequestId();
      await refresh();
    } catch (err) {
      if (err instanceof AppError && err.endsSession) {
        onSessionEnded(errorMessage(err));
        return;
      }
      if (err instanceof AppError && err.code === 'ALREADY_IN_QUEUE') {
        clearFloorRequestId(); // otro celular del grupo ya pidió: se muestra su turno
        await refresh();
        return;
      }
      // Corte de red sin respuesta: se conserva el id para que el reintento sea idempotente.
      if (!(err instanceof AppError && err.isTransport)) clearFloorRequestId();
      setActionError(errorMessage(err));
      void refresh();
    } finally {
      setRequesting(false);
    }
  }

  async function handleCancel() {
    setActionError(null);
    setCancelling(true);
    try {
      await cancelMyFloorRequest(session.token);
      clearFloorRequestId();
    } catch (err) {
      if (err instanceof AppError && err.endsSession) {
        onSessionEnded(errorMessage(err));
        return;
      }
      setActionError(errorMessage(err));
    } finally {
      setCancelling(false);
      void refresh();
    }
  }

  return (
    <VoterScreen>
      <Link
        to="/"
        className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-full px-2 text-sm font-medium text-white/80 hover:text-white lg:-mb-4"
      >
        <ArrowLeftIcon className="size-4" />
        Inicio
      </Link>

      <div className="flex flex-col items-center gap-5">
        <BrandHeader />
        <TitlePill as="h1">Pedir la palabra</TitlePill>
        <p className="text-center text-white/90">
          Está participando <strong className="text-legible font-bold">{data?.group_name ?? session.groupName}</strong>
        </p>
      </div>

      {loading ? <BrandLoading label="Cargando la fila…" /> : null}
      {!data && error ? <BrandError error={error} onRetry={() => void refresh()} /> : null}

      {data ? (
        <div className="grid w-full gap-5 lg:mx-auto lg:max-w-5xl lg:grid-cols-2 lg:items-start lg:gap-6">
          <FloorStatusCard
            state={data}
            requesting={requesting}
            cancelling={cancelling}
            actionError={actionError}
            onRequest={() => void handleRequest()}
            onCancel={handleCancel}
          />
          <FloorQueuePanel state={data} />
        </div>
      ) : null}

      <div className="flex flex-col items-center gap-1">
        {updatedAt ? (
          <p role="status" className="text-center text-xs text-white/70">
            {error ? 'Sin conexión, mostrando los últimos datos · ' : 'Se actualiza automáticamente · '}
            {timeFormat.format(updatedAt)}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => void refresh()}
          className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-medium text-white/80 hover:text-white"
        >
          <RefreshIcon className="size-4" />
          Actualizar ahora
        </button>
      </div>

      <div className="flex flex-col items-center gap-2">
        <PillLink to="/" tone="lime" className="w-full max-w-60">
          Regresar
        </PillLink>
        <LeaveSessionButton
          session={session}
          title="¿Cambiar de código?"
          message="Se cerrará la sesión en este dispositivo (también para votar). Si tu grupo tiene un turno en la fila, lo conserva."
          onLeft={clearFloorRequestId}
        />
      </div>
    </VoterScreen>
  );
}
