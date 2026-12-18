/**
 * Códigos de error estables del servidor → mensajes en español (ARCHITECTURE.md §9.3).
 * El frontend traduce CÓDIGOS, nunca mensajes de texto del servidor.
 */
export type AppErrorCode =
  | 'NETWORK'
  | 'TIMEOUT'
  | 'INVALID_RESPONSE'
  | 'UNKNOWN'
  | 'INVALID_CODE'
  | 'RATE_LIMITED'
  | 'INVALID_SESSION'
  | 'SESSION_EXPIRED'
  | 'GROUP_INACTIVE'
  | 'QUESTION_NOT_OPEN'
  | 'INVALID_OPTION'
  | 'NO_VOTES_REMAINING'
  | 'REQUEST_ID_CONFLICT'
  | 'INVALID_REQUEST'
  | 'SERVER_MISCONFIGURED'
  | 'INTERNAL_ERROR';

const KNOWN: ReadonlySet<string> = new Set<AppErrorCode>([
  'INVALID_CODE',
  'RATE_LIMITED',
  'INVALID_SESSION',
  'SESSION_EXPIRED',
  'GROUP_INACTIVE',
  'QUESTION_NOT_OPEN',
  'INVALID_OPTION',
  'NO_VOTES_REMAINING',
  'REQUEST_ID_CONFLICT',
  'INVALID_REQUEST',
  'SERVER_MISCONFIGURED',
  'INTERNAL_ERROR',
]);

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

export function errorMessage(error: unknown): string {
  const e = error instanceof AppError ? error : new AppError('UNKNOWN', { cause: error });
  switch (e.code) {
    case 'NETWORK':
      return 'Sin conexión con el servidor. Revisa tu señal o el Wi-Fi e inténtalo de nuevo.';
    case 'TIMEOUT':
      return 'El servidor tardó demasiado en responder. Inténtalo de nuevo.';
    case 'INVALID_CODE':
      return 'El código no es válido. Verifícalo con tu delegación.';
    case 'RATE_LIMITED':
      return `Demasiados intentos. Espera ${e.retryAfter ?? 60} segundos e inténtalo de nuevo.`;
    case 'INVALID_SESSION':
      return 'Tu sesión ya no es válida. Ingresa tu código de nuevo.';
    case 'SESSION_EXPIRED':
      return 'Tu sesión expiró. Ingresa tu código de nuevo.';
    case 'GROUP_INACTIVE':
      return 'Este código está deshabilitado. Comunícate con la mesa técnica.';
    case 'QUESTION_NOT_OPEN':
      return 'Esta votación ya no está abierta.';
    case 'INVALID_OPTION':
      return 'La opción seleccionada no es válida. Recarga la papeleta.';
    case 'NO_VOTES_REMAINING':
      return 'Ya usaste todos tus votos en esta pregunta.';
    case 'REQUEST_ID_CONFLICT':
      return 'Hubo un error de envío. Selecciona tu opción e inténtalo de nuevo.';
    case 'INVALID_REQUEST':
      return 'La solicitud no es válida. Recarga la página.';
    case 'INVALID_RESPONSE':
      return 'El servidor respondió algo inesperado. Recarga la página.';
    case 'SERVER_MISCONFIGURED':
    case 'INTERNAL_ERROR':
      return 'Error del servidor. Avisa a la mesa técnica.';
    default:
      return 'Ocurrió un error inesperado. Inténtalo de nuevo.';
  }
}
