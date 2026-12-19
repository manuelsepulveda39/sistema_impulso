import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cn } from '@/lib/cn';
import { Spinner } from '../ui/Spinner';

/** Botones pastilla de las vistas de votante (manual visual Sistema IMPULSO). */
export type PillTone = 'gold' | 'lime' | 'orange';
export type PillSize = 'md' | 'lg' | 'xl';

const TONES: Record<PillTone, string> = {
  gold: 'bg-impulso-gold hover:shadow-[0_10px_24px_-8px_rgb(195_149_81/0.75)]',
  lime: 'bg-impulso-lime hover:shadow-[0_10px_24px_-8px_rgb(170_185_26/0.7)]',
  orange: 'bg-impulso-orange hover:shadow-[0_12px_28px_-8px_rgb(240_89_43/0.8)]',
};

const SIZES: Record<PillSize, string> = {
  md: 'min-h-12 px-5 text-base font-bold',
  lg: 'min-h-14 px-6 text-lg font-extrabold uppercase tracking-wide',
  xl: 'min-h-16 px-8 text-[1.6rem] font-extrabold uppercase tracking-wide lg:min-h-[4.5rem] lg:text-3xl',
};

function pillClasses(tone: PillTone = 'gold', size: PillSize = 'md', extra?: string) {
  return cn(
    'press text-legible inline-flex select-none items-center justify-center gap-2 rounded-full text-center text-white shadow-card',
    'disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60',
    TONES[tone],
    SIZES[size],
    extra,
  );
}

interface PillButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: PillTone;
  size?: PillSize;
  loading?: boolean;
  loadingText?: string;
}

export function PillButton({ tone, size, loading = false, loadingText, className, children, disabled, type = 'button', ...rest }: PillButtonProps) {
  return (
    <button type={type} className={pillClasses(tone, size, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Spinner size="sm" /> : null}
      <span>{loading && loadingText ? loadingText : children}</span>
    </button>
  );
}

interface PillLinkProps extends LinkProps {
  tone?: PillTone;
  size?: PillSize;
}

export function PillLink({ tone, size, className, children, ...rest }: PillLinkProps) {
  return (
    <Link className={pillClasses(tone, size, typeof className === 'string' ? className : undefined)} {...rest}>
      {children as ReactNode}
    </Link>
  );
}

/** Cintillo inclinado verde lima con el título de la vista ("Resultados", "Orden del día"…). */
export function TitlePill({ children, as: Tag = 'h2' }: { children: ReactNode; as?: 'h1' | 'h2' }) {
  return (
    <Tag className="text-legible mx-auto -rotate-2 rounded-full bg-impulso-lime px-8 py-2 text-center text-2xl font-semibold text-white italic shadow-card lg:px-10 lg:text-3xl">
      {children}
    </Tag>
  );
}
