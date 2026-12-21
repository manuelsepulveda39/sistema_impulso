/**
 * Escalas de las barras de resultados (ARCHITECTURE.md §7.4, multi-ganador).
 *
 *  - votes_cast       = papeletas emitidas.
 *  - selections_cast  = selecciones totales (= votes_cast × winners_count).
 *
 * En una elección de X ganadores cada candidato recibe como máximo 1 selección por papeleta,
 * así que su barra se mide contra `votes_cast` (nunca supera el 100 %). El "Voto en blanco"
 * puede recibir hasta X por papeleta: su barra se mide contra `selections_cast`.
 * Con 1 ganador ambos totales coinciden.
 */
import type { ResultOption, ResultQuestion } from './validation/schemas';

type Totals = Pick<ResultQuestion, 'votes_cast' | 'winners_count' | 'selections_cast'>;

export function selectionsTotal(q: Totals): number {
  return q.selections_cast ?? q.votes_cast * q.winners_count;
}

/** Denominador de la barra/porcentaje de una opción. */
export function optionScale(q: Totals, option: Pick<ResultOption, 'is_blank'>): number {
  if (q.winners_count > 1 && !option.is_blank) return q.votes_cast;
  return selectionsTotal(q);
}

export function optionPercent(q: Totals, option: Pick<ResultOption, 'is_blank' | 'votes'>): number {
  const scale = optionScale(q, option);
  return scale > 0 ? ((option.votes ?? 0) / scale) * 100 : 0;
}

/** Candidatos (ya ordenados por el servidor) y la opción blanca aparte. */
export function splitOptions<T extends Pick<ResultOption, 'is_blank'>>(options: readonly T[]): { candidates: T[]; blank: T | null } {
  return {
    candidates: options.filter((o) => !o.is_blank),
    blank: options.find((o) => o.is_blank) ?? null,
  };
}
