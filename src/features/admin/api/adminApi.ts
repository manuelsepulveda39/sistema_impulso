/**
 * Acceso a datos del panel /admin (cliente `supabaseAdmin`, con JWT del administrador).
 * La autorización real está en el servidor: RLS con `is_admin()`, RPCs `admin_*` con
 * `assert_admin()` y triggers de integridad (ARCHITECTURE.md §8.2 y §12).
 */
import { z } from 'zod';
import { env } from '@/lib/env';
import { AppError, fromPostgrestError, toAppErrorCode } from '@/lib/errors';
import { OPTION_IMAGES_BUCKET } from '@/lib/storage';
import { parseOrThrow, REQUEST_TIMEOUT_MS } from '@/lib/rpc';
import { ProjectionModeSchema, ProjectionStateSchema, type ProjectionMode, type ProjectionState } from '@/lib/validation/schemas';
import { supabaseAdmin as db } from '@/lib/supabaseAdmin';
import { newRequestId } from '@/lib/uuid';
import type { CompressedImage } from '@/lib/imageCompression';
import type { Database } from '@/types/database.types';
import {
  AGENDA_COLUMNS,
  AgendaRowSchema,
  AdminProfileSchema,
  CreatedGroupsResponseSchema,
  GROUP_COLUMNS,
  GroupRowSchema,
  LiveParticipationSchema,
  OPTION_COLUMNS,
  OptionRowSchema,
  QUESTION_COLUMNS,
  QuestionResultsSchema,
  QuestionRowSchema,
  RegeneratedCodeResponseSchema,
  type AdminProfile,
  type AgendaFormValues,
  type AgendaRow,
  type GroupRow,
  type IssuedCode,
  type LiveQuestion,
  type OptionRow,
  type QuestionFormValues,
  type QuestionResults,
  type QuestionRow,
} from './schemas';

type Result = { data: unknown; error: Parameters<typeof fromPostgrestError>[0] | null; status: number };

function unwrap<S extends z.ZodType>(schema: S, { data, error, status }: Result): z.infer<S> {
  if (error) throw fromPostgrestError(error, status);
  return parseOrThrow(schema, data);
}

function check({ error, status }: { error: Result['error']; status: number }): void {
  if (error) throw fromPostgrestError(error, status);
}

const timeout = () => AbortSignal.timeout(REQUEST_TIMEOUT_MS);

// =====================================================================
// Autenticación
// =====================================================================
export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return;
  if (error.status === 400 || error.code === 'invalid_credentials') throw new AppError('INVALID_CREDENTIALS', { cause: error });
  if (!error.status) throw new AppError('NETWORK', { cause: error });
  throw new AppError('UNKNOWN', { cause: error });
}

export async function signOut(): Promise<void> {
  await db.auth.signOut({ scope: 'local' });
}

/** Perfil ACTIVO en admin_users o null (RLS solo deja leer admin_users a admins activos). */
export async function getAdminProfile(userId: string): Promise<AdminProfile | null> {
  const isAdmin = await db.rpc('is_admin').abortSignal(timeout());
  if (isAdmin.error) throw fromPostgrestError(isAdmin.error, isAdmin.status);
  if (isAdmin.data !== true) return null;
  const res = await db
    .from('admin_users')
    .select('user_id, full_name, role, is_active')
    .eq('user_id', userId)
    .abortSignal(timeout())
    .maybeSingle();
  const profile = unwrap(AdminProfileSchema.nullable(), res);
  return profile?.is_active ? profile : null;
}

// =====================================================================
// Preguntas
// =====================================================================
export async function listQuestions(): Promise<QuestionRow[]> {
  const res = await db
    .from('questions')
    .select(QUESTION_COLUMNS)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true })
    .abortSignal(timeout());
  return unwrap(QuestionRowSchema.array(), res);
}

