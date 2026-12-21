import { useState, type ReactNode } from 'react';
import { brandAssets } from '@/assets';
import { BrandAlert } from '@/components/brand/BrandAlert';
import { PillButton } from '@/components/brand/Pill';
import { ConfirmDialog } from '@/components/ui/Modal';
import { MicIcon } from '@/components/ui/Icons';
import { cn } from '@/lib/cn';
import type { FloorQueueState } from '@/lib/validation/schemas';
import { formatBogotaTime } from '../format';

interface FloorStatusCardProps {
  state: FloorQueueState;
  requesting: boolean;
  cancelling: boolean;
  actionError: string | null;
  onRequest: () => void;
  onCancel: () => Promise<void>;
}

function Shell({ children, glow = false }: { children: ReactNode; glow?: boolean }) {
  return (
    <section
      aria-live="polite"
      className={cn(
        'relative flex flex-col items-center gap-4 overflow-hidden rounded-[28px] border-2 bg-impulso-purple-dark px-5 py-7 text-center lg:px-8 lg:py-9',
        // cn() no fusiona clases: borde y sombra exclusivos por variante.
        glow
          ? 'border-impulso-orange shadow-[0_0_0_3px_rgb(240_89_43/0.9),0_0_32px_4px_rgb(240_89_43/0.5)] motion-safe:animate-glow'
          : 'border-white/55 shadow-float motion-safe:animate-rise',
      )}
    >
      {children}
    </section>
  );
}

/** Tarjeta principal con los 4 estados: listo · en espera · ¡es tu turno! · fila cerrada. */
export function FloorStatusCard({ state, requesting, cancelling, actionError, onRequest, onCancel }: FloorStatusCardProps) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const mine = state.my_request;
  const icon = brandAssets.icons.palabra;

  // 3. ¡Es tu turno!
  if (mine?.status === 'speaking') {
    return (
      <Shell glow>
        <span className="grid size-24 place-items-center rounded-full bg-impulso-orange shadow-card motion-safe:animate-breathe">
          <MicIcon className="size-12 text-white" />
        </span>
        <h2 className="text-legible text-3xl leading-tight font-extrabold uppercase lg:text-4xl">¡Es tu turno de hablar!</h2>
        <p className="text-lg text-white/90">Acércate al micrófono.</p>
        <p className="text-sm text-white/70">El moderador cerrará tu turno cuando termines.</p>
      </Shell>
    );
  }

  // 2. En espera (también si la fila se cerró después de pedir: conserva su lugar)
  if (mine?.status === 'waiting') {
    const position = mine.position ?? 0;
    return (
      <Shell>
        {!state.is_open ? (
          <BrandAlert tone="info" className="w-full text-left">
            La fila de palabra está cerrada por el momento, pero tu grupo conserva su lugar.
          </BrandAlert>
        ) : null}
        <div className="relative grid size-36 place-items-center rounded-full bg-impulso-gold shadow-[0_16px_36px_-14px_rgb(195_149_81/0.9)] ring-8 ring-impulso-gold/25 lg:size-40">
          <span className="text-legible text-6xl font-extrabold tabular-nums lg:text-7xl">#{position}</span>
        </div>
        <div>
          <h2 className="text-legible text-2xl font-extrabold">Tu turno en la fila</h2>
          <p className="mt-1 text-white/85">
            {position <= 1 ? '¡Eres el siguiente!' : `Hay ${position - 1} ${position - 1 === 1 ? 'grupo' : 'grupos'} antes que tú.`}
          </p>
          <p className="mt-2 text-sm text-white/70 tabular-nums">Pedido a las {formatBogotaTime(mine.requested_at)}</p>
        </div>
        {actionError ? <BrandAlert className="w-full text-left">{actionError}</BrandAlert> : null}
        <button
          type="button"
          onClick={() => setConfirmCancel(true)}
          className="min-h-11 rounded-full px-5 text-sm font-semibold text-white/85 underline underline-offset-4 hover:text-white"
        >
          Cancelar mi turno
        </button>
        <ConfirmDialog
          open={confirmCancel}
          title="¿Cancelar tu turno?"
          message="Tu grupo saldrá de la fila. Si luego vuelves a pedir la palabra, quedarás al final."
          confirmLabel="Sí, cancelar"
          cancelLabel="Seguir en la fila"
          loading={cancelling}
          onConfirm={async () => {
            await onCancel();
            setConfirmCancel(false);
          }}
          onCancel={() => setConfirmCancel(false)}
        />
      </Shell>
    );
  }

  // 4. Fila cerrada
  if (!state.is_open) {
    return (
      <Shell>
        <img src={icon} alt="" width={128} height={128} className="size-24 object-contain opacity-60 grayscale-[0.3]" />
        <h2 className="text-legible text-2xl font-extrabold">La fila de palabra está cerrada por el momento</h2>
        <p className="text-white/80">Cuando la mesa la abra podrás pedir la palabra desde aquí. La vista se actualiza sola.</p>
      </Shell>
    );
  }

  // 1. Listo para pedir la palabra
  return (
    <Shell>
      <img
        src={icon}
        alt=""
        width={128}
        height={128}
        className="size-28 object-contain drop-shadow-[0_10px_18px_rgb(0_0_0/0.35)] motion-safe:animate-breathe lg:size-32"
      />
      <div>
        <h2 className="text-legible text-2xl font-extrabold">¿Quieres intervenir?</h2>
        <p className="mt-1 text-white/85">Pide la palabra y te asignaremos un turno en orden de llegada.</p>
      </div>
      {actionError ? <BrandAlert className="w-full text-left">{actionError}</BrandAlert> : null}
      <PillButton tone="orange" size="lg" className="w-full max-w-80" loading={requesting} loadingText="Enviando…" onClick={onRequest}>
        Pedir la palabra
      </PillButton>
      {state.waiting_count > 0 ? (
        <p className="text-sm text-white/70">
          {state.waiting_count === 1 ? 'Hay 1 grupo en espera.' : `Hay ${state.waiting_count} grupos en espera.`}
        </p>
      ) : null}
    </Shell>
  );
}
