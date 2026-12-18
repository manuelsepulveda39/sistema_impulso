/**
 * Envoltorios tipados de las RPCs y Edge Functions públicas (ARCHITECTURE.md §9.1).
 * Toda respuesta se valida con Zod antes de llegar a la UI.
 */
import type { PostgrestError } from '@supabase/supabase-js';
import type { z } from 'zod';
import { env } from './env';
import { AppError, toAppErrorCode } from './errors';
import { supabase } from './supabase';
import {
  AgendaItemSchema,
  CastVoteResultSchema,
  EdgeErrorSchema,
  ResultsSummarySchema,
  VoterContextSchema,
  VoterLoginSuccessSchema,
  type AgendaItem,
  type CastVoteResult,
  type ResultQuestion,
  type VoterContext,
} from './validation/schemas';

const REQUEST_TIMEOUT_MS = 15_000;

function parseOrThrow<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    console.error('Respuesta con forma inesperada', result.error.issues);
    throw new AppError('INVALID_RESPONSE', { cause: result.error });
  }
  return result.data;
}

/** Traduce la respuesta de supabase-js: status 0 = sin respuesta del servidor. */
function toAppError(error: PostgrestError, status: number): AppError {
  if (status === 0) {
    const aborted = /abort/i.test(error.message) || /abort/i.test(error.hint ?? '');
    return new AppError(aborted ? 'TIMEOUT' : 'NETWORK', { cause: error });
  }
  // Errores de negocio: RAISE EXCEPTION '<CÓDIGO>' USING ERRCODE = 'P0001' (§9.3)
  return new AppError(toAppErrorCode(error.message), { cause: error });
}

// ---------------------------------------------------------------------
// Edge Function validate-voter-code
// ---------------------------------------------------------------------
export interface VoterLoginResult {
  token: string;
  groupName: string;
  votesAllowed: number;
  expiresAt: string;
}

export async function validateVoterCode(code: string): Promise<VoterLoginResult> {
  let response: Response;
  try {
    response = await fetch(`${env.supabaseUrl}/functions/v1/validate-voter-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: env.publishableKey },
      body: JSON.stringify({ code }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    const timeout = cause instanceof DOMException && cause.name === 'TimeoutError';
    throw new AppError(timeout ? 'TIMEOUT' : 'NETWORK', { cause });
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // cuerpo vacío o no JSON: se resuelve abajo
  }

  if (response.ok) return parseOrThrow(VoterLoginSuccessSchema, body).session;

  const parsedError = EdgeErrorSchema.safeParse(body);
  if (parsedError.success) {
    const retryHeader = Number(response.headers.get('Retry-After'));
    throw new AppError(toAppErrorCode(parsedError.data.error.code), {
      retryAfter: parsedError.data.error.retryAfter ?? (Number.isFinite(retryHeader) ? retryHeader : undefined),
    });
  }
  if (response.status === 429) throw new AppError('RATE_LIMITED');
  throw new AppError(response.status >= 500 ? 'INTERNAL_ERROR' : 'UNKNOWN');
}

// ---------------------------------------------------------------------
// RPCs del votante
// ---------------------------------------------------------------------
export async function getVoterContext(sessionToken: string): Promise<VoterContext> {
  const { data, error, status } = await supabase
    .rpc('get_voter_context', { p_session_token: sessionToken })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error, status);
  return parseOrThrow(VoterContextSchema, data);
}

export interface CastVoteInput {
  sessionToken: string;
  questionId: string;
  optionId: string;
  /** Reutilizar el MISMO id en reintentos tras un fallo de red (idempotencia, §10.2). */
  clientRequestId: string;
}

export async function castVote(input: CastVoteInput): Promise<CastVoteResult> {
  const { data, error, status } = await supabase
    .rpc('cast_vote', {
      p_session_token: input.sessionToken,
      p_question_id: input.questionId,
      p_option_id: input.optionId,
      p_client_request_id: input.clientRequestId,
    })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error, status);
  return parseOrThrow(CastVoteResultSchema, data);
}

/** "Cambiar código / Salir". Silencioso: si falla la red, igual se limpia la sesión local. */
export async function logoutVoter(sessionToken: string): Promise<void> {
  await supabase
    .rpc('logout_voter', { p_session_token: sessionToken })
    .abortSignal(AbortSignal.timeout(5_000));
}

// ---------------------------------------------------------------------
// Lecturas públicas
// ---------------------------------------------------------------------
export async function getResultsSummary(questionId?: string): Promise<ResultQuestion[]> {
  const { data, error, status } = await supabase
    .rpc('get_results_summary', questionId ? { p_question_id: questionId } : {})
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error, status);
  return parseOrThrow(ResultsSummarySchema, data);
}

export async function getAgenda(): Promise<AgendaItem[]> {
  const { data, error, status } = await supabase
    .from('agenda_items')
    .select('id, title, description, start_label, status, display_order')
    .order('display_order', { ascending: true })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error, status);
  return parseOrThrow(AgendaItemSchema.array(), data);
}
