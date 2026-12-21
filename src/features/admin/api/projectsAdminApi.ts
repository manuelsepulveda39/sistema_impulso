/**
 * CRUD del Banco de proyectos desde /admin (cliente con sesión; RLS is_admin() en el servidor).
 * Imágenes: par full + thumb en el bucket público `project-images`
 *   projects/{projectId}/{uuid}-full.{ext}  y  projects/{projectId}/{uuid}-thumb.{ext}
 * Al borrar un proyecto o una imagen también se borran sus archivos (best effort).
 */
import { z } from 'zod';
import { AppError, fromPostgrestError } from '@/lib/errors';
import type { CompressedProjectImage } from '@/lib/imageCompression';
import { parseOrThrow, REQUEST_TIMEOUT_MS } from '@/lib/rpc';
import { PROJECT_IMAGES_BUCKET } from '@/lib/storage';
import { supabaseAdmin as db } from '@/lib/supabaseAdmin';
import { newRequestId } from '@/lib/uuid';
import { invalidateProjectsCache, normalizeSearch } from '@/features/projects/api/projectsApi';
import { ProjectContactSchema, ProjectImageSchema, ProjectLeaderSchema, type ProjectContact, type ProjectLeader } from '@/features/projects/api/schemas';

export const MAX_PROJECT_IMAGES = 6;

const ADMIN_COLUMNS =
  'id, initiative, objectives, needs, leaders, contacts, is_published, display_order, created_at, updated_at, project_images(id, image_path, thumb_path, alt_text, display_order)';

export const AdminProjectSchema = z.object({
  id: z.uuid(),
  initiative: z.string(),
  objectives: z.string(),
  needs: z.string(),
  leaders: z.array(ProjectLeaderSchema),
  contacts: z.array(ProjectContactSchema),
  is_published: z.boolean(),
  display_order: z.number().int(),
  created_at: z.string(),
  updated_at: z.string(),
  project_images: z.array(ProjectImageSchema),
});
export type AdminProject = z.infer<typeof AdminProjectSchema>;

export interface ProjectInput {
  initiative: string;
  objectives: string;
  needs: string;
  leaders: ProjectLeader[];
  contacts: ProjectContact[];
  is_published: boolean;
  display_order: number;
}

const timeout = () => AbortSignal.timeout(REQUEST_TIMEOUT_MS);

type Res = { data: unknown; error: Parameters<typeof fromPostgrestError>[0] | null; status: number };
function unwrap<S extends z.ZodType>(schema: S, { data, error, status }: Res): z.infer<S> {
  if (error) throw fromPostgrestError(error, status);
  return parseOrThrow(schema, data);
}
function check({ error, status }: { error: Res['error']; status: number }): void {
  if (error) throw fromPostgrestError(error, status);
}

const sortImages = (p: AdminProject): AdminProject => ({
  ...p,
  project_images: [...p.project_images].sort((a, b) => a.display_order - b.display_order),
});

export async function listAdminProjects(): Promise<AdminProject[]> {
  const res = await db
    .from('projects')
    .select(ADMIN_COLUMNS)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false })
    .abortSignal(timeout());
  return unwrap(z.array(AdminProjectSchema), res).map(sortImages);
}

/** Filtro local (mismo criterio sin tildes que el buscador público). */
export function matchesSearch(project: AdminProject, search: string): boolean {
  const term = normalizeSearch(search);
  if (!term) return true;
  const haystack = normalizeSearch(
    [project.initiative, project.objectives, project.needs, ...project.leaders.map((l) => l.name)].join(' '),
  );
  return haystack.includes(term);
}

function clean(input: ProjectInput) {
  return {
    initiative: input.initiative.trim(),
    objectives: input.objectives.trim(),
    needs: input.needs.trim(),
    leaders: input.leaders.map((l) => ({ name: l.name.trim(), ...(l.role?.trim() ? { role: l.role.trim() } : {}) })),
    contacts: input.contacts.map((c) => ({ type: c.type, value: c.value.trim(), ...(c.label?.trim() ? { label: c.label.trim() } : {}) })),
    is_published: input.is_published,
    display_order: input.display_order,
  };
}

