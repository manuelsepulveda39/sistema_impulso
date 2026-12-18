// Sistema IMPULSO · Cliente Supabase privilegiado para Edge Functions.
// Solo existe en el servidor: la clave nunca llega al navegador.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getPrivilegedKey, getSupabaseUrl } from "./env.ts";

let cached: SupabaseClient | null = null;

export function createServiceClient(): SupabaseClient {
  if (!cached) {
    cached = createClient(getSupabaseUrl(), getPrivilegedKey().key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { "X-Client-Info": "impulso-edge" } },
    });
  }
  return cached;
}
