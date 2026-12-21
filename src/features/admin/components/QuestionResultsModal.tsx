import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { OptionImage } from '@/components/ui/OptionImage';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/errors';
import { optionPercent, optionScale, selectionsTotal, splitOptions } from '@/lib/results';
import * as api from '../api/adminApi';
import type { QuestionResults } from '../api/schemas';

const pct = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 1 });

/**
 * Resultados completos para el acta (admin_get_question_results: solo cerradas/archivadas).
 * Multi-ganador: candidatos sobre papeletas (votes_cast) y "Voto en blanco" aparte, sobre
 * selecciones totales (selections_cast).
 */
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

  const multi = (data?.winners_count ?? 1) > 1;
  const { candidates, blank } = data ? (multi ? splitOptions(data.options) : { candidates: data.options, blank: null }) : { candidates: [], blank: null };
  // Los X más votados (empates en el corte incluidos: la mesa decide el desempate).
  const cutoff = data && multi ? (candidates[Math.min(data.winners_count, candidates.length) - 1]?.votes ?? 0) : 0;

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
          {multi ? (
            <p className="text-sm text-white/80">
              Elección de <strong>{data.winners_count} ganadores</strong> · {selectionsTotal(data)} selecciones en total ({data.winners_count} por
              voto). Cada candidato se mide sobre {data.votes_cast} papeletas; el voto en blanco, sobre las selecciones.
            </p>
          ) : null}
          <ul className="space-y-3">
            {candidates.map((o) => (
              <ActaRow key={o.id} option={o} data={data} winner={multi && o.votes > 0 && o.votes >= cutoff} />
            ))}
          </ul>
          {blank ? (
            <ul className="border-t border-dashed border-white/30 pt-3">
              <ActaRow option={blank} data={data} winner={false} />
            </ul>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

type ActaOption = QuestionResults['options'][number];

function ActaRow({ option: o, data, winner }: { option: ActaOption; data: QuestionResults; winner: boolean }) {
  return (
    <li className="flex items-center gap-3">
      <OptionImage imagePath={o.image_path} alt={o.label} className="size-12" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex justify-between gap-3 text-sm">
          <span className="font-bold break-words">
            {o.label}
            {o.is_blank && data.winners_count > 1 ? <span className="ml-2 text-xs font-semibold text-white/70">de {selectionsTotal(data)} selecciones</span> : null}
            {winner ? <span className="ml-2 rounded-full bg-impulso-gold px-2 py-0.5 text-[11px] font-extrabold text-impulso-purple-deep uppercase">Top {data.winners_count}</span> : null}
          </span>
          <span className="shrink-0 font-extrabold">
            {o.votes} · {pct.format(optionPercent(data, o) / 100)}
          </span>
        </div>
        <ProgressBar value={o.votes} max={optionScale(data, o)} label={`${o.label}: ${o.votes} votos`} />
      </div>
    </li>
  );
}
