/** Moderación de «Pedir la palabra» (RPCs admin_* con assert_admin en el servidor, §7.8). */
import { z } from 'zod';
import { fromPostgrestError } from '@/lib/errors';
import { parseOrThrow, REQUEST_TIMEOUT_MS } from '@/lib/rpc';
import { supabaseAdmin as db } from '@/lib/supabaseAdmin';

export const AdminFloorQueueSchema = z.object({
  is_open: z.boolean(),
  settings_updated_at: z.string().nullable(),
  server_now: z.string(),
  speaking: z
    .object({ id: z.uuid(), queue_seq: z.number().int(), group_name: z.string(), requested_at: z.string(), started_at: z.string().nullable() })
    .nullable(),
  waiting: z.array(
    z.object({ id: z.uuid(), queue_seq: z.number().int(), position: z.number().int(), group_name: z.string(), requested_at: z.string() }),
  ),
  history: z.array(
    z.object({
      id: z.uuid(),
      queue_seq: z.number().int(),
      group_name: z.string(),
      status: z.enum(['done', 'cancelled']),
      requested_at: z.string(),
      started_at: z.string().nullable(),
      resolved_at: z.string().nullable(),
    }),
  ),
});
export type AdminFloorQueue = z.infer<typeof AdminFloorQueueSchema>;

export type FloorAction = 'start_speaking' | 'mark_done' | 'cancel';

const timeout = () => AbortSignal.timeout(REQUEST_TIMEOUT_MS);

async function call<S extends z.ZodType>(schema: S, fn: string, args: Record<string, unknown>): Promise<z.infer<S>> {
  const { data, error, status } = await db.rpc(fn as never, args as never).abortSignal(timeout());
  if (error) throw fromPostgrestError(error, status);
  return parseOrThrow(schema, data);
}

export const getFloorQueue = () => call(AdminFloorQueueSchema, 'admin_get_floor_queue', {});
export const setFloorOpen = (isOpen: boolean) => call(z.unknown(), 'admin_set_floor_open', { p_is_open: isOpen });
export const advanceFloorRequest = (requestId: string, action: FloorAction) =>
  call(z.object({ ok: z.literal(true), previous_id: z.uuid().nullable().optional() }).loose(), 'admin_advance_floor_request', {
    p_request_id: requestId,
    p_action: action,
  });
export const clearFloorQueue = () => call(z.object({ cancelled: z.number().int() }).loose(), 'admin_clear_floor_queue', {});