export async function createQuestion(values: QuestionFormValues): Promise<QuestionRow> {
  const res = await db.from('questions').insert(values).select(QUESTION_COLUMNS).abortSignal(timeout()).single();
  return unwrap(QuestionRowSchema, res);
}

export async function updateQuestion(id: string, patch: Partial<QuestionFormValues>): Promise<QuestionRow> {
  const res = await db.from('questions').update(patch).eq('id', id).select(QUESTION_COLUMNS).abortSignal(timeout()).single();
  return unwrap(QuestionRowSchema, res);
}

/** Borra una pregunta en borrador y, después, sus fotos (best effort). */
export async function deleteQuestion(id: string, imagePaths: string[]): Promise<void> {
  check(await db.from('questions').delete().eq('id', id).abortSignal(timeout()));
  await removeImages(imagePaths);
}

type AdminRpcName = Extract<keyof Database['public']['Functions'], `admin_${string}`>;

/** RPC admin_* con respuesta validada por Zod (las RPCs devuelven jsonb → `Json` en los tipos generados). */
async function adminRpc<S extends z.ZodType>(schema: S, fn: AdminRpcName, args: Record<string, unknown>): Promise<z.infer<S>> {
  const res = await db.rpc(fn, args as never).abortSignal(timeout());
  return unwrap(schema, res);
}

const AnyObject = z.record(z.string(), z.unknown());

export const openQuestion = (id: string) => adminRpc(AnyObject, 'admin_open_question', { p_question_id: id });
export const closeQuestion = (id: string) => adminRpc(AnyObject, 'admin_close_question', { p_question_id: id });
export const setResultsVisible = (id: string, visible: boolean) =>
  adminRpc(AnyObject, 'admin_set_results_visible', { p_question_id: id, p_visible: visible });
export const archiveQuestion = (id: string, reason: string | null) =>
  adminRpc(AnyObject, 'admin_archive_question', { p_question_id: id, p_reason: reason });
export const reorderQuestions = (ids: string[]) => adminRpc(z.unknown(), 'admin_reorder_questions', { p_ids: ids });
export const getQuestionResults = (id: string): Promise<QuestionResults> =>
  adminRpc(QuestionResultsSchema, 'admin_get_question_results', { p_question_id: id });
export const getLiveParticipation = (): Promise<LiveQuestion[]> => adminRpc(LiveParticipationSchema, 'admin_get_live_participation', {});

// =====================================================================
// Opciones + fotos (bucket option-images)
// =====================================================================
export async function listOptions(): Promise<OptionRow[]> {
  const res = await db
    .from('question_options')
    .select(OPTION_COLUMNS)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true })
    .abortSignal(timeout());
  return unwrap(OptionRowSchema.array(), res);
}

export async function createOption(questionId: string, label: string, displayOrder: number, isBlank = false): Promise<OptionRow> {
  const res = await db
    .from('question_options')
    .insert({ question_id: questionId, label, display_order: displayOrder, is_blank: isBlank })
    .select(OPTION_COLUMNS)
    .abortSignal(timeout())
    .single();
  return unwrap(OptionRowSchema, res);
}

/** Texto por defecto de la opción blanca creada automáticamente. */
export const BLANK_OPTION_LABEL = 'Voto en blanco';

/**
 * Multi-ganador: garantiza la opción "Voto en blanco" (is_blank) de la pregunta.
 * Idempotente; el índice único parcial impide que existan dos.
 */
export async function ensureBlankOption(questionId: string): Promise<void> {
  const res = await db
    .from('question_options')
    .select('display_order, is_blank')
    .eq('question_id', questionId)
    .abortSignal(timeout());
  const rows = unwrap(z.array(z.object({ display_order: z.number().int(), is_blank: z.boolean() })), res);
  if (rows.some((r) => r.is_blank)) return;
  const lastOrder = rows.reduce((max, r) => Math.max(max, r.display_order), 0);
  await createOption(questionId, BLANK_OPTION_LABEL, lastOrder + 1000, true);
}

