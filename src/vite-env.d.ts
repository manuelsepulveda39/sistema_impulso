/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL del proyecto Supabase (pública). */
  readonly VITE_SUPABASE_URL: string;
  /** Publishable key (sb_publishable_…) o anon key legacy. Pública por diseño. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
