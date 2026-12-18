import { useCallback, useEffect, useState } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { BallotBoxIcon, HourglassIcon } from '@/components/ui/Icons';
import { PageBody, PageHeader } from '@/components/ui/PageHeader';
import { ErrorState, LoadingState, StateMessage } from '@/components/ui/StateMessage';
import { AppError, errorMessage } from '@/lib/errors';
import { usePolling } from '@/lib/hooks/usePolling';
import { getVoterContext } from '@/lib/rpc';
import { clearVoterSession, useVoterSession, type VoterSession } from '@/lib/voterSession';
import { BallotQuestion } from '../components/BallotQuestion';
import { CodeEntryForm } from '../components/CodeEntryForm';
import { VoterSessionBar } from '../components/VoterSessionBar';
import { clearPendingVote } from '../pendingVote';

/** /votar — sin sesión: Pantalla 2 (código). Con sesión: Pantalla 3 (papeleta). */
export function VotePage() {
  const session = useVoterSession();
  const [notice, setNotice] = useState<string | null>(null);

  const endSession = useCallback((error: AppError) => {
    setNotice(errorMessage(error));
    clearPendingVote();
    clearVoterSession();
  }, []);

  return (
    <>
      <PageHeader title="Votaciones" icon={<BallotBoxIcon />} />
      <PageBody>
        {session ? (
          <Ballot key={session.token} session={session} onSessionEnded={endSession} />
        ) : (
          <CodeEntryForm notice={notice} />
        )}
      </PageBody>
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
    <div className="flex flex-col gap-5">
      <VoterSessionBar session={session} groupName={groupName} votesAllowed={votesAllowed} />

      {loading ? <LoadingState label="Cargando papeleta…" /> : null}

      {!data && error ? <ErrorState error={error} onRetry={() => void refresh()} /> : null}

      {data && data.open_questions.length === 0 ? (
        <StateMessage
          icon={<HourglassIcon />}
          title="No hay votaciones abiertas"
          description="Cuando la mesa abra una votación aparecerá aquí automáticamente. No necesitas recargar la página."
          action={
            <ButtonLink to="/resultados" variant="gold" size="md">
              Ver resultados
            </ButtonLink>
          }
        />
      ) : null}

      {data?.open_questions.map((question) => (
        <BallotQuestion
          key={question.id}
          question={question}
          sessionToken={session.token}
          onRefresh={() => void refresh()}
          onSessionEnded={onSessionEnded}
        />
      ))}

      {data && error ? (
        <p role="status" className="text-center text-xs text-white/70">
          Reconectando… {errorMessage(error)}
        </p>
      ) : null}
    </div>
  );
}