export async function updateOption(id: string, patch: { label?: string; image_path?: string | null; is_blank?: boolean }): Promise<OptionRow> {
  const res = await db.from('question_options').update(patch).eq('id', id).select(OPTION_COLUMNS).abortSignal(timeout()).single();
  return unwrap(OptionRowSchema, res);
}

export async function deleteOption(option: OptionRow): Promise<void> {
  check(await db.from('question_options').delete().eq('id', option.id).abortSignal(timeout()));
  if (option.image_path) await removeImages([option.image_path]);
}

export const reorderOptions = (questionId: string, ids: string[]) =>
  adminRpc(z.unknown(), 'admin_reorder_options', { p_question_id: questionId, p_ids: ids });

/** Borrado best effort de archivos sin uso (un fallo aquí no debe romper el flujo). */
export async function removeImages(paths: string[]): Promise<void> {
  const clean = paths.filter(Boolean);
  if (clean.length === 0) return;
  const { error } = await db.storage.from(OPTION_IMAGES_BUCKET).remove(clean);
  if (error) console.warn('No se pudieron borrar imágenes antiguas de option-images', error);
}

/**
 * Sube la foto comprimida con nombre único `<question_id>/<option_id>-<uuid>.<ext>`, guarda
 * SOLO la ruta en `image_path` y, si todo salió bien, borra la foto anterior.
 */
export async function replaceOptionImage(option: OptionRow, image: CompressedImage): Promise<OptionRow> {
  const path = `${option.question_id}/${option.id}-${newRequestId()}.${image.extension}`;
  const upload = await db.storage.from(OPTION_IMAGES_BUCKET).upload(path, image.blob, {
    contentType: image.mime,
    cacheControl: '31536000', // nombre único → se puede cachear "para siempre"
    upsert: false,
  });
  if (upload.error) throw new AppError('UPLOAD_FAILED', { cause: upload.error });

  try {
    const updated = await updateOption(option.id, { image_path: path });
    if (option.image_path && option.image_path !== path) await removeImages([option.image_path]);
    return updated;
  } catch (error) {
    await removeImages([path]); // no dejar huérfana la nueva si la BD la rechazó
    throw error;
  }
}

export async function clearOptionImage(option: OptionRow): Promise<OptionRow> {
  const updated = await updateOption(option.id, { image_path: null });
  if (option.image_path) await removeImages([option.image_path]);
  return updated;
}

// =====================================================================
// Grupos y códigos
// =====================================================================
export async function listGroups(): Promise<GroupRow[]> {
  const res = await db.from('voter_groups').select(GROUP_COLUMNS).order('name', { ascending: true }).abortSignal(timeout());
  return unwrap(GroupRowSchema.array(), res);
}

export async function updateGroup(id: string, patch: { name?: string; votes_allowed?: number; is_active?: boolean }): Promise<GroupRow> {
  const res = await db.from('voter_groups').update(patch).eq('id', id).select(GROUP_COLUMNS).abortSignal(timeout()).single();
  try {
    return unwrap(GroupRowSchema, res);
  } catch (error) {
    if (error instanceof AppError && error.code === 'DUPLICATE') throw new AppError('GROUP_NAME_TAKEN', { cause: error });
    throw error;
  }
}

export async function deleteGroup(id: string): Promise<void> {
  check(await db.from('voter_groups').delete().eq('id', id).abortSignal(timeout()));
}

export const revokeGroupSessions = (groupId: string) => adminRpc(z.number().int(), 'admin_revoke_group_sessions', { p_group_id: groupId });

const EdgeErrorSchema = z.object({ ok: z.literal(false), error: z.object({ code: z.string() }) });

