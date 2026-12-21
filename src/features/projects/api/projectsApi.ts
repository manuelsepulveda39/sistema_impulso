/**
 * Lecturas públicas del Banco de proyectos (cliente SIN sesión: RLS solo deja ver lo publicado).
 * Listado paginado con range() y caché en memoria de 60 s (el banco cambia poco y cientos de
 * celulares lo abren a la vez). El panel /admin invalida la caché al editar.
 */
import { AppError, fromPostgrestError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { ProjectCardSchema, ProjectDetailSchema, type ProjectCard, type ProjectDetail, type ProjectPage } from './schemas';

export const PAGE_SIZE = 12;
const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 12_000;

const cache = new Map<string, { at: number; value: unknown }>();

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return Promise.resolve(hit.value as T);
  return load().then((value) => {
    cache.set(key, { at: Date.now(), value });
    return value;
  });
}

/** Lo llama el panel /admin tras crear, editar, ocultar o borrar proyectos. */
export function invalidateProjectsCache(): void {
  cache.clear();
}

/**
 * Normaliza el término igual que `app_private.search_normalize` en el servidor (minúsculas, sin
 * tildes) y elimina comodines de LIKE/PostgREST para que el texto se busque literal.
 */
export function normalizeSearch(term: string): string {
  return term
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[%_*\\,()"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

const CARD_COLUMNS =
  'id, initiative, objectives_excerpt, leaders, cover:project_images(thumb_path, alt_text), photos:project_images(count)';

export function listProjects({ page, search }: { page: number; search: string }): Promise<ProjectPage> {
  const term = normalizeSearch(search);
  return cached(`list|${term}|${page}`, async () => {
    const from = page * PAGE_SIZE;
    let query = supabase
      .from('projects')
      .select(CARD_COLUMNS, { count: 'exact' })
      .eq('is_published', true)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: false })
      .order('display_order', { referencedTable: 'cover', ascending: true })
      .limit(1, { referencedTable: 'cover' })
      .range(from, from + PAGE_SIZE - 1);
    if (term) query = query.ilike('search_text', `%${term}%`);

    const { data, error, status, count } = await query.abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
    if (error) throw fromPostgrestError(error, status);
    const rows = ProjectCardSchema.array().safeParse(data);
    if (!rows.success) throw new AppError('INVALID_RESPONSE');

    const items: ProjectCard[] = rows.data.map((row) => ({
      id: row.id,
      initiative: row.initiative,
      excerpt: row.objectives_excerpt ?? '',
      leaders: row.leaders,
      coverPath: row.cover[0]?.thumb_path ?? null,
      coverAlt: row.cover[0]?.alt_text ?? null,
      photoCount: row.photos[0]?.count ?? 0,
    }));
    return { items, total: count ?? items.length };
  });
}

/** Detalle completo; `null` si no existe o no está publicado. */
export function getProject(id: string): Promise<ProjectDetail | null> {
  return cached(`detail|${id}`, async () => {
    const { data, error, status } = await supabase
      .from('projects')
      .select(
        'id, initiative, objectives, needs, leaders, contacts, is_published, display_order, created_at, updated_at, project_images(id, image_path, thumb_path, alt_text, display_order)',
      )
      .eq('id', id)
      .order('display_order', { referencedTable: 'project_images', ascending: true })
      .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS))
      .maybeSingle();
    if (error) throw fromPostgrestError(error, status);
    if (!data) return null;
    const parsed = ProjectDetailSchema.safeParse(data);
    if (!parsed.success) throw new AppError('INVALID_RESPONSE');
    return parsed.data;
  });
}
