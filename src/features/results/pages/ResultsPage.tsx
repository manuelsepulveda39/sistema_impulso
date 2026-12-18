import { ChartIcon } from '@/components/ui/Icons';
import { PageBody, PageHeader } from '@/components/ui/PageHeader';
import { ErrorState, LoadingState, StateMessage } from '@/components/ui/StateMessage';
import { usePolling } from '@/lib/hooks/usePolling';
import { getResultsSummary } from '@/lib/rpc';
import { ResultQuestionCard } from '../components/ResultQuestionCard';

const fetchAll = () => getResultsSummary();
const timeFormat = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/**
 * /resultados — scroll vertical con las votaciones públicas.
 * `get_results_summary()` solo devuelve preguntas `open` y `closed`: borradores y
 * archivadas (p. ej. las de prueba `[PRUEBA-NUBE]`) nunca llegan al cliente.
 */
export function ResultsPage() {
  const { data, error, loading, updatedAt, refresh } = usePolling(fetchAll, { intervalMs: 7_000 });

  return (
    <>
      <PageHeader title="Resultados" icon={<ChartIcon />} />
      <PageBody>
        {loading ? <LoadingState label="Cargando resultados…" /> : null}
        {!data && error ? <ErrorState error={error} onRetry={() => void refresh()} /> : null}

        {data && data.length === 0 ? (
          <StateMessage
            icon={<ChartIcon />}
            title="Aún no hay votaciones"
            description="Las votaciones aparecerán aquí en cuanto la mesa abra la primera."
          />
        ) : null}

        {data?.map((question) => <ResultQuestionCard key={question.id} question={question} />)}

        {updatedAt ? (
          <p role="status" className="text-center text-xs text-white/65">
            {error ? 'Sin conexión, mostrando los últimos datos · ' : 'Se actualiza automáticamente · '}
            {timeFormat.format(updatedAt)}
          </p>
        ) : null}
      </PageBody>
    </>
  );
}
