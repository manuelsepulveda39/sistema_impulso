import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { OptionImage } from '@/components/ui/OptionImage';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/errors';
import * as api from '../api/adminApi';
import type { QuestionResults } from '../api/schemas';

const pct = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 1 });

/** Resultados completos para el acta (admin_get_question_results: solo cerradas/archivadas). */
export function QuestionResultsModal({ questionId, onClose }: { questionId: string; onClose: () => void }) {
  const [data, setData] = useState<QuestionResults | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.getQuestionResults(questionId).then(
      (r) => active && setData(r),
      (e) => active && setError(errorMessage(e)),
    );
    return () => {
      active = false;
    };
  }, [questionId]);

  const total = data?.options.reduce((s, o) => s + o.votes, 0) ?? 0;

  return (
    <Modal
      open
      size="lg"
      title={data ? `Resultados · ${data.title}` : 'Resultados'}
      onClose={onClose}
      actions={
        <Button variant="ghost" size="md" onClick={onClose}>
          Cerrar
        </Button>
      }
    >
      {error ? <p className="text-red-200">{error}</p> : null}
      {!data && !error ? <Spinner label="Cargando resultados…" /> : null}
      {data ? (
        <div className="space-y-4">
          <p className="text-sm text-white/80">
            {data.votes_cast} de {data.votes_enabled ?? '—'} votos emitidos ·{' '}
            {data.results_visible ? 'Publicados' : 'No publicados (solo visibles para administradores)'}
          </p>
          <ul className="space-y-3">
            {data.options.map((o) => (
              <li key={o.id} className="flex items-center gap-3">
                <OptionImage imagePath={o.image_path} alt={o.label} className="size-12" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-bold break-words">{o.label}</span>
                    <span className="shrink-0 font-extrabold">
                      {o.votes} · {pct.format(total ? o.votes / total : 0)}
                    </span>
                  </div>
                  <ProgressBar value={o.votes} max={total} label={`${o.label}: ${o.votes} votos`} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Modal>
  );
}
