import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';

export type ButtonVariant = 'gold' | 'orange' | 'olive' | 'ghost' | 'outline' | 'light' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

const VARIANTS: Record<ButtonVariant, string> = {
  gold: 'bg-impulso-gold text-on-gold hover:bg-impulso-gold-dark border-b-4 border-impulso-gold-dark text-shadow-soft',
  orange: 'bg-impulso-orange text-white hover:bg-impulso-orange-dark border-b-4 border-impulso-orange-dark text-shadow-soft',
  olive: 'bg-impulso-olive text-on-olive hover:bg-impulso-olive-dark border-b-4 border-impulso-olive-dark text-shadow-soft',
  ghost: 'bg-white/10 text-white hover:bg-white/20',
  outline: 'border-2 border-white/70 text-white hover:bg-white/10',
  // Variantes para fondos claros (panel /admin)
  light: 'border border-neutral-300 bg-white text-impulso-ink hover:bg-neutral-100 shadow-none',
  danger: 'bg-red-700 text-white hover:bg-red-800 border-b-4 border-red-900',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-9 rounded-xl px-3 text-xs',
  md: 'min-h-11 px-4 text-sm',
  lg: 'min-h-12 px-5 text-base',
  // CTA críticos: grandes y en negrita → cumple AA de "texto grande" sobre naranja (ver index.css).
  xl: 'min-h-14 px-6 text-xl tracking-wide',
};

function buttonClasses(variant: ButtonVariant = 'gold', size: ButtonSize = 'lg', extra?: string) {
  return cn(
    'inline-flex select-none items-center justify-center gap-2 rounded-2xl font-extrabold uppercase shadow-card',
    'transition-[transform,background-color,opacity] active:translate-y-0.5 active:border-b-2',
    'disabled:cursor-not-allowed disabled:opacity-55 disabled:active:translate-y-0',
    VARIANTS[variant],
    SIZES[size],
    extra,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingText?: string;
  icon?: ReactNode;
}

export function Button({
  variant,
  size,
  loading = false,
  loadingText,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size="sm" /> : icon}
      <span>{loading && loadingText ? loadingText : children}</span>
    </button>
  );
}

interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
}

export function ButtonLink({ variant, size, icon, className, children, ...rest }: ButtonLinkProps) {
  return (
    <Link className={buttonClasses(variant, size, typeof className === 'string' ? className : undefined)} {...rest}>
      {icon}
      <span>{children as ReactNode}</span>
    </Link>
  );
}
