import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import * as api from '../api/adminApi';
import { QuestionFormSchema, type QuestionRow } from '../api/schemas';
import { useAction } from '../hooks/useAction';
import { Field, TextArea, TextInput } from './AdminUi';

interface Props {
  /** Pregunta a editar; sin ella se crea una nueva en borrador. */
  question?: QuestionRow;
  defaultOrder: number;
  onClose: () => void;
  onSaved: (q: QuestionRow) => void;
}

type Errors = Partial<Record<'title' | 'description' | 'max_votes_per_group' | 'display_order', string>>;

/** Crear / editar pregunta. Límites = CHECKs de `questions`; el tope solo se cambia en borrador. */
export function QuestionFormModal({ question, defaultOrder, onClose, onSaved }: Props) {
  const { runValue, pending } = useAction();
  const [title, setTitle] = useState(question?.title ?? '');
  const [description, setDescription] = useState(question?.description ?? '');
  const [maxVotes, setMaxVotes] = useState(question?.max_votes_per_group?.toString() ?? '');
  const [order, setOrder] = useState(String(question?.display_order ?? defaultOrder));
  const [errors, setErrors] = useState<Errors>({});
  const maxVotesLocked = question !== undefined && question.status !== 'draft';

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = QuestionFormSchema.safeParse({ title, description, max_votes_per_group: maxVotes, display_order: order });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) next[issue.path[0] as keyof Errors] ??= issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    const values = parsed.data;
    const saved = await runValue(
      'save',
      () => {
        if (!question) return api.createQuestion(values);
        const patch = maxVotesLocked ? { title: values.title, description: values.description, display_order: values.display_order } : values;
        return api.updateQuestion(question.id, patch);
      },
      question ? 'Pregunta actualizada.' : 'Pregunta creada en borrador.',
    );
    if (saved) onSaved(saved);
  }

  return (
    <Modal
      open
      size="lg"
      title={question ? 'Editar pregunta' : 'Nueva pregunta'}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" size="md" onClick={onClose} disabled={pending !== null}>
            Cancelar
          </Button>
          <Button variant="gold" size="md" type="submit" form="question-form" loading={pending !== null} loadingText="Guardando…">
            Guardar
          </Button>
        </>
      }
    >
      <form id="question-form" onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label="Título o pregunta *" error={errors.title}>
          {(id, d) => <TextInput id={id} aria-describedby={d} value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <Field label="Descripción (opcional)" hint="Contexto o texto completo de la moción. Admite saltos de línea." error={errors.description}>
          {(id, d) => (
            <TextArea id={id} aria-describedby={d} rows={6} value={description} maxLength={5000} onChange={(e) => setDescription(e.target.value)} />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Tope de votos por grupo (opcional)"
            hint={maxVotesLocked ? 'Solo se puede cambiar en borrador.' : 'Vacío = cada grupo usa su cupo (votes_allowed). Si se define, aplica el menor.'}
            error={errors.max_votes_per_group}
          >
            {(id, d) => (
              <TextInput
                id={id}
                aria-describedby={d}
                type="number"
                min={1}
                max={50}
                inputMode="numeric"
                disabled={maxVotesLocked}
                value={maxVotes}
                onChange={(e) => setMaxVotes(e.target.value)}
              />
            )}
          </Field>
          <Field label="Orden de presentación" hint="Menor = aparece primero." error={errors.display_order}>
            {(id, d) => <TextInput id={id} aria-describedby={d} type="number" inputMode="numeric" value={order} onChange={(e) => setOrder(e.target.value)} />}
          </Field>
        </div>
      </form>
    </Modal>
  );
}
