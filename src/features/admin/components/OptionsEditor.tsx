import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Modal';
import { ArrowDownIcon, ArrowUpIcon, ImagePlaceholderIcon, PlusIcon, TrashIcon } from '@/components/ui/Icons';
import { Spinner } from '@/components/ui/Spinner';
import { compressImage } from '@/lib/imageCompression';
import { optionImageUrl } from '@/lib/storage';
import * as api from '../api/adminApi';
import { OptionLabelSchema, type OptionRow } from '../api/schemas';
import { useAction } from '../hooks/useAction';
import { useToast } from './toastContext';
import { IconButton } from './AdminUi';

interface Props {
  questionId: string;
  options: OptionRow[];
  /** Editar texto y fotos (borrador, o abierta sin votos). */
  canEdit: boolean;
  /** Agregar, eliminar y reordenar (solo borrador). */
  canAddRemove: boolean;
  onChanged: () => void;
}

/** Opciones de una pregunta: texto, foto WebP opcional (option-images) y orden. */
export function OptionsEditor({ questionId, options, canEdit, canAddRemove, onChanged }: Props) {
  const { run, isPending } = useAction();
  const [newLabel, setNewLabel] = useState('');
  const [newError, setNewError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<OptionRow | null>(null);

  async function addOption(event: FormEvent) {
    event.preventDefault();
    const parsed = OptionLabelSchema.safeParse(newLabel);
    if (!parsed.success) {
      setNewError(parsed.error.issues[0]?.message ?? 'Texto inválido.');
      return;
    }
    setNewError(null);
    const nextOrder = (options.at(-1)?.display_order ?? 0) + 10;
    const ok = await run('add', () => api.createOption(questionId, parsed.data, nextOrder), 'Opción agregada.');
    if (ok) {
      setNewLabel('');
      onChanged();
    }
  }

  async function move(index: number, delta: -1 | 1) {
    const ids = options.map((o) => o.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    if (await run('reorder', () => api.reorderOptions(questionId, ids))) onChanged();
  }

  return (
    <div className="space-y-3">
      {options.length === 0 ? <p className="text-sm text-neutral-500">Sin opciones todavía. Se necesitan al menos 2 para abrir la votación.</p> : null}
      <ol className="space-y-2">
        {options.map((option, index) => (
          <OptionRowEditor
            key={`${option.id}:${option.label}`} // se reinicia si el texto cambia en el servidor
            option={option}
            index={index}
            total={options.length}
            canEdit={canEdit}
            canAddRemove={canAddRemove}
            busy={isPending('reorder')}
            onMove={(d) => void move(index, d)}
            onDelete={() => setToDelete(option)}
            onChanged={onChanged}
          />
        ))}
      </ol>

      {canAddRemove ? (
        <form onSubmit={addOption} className="flex items-start gap-2" noValidate>
          <div className="flex-1">
            <input
              aria-label="Texto de la nueva opción"
              placeholder="Nueva opción (p. ej. nombre del candidato)"
              value={newLabel}
              maxLength={300}
              onChange={(e) => setNewLabel(e.target.value)}
              className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm focus:border-impulso-purple focus:outline-none"
            />
            {newError ? <p className="mt-1 text-xs font-semibold text-red-700">{newError}</p> : null}
          </div>
          <Button type="submit" variant="light" size="sm" icon={<PlusIcon className="size-4" />} loading={isPending('add')}>
            Agregar
          </Button>
        </form>
      ) : null}

      {toDelete ? (
        <ConfirmDialog
          open
          title="¿Eliminar opción?"
          message={<p>Se eliminará «{toDelete.label}» y su foto.</p>}
          confirmLabel="Eliminar"
          tone="danger"
          loading={isPending('delete')}
          onCancel={() => setToDelete(null)}
          onConfirm={async () => {
            const ok = await run('delete', () => api.deleteOption(toDelete), 'Opción eliminada.');
            setToDelete(null);
            if (ok) onChanged();
          }}
        />
      ) : null}
    </div>
  );
}

function OptionRowEditor({
  option,
  index,
  total,
  canEdit,
  canAddRemove,
  busy,
  onMove,
  onDelete,
  onChanged,
}: {
  option: OptionRow;
  index: number;
  total: number;
  canEdit: boolean;
  canAddRemove: boolean;
  busy: boolean;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const { run, isPending } = useAction();
  const [label, setLabel] = useState(option.label);
  const [preview, setPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = label.trim() !== option.label;
  const imageUrl = preview ?? optionImageUrl(option.image_path);
  const uploading = isPending('image');

  async function saveLabel() {
    const parsed = OptionLabelSchema.safeParse(label);
    if (!parsed.success) {
      toast.show(parsed.error.issues[0]?.message ?? 'Texto inválido.', 'error');
      return;
    }
    if (await run('label', () => api.updateOption(option.id, { label: parsed.data }), 'Opción actualizada.')) onChanged();
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const ok = await run(
      'image',
      async () => {
        const compressed = await compressImage(file);
        setPreview(URL.createObjectURL(compressed.blob));
        await api.replaceOptionImage(option, compressed);
      },
      'Foto actualizada.',
    );
    setPreview((url) => {
      if (url) URL.revokeObjectURL(url);
      return null;
    });
    if (fileRef.current) fileRef.current.value = '';
    if (ok) onChanged();
  }

  return (
    <li className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-2.5">
      <div className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-neutral-200 text-neutral-400">
        {imageUrl ? <img src={imageUrl} alt={`Foto de ${option.label}`} className="size-full object-cover" /> : <ImagePlaceholderIcon className="size-7" />}
        {uploading ? (
          <span className="absolute inset-0 grid place-items-center bg-black/50 text-white">
            <Spinner size="sm" />
          </span>
        ) : null}
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex gap-2">
          <input
            aria-label={`Texto de la opción ${index + 1}`}
            value={label}
            maxLength={300}
            disabled={!canEdit}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm font-semibold disabled:bg-neutral-100 disabled:text-neutral-600"
          />
          {canEdit && dirty ? (
            <Button variant="gold" size="sm" onClick={() => void saveLabel()} loading={isPending('label')}>
              Guardar
            </Button>
          ) : null}
        </div>
        {canEdit ? (
          <div className="flex flex-wrap gap-2 text-xs">
            <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} tabIndex={-1} />
            <button type="button" className="font-bold text-impulso-purple underline-offset-2 hover:underline" disabled={uploading} onClick={() => fileRef.current?.click()}>
              {option.image_path ? 'Cambiar foto' : 'Subir foto (opcional)'}
            </button>
            {option.image_path ? (
              <button
                type="button"
                className="font-bold text-red-700 underline-offset-2 hover:underline"
                disabled={uploading || isPending('clear')}
                onClick={async () => {
                  if (await run('clear', () => api.clearOptionImage(option), 'Foto eliminada.')) onChanged();
                }}
              >
                Quitar foto
              </button>
            ) : null}
            <span className="text-neutral-500">Se convierte a WebP ≤ 600×600 px antes de subir.</span>
          </div>
        ) : null}
      </div>

      {canAddRemove ? (
        <div className="flex shrink-0 gap-1">
          <IconButton label="Subir" onClick={() => onMove(-1)} disabled={busy || index === 0}>
            <ArrowUpIcon className="size-4" />
          </IconButton>
          <IconButton label="Bajar" onClick={() => onMove(1)} disabled={busy || index === total - 1}>
            <ArrowDownIcon className="size-4" />
          </IconButton>
          <IconButton label={`Eliminar opción ${option.label}`} onClick={onDelete}>
            <TrashIcon className="size-4 text-red-700" />
          </IconButton>
        </div>
      ) : null}
    </li>
  );
}