export async function createProject(input: ProjectInput): Promise<AdminProject> {
  const res = await db.from('projects').insert(clean(input)).select(ADMIN_COLUMNS).abortSignal(timeout()).single();
  invalidateProjectsCache();
  return sortImages(unwrap(AdminProjectSchema, res));
}

export async function updateProject(id: string, input: ProjectInput): Promise<AdminProject> {
  const res = await db.from('projects').update(clean(input)).eq('id', id).select(ADMIN_COLUMNS).abortSignal(timeout()).single();
  invalidateProjectsCache();
  return sortImages(unwrap(AdminProjectSchema, res));
}

export async function setProjectPublished(id: string, published: boolean): Promise<void> {
  check(await db.from('projects').update({ is_published: published }).eq('id', id).abortSignal(timeout()));
  invalidateProjectsCache();
}

export async function reorderProjects(ids: string[]): Promise<void> {
  check(await db.rpc('admin_reorder_projects', { p_ids: ids }).abortSignal(timeout()));
  invalidateProjectsCache();
}

/** Borra el proyecto (las filas de imágenes caen por ON DELETE CASCADE) y luego sus archivos. */
export async function deleteProject(project: AdminProject): Promise<void> {
  check(await db.from('projects').delete().eq('id', project.id).abortSignal(timeout()));
  invalidateProjectsCache();
  await removeProjectFiles(project.project_images.flatMap((i) => [i.image_path, i.thumb_path]));
}

export async function removeProjectFiles(paths: string[]): Promise<void> {
  const list = paths.filter(Boolean);
  if (list.length === 0) return;
  const { error } = await db.storage.from(PROJECT_IMAGES_BUCKET).remove(list);
  if (error) console.warn('No se pudieron borrar archivos de project-images', error);
}

/** Sube el par full + thumb y registra la fila. Si la BD la rechaza, borra los archivos. */
export async function addProjectImage(
  projectId: string,
  image: CompressedProjectImage,
  { altText, displayOrder }: { altText: string | null; displayOrder: number },
): Promise<string> {
  const base = `projects/${projectId}/${newRequestId()}`;
  const fullPath = `${base}-full.${image.extension}`;
  const thumbPath = `${base}-thumb.${image.extension}`;
  const options = { contentType: image.contentType, cacheControl: '31536000', upsert: false };

  const full = await db.storage.from(PROJECT_IMAGES_BUCKET).upload(fullPath, image.fullBlob, options);
  if (full.error) throw new AppError('UPLOAD_FAILED', { cause: full.error });
  const thumb = await db.storage.from(PROJECT_IMAGES_BUCKET).upload(thumbPath, image.thumbBlob, options);
  if (thumb.error) {
    await removeProjectFiles([fullPath]);
    throw new AppError('UPLOAD_FAILED', { cause: thumb.error });
  }

  const res = await db
    .from('project_images')
    .insert({ project_id: projectId, image_path: fullPath, thumb_path: thumbPath, alt_text: altText, display_order: displayOrder })
    .select('id')
    .abortSignal(timeout())
    .single();
  if (res.error) {
    await removeProjectFiles([fullPath, thumbPath]);
    throw fromPostgrestError(res.error, res.status);
  }
  invalidateProjectsCache();
  return res.data.id;
}

export async function deleteProjectImage(image: { id: string; image_path: string; thumb_path: string }): Promise<void> {
  check(await db.from('project_images').delete().eq('id', image.id).abortSignal(timeout()));
  invalidateProjectsCache();
  await removeProjectFiles([image.image_path, image.thumb_path]);
}

export async function updateProjectImageAlt(id: string, altText: string | null): Promise<void> {
  check(await db.from('project_images').update({ alt_text: altText }).eq('id', id).abortSignal(timeout()));
  invalidateProjectsCache();
}

export async function reorderProjectImages(projectId: string, ids: string[]): Promise<void> {
  check(await db.rpc('admin_reorder_project_images', { p_project_id: projectId, p_ids: ids }).abortSignal(timeout()));
  invalidateProjectsCache();
}
