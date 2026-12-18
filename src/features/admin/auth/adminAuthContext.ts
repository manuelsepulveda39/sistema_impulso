import { createContext, useContext } from 'react';
import type { AdminProfile } from '../api/schemas';

export type AdminAuthState =
  | { status: 'loading' }
  | { status: 'signedOut'; notice?: string }
  | { status: 'ready'; profile: AdminProfile; email: string | null };

export interface AdminAuthValue {
  state: AdminAuthState;
  /** Devuelve un mensaje de error en español o null si entró. */
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

export const AdminAuthContext = createContext<AdminAuthValue | null>(null);

export function useAdminAuth(): AdminAuthValue {
  const value = useContext(AdminAuthContext);
  if (!value) throw new Error('useAdminAuth debe usarse dentro de <AdminAuthProvider>');
  return value;
}

/** Perfil del admin autenticado (solo dentro de rutas protegidas). */
export function useAdminProfile() {
  const { state } = useAdminAuth();
  if (state.status !== 'ready') throw new Error('Ruta de admin sin sesión');
  return state;
}
