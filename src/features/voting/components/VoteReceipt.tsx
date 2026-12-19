import { CheckCircleIcon } from '@/components/ui/Icons';
import type { CastVoteResult } from '@/lib/validation/schemas';

const timeFormat = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Comprobante corto tras un voto confirmado ("Voto 1 de 2 registrado"). */
export function VoteReceipt({ result }: { result: CastVoteResult }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start gap-3 rounded-[22px] border-2 border-impulso-lime bg-impulso-purple-dark px-4 py-3 text-left shadow-card motion-safe:animate-rise"
    >
      <CheckCircleIcon className="mt-0.5 size-7 shrink-0 text-impulso-lime" />
      <div className="min-w-0 flex-1">
        <p className="text-base font-extrabold">
          Voto {result.vote_seq} de {result.votes_allowed} registrado
        </p>
        <p className="text-sm text-white/90">
          Comprobante: <span className="font-mono text-base font-bold tracking-wider text-white">{result.receipt_code}</span>
          <span className="text-white/65"> · {timeFormat.format(new Date(result.submitted_at))}</span>
        </p>
        {result.idempotent_replay ? <p className="mt-1 text-xs text-white/75">Este voto ya estaba registrado; no se contó dos veces.</p> : null}
      </div>
    </div>
  );
}
