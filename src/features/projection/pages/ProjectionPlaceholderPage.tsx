/**
 * /proyeccion — PLACEHOLDER (Fase 3). Vista 16:9 de solo lectura para video beam.
 * TODO(Fase 3): ProjectionLayout, pregunta activa, contador "X de Y han votado" vía Realtime
 * Broadcast (topic impulso:public) + polling de respaldo, revelación animada al publicar.
 * Recordatorio §11: abrirla ≥ 5 min antes de votar (arranque en frío de Realtime).
 */
export function ProjectionPlaceholderPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-impulso-purple p-8 text-center text-white">
      <div className="aspect-video w-full max-w-5xl content-center space-y-4 rounded-3xl bg-black/20 p-10">
        <p className="text-xl font-bold tracking-widest text-impulso-gold uppercase">Fase 3</p>
        <h1 className="font-display text-6xl uppercase">Sistema IMPULSO</h1>
        <p className="text-2xl text-white/80">Vista de proyección en construcción.</p>
      </div>
    </main>
  );
}
