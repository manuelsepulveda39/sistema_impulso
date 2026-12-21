/**
 * Envoltorios tipados de las RPCs y Edge Functions públicas (ARCHITECTURE.md §9.1).
 * Toda respuesta se valida con Zod antes de llegar a la UI.
 */
import type { z } from 'zod';
import { env } from './env';
import { AppError, fromPostgrestError, toAppErrorCode } from './errors';
import { supabase } from './supabase';
import {
  AgendaItemSchema,
  CastVoteResultSchema,
  EdgeErrorSchema,
  FloorQueueStateSchema,
  RequestFloorResultSchema,
  ProjectionStateSchema,
  ResultsSummarySchema,
  VoterContextSchema,
  VoterLoginSuccessSchema,
  type AgendaItem,
  type CastVoteResult,
  type FloorQueueState,
  type RequestFloorResult,
  type ProjectionState,
  type ResultQuestion,
  type VoterContext,
} from './validation/schemas';

export const REQUEST_TIMEOUT_MS = 15_000;

export function parseOrThrow<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    console.error('Respuesta con forma inesperada', result.error.issues);
    throw new AppError('INVALID_RESPONSE', { cause: result.error });
  }
  return result.data;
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
  if (error) throw fromPostgrestError(error, status);
  return parseOrThrow(VoterContextSchema, data);
}

export interface CastBallotInput {
  sessionToken: string;
  questionId: string;
  /**
   * Candidatos elegidos (distintos, nunca la opción "Voto en blanco"). El servidor completa
   * las `winners_count − n` selecciones restantes como voto en blanco. `[]` = papeleta en blanco.
   */
  optionIds: string[];
  /** Reutilizar el MISMO id en reintentos tras un fallo de red (idempotencia, §10.2). */
  clientRequestId: string;
}

/** Una papeleta completa (cast_ballot): 1 comprobante, winners_count selecciones anónimas. */
export async function castBallot(input: CastBallotInput): Promise<CastVoteResult> {
  const { data, error, status } = await supabase
    .rpc('cast_ballot', {
      p_session_token: input.sessionToken,
      p_question_id: input.questionId,
      p_option_ids: input.optionIds,
      p_client_request_id: input.clientRequestId,
    })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw fromPostgrestError(error, status);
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
  if (error) throw fromPostgrestError(error, status);
  return parseOrThrow(ResultsSummarySchema, data);
}

// ---------------------------------------------------------------------
// Pedir la palabra (§7.8) — polling de votantes, sin Realtime
// ---------------------------------------------------------------------
export async function getFloorQueueState(sessionToken?: string | null): Promise<FloorQueueState> {
  const { data, error, status } = await supabase
    .rpc('get_floor_queue_state', sessionToken ? { p_session_token: sessionToken } : {})
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw fromPostgrestError(error, status);
  return parseOrThrow(FloorQueueStateSchema, data);
}

/** Idempotente: reintentar con el MISMO clientRequestId tras un corte de red no duplica el turno. */
export async function requestFloor(sessionToken: string, clientRequestId: string): Promise<RequestFloorResult> {
  const { data, error, status } = await supabase
    .rpc('request_floor', { p_session_token: sessionToken, p_client_request_id: clientRequestId })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw fromPostgrestError(error, status);
  return parseOrThrow(RequestFloorResultSchema, data);
}

export async function cancelMyFloorRequest(sessionToken: string): Promise<void> {
  const { error, status } = await supabase
    .rpc('cancel_my_floor_request', { p_session_token: sessionToken })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw fromPostgrestError(error, status);
}

/** Modo de /proyeccion + punto activo del orden del día (público, sin datos de votos). */
export async function getProjectionState(): Promise<ProjectionState> {
  const { data, error, status } = await supabase.rpc('get_projection_state').abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw fromPostgrestError(error, status);
  return parseOrThrow(ProjectionStateSchema, data);
}

export async function getAgenda(): Promise<AgendaItem[]> {
  const { data, error, status } = await supabase
    .from('agenda_items')
    .select('id, title, description, start_label, status, display_order')
    .order('display_order', { ascending: true })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw fromPostgrestError(error, status);
  return parseOrThrow(AgendaItemSchema.array(), data);
}
