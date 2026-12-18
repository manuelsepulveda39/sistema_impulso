import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/Modal';
import { LogoutIcon } from '@/components/ui/Icons';
import { logoutVoter } from '@/lib/rpc';
import { clearVoterSession, type VoterSession } from '@/lib/voterSession';
import { clearPendingVote } from '../pendingVote';

/** Encabezado de la papeleta: grupo, votos habilitados y "Cambiar código / Salir". */
export function VoterSessionBar({ session, groupName, votesAllowed }: { session: VoterSession; groupName: string; votesAllowed: number }) {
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
      clearVoterSession();
    }
  }

  return (
    <div className="space-y-3">
      <div className="rounded-3xl bg-impulso-purple-dark/85 px-5 py-4 text-center ring-1 ring-white/15 shadow-card">
        <p className="text-sm font-semibold text-white/80">Está votando</p>
        <p className="font-display text-xl leading-tight uppercase break-words">{groupName}</p>
        <p className="mt-2 inline-block rounded-full bg-impulso-gold px-4 py-1 text-sm font-extrabold text-on-gold uppercase text-shadow-soft">
          Votos habilitados: {votesAllowed}
        </p>
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-white/80 underline-offset-4 hover:text-white hover:underline"
        >
          <LogoutIcon className="size-5" />
          Cambiar código / Salir
        </button>
      </div>
      <ConfirmDialog
        open={confirming}
        title="¿Salir de la votación?"
        message="Se cerrará la sesión en este dispositivo. Para volver a votar tendrás que ingresar el código de nuevo. Úsalo si este celular es compartido o vas a cambiar de código."
        confirmLabel="Salir"
        loading={leaving}
        onConfirm={leave}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
