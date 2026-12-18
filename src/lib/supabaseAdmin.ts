import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { env } from './env';

/**
 * Cliente de ADMINISTRACIÓN (/admin) — sesión persistente de Supabase Auth con storageKey
 * propio, separada del cliente público. Solo lo importa `src/features/admin/**`, así que
 * no entra en el paquete que descargan los votantes.
 */
export const ADMIN_AUTH_STORAGE_KEY = 'impulso-admin-auth';

export const supabaseAdmin = createClient<Database>(env.supabaseUrl, env.publishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: ADMIN_AUTH_STORAGE_KEY,
  },
});
