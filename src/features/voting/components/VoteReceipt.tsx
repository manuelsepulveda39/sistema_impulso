import { CheckCircleIcon } from '@/components/ui/Icons';
import type { CastVoteResult } from '@/lib/validation/schemas';

const timeFormat = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Comprobante corto tras un voto confirmado ("Voto 1 de 2 registrado"). */
export function VoteReceipt({ result }: { result: CastVoteResult }) {
  return (
    <div role="status" aria-live="polite" className="flex items-start gap-3 rounded-2xl bg-white px-4 py-3 text-impulso-ink shadow-card">
      <CheckCircleIcon className="mt-0.5 size-7 shrink-0 text-impulso-olive-dark" />
      <div className="min-w-0 flex-1">
        <p className="text-base font-extrabold">
          Voto {result.vote_seq} de {result.votes_allowed} registrado
        </p>
        <p className="text-sm">
          Comprobante: <span className="font-mono text-base font-bold tracking-wider">{result.receipt_code}</span>
          <span className="text-impulso-ink/60"> · {timeFormat.format(new Date(result.submitted_at))}</span>
        </p>
        {result.idempotent_replay ? (
          <p className="mt-1 text-xs text-impulso-ink/70">Este voto ya estaba registrado; no se contó dos veces.</p>
        ) : null}
      </div>
    </div>
  );
}
