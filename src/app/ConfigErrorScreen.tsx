/** Se muestra si faltan VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY (ver .env.example). */
export function ConfigErrorScreen({ message }: { message: string }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-impulso-purple-deep p-6 text-white">
      <div role="alert" className="max-w-md space-y-3 rounded-3xl bg-black/30 p-6">
        <h1 className="font-display text-xl uppercase">Configuración incompleta</h1>
        <p className="text-sm text-white/85">{message}</p>
        <p className="text-sm text-white/70">
          Copia <code>.env.example</code> a <code>.env.local</code>, completa los valores y reinicia <code>npm run dev</code>.
        </p>
      </div>
    </main>
  );
}
