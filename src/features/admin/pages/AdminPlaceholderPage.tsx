/**
 * /admin — PLACEHOLDER (Fase 3). Desktop-first, protegido por Supabase Auth + admin_users.
 * No contiene lógica: la seguridad real está en RLS/RPCs (ARCHITECTURE.md §12), no en esta ruta.
 * TODO(Fase 3): AdminDesktopLayout, login, grupos/códigos, preguntas/opciones, orden del día, monitor.
 */
export function AdminPlaceholderPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-impulso-purple-deep p-8 text-center text-white">
      <div className="max-w-md space-y-3">
        <p className="text-sm font-bold tracking-widest text-impulso-gold uppercase">Fase 3</p>
        <h1 className="font-display text-3xl uppercase">Panel de administración</h1>
        <p className="text-white/80">En construcción. Se usará desde un computador con una cuenta de administrador.</p>
        <a href="/" className="inline-block pt-2 font-semibold underline underline-offset-4">
          Ir al inicio
        </a>
      </div>
    </main>
  );
}
