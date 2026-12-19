import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { AlertIcon, CheckCircleIcon, InfoIcon } from '../ui/Icons';

/**
 * Aviso de las vistas de votante con la paleta oficial (morado oscuro + borde),
 * nunca alertas grises genéricas. `error` usa borde naranja; `info` borde blanco.
 */
export function BrandAlert({ tone = 'error', children, className }: { tone?: 'error' | 'info' | 'success'; children: ReactNode; className?: string }) {
  const Icon = tone === 'error' ? AlertIcon : tone === 'success' ? CheckCircleIcon : InfoIcon;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-3 rounded-[20px] bg-impulso-purple-dark px-4 py-3 text-left text-sm leading-snug font-medium text-white shadow-card motion-safe:animate-rise',
        tone === 'error' && 'border-2 border-impulso-orange',
        tone === 'info' && 'border-[1.5px] border-white/60',
        tone === 'success' && 'border-2 border-impulso-lime',
        className,
      )}
    >
      <Icon className={cn('mt-px size-5 shrink-0', tone === 'error' ? 'text-impulso-orange' : tone === 'success' ? 'text-impulso-lime' : 'text-white/85')} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
