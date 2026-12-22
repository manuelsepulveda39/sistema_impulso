/**
 * Códigos de error estables del servidor → mensajes en español (ARCHITECTURE.md §9.3).
 * El frontend traduce CÓDIGOS, nunca mensajes de texto del servidor.
 */
import type { PostgrestError } from '@supabase/supabase-js';

const SERVER_CODES = [
  // Votantes
  'INVALID_CODE',
  'RATE_LIMITED',
  'INVALID_SESSION',
  'SESSION_EXPIRED',
  'GROUP_INACTIVE',
  'QUESTION_NOT_OPEN',
  'INVALID_OPTION',
  'NO_VOTES_REMAINING',
  'REQUEST_ID_CONFLICT',
  'DUPLICATE_OPTION_IN_BALLOT',
  'TOO_MANY_SELECTIONS',
  'SELECTION_REQUIRED',
  'MISSING_BLANK_OPTION',
  'USE_CAST_BALLOT',
  'INVALID_REQUEST',
  'SERVER_MISCONFIGURED',
  'INTERNAL_ERROR',
  // Administración (RPCs admin_*, triggers de integridad y Edge Function de códigos)
  'NOT_ADMIN',
  'UNAUTHENTICATED',
  'MFA_REQUIRED',
  'QUESTION_NOT_FOUND',
  'INVALID_TRANSITION',
  'QUESTION_NEEDS_OPTIONS',
  'NOT_ENOUGH_OPTIONS',
  'ANOTHER_QUESTION_OPEN',
  'NO_ACTIVE_GROUPS',
  'QUESTION_NOT_CLOSED',
  'QUESTION_HAS_VOTES',
  'QUESTION_NOT_EDITABLE',
  'GROUPS_LOCKED_DURING_VOTING',
  'GROUP_NAME_TAKEN',
  'GROUP_NOT_FOUND',
  'DUPLICATE_NAME_IN_BATCH',
  'CODE_COLLISION',
  'CODE_SPACE_EXHAUSTED',
  'IMMUTABLE_RECORD',
  'INVALID_PREVIOUS_STATUS',
  'AGENDA_ITEM_NOT_FOUND',
  'INVALID_PROJECTION_MODE',
  // Pedir la palabra (Fase 5)
  'FLOOR_QUEUE_CLOSED',
  'ALREADY_IN_QUEUE',
  'FLOOR_ALREADY_SPEAKING',
  'NO_ACTIVE_FLOOR_REQUEST',
  'FLOOR_REQUEST_NOT_FOUND',
  'INVALID_FLOOR_ACTION',
  'INVALID_FLOOR_TRANSITION',
  // Banco de proyectos (Fase 5)
  'TOO_MANY_PROJECT_IMAGES',
] as const;

/** Códigos generados en el cliente (red, validación, errores estándar de PostgreSQL/Auth/Storage). */
type ClientCode =
  | 'NETWORK'
  | 'TIMEOUT'
  | 'INVALID_RESPONSE'
  | 'UNKNOWN'
  | 'DUPLICATE'
  | 'IN_USE'
  | 'NOT_FOUND'
  | 'INVALID_CREDENTIALS'
  | 'UPLOAD_FAILED'
  | 'IMAGE_UNSUPPORTED'
  /** 23505 sobre agenda_items_single_active_uidx: ya hay otro punto «En curso». */
  | 'AGENDA_ACTIVE_CONFLICT';

export type AppErrorCode = (typeof SERVER_CODES)[number] | ClientCode;

