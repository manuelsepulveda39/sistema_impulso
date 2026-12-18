import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { errorMessage } from '@/lib/errors';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import * as api from '../api/adminApi';
import { AdminAuthContext, type AdminAuthState, type AdminAuthValue } from './adminAuthContext';

const NOT_ADMIN_NOTICE =
  'Tu cuenta inició sesión, pero no está registrada como administrador activo en admin_users. Pide acceso a la mesa técnica.';

/** Resultado de verificar una sesión: null = es admin; texto = motivo del rechazo. */
type Verdict = string | null;

/**
 * Sesión de administrador (Supabase Auth, storageKey `impulso-admin-auth`).
 * Tras autenticar, verifica `is_admin()` + fila ACTIVA en `admin_users`; si no, cierra sesión.
 * Ocultar rutas no es seguridad: la BD vuelve a verificar en cada RLS/RPC (§12).
 */
export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AdminAuthState>({ status: 'loading' });
  const inflight = useRef<{ userId: string; promise: Promise<Verdict> } | null>(null);

  const verify = useCallback((session: Session | null): Promise<Verdict> => {
    if (!session) {
      inflight.current = null;
      setState((prev) => (prev.status === 'signedOut' ? prev : { status: 'signedOut' }));
      return Promise.resolve('UNAUTHENTICATED');
    }
    // Comparte la verificación en curso (getSession + evento SIGNED_IN llegan casi juntos).
    if (inflight.current?.userId === session.user.id) return inflight.current.promise;

    const promise = (async (): Promise<Verdict> => {
      try {
        const profile = await api.getAdminProfile(session.user.id);
        if (!profile) {
          await api.signOut();
          inflight.current = null;
          setState({ status: 'signedOut', notice: NOT_ADMIN_NOTICE });
          return NOT_ADMIN_NOTICE;
        }
        setState({ status: 'ready', profile, email: session.user.email ?? null });
        return null;
      } catch (error) {
        inflight.current = null; // error de red: no se concede acceso, se puede reintentar
        const message = errorMessage(error);
        setState({ status: 'signedOut', notice: message });
        return message;
      }
    })();
    inflight.current = { userId: session.user.id, promise };
    return promise;
  }, []);

  useEffect(() => {
    let active = true;
    void supabaseAdmin.auth.getSession().then(({ data }) => {
      if (active) void verify(data.session);
    });
    const { data: sub } = supabaseAdmin.auth.onAuthStateChange((event, session) => {
      // No se llama a Supabase dentro del callback (puede bloquear el cliente): se difiere.
      if (event === 'SIGNED_OUT') {
        inflight.current = null;
        setState((prev) => (prev.status === 'signedOut' ? prev : { status: 'signedOut', notice: 'Tu sesión terminó.' }));
      } else if (event === 'SIGNED_IN') {
        window.setTimeout(() => void verify(session), 0);
      }
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [verify]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<string | null> => {
      try {
        await api.signIn(email, password);
        const { data } = await supabaseAdmin.auth.getSession();
        return await verify(data.session);
      } catch (error) {
        return errorMessage(error);
      }
    },
    [verify],
  );

  const signOut = useCallback(async () => {
    await api.signOut();
    inflight.current = null;
    setState({ status: 'signedOut', notice: 'Sesión cerrada.' });
  }, []);

  const value = useMemo<AdminAuthValue>(() => ({ state, signIn, signOut }), [state, signIn, signOut]);
  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}
