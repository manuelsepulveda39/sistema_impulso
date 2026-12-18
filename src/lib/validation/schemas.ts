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
});
export type BallotOption = z.infer<typeof BallotOptionSchema>;

// ---------- get_voter_context ----------
export const OpenQuestionSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  allow_repeat_option: z.boolean(),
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

// ---------- cast_vote (§9.4) ----------
export const CastVoteResultSchema = z.object({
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
  opened_at: isoDate.nullable(),
  closed_at: isoDate.nullable(),
  votes_cast: z.number().int(),
  votes_enabled: z.number().int().nullable(),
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

// ---------- Formulario de código (§12.3: 8 caracteres, alfabeto sin ambigüedad) ----------
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Normaliza igual que el servidor: mayúsculas, sin espacios/guiones/puntos/guion bajo. */
export function normalizeVoterCode(input: string): string {
  return input.toUpperCase().replace(/[\s\-_.]/g, '');
}

/** Presenta como XXXX-XXXX mientras se escribe. */
export function formatVoterCodeInput(input: string): string {
  const clean = normalizeVoterCode(input).slice(0, 8);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

export const VoterCodeFormSchema = z
  .string()
  .transform(normalizeVoterCode)
  .pipe(
    z
      .string()
      .length(8, 'El código tiene 8 caracteres (formato XXXX-XXXX).')
      .refine((c) => [...c].every((ch) => CODE_ALPHABET.includes(ch)), {
        message: 'El código no usa las letras O, I, L ni los números 0 y 1. Revísalo.',
      }),
  );
