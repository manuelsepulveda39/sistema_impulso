import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/Modal';
import { LogoutIcon } from '@/components/ui/Icons';
import { logoutVoter } from '@/lib/rpc';
import { clearVoterSession, type VoterSession } from '@/lib/voterSession';
import { clearPendingVote } from '../pendingVote';

/** Enlace discreto "Cambiar código / Salir" (revoca la sesión en el servidor y limpia el dispositivo). */
export function LeaveSessionButton({
  session,
  title = '¿Salir de la votación?',
  message = 'Se cerrará la sesión en este dispositivo. Para volver a votar tendrás que ingresar el código de nuevo. Úsalo si este celular es compartido o vas a cambiar de código.',
  onLeft,
}: {
  session: VoterSession;
  title?: string;
  message?: string;
  /** Limpieza extra del módulo que lo usa (p. ej. la solicitud de palabra en vuelo). */
  onLeft?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);

  async function leave() {
    setLeaving(true);
    try {
      await logoutVoter(session.token); // revoca la sesión en el servidor
    } catch {
      // Sin red: igual se limpia en este dispositivo (la sesión expira sola en el servidor).
    } finally {
      clearPendingVote();
      onLeft?.();
      clearVoterSession();
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-medium text-white/80 underline-offset-4 hover:text-white hover:underline"
      >
        <LogoutIcon className="size-4" />
        Cambiar código / Salir
      </button>
      <ConfirmDialog
        open={confirming}
        title={title}
        message={message}
        confirmLabel="Salir"
        loading={leaving}
        onConfirm={leave}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}