async function callGroupCodeFunction(body: Record<string, unknown>): Promise<unknown> {
  const { data } = await db.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AppError('UNAUTHENTICATED');

  let response: Response;
  try {
    response = await fetch(`${env.supabaseUrl}/functions/v1/admin-manage-group-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: env.publishableKey, Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (cause) {
    throw new AppError(cause instanceof DOMException && cause.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK', { cause });
  }
  const json: unknown = await response.json().catch(() => null);
  if (response.ok) return json;
  const parsed = EdgeErrorSchema.safeParse(json);
  if (parsed.success) throw new AppError(toAppErrorCode(parsed.data.error.code));
  if (response.status === 401) throw new AppError('UNAUTHENTICATED');
  throw new AppError(response.status >= 500 ? 'INTERNAL_ERROR' : 'UNKNOWN');
}

export async function createGroups(groups: Array<{ name: string; votesAllowed: number }>): Promise<IssuedCode[]> {
  const json = await callGroupCodeFunction({ action: 'create', groups });
  return parseOrThrow(CreatedGroupsResponseSchema, json).groups.map((g) => ({
    groupId: g.id,
    groupName: g.name,
    votesAllowed: g.votesAllowed,
    code: g.code,
    kind: 'created' as const,
  }));
}

export async function regenerateGroupCode(groupId: string): Promise<IssuedCode> {
  const json = await callGroupCodeFunction({ action: 'regenerate', groupId });
  const { group } = parseOrThrow(RegeneratedCodeResponseSchema, json);
  return { groupId: group.id, groupName: group.name, code: group.code, kind: 'regenerated', revokedSessions: group.revokedSessions };
}

// =====================================================================
// Orden del día
// =====================================================================
export async function listAgenda(): Promise<AgendaRow[]> {
  const res = await db.from('agenda_items').select(AGENDA_COLUMNS).order('display_order', { ascending: true }).abortSignal(timeout());
  return unwrap(AgendaRowSchema.array(), res);
}

export async function createAgendaItem(values: AgendaFormValues, displayOrder: number): Promise<AgendaRow> {
  const res = await db
    .from('agenda_items')
    .insert({ ...values, display_order: displayOrder })
    .select(AGENDA_COLUMNS)
    .abortSignal(timeout())
    .single();
  return unwrap(AgendaRowSchema, res);
}

export async function updateAgendaItem(id: string, patch: Partial<AgendaFormValues>): Promise<AgendaRow> {
  const res = await db.from('agenda_items').update(patch).eq('id', id).select(AGENDA_COLUMNS).abortSignal(timeout()).single();
  return unwrap(AgendaRowSchema, res);
}

export async function deleteAgendaItem(id: string): Promise<void> {
  check(await db.from('agenda_items').delete().eq('id', id).abortSignal(timeout()));
}

export const reorderAgenda = (ids: string[]) => adminRpc(z.unknown(), 'admin_reorder_agenda', { p_ids: ids });

/** Estado al que pasa el punto que deja de estar «En curso». */
export type PreviousAgendaStatus = 'done' | 'pending';

/**
 * Cambio ATÓMICO de punto activo (§7.7): el anterior pasa a `previousStatus` y `itemId`
 * queda «En curso». `itemId = null` solo desactiva el punto actual.
 */
export const setActiveAgendaItem = (itemId: string | null, previousStatus: PreviousAgendaStatus = 'done') =>
  adminRpc(
    z.object({ active_item_id: z.uuid().nullable(), previous_item_id: z.uuid().nullable() }),
    'admin_set_active_agenda_item',
    { p_item_id: itemId, p_previous_status: previousStatus },
  );

// =====================================================================
// Proyección (projection_settings vía RPC)
// =====================================================================
export async function getProjectionState(): Promise<ProjectionState> {
  return unwrap(ProjectionStateSchema, await db.rpc('get_projection_state').abortSignal(timeout()));
}

export const setProjectionMode = (mode: ProjectionMode) =>
  adminRpc(z.object({ mode: ProjectionModeSchema, updated_at: z.string() }).loose(), 'admin_set_projection_mode', { p_mode: mode });
