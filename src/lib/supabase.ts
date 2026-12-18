import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { env } from './env';

/**
 * Cliente ÚNICO de Supabase (ARCHITECTURE.md §5.3).
 * Las features públicas no usan `supabase.from()` salvo `agenda_items`
 * (única tabla con SELECT público); todo lo demás pasa por `lib/rpc.ts`.
 */
export const supabase = createClient<Database>(env.supabaseUrl, env.publishableKey, {
  auth: {
    // Los votantes no usan Supabase Auth. La sesión de Auth se usará en /admin (Fase 3).
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