const KNOWN: ReadonlySet<string> = new Set<string>(SERVER_CODES);

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly retryAfter?: number;

  constructor(code: AppErrorCode, options: { retryAfter?: number; cause?: unknown } = {}) {
    super(code, { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.retryAfter = options.retryAfter;
  }

  /** true si el servidor NO dio una respuesta definitiva (el voto podría o no haberse registrado). */
  get isTransport(): boolean {
    return this.code === 'NETWORK' || this.code === 'TIMEOUT' || this.code === 'UNKNOWN';
  }

  /** true si la sesión de votante ya no sirve y hay que volver al campo de código. */
  get endsSession(): boolean {
    return this.code === 'INVALID_SESSION' || this.code === 'SESSION_EXPIRED' || this.code === 'GROUP_INACTIVE';
  }
}

export function toAppErrorCode(raw: string | undefined | null): AppErrorCode {
  return raw && KNOWN.has(raw) ? (raw as AppErrorCode) : 'UNKNOWN';
}

/**
 * Traduce un error de supabase-js (PostgREST). `status === 0` = sin respuesta del servidor.
 * Errores de negocio: RAISE EXCEPTION '<CÓDIGO>' USING ERRCODE = 'P0001' (§9.3).
 */
export function fromPostgrestError(error: PostgrestError, status: number): AppError {
  if (status === 0) {
    const aborted = /abort/i.test(error.message) || /abort/i.test(error.hint ?? '');
    return new AppError(aborted ? 'TIMEOUT' : 'NETWORK', { cause: error });
  }
  switch (error.code) {
    case 'P0001':
      return new AppError(toAppErrorCode(error.message), { cause: error });
    case '23505': // unique_violation (p. ej. nombre de grupo repetido)
      if (/agenda_items_single_active_uidx/.test(`${error.message} ${error.details ?? ''}`)) {
        return new AppError('AGENDA_ACTIVE_CONFLICT', { cause: error });
      }
      return new AppError('DUPLICATE', { cause: error });
    case '23503': // foreign_key_violation (p. ej. borrar un grupo que ya votó)
      return new AppError('IN_USE', { cause: error });
    case '23514': // check_violation
    case '22P02': // invalid_text_representation
      return new AppError('INVALID_REQUEST', { cause: error });
    case '42501': // insufficient_privilege / RLS
      return new AppError('NOT_ADMIN', { cause: error });
    case 'PGRST116': // .single() sin filas (RLS lo ocultó o no existe)
      return new AppError('NOT_FOUND', { cause: error });
    default:
      return new AppError(toAppErrorCode(error.message), { cause: error });
  }
}

const MESSAGES: Partial<Record<AppErrorCode, string>> = {
  NETWORK: 'Sin conexión con el servidor. Revisa tu señal o el Wi-Fi e inténtalo de nuevo.',
  TIMEOUT: 'El servidor tardó demasiado en responder. Inténtalo de nuevo.',
  INVALID_CODE: 'El código no es válido. Son 4 dígitos: verifícalo con tu delegación.',
  INVALID_SESSION: 'Tu sesión ya no es válida. Ingresa tu código de nuevo.',
  SESSION_EXPIRED: 'Tu sesión expiró. Ingresa tu código de nuevo.',
  GROUP_INACTIVE: 'Este código está deshabilitado. Comunícate con la mesa técnica.',
  QUESTION_NOT_OPEN: 'Esta votación ya no está abierta.',
  INVALID_OPTION: 'La opción seleccionada no es válida. Recarga la papeleta.',
  NO_VOTES_REMAINING: 'Ya usaste todos tus votos en esta pregunta.',
  REQUEST_ID_CONFLICT: 'Hubo un error de envío. Selecciona tu opción e inténtalo de nuevo.',
  DUPLICATE_OPTION_IN_BALLOT: 'No puedes marcar el mismo candidato dos veces en una papeleta. Revisa tu selección.',
  TOO_MANY_SELECTIONS: 'Marcaste más opciones de las permitidas en esta papeleta. Desmarca alguna e inténtalo de nuevo.',
  SELECTION_REQUIRED: 'Debes elegir una opción antes de votar (esta votación no tiene voto en blanco).',
  MISSING_BLANK_OPTION:
    'Una elección de varios ganadores necesita exactamente una opción "Voto en blanco" (márcala en las opciones de la pregunta).',
  USE_CAST_BALLOT: 'La papeleta cambió. Recarga la página para votar con la versión actual.',
  INVALID_REQUEST: 'Algún dato no es válido. Revisa el formulario.',
  INVALID_RESPONSE: 'El servidor respondió algo inesperado. Recarga la página.',
  SERVER_MISCONFIGURED: 'Error de configuración del servidor. Avisa a la mesa técnica.',
  INTERNAL_ERROR: 'Error del servidor. Avisa a la mesa técnica.',
  // Administración
  NOT_ADMIN: 'Tu cuenta no está habilitada como administrador (o fue desactivada).',
  UNAUTHENTICATED: 'Tu sesión de administrador expiró. Inicia sesión de nuevo.',
  MFA_REQUIRED: 'Esta acción requiere verificación en dos pasos (MFA).',
  INVALID_CREDENTIALS: 'Correo o contraseña incorrectos.',
  QUESTION_NOT_FOUND: 'La pregunta ya no existe. Recarga la lista.',
  INVALID_TRANSITION: 'Esa acción no está permitida en el estado actual de la pregunta.',
  QUESTION_NEEDS_OPTIONS: 'La pregunta necesita al menos 2 opciones para abrirse.',
  NOT_ENOUGH_OPTIONS: 'Una elección de varios ganadores necesita al menos 1 candidato además del "Voto en blanco".',
  ANOTHER_QUESTION_OPEN: 'Ya hay otra votación abierta. Ciérrala antes de abrir una nueva (solo puede haber una a la vez).',
  NO_ACTIVE_GROUPS: 'No hay grupos activos: no hay quién vote. Activa o crea grupos primero.',
  QUESTION_NOT_CLOSED: 'Los resultados solo están disponibles para preguntas cerradas.',
  QUESTION_HAS_VOTES: 'La pregunta ya tiene votos: no se puede editar ni eliminar. Archívala y crea una nueva.',
  QUESTION_NOT_EDITABLE: 'La pregunta ya no se puede editar en su estado actual.',
  GROUPS_LOCKED_DURING_VOTING:
    'Hay una votación abierta: los cupos, el estado y la creación/eliminación de grupos están bloqueados hasta cerrarla. (Regenerar códigos sí está permitido.)',
  GROUP_NAME_TAKEN: 'Ya existe un grupo con ese nombre.',
  DUPLICATE: 'Ya existe un registro con ese nombre.',
  GROUP_NOT_FOUND: 'El grupo ya no existe. Recarga la lista.',
  DUPLICATE_NAME_IN_BATCH: 'Hay nombres repetidos en la lista.',
  CODE_COLLISION: 'No se pudo generar un código único. Inténtalo de nuevo.',
  CODE_SPACE_EXHAUSTED: 'No quedan códigos de 4 dígitos disponibles para tantos grupos. Desactiva o elimina grupos que no se usen.',
  IMMUTABLE_RECORD: 'Los votos y comprobantes no se pueden modificar ni eliminar.',
  AGENDA_ACTIVE_CONFLICT:
    'Ya hay otro punto «En curso». Usa «Activar en proyección» para cambiar de punto (el anterior pasa a Realizado o Pendiente).',
  AGENDA_ITEM_NOT_FOUND: 'El punto del orden del día ya no existe. Recarga la lista.',
  INVALID_PREVIOUS_STATUS: 'El punto anterior solo puede pasar a Realizado o Pendiente.',
  INVALID_PROJECTION_MODE: 'Modo de proyección no válido.',
  FLOOR_QUEUE_CLOSED: 'La fila de palabra está cerrada por el momento.',
  ALREADY_IN_QUEUE: 'Tu grupo ya está en la fila de palabra.',
  FLOOR_ALREADY_SPEAKING: 'Ya tienes la palabra: el moderador cerrará tu turno al terminar.',
  NO_ACTIVE_FLOOR_REQUEST: 'Tu grupo no tiene un turno en espera.',
  FLOOR_REQUEST_NOT_FOUND: 'Ese turno ya no existe. Recarga la fila.',
  INVALID_FLOOR_ACTION: 'Acción de moderación no válida.',
  INVALID_FLOOR_TRANSITION: 'Ese turno cambió de estado. Recarga la fila.',
  TOO_MANY_PROJECT_IMAGES: 'Cada proyecto admite como máximo 6 imágenes.',
  IN_USE: 'No se puede eliminar: tiene votos asociados. Desactívalo en su lugar.',
  NOT_FOUND: 'El registro no existe o no tienes permiso para verlo.',
  UPLOAD_FAILED: 'No se pudo subir la imagen. Inténtalo de nuevo.',
  IMAGE_UNSUPPORTED: 'No se pudo procesar la imagen. Usa un archivo JPG, PNG o WebP.',
};

export function errorMessage(error: unknown): string {
  const e = error instanceof AppError ? error : new AppError('UNKNOWN', { cause: error });
  if (e.code === 'RATE_LIMITED') return `Demasiados intentos. Espera ${e.retryAfter ?? 60} segundos e inténtalo de nuevo.`;
  return MESSAGES[e.code] ?? 'Ocurrió un error inesperado. Inténtalo de nuevo.';
}
