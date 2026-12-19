import { Link } from 'react-router';
import { BrandHeader } from '@/components/brand/BrandHeader';
import { PillLink, TitlePill } from '@/components/brand/Pill';
import { BrandError, BrandLoading, BrandMessage } from '@/components/brand/BrandState';
import { VoterScreen } from '@/components/brand/VoterScreen';
import { ArrowLeftIcon, ChartIcon } from '@/components/ui/Icons';
import { cn } from '@/lib/cn';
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
  const single = data?.length === 1;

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
        <BrandHeader illustration="resultados" />
        <TitlePill>Resultados</TitlePill>
      </div>

      {loading ? <BrandLoading label="Cargando resultados…" /> : null}
      {!data && error ? <BrandError error={error} onRetry={() => void refresh()} /> : null}

      {data && data.length === 0 ? (
        <BrandMessage icon={<ChartIcon />} title="Aún no hay votaciones" description="Las votaciones aparecerán aquí en cuanto la mesa abra la primera." />
      ) : null}

      {data && data.length > 0 ? (
        <div className={cn('grid w-full gap-5', single ? 'mx-auto lg:max-w-3xl' : 'lg:grid-cols-2 lg:items-start lg:gap-6')}>
          {data.map((question) => (
            <ResultQuestionCard key={question.id} question={question} large={single} />
          ))}
        </div>
      ) : null}

      {updatedAt ? (
        <p role="status" className="text-center text-xs text-white/70">
          {error ? 'Sin conexión, mostrando los últimos datos · ' : 'Se actualiza automáticamente · '}
          {timeFormat.format(updatedAt)}
        </p>
      ) : null}

      <PillLink to="/" tone="lime" className="mx-auto w-full max-w-60">
        Regresar
      </PillLink>
    </VoterScreen>
  );
}
