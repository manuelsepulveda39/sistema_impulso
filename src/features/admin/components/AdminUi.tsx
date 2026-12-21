/**
 * Piezas visuales del panel /admin (desktop-first, fondo claro para tablas legibles).
 * Colores siempre desde los tokens de src/index.css.
 */
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import type { QuestionStatus } from '../api/schemas';

export function AdminPageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-200 pb-5">
      <div className="space-y-1">
        <h1 className="font-display text-2xl text-impulso-purple-deep uppercase">{title}</h1>
        {description ? <p className="max-w-3xl text-sm text-neutral-600">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Panel({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm', className)}>
      {title || actions ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title ? <h2 className="text-lg font-extrabold text-impulso-ink">{title}</h2> : <span />}
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** Aviso dentro del panel claro. */
export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warning' | 'error' | 'success'; children: ReactNode }) {
  const styles = {
    info: 'border-impulso-purple/30 bg-impulso-purple/5 text-impulso-purple-deep',
    warning: 'border-amber-400 bg-amber-50 text-amber-900',
    error: 'border-red-300 bg-red-50 text-red-900',
    success: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'note'} className={cn('rounded-xl border px-4 py-3 text-sm font-medium', styles)}>
      {children}
    </div>
  );
}

// ---------- Formularios (dentro de los modales oscuros: etiquetas claras, campos blancos) ----------
const fieldBase =
  'block w-full rounded-xl border-2 border-transparent bg-white px-3 py-2 text-base text-impulso-ink placeholder:text-neutral-400 focus:border-impulso-gold focus:outline-none disabled:bg-neutral-200 disabled:text-neutral-500';

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}

export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-bold text-white">
        {label}
      </label>
      {children(id, hint || error ? hintId : undefined)}
      {error ? (
        <p id={hintId} className="text-sm font-semibold text-red-200">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-white/70">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(fieldBase, props.className)} />;
}
export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={4} {...props} className={cn(fieldBase, 'resize-y', props.className)} />;
}
export function SelectInput(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn(fieldBase, props.className)} />;
}

// ---------- Estados ----------
const QUESTION_STATUS: Record<QuestionStatus, { label: string; className: string }> = {
  draft: { label: 'Borrador', className: 'bg-neutral-200 text-neutral-800' },
  open: { label: 'Abierta', className: 'bg-impulso-orange text-white' },
  closed: { label: 'Cerrada', className: 'bg-impulso-purple text-white' },
  archived: { label: 'Archivada', className: 'bg-neutral-500 text-white' },
};

export function QuestionStatusBadge({ status }: { status: QuestionStatus }) {
  const s = QUESTION_STATUS[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-extrabold uppercase', s.className)}>
      {status === 'open' ? <span className="size-1.5 animate-pulse rounded-full bg-white" aria-hidden="true" /> : null}
      {s.label}
    </span>
  );
}

export function Pill({ tone = 'neutral', children }: { tone?: 'neutral' | 'success' | 'warning' | 'purple'; children: ReactNode }) {
  const styles = {
    neutral: 'bg-neutral-100 text-neutral-700',
    success: 'bg-emerald-100 text-emerald-800',
    warning: 'bg-amber-100 text-amber-900',
    purple: 'bg-impulso-purple/10 text-impulso-purple-deep',
  }[tone];
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold', styles)}>{children}</span>;
}

/** Interruptor accesible (role="switch"). */
export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-emerald-600' : 'bg-neutral-300',
      )}
    >
      <span className={cn('inline-block size-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-6' : 'translate-x-1')} />
    </button>
  );
}


/** Botón pequeño de ícono (subir/bajar, etc.) para fondos claros. */
export function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-8 place-items-center rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/** Badge "X ganadores" (solo en elecciones de varios ganadores). */
export function WinnersBadge({ count }: { count: number }) {
  if (count <= 1) return null;
  return (
    <span className="inline-flex items-center rounded-full bg-impulso-gold/15 px-2 py-0.5 text-xs font-bold text-impulso-gold-dark ring-1 ring-impulso-gold/40">
      {count} ganadores
    </span>
  );
}
