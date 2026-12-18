import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { env } from './env';

/**
 * Cliente PÚBLICO de Supabase (votantes y /proyeccion) — ARCHITECTURE.md §5.3 y §12.
 *
 * NUNCA tiene sesión de Auth: `persistSession: false` + storageKey propio. Así, aunque un
 * admin haya iniciado sesión en este navegador (cliente `supabaseAdmin`, otro storageKey),
 * las llamadas públicas viajan solo con la Publishable key (rol `anon`) y nunca con el JWT
 * del admin.
 */
export const supabase = createClient<Database>(env.supabaseUrl, env.publishableKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    storageKey: 'impulso-public-noauth',
  },
});
