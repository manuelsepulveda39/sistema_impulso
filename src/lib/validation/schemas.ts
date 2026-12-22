import { z } from 'zod';

/**
 * Contratos Zod de las respuestas del servidor (ARCHITECTURE.md §9).
 * Reflejan EXACTAMENTE lo que devuelven las RPCs desplegadas en
 * supabase/migrations/20261218120200_voter_rpcs.sql y la Edge Function
 * supabase/functions/validate-voter-code.
 */

const isoDate = z.string().min(1);

// ---------- Edge Function validate-voter-code ----------
export const VoterLoginSuccessSchema = z.object({
  ok: z.literal(true),
  session: z.object({
    token: z.string().regex(/^[0-9a-f]{64}$/),
    groupName: z.string(),
    votesAllowed: z.number().int(),
    expiresAt: isoDate,
  }),
});

export const EdgeErrorSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.string(),
    retryAfter: z.number().optional(),
  }),
});

// ---------- Opciones ----------
export const BallotOptionSchema = z.object({
  id: z.uuid(),
  label: z.string(),
  image_path: z.string().nullable(),
  display_order: z.number().int(),
  /** "Voto en blanco": recibe las selecciones no usadas de cada papeleta (máx. 1 por pregunta). */
  is_blank: z.boolean().default(false),
});
export type BallotOption = z.infer<typeof BallotOptionSchema>;

// ---------- get_voter_context ----------
export const OpenQuestionSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  allow_repeat_option: z.boolean(),
  /** x: selecciones por papeleta (candidatos distintos + blancos automáticos). */
  winners_count: z.number().int().min(1).default(1),
  votes_quota: z.number().int(),
  votes_used: z.number().int(),
  votes_remaining: z.number().int(),
  options: z.array(BallotOptionSchema),
});
export type OpenQuestion = z.infer<typeof OpenQuestionSchema>;

export const VoterContextSchema = z.object({
  group_name: z.string(),
  votes_allowed: z.number().int(),
  session_expires_at: isoDate,
  open_questions: z.array(OpenQuestionSchema),
  server_time: isoDate,
});
export type VoterContext = z.infer<typeof VoterContextSchema>;

// ---------- cast_ballot (§9.4) — solo datos del comprobante, nunca las opciones ----------
export const CastVoteResultSchema = z.object({
  ok: z.literal(true).optional(),
  receipt_code: z.string(),
  question_id: z.uuid(),
  vote_seq: z.number().int(),
  votes_allowed: z.number().int(),
  votes_remaining: z.number().int(),
  submitted_at: isoDate,
  server_time: isoDate,
  idempotent_replay: z.boolean(),
});
export type CastVoteResult = z.infer<typeof CastVoteResultSchema>;

// ---------- get_results_summary ----------
// `votes` SOLO existe cuando la pregunta está cerrada y publicada.
export const ResultOptionSchema = BallotOptionSchema.extend({
  votes: z.number().int().optional(),
});
export type ResultOption = z.infer<typeof ResultOptionSchema>;

export const ResultQuestionSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  // El servidor solo devuelve 'open' y 'closed' (draft/archived nunca son públicas).
  status: z.enum(['open', 'closed']),
  results_visible: z.boolean(),
  winners_count: z.number().int().min(1).default(1),
  opened_at: isoDate.nullable(),
  closed_at: isoDate.nullable(),
  /** Papeletas emitidas (ballot_receipts), nunca filas de votes. */
  votes_cast: z.number().int(),
  /** Papeletas habilitadas (snapshot), no multiplicadas por winners_count. */
  votes_enabled: z.number().int().nullable(),
  /** Total de selecciones (= votes_cast × winners_count). SOLO cuando está publicada. */
  selections_cast: z.number().int().optional(),
  groups_voted: z.number().int(),
  options: z.array(ResultOptionSchema),
});
export type ResultQuestion = z.infer<typeof ResultQuestionSchema>;

