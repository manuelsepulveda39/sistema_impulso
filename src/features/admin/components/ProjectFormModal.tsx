import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ArrowDownIcon, ArrowUpIcon, CameraIcon, PlusIcon, TrashIcon } from '@/components/ui/Icons';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { compressProjectImage, type CompressedProjectImage } from '@/lib/imageCompression';
import { projectImageUrl } from '@/lib/storage';
import { CONTACT_TYPES, type ContactType, type ProjectImage } from '@/features/projects/api/schemas';
import { CONTACT_HINTS, CONTACT_LABELS, isValidContactValue } from '@/features/projects/contactLinks';
import * as api from '../api/projectsAdminApi';
import { Field, Switch, TextArea, TextInput } from './AdminUi';
import { useToast } from './toastContext';

// ---------- Validación (espejo de los CHECK de la migración 10) ----------
const LeaderSchema = z.object({
  name: z.string().trim().min(1, 'Escribe el nombre').max(120, 'Máximo 120 caracteres'),
  role: z.string().trim().max(120, 'Máximo 120 caracteres'),
});
const ContactSchema = z
  .object({
    type: z.enum(CONTACT_TYPES),
    label: z.string().trim().max(60, 'Máximo 60 caracteres'),
    value: z.string().trim().min(1, 'Escribe el dato de contacto').max(300, 'Máximo 300 caracteres'),
  })
  .refine((c) => isValidContactValue(c.type, c.value), { message: 'Formato no válido para este tipo de contacto', path: ['value'] });

const ProjectFormSchema = z.object({
  initiative: z.string().trim().min(3, 'Mínimo 3 caracteres').max(180, 'Máximo 180 caracteres'),
  objectives: z.string().trim().min(1, 'Los objetivos son obligatorios').max(6000, 'Máximo 6000 caracteres'),
  needs: z.string().trim().min(1, 'Las necesidades son obligatorias').max(6000, 'Máximo 6000 caracteres'),
  leaders: z.array(LeaderSchema).max(20, 'Máximo 20 líderes'),
  contacts: z.array(ContactSchema).max(20, 'Máximo 20 contactos'),
  display_order: z.number().int('Debe ser un número entero').min(0).max(100000),
  is_published: z.boolean(),
});

type LeaderRow = { key: string; name: string; role: string };
type ContactRow = { key: string; type: ContactType; label: string; value: string };

/** Imagen en el formulario: ya guardada o nueva (comprimida al elegirla, se sube al guardar). */
type ImageItem =
  | { kind: 'existing'; key: string; image: ProjectImage; alt: string }
  | {
      kind: 'new';
      key: string;
      fileName: string;
      preview: string;
      alt: string;
      status: 'compressing' | 'ready' | 'uploading' | 'error';
      compressed?: CompressedProjectImage;
      error?: string;
    };

let keySeq = 0;
const nextKey = () => `k${++keySeq}`;
const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;

interface Props {
  project: api.AdminProject | null;
  nextOrder: number;
  onClose: () => void;
  onSaved: () => void;
}

