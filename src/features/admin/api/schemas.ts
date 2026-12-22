/**
 * Contratos Zod del panel /admin. Reflejan EXACTAMENTE:
 *  - columnas con privilegio de lectura para `authenticated` (20261218120400_security_rls.sql);
 *  - respuestas de las RPCs admin_* (20261218120300_admin_rpcs.sql);
 *  - respuestas de la Edge Function admin-manage-group-code.
 */
import { z } from 'zod';
import { AgendaStatusSchema } from '@/lib/validation/schemas';

const ts = z.string().min(1);

// ---------- Filas ----------
export const AdminProfileSchema = z.object({
  user_id: z.uuid(),
  full_name: z.string(),
  role: z.enum(['owner', 'admin', 'moderator']),
  is_active: z.boolean(),
});
export type AdminProfile = z.infer<typeof AdminProfileSchema>;

export const QuestionStatusSchema = z.enum(['draft', 'open', 'closed', 'archived']);
export type QuestionStatus = z.infer<typeof QuestionStatusSchema>;

export const QuestionRowSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  status: QuestionStatusSchema,
  results_visible: z.boolean(),
  max_votes_per_group: z.number().int().nullable(),
  winners_count: z.number().int().min(1),
  total_votes_enabled_snapshot: z.number().int().nullable(),
  display_order: z.number().int(),
  opened_at: ts.nullable(),
  closed_at: ts.nullable(),
  created_at: ts,
});
export type QuestionRow = z.infer<typeof QuestionRowSchema>;
export const QUESTION_COLUMNS =
  'id, title, description, status, results_visible, max_votes_per_group, winners_count, total_votes_enabled_snapshot, display_order, opened_at, closed_at, created_at';

export const OptionRowSchema = z.object({
  id: z.uuid(),
  question_id: z.uuid(),
  label: z.string(),
  image_path: z.string().nullable(),
  display_order: z.number().int(),
  is_blank: z.boolean(),
  created_at: ts,
});
export type OptionRow = z.infer<typeof OptionRowSchema>;
export const OPTION_COLUMNS = 'id, question_id, label, image_path, display_order, is_blank, created_at';

// code_hash NO tiene privilegio de lectura: nunca se pide.
export const GroupRowSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code_version: z.number().int(),
  votes_allowed: z.number().int(),
  is_active: z.boolean(),
  created_at: ts,
  updated_at: ts,
});
export type GroupRow = z.infer<typeof GroupRowSchema>;
export const GROUP_COLUMNS = 'id, name, code_version, votes_allowed, is_active, created_at, updated_at';

export const AgendaRowSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  start_label: z.string().nullable(),
  status: AgendaStatusSchema,
  display_order: z.number().int(),
});
export type AgendaRow = z.infer<typeof AgendaRowSchema>;
export const AGENDA_COLUMNS = 'id, title, description, start_label, status, display_order';

// ---------- RPCs ----------
export const LiveQuestionSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  opened_at: ts.nullable(),
  winners_count: z.number().int().min(1).default(1),
  votes_enabled: z.number().int().nullable(),
  votes_cast: z.number().int(),
  groups: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      votes_quota: z.number().int(),
      votes_used: z.number().int(),
    }),
  ),
});
export type LiveQuestion = z.infer<typeof LiveQuestionSchema>;
export const LiveParticipationSchema = z.array(LiveQuestionSchema);

export const QuestionResultsSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: QuestionStatusSchema,
  results_visible: z.boolean(),
  winners_count: z.number().int().min(1).default(1),
  opened_at: ts.nullable(),
  closed_at: ts.nullable(),
  /** Papeletas habilitadas / emitidas (ballot_receipts). */
  votes_enabled: z.number().int().nullable(),
  votes_cast: z.number().int(),
  /** Selecciones totales (filas de votes = votes_cast × winners_count). */
  selections_cast: z.number().int().optional(),
  options: z.array(
    z.object({
      id: z.uuid(),
      label: z.string(),
      image_path: z.string().nullable(),
      display_order: z.number().int(),
      is_blank: z.boolean().default(false),
      votes: z.number().int(),
    }),
  ),
});
export type QuestionResults = z.infer<typeof QuestionResultsSchema>;

// ---------- Edge Function admin-manage-group-code ----------
export const CreatedGroupsResponseSchema = z.object({
  ok: z.literal(true),
  action: z.literal('create'),
  groups: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      votesAllowed: z.number().int(),
      isActive: z.boolean(),
      code: z.string().regex(/^[0-9]{4}$/),
    }),
  ),
});

export const RegeneratedCodeResponseSchema = z.object({
  ok: z.literal(true),
  action: z.literal('regenerate'),
  group: z.object({
    id: z.uuid(),
    name: z.string(),
    codeVersion: z.number().int(),
    revokedSessions: z.number().int(),
    code: z.string().regex(/^[0-9]{4}$/),
  }),
});

/** Código en claro para mostrar UNA vez (solo vive en memoria del modal). */
export interface IssuedCode {
  groupId: string;
  groupName: string;
  votesAllowed?: number;
  code: string;
  kind: 'created' | 'regenerated';
  revokedSessions?: number;
}

// ---------- Formularios (límites = CHECKs de la BD) ----------
const optionalText = (max: number, msg: string) =>
  z
    .string()
    .trim()
    .max(max, msg)
    .transform((v) => (v === '' ? null : v));

export const QuestionFormSchema = z.object({
  title: z.string().trim().min(1, 'El título es obligatorio.').max(300, 'Máximo 300 caracteres.'),
  description: optionalText(5000, 'Máximo 5000 caracteres.'),
  max_votes_per_group: z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : Number(v)))
    .pipe(z.number().int('Debe ser un número entero.').min(1, 'Mínimo 1.').max(50, 'Máximo 50.').nullable()),
  winners_count: z.coerce
    .number()
    .int('Debe ser un número entero.')
    .min(1, 'Mínimo 1 ganador.')
    .max(50, 'Máximo 50.'),
  display_order: z.coerce.number().int('Debe ser un número entero.'),
});
export type QuestionFormValues = z.infer<typeof QuestionFormSchema>;

export const OptionLabelSchema = z.string().trim().min(1, 'La opción necesita un texto.').max(300, 'Máximo 300 caracteres.');

export const GroupFormSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio.').max(120, 'Máximo 120 caracteres.'),
  votes_allowed: z.coerce.number().int('Debe ser un número entero.').min(1, 'Mínimo 1 voto.').max(50, 'Máximo 50 votos.'),
});
export type GroupFormValues = z.infer<typeof GroupFormSchema>;

export const AgendaFormSchema = z.object({
  title: z.string().trim().min(1, 'El título es obligatorio.').max(200, 'Máximo 200 caracteres.'),
  description: optionalText(2000, 'Máximo 2000 caracteres.'),
  start_label: optionalText(40, 'Máximo 40 caracteres.'),
  status: AgendaStatusSchema,
});
export type AgendaFormValues = z.infer<typeof AgendaFormSchema>;
