import { useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@/components/ui/Modal';
import * as api from '../api/adminApi';
import type { QuestionRow } from '../api/schemas';
import { useAction } from '../hooks/useAction';
import { Field, TextInput } from './AdminUi';

export type LifecycleAction = 'open' | 'close' | 'reveal' | 'hide' | 'archive';

type Pending = { action: LifecycleAction; question: Pick<QuestionRow, 'id' | 'title'> } | null;

const COPY: Record<LifecycleAction, { title: string; confirm: string; success: string }> = {
  open: { title: '¿Abrir la votación?', confirm: 'Abrir votación', success: 'Votación abierta.' },
  close: { title: '¿Cerrar la votación?', confirm: 'Cerrar votación', success: 'Votación cerrada.' },
  reveal: { title: '¿Revelar resultados?', confirm: 'Revelar resultados', success: 'Resultados publicados.' },
  hide: { title: '¿Ocultar resultados?', confirm: 'Ocultar resultados', success: 'Resultados ocultos.' },
  archive: { title: '¿Archivar la pregunta?', confirm: 'Archivar', success: 'Pregunta archivada.' },
};

function message(action: LifecycleAction, title: string): ReactNode {
  const q = <strong className="text-white">«{title}»</strong>;
  switch (action) {
    case 'open':
      return (
        <div className="space-y-3">
          <p>Vas a abrir {q}.</p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Solo puede haber <strong>una</strong> votación abierta a la vez.</li>
            <li>
              Mientras esté abierta, los <strong>cupos y el estado de los grupos quedan congelados</strong> (regenerar códigos sigue
              permitido).
            </li>
            <li>Se toma la foto del total de votos habilitados para el contador «X de Y».</li>
          </ul>
        </div>
      );
    case 'close':
      return (
        <p>
          Al cerrar {q} nadie más podrá votar. Los resultados seguirán <strong>ocultos</strong> hasta que pulses «Revelar resultados».
        </p>
      );
    case 'reveal':
      return <p>Los conteos de {q} se mostrarán en /resultados, en los celulares y en la proyección.</p>;
    case 'hide':
      return <p>Los conteos de {q} dejarán de mostrarse públicamente (solo se verá la participación).</p>;
    case 'archive':
      return (
        <p>
          {q} desaparecerá de /resultados y de la proyección. Los votos registrados se conservan intactos (no se pueden borrar).
        </p>
      );
  }
}

/**
 * Confirmaciones del ciclo de vida draft → open → closed → archived (+ revelar/ocultar).
 * Las reglas las impone la BD (RPCs admin_* y triggers); aquí solo se explica y confirma.
 */
export function useQuestionLifecycle(onDone: () => void) {
  const { run, pending: running } = useAction();
  const [pending, setPending] = useState<Pending>(null);
  const [reason, setReason] = useState('');

  const request = (action: LifecycleAction, question: Pick<QuestionRow, 'id' | 'title'>) => {
    setReason('');
    setPending({ action, question });
  };

  async function confirm() {
    if (!pending) return;
    const { action, question } = pending;
    await run(
      action,
      () => {
        switch (action) {
          case 'open':
            return api.openQuestion(question.id);
          case 'close':
            return api.closeQuestion(question.id);
          case 'reveal':
            return api.setResultsVisible(question.id, true);
          case 'hide':
            return api.setResultsVisible(question.id, false);
          case 'archive':
            return api.archiveQuestion(question.id, reason.trim() || null);
        }
      },
      COPY[action].success,
    );
    setPending(null);
    onDone(); // refrescar siempre: el estado pudo cambiar desde otro computador
  }

  const dialog = pending ? (
    <ConfirmDialog
      open
      title={COPY[pending.action].title}
      confirmLabel={COPY[pending.action].confirm}
      tone={pending.action === 'archive' || pending.action === 'close' ? 'danger' : 'orange'}
      loading={running !== null}
      onCancel={() => setPending(null)}
      onConfirm={() => void confirm()}
      message={
        <div className="space-y-4">
          {message(pending.action, pending.question.title)}
          {pending.action === 'archive' ? (
            <Field label="Motivo (opcional, queda en la auditoría)">
              {(id) => <TextInput id={id} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />}
            </Field>
          ) : null}
        </div>
      }
    />
  ) : null;

  return { request, dialog };
}