/** Crear / editar proyecto: textos, líderes, contactos, hasta 6 imágenes, orden y publicación. */
export function ProjectFormModal({ project, nextOrder, onClose, onSaved }: Props) {
  const toast = useToast();
  const [initiative, setInitiative] = useState(project?.initiative ?? '');
  const [objectives, setObjectives] = useState(project?.objectives ?? '');
  const [needs, setNeeds] = useState(project?.needs ?? '');
  const [leaders, setLeaders] = useState<LeaderRow[]>(() =>
    (project?.leaders ?? []).map((l) => ({ key: nextKey(), name: l.name, role: l.role ?? '' })),
  );
  const [contacts, setContacts] = useState<ContactRow[]>(() =>
    (project?.contacts ?? []).map((c) => ({ key: nextKey(), type: c.type, label: c.label ?? '', value: c.value })),
  );
  const [images, setImages] = useState<ImageItem[]>(() =>
    (project?.project_images ?? []).map((image) => ({ kind: 'existing', key: image.id, image, alt: image.alt_text ?? '' })),
  );
  const [displayOrder, setDisplayOrder] = useState(String(project?.display_order ?? nextOrder));
  const [published, setPublished] = useState(project?.is_published ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // Proyecto ya creado en un intento anterior (si falló la subida de una imagen no se duplica).
  const savedId = useRef<string | null>(project?.id ?? null);

  // Libera las URLs de vista previa al cerrar.
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const set = previews.current;
    return () => set.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const removed = useRef<ProjectImage[]>([]);

  function addFiles(files: FileList | File[]) {
    const room = api.MAX_PROJECT_IMAGES - images.length;
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length > room) toast.show(`Cada proyecto admite como máximo ${api.MAX_PROJECT_IMAGES} imágenes.`, 'error');
    for (const file of list.slice(0, Math.max(0, room))) {
      const key = nextKey();
      const preview = URL.createObjectURL(file);
      previews.current.add(preview);
      setImages((prev) => [...prev, { kind: 'new', key, fileName: file.name, preview, alt: '', status: 'compressing' }]);
      compressProjectImage(file)
        .then((compressed) =>
          setImages((prev) => prev.map((it) => (it.key === key && it.kind === 'new' ? { ...it, status: 'ready', compressed } : it))),
        )
        .catch((error: unknown) =>
          setImages((prev) =>
            prev.map((it) => (it.key === key && it.kind === 'new' ? { ...it, status: 'error', error: errorMessage(error) } : it)),
          ),
        );
    }
  }

  function moveImage(index: number, delta: -1 | 1) {
    setImages((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target]!, copy[index]!];
      return copy;
    });
  }

  function removeImage(item: ImageItem) {
    if (item.kind === 'existing') removed.current.push(item.image);
    setImages((prev) => prev.filter((it) => it.key !== item.key));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = ProjectFormSchema.safeParse({
      initiative,
      objectives,
      needs,
      leaders: leaders.map(({ name, role }) => ({ name, role })),
      contacts: contacts.map(({ type, label, value }) => ({ type, label, value })),
      display_order: Number(displayOrder),
      is_published: published,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.');
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      toast.show('Revisa los campos marcados.', 'error');
      return;
    }
    if (images.some((it) => it.kind === 'new' && it.status === 'compressing')) {
      toast.show('Espera a que terminen de procesarse las imágenes.', 'error');
      return;
    }
    if (images.some((it) => it.kind === 'new' && it.status === 'error')) {
      toast.show('Quita las imágenes con error antes de guardar.', 'error');
      return;
    }
    setErrors({});
    setSaving(true);

    try {
      const input: api.ProjectInput = {
        ...parsed.data,
        leaders: parsed.data.leaders.map((l) => ({ name: l.name, role: l.role || null })),
        contacts: parsed.data.contacts.map((c) => ({ type: c.type, value: c.value, label: c.label || null })),
      };
      const saved = savedId.current ? await api.updateProject(savedId.current, input) : await api.createProject(input);
      savedId.current = saved.id;

      // 1) Imágenes quitadas → fila + archivos.
      for (const image of removed.current.splice(0)) await api.deleteProjectImage(image);

      // 2) Texto alternativo cambiado en las existentes.
      for (const it of images) {
        if (it.kind === 'existing' && (it.image.alt_text ?? '') !== it.alt.trim()) {
          await api.updateProjectImageAlt(it.image.id, it.alt.trim() || null);
        }
      }

      // 3) Nuevas: una por una, con estado por archivo.
      const finalIds: string[] = [];
      let failed = false;
      for (const [index, it] of images.entries()) {
        if (it.kind === 'existing') {
          finalIds.push(it.image.id);
          continue;
        }
        if (!it.compressed) continue;
        setImages((prev) => prev.map((p) => (p.key === it.key ? { ...p, status: 'uploading' } : p)));
        try {
          const id = await api.addProjectImage(saved.id, it.compressed, { altText: it.alt.trim() || null, displayOrder: (index + 1) * 10 });
          finalIds.push(id);
          const image: ProjectImage = { id, image_path: '', thumb_path: '', alt_text: it.alt.trim() || null, display_order: (index + 1) * 10 };
          setImages((prev) => prev.map((p) => (p.key === it.key ? { kind: 'existing', key: id, image: { ...image, image_path: it.preview, thumb_path: it.preview }, alt: it.alt } : p)));
        } catch (error) {
          failed = true;
          setImages((prev) => prev.map((p) => (p.key === it.key ? { ...p, status: 'error', error: errorMessage(error) } : p)));
        }
      }

      // 4) Orden final (la primera es la portada).
      if (finalIds.length > 1) await api.reorderProjectImages(saved.id, finalIds);

      if (failed) {
        toast.show('El proyecto se guardó, pero alguna imagen no se pudo subir. Quítala o vuelve a intentarlo.', 'error');
        onSaved();
        return;
      }
      toast.show(project ? 'Proyecto actualizado.' : 'Proyecto creado.', 'success');
      onSaved();
      onClose();
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  const imgSrc = (it: ImageItem) =>
    it.kind === 'new' ? it.preview : it.image.thumb_path.startsWith('blob:') ? it.image.thumb_path : (projectImageUrl(it.image.thumb_path) ?? '');

  return (
    <Modal
      open
      size="xl"
      title={project ? 'Editar proyecto' : 'Nuevo proyecto'}
      onClose={() => !saving && onClose()}
      actions={
        <>
          <Button variant="ghost" size="md" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="project-form" variant="gold" size="md" loading={saving} loadingText="Guardando…">
            {project ? 'Guardar cambios' : 'Crear proyecto'}
          </Button>
        </>
      }
    >
      <form id="project-form" onSubmit={submit} className="space-y-5" noValidate>
        <Field label="Iniciativa *" error={errors.initiative}>
          {(id, d) => <TextInput id={id} aria-describedby={d} value={initiative} maxLength={180} onChange={(e) => setInitiative(e.target.value)} />}
        </Field>
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="Objetivos *" error={errors.objectives} hint="Se respetan los saltos de línea.">
            {(id, d) => <TextArea id={id} aria-describedby={d} rows={6} value={objectives} maxLength={6000} onChange={(e) => setObjectives(e.target.value)} />}
          </Field>
          <Field label="Necesidades *" error={errors.needs} hint="Qué apoyo busca la iniciativa.">
            {(id, d) => <TextArea id={id} aria-describedby={d} rows={6} value={needs} maxLength={6000} onChange={(e) => setNeeds(e.target.value)} />}
          </Field>
        </div>

        {/* Líderes */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-bold">Líderes</legend>
          {leaders.map((row, i) => (
            <div key={row.key} className="grid grid-cols-[1fr_1fr_auto] items-start gap-2">
              <div>
                <TextInput
                  aria-label={`Nombre del líder ${i + 1}`}
                  placeholder="Nombre"
                  value={row.name}
                  maxLength={120}
                  onChange={(e) => setLeaders((prev) => prev.map((r) => (r.key === row.key ? { ...r, name: e.target.value } : r)))}
                />
                {errors[`leaders.${i}.name`] ? <p className="mt-1 text-xs font-semibold text-red-200">{errors[`leaders.${i}.name`]}</p> : null}
              </div>
              <TextInput
                aria-label={`Rol del líder ${i + 1}`}
                placeholder="Rol (opcional)"
                value={row.role}
                maxLength={120}
                onChange={(e) => setLeaders((prev) => prev.map((r) => (r.key === row.key ? { ...r, role: e.target.value } : r)))}
              />
              <Button variant="ghost" size="md" aria-label={`Quitar líder ${i + 1}`} onClick={() => setLeaders((prev) => prev.filter((r) => r.key !== row.key))}>
                <TrashIcon className="size-4" />
              </Button>
            </div>
          ))}
          <Button
            variant="ghost"
            size="sm"
            icon={<PlusIcon className="size-4" />}
            disabled={leaders.length >= 20}
            onClick={() => setLeaders((prev) => [...prev, { key: nextKey(), name: '', role: '' }])}
          >
            Agregar líder
          </Button>
        </fieldset>

        {/* Contactos */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-bold">Contactos</legend>
          {contacts.map((row, i) => (
            <div key={row.key} className="grid grid-cols-[10rem_1fr_1.4fr_auto] items-start gap-2">
              <select
                aria-label={`Tipo de contacto ${i + 1}`}
                value={row.type}
                onChange={(e) => setContacts((prev) => prev.map((r) => (r.key === row.key ? { ...r, type: e.target.value as ContactType } : r)))}
                className="min-h-11 rounded-xl bg-white px-3 text-base text-impulso-ink"
              >
                {CONTACT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {CONTACT_LABELS[type]}
                  </option>
                ))}
              </select>
              <TextInput
                aria-label={`Etiqueta del contacto ${i + 1}`}
                placeholder="Etiqueta (opcional)"
                value={row.label}
                maxLength={60}
                onChange={(e) => setContacts((prev) => prev.map((r) => (r.key === row.key ? { ...r, label: e.target.value } : r)))}
              />
              <div>
                <TextInput
                  aria-label={`Valor del contacto ${i + 1}`}
                  placeholder={CONTACT_HINTS[row.type]}
                  value={row.value}
                  maxLength={300}
                  onChange={(e) => setContacts((prev) => prev.map((r) => (r.key === row.key ? { ...r, value: e.target.value } : r)))}
                />
                {errors[`contacts.${i}.value`] ? <p className="mt-1 text-xs font-semibold text-red-200">{errors[`contacts.${i}.value`]}</p> : null}
              </div>
              <Button variant="ghost" size="md" aria-label={`Quitar contacto ${i + 1}`} onClick={() => setContacts((prev) => prev.filter((r) => r.key !== row.key))}>
                <TrashIcon className="size-4" />
              </Button>
            </div>
          ))}
          <Button
            variant="ghost"
            size="sm"
            icon={<PlusIcon className="size-4" />}
            disabled={contacts.length >= 20}
            onClick={() => setContacts((prev) => [...prev, { key: nextKey(), type: 'whatsapp', label: '', value: '' }])}
          >
            Agregar contacto
          </Button>
        </fieldset>

        {/* Imágenes */}
        <fieldset className="space-y-3">
          <legend className="text-sm font-bold">
            Imágenes ({images.length}/{api.MAX_PROJECT_IMAGES}) · la primera es la portada
          </legend>
          {images.length > 0 ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {images.map((it, i) => (
                <li key={it.key} className={cn('overflow-hidden rounded-2xl bg-white/10 ring-1', i === 0 ? 'ring-impulso-gold' : 'ring-white/15')}>
                  <div className="relative aspect-[16/10] bg-black/30">
                    <img src={imgSrc(it)} alt="" className="size-full object-cover" />
                    {i === 0 ? (
                      <span className="absolute top-2 left-2 rounded-full bg-impulso-gold px-2 py-0.5 text-[0.65rem] font-extrabold text-white uppercase">Portada</span>
                    ) : null}
                    {it.kind === 'new' && (it.status === 'compressing' || it.status === 'uploading') ? (
                      <div className="absolute inset-0 grid place-items-center bg-black/55 text-sm font-bold">
                        <span className="flex items-center gap-2">
                          <Spinner size="sm" />
                          {it.status === 'compressing' ? 'Optimizando…' : 'Subiendo…'}
                        </span>
                      </div>
                    ) : null}
                  </div>
                  <div className="space-y-2 p-2">
                    {it.kind === 'new' ? (
                      <p className={cn('truncate text-xs', it.status === 'error' ? 'font-semibold text-red-200' : 'text-white/70')}>
                        {it.status === 'error'
                          ? it.error
                          : it.compressed
                            ? `Nueva · ${kb(it.compressed.fullBlob.size)} + miniatura ${kb(it.compressed.thumbBlob.size)}`
                            : it.fileName}
                      </p>
                    ) : null}
                    <TextInput
                      aria-label={`Texto alternativo de la imagen ${i + 1}`}
                      placeholder="Texto alternativo (opcional)"
                      value={it.alt}
                      maxLength={200}
                      className="py-1.5 text-sm"
                      onChange={(e) => setImages((prev) => prev.map((p) => (p.key === it.key ? { ...p, alt: e.target.value } : p)))}
                    />
                    <div className="flex justify-between gap-1">
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" aria-label="Mover antes" disabled={i === 0 || saving} onClick={() => moveImage(i, -1)}>
                          <ArrowUpIcon className="size-4 -rotate-90" />
                        </Button>
                        <Button variant="ghost" size="sm" aria-label="Mover después" disabled={i === images.length - 1 || saving} onClick={() => moveImage(i, 1)}>
                          <ArrowDownIcon className="size-4 -rotate-90" />
                        </Button>
                      </div>
                      <Button variant="ghost" size="sm" aria-label="Quitar imagen" disabled={saving} onClick={() => removeImage(it)}>
                        <TrashIcon className="size-4" />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          {images.length < api.MAX_PROJECT_IMAGES ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              className={cn(
                'flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors',
                dragOver ? 'border-impulso-gold bg-impulso-gold/10' : 'border-white/35',
              )}
            >
              <CameraIcon className="size-8 text-white/80" />
              <p className="text-sm text-white/85">Arrastra fotos aquí o</p>
              <Button variant="gold" size="sm" onClick={() => fileInput.current?.click()} disabled={saving}>
                Elegir fotos
              </Button>
              <p className="text-xs text-white/60">Se optimizan automáticamente (WebP ≤ 1200 px + miniatura ≤ 480 px).</p>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
          ) : null}
        </fieldset>

        <div className="grid items-end gap-4 sm:grid-cols-2">
          <Field label="Orden" hint="Menor número = aparece primero." error={errors.display_order}>
            {(id, d) => (
              <TextInput id={id} aria-describedby={d} type="number" inputMode="numeric" min={0} value={displayOrder} onChange={(e) => setDisplayOrder(e.target.value)} />
            )}
          </Field>
          <label className="flex min-h-11 items-center gap-3">
            <Switch checked={published} onChange={setPublished} label="Publicado" />
            <span className="font-bold">{published ? 'Publicado (visible para todos)' : 'Borrador (solo administradores)'}</span>
          </label>
        </div>
      </form>
    </Modal>
  );
}
