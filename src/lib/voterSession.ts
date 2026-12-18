/**
 * Sesión del votante en localStorage (decisión D9 → localStorage, ARCHITECTURE.md §16).
 * Solo se guarda el token opaco y datos de presentación; NUNCA el código de votación.
 */
import { useSyncExternalStore } from 'react';
import { z } from 'zod';

const STORAGE_KEY = 'impulso.voter.v1';

const StoredSessionSchema = z.object({
  token: z.string().regex(/^[0-9a-f]{64}$/),
  groupName: z.string(),
  votesAllowed: z.number().int(),
  expiresAt: z.string(),
});
export type VoterSession = z.infer<typeof StoredSessionSchema>;

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedSession: VoterSession | null = null;

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // modo privado / almacenamiento bloqueado
  }
}

function isExpired(session: VoterSession): boolean {
  const expires = Date.parse(session.expiresAt);
  return Number.isNaN(expires) || expires <= Date.now();
}

export function getVoterSession(): VoterSession | null {
  const raw = readRaw();
  if (raw === cachedRaw) return cachedSession;
  cachedRaw = raw;
  cachedSession = null;
  if (raw) {
    try {
      const parsed = StoredSessionSchema.safeParse(JSON.parse(raw));
      if (parsed.success && !isExpired(parsed.data)) cachedSession = parsed.data;
    } catch {
      cachedSession = null;
    }
  }
  return cachedSession;
}

function notify() {
  for (const listener of listeners) listener();
}

export function saveVoterSession(session: VoterSession): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Sin almacenamiento: la sesión vive solo mientras la pestaña esté abierta.
    cachedRaw = JSON.stringify(session);
    cachedSession = session;
  }
  notify();
}

export function clearVoterSession(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignorar
  }
  cachedRaw = undefined;
  cachedSession = null;
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Sincroniza entre pestañas (otra pestaña hizo "Salir" o ingresó otro código).
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Sesión actual (o null si no existe o expiró). Reactiva entre componentes y pestañas. */
export function useVoterSession(): VoterSession | null {
  return useSyncExternalStore(subscribe, getVoterSession, () => null);
}
