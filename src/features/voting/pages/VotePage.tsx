import { useCallback, useEffect, useState } from 'react';
import { BrandHeader } from '@/components/brand/BrandHeader';
import { PillLink } from '@/components/brand/Pill';
import { BrandError, BrandLoading, BrandMessage } from '@/components/brand/BrandState';
import { VoterScreen } from '@/components/brand/VoterScreen';
import { HourglassIcon } from '@/components/ui/Icons';
import { AppError, errorMessage } from '@/lib/errors';
import { usePolling } from '@/lib/hooks/usePolling';
import { getVoterContext } from '@/lib/rpc';
import { clearVoterSession, useVoterSession, type VoterSession } from '@/lib/voterSession';
import { HomeScreen } from '@/features/home/pages/HomePage';
import { BallotQuestion } from '../components/BallotQuestion';
import { CodeEntryForm } from '../components/CodeEntryForm';
import { LeaveSessionButton } from '../components/VoterSessionBar';
import { clearPendingVote } from '../pendingVote';

const pad2 = (n: number) => String(n).padStart(2, '0');

/** /votar — sin sesión: Pantalla 2 (código sobre Inicio). Con sesión: Pantalla 3 (papeleta). */
export function VotePage() {
  const session = useVoterSession();
  const [notice, setNotice] = useState<string | null>(null);

  const endSession = useCallback((error: AppError) => {
    setNotice(errorMessage(error));
    clearPendingVote();
    clearVoterSession();
  }, []);

  if (!session) return <CodeEntryOverlay notice={notice} />;

  return (
    <VoterScreen>
      <BrandHeader illustration="votando" />
      <Ballot key={session.token} session={session} onSessionEnded={endSession} />
    </VoterScreen>
  );
}

/** Pantalla 2: el escenario de Inicio queda detrás (inerte) bajo un velo #210A38 al 84 %. */
function CodeEntryOverlay({ notice }: { notice: string | null }) {
  // Bloquea el scroll del escenario de fondo mientras el velo está abierto.
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, []);

  return (
    <>
      <div inert aria-hidden="true">
        <HomeScreen />
      </div>
      <div className="fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-impulso-night/84 backdrop-blur-[2px]">
        <div className="flex min-h-full items-center justify-center px-6 py-12">
          <CodeEntryForm notice={notice} />
        </div>
      </div>
    </>
  );
}

function Ballot({ session, onSessionEnded }: { session: VoterSession; onSessionEnded: (e: AppError) => void }) {
  const fetchContext = useCallback(() => getVoterContext(session.token), [session.token]);
  const { data, error, loading, refresh } = usePolling(fetchContext, { intervalMs: 7_000 });

  // Sesión expirada / revocada / grupo desactivado → volver limpiamente al campo de código.
  useEffect(() => {
    if (error instanceof AppError && error.endsSession) onSessionEnded(error);
  }, [error, onSessionEnded]);

  const groupName = data?.group_name ?? session.groupName;
  const votesAllowed = data?.votes_allowed ?? session.votesAllowed;

  return (
    <div className="mx-auto -mt-16 flex w-full flex-col items-center gap-4 lg:-mt-20 lg:max-w-3xl">
      {/* Marco delineado que "nace" detrás del banner dorado */}
      <section className="w-full space-y-5 rounded-[28px] border-[1.5px] border-white/85 bg-impulso-purple/35 px-5 pt-14 pb-6 text-center lg:space-y-6 lg:px-12 lg:pt-16 lg:pb-10">
        <div className="space-y-1">
          <p className="text-lg leading-snug font-medium text-balance break-words lg:text-xl">
            Está Votando <span className="font-semibold">{groupName}</span>
          </p>
          <p className="text-xl font-bold lg:text-2xl">Votos Habilitados: {pad2(votesAllowed)}</p>
        </div>

        {loading ? <BrandLoading label="Cargando papeleta…" /> : null}

        {!data && error ? <BrandError bare error={error} onRetry={() => void refresh()} /> : null}

        {data && data.open_questions.length === 0 ? (
          <BrandMessage
            bare
            icon={<HourglassIcon />}
            title="Aún no hay una votación abierta"
            description="Cuando la mesa abra la votación aparecerá aquí automáticamente. No necesitas recargar la página."
          />
        ) : null}

        {data?.open_questions.map((question) => (
          <BallotQuestion
            key={question.id}
            question={question}
            sessionToken={session.token}
            groupVotesAllowed={votesAllowed}
            onRefresh={() => void refresh()}
            onSessionEnded={onSessionEnded}
          />
        ))}

        {data && error ? (
          <p role="status" className="text-xs text-white/75">
            Reconectando… {errorMessage(error)}
          </p>
        ) : null}

        <div className="mx-auto grid w-full max-w-md grid-cols-2 gap-3">
          <PillLink to="/" tone="lime">
            Regresar
          </PillLink>
          <PillLink to="/resultados" tone="lime">
            Resultados
          </PillLink>
        </div>
      </section>

      <LeaveSessionButton session={session} />
    </div>
  );
}
