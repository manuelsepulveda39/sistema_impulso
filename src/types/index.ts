/**
 * Tipos de dominio derivados del esquema REAL (src/types/database.types.ts).
 * Regenerar database.types.ts tras cada migración: `npm run gen:types`.
 * Las RPCs devuelven `jsonb` (tipo `Json`): su forma exacta se valida con Zod en
 * src/lib/validation/schemas.ts.
 */
import type { Database } from './database.types';

type PublicSchema = Database['public'];

export type TableRow<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Row'];
export type RpcName = keyof PublicSchema['Functions'];
export type RpcArgs<T extends RpcName> = PublicSchema['Functions'][T]['Args'];

export type AgendaItemRow = TableRow<'agenda_items'>;
export type QuestionRow = TableRow<'questions'>;
export type QuestionOptionRow = TableRow<'question_options'>;

/** Ciclo de vida de una pregunta (CHECK en questions.status). */
export type QuestionStatus = 'draft' | 'open' | 'closed' | 'archived';
