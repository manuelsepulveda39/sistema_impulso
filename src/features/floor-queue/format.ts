/** Horas de la fila de palabra siempre en hora de Colombia (la asamblea es presencial en Colombia). */
const timeFormat = new Intl.DateTimeFormat('es-CO', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
  timeZone: 'America/Bogota',
});

export function formatBogotaTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : timeFormat.format(date);
}

/** mm:ss (o h:mm:ss) transcurrido desde `iso`, corrigiendo el desfase del reloj local con el del servidor. */
export function formatElapsed(iso: string | null | undefined, nowMs: number, skewMs = 0): string {
  if (!iso) return '0:00';
  const start = Date.parse(iso);
  if (Number.isNaN(start)) return '0:00';
  const total = Math.max(0, Math.floor((nowMs + skewMs - start) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