export const ResultsSummarySchema = z.array(ResultQuestionSchema);

// ---------- agenda_items ----------
export const AgendaStatusSchema = z.enum(['pending', 'in_progress', 'done', 'postponed']);
export type AgendaStatus = z.infer<typeof AgendaStatusSchema>;

export const AgendaItemSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  start_label: z.string().nullable(),
  status: AgendaStatusSchema,
  display_order: z.number().int(),
});
export type AgendaItem = z.infer<typeof AgendaItemSchema>;

// ---------- get_projection_state() (§7.7) ----------
/** v0.9.0 · Qué muestra /proyeccion: Orden del día | Votaciones | Orden de la palabra. */
export const ProjectionModeSchema = z.enum(['agenda', 'voting', 'floor_queue']);
export type ProjectionMode = z.infer<typeof ProjectionModeSchema>;

export const PROJECTION_MODE_LABEL: Record<ProjectionMode, string> = {
  agenda: 'Orden del día',
  voting: 'Votaciones',
  floor_queue: 'Orden de la palabra',
};

export const ProjectionStateSchema = z.object({
  mode: ProjectionModeSchema,
  /** Compatibilidad: siempre (mode = 'voting'). */
  show_voting: z.boolean(),
  updated_at: z.string().nullable(),
  active_agenda_item: AgendaItemSchema.nullable(),
});
export type ProjectionState = z.infer<typeof ProjectionStateSchema>;

// ---------- Pedir la palabra (§7.8) ----------
export const FloorRequestStatusSchema = z.enum(['waiting', 'speaking', 'done', 'cancelled']);

export const MyFloorRequestSchema = z.object({
  id: z.uuid(),
  queue_seq: z.number().int(),
  status: FloorRequestStatusSchema,
  /** Posición en la fila (1 = el siguiente) o null si ya no espera. */
  position: z.number().int().nullable(),
  requested_at: z.string(),
  started_at: z.string().nullable(),
});
export type MyFloorRequest = z.infer<typeof MyFloorRequestSchema>;

export const FloorQueueStateSchema = z.object({
  is_open: z.boolean(),
  server_now: z.string(),
  /** null = sin token; false = token inválido/expirado/revocado o grupo inactivo. */
  session_valid: z.boolean().nullable(),
  group_name: z.string().nullable(),
  speaking: z
    .object({ queue_seq: z.number().int(), group_name: z.string(), started_at: z.string().nullable(), is_mine: z.boolean().nullable() })
    .nullable(),
  waiting_count: z.number().int(),
  queue: z.array(
    z.object({ position: z.number().int(), queue_seq: z.number().int(), group_name: z.string(), requested_at: z.string(), is_mine: z.boolean() }),
  ),
  my_request: MyFloorRequestSchema.nullable(),
});
export type FloorQueueState = z.infer<typeof FloorQueueStateSchema>;

export const RequestFloorResultSchema = z.object({
  ok: z.literal(true),
  idempotent_replay: z.boolean(),
  request: MyFloorRequestSchema,
});
export type RequestFloorResult = z.infer<typeof RequestFloorResultSchema>;

// ---------- Formulario de código (§12.3, v0.9.0: 4 dígitos numéricos) ----------
export const VOTER_CODE_LENGTH = 4;
export const VOTER_CODE_RE = /^[0-9]{4}$/;

/** Solo dígitos, máximo 4 (al escribir o pegar). Es texto: "0482" conserva el cero inicial. */
export function formatVoterCodeInput(input: string): string {
  return input.replace(/\D/g, '').slice(0, VOTER_CODE_LENGTH);
}

/** Igual que el servidor: sin espacios y exactamente 4 dígitos. */
export const VoterCodeFormSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, ''))
  .pipe(z.string().regex(VOTER_CODE_RE, 'El código tiene 4 dígitos (por ejemplo 0482).'));
