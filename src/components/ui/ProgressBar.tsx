import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';

interface ProgressBarProps {
  value: number;
  max: number;
  /** Texto accesible, p. ej. "Opción A: 12 votos". */
  label: string;
  tone?: 'orange' | 'gold' | 'olive' | 'white';
  className?: string;
}

const FILL = {
  orange: 'bg-impulso-orange',
  gold: 'bg-impulso-gold',
  olive: 'bg-impulso-olive',
  white: 'bg-white',
} as const;

/** Barra animada solo con CSS (ARCHITECTURE.md §3: sin librerías de gráficas). */
export function ProgressBar({ value, max, label, tone = 'orange', className }: ProgressBarProps) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  // Arranca en 0 y anima hasta el valor al montarse (efecto "revelación").
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setWidth(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn('h-4 w-full overflow-hidden rounded-full bg-black/25', className)}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-1000 ease-out', FILL[tone])}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}
