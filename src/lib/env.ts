/**
 * Variables PÚBLICAS del frontend (ARCHITECTURE.md §14.5 / README "Variables de entorno").
 * Nunca se leen aquí claves privilegiadas: solo URL + Publishable key.
 * (Validación sin Zod a propósito: este módulo va en el paquete inicial de Inicio.)
 */
function validate(url: string | undefined, key: string | undefined): string[] {
  const problems: string[] = [];
  try {
    if (!url || !/^https?:$/.test(new URL(url).protocol)) throw new Error();
  } catch {
    problems.push('VITE_SUPABASE_URL falta o no es una URL válida.');
  }
  if (!key || key.length < 20) {
    problems.push('VITE_SUPABASE_PUBLISHABLE_KEY falta o está vacía.');
  } else if (key.startsWith('sb_secret_')) {
    problems.push('Se configuró una SECRET key en el frontend. Usa la Publishable key y rota la secreta.');
  }
  return problems;
}

const rawUrl = import.meta.env.VITE_SUPABASE_URL;
const rawKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const problems = validate(rawUrl, rawKey);

export const envError: string | null = problems.length > 0 ? problems.join(' ') : null;

export const env = {
  supabaseUrl: envError ? 'http://invalid.local' : rawUrl.replace(/\/+$/, ''),
  publishableKey: envError ? 'invalid' : rawKey,
};
