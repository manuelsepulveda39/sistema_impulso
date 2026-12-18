import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

type Tone = 'olive' | 'purple' | 'white' | 'gold';

const TONES: Record<Tone, string> = {
  olive: 'bg-impulso-olive text-on-olive',
  purple: 'bg-impulso-purple-dark/85 text-white ring-1 ring-white/15',
  white: 'bg-white text-impulso-ink',
  gold: 'bg-impulso-gold text-on-gold',
};

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  tone?: Tone;
  as?: 'div' | 'section' | 'article';
}

export function Card({ tone = 'purple', as: Tag = 'div', className, ...rest }: CardProps) {
  return <Tag className={cn('rounded-3xl p-5 shadow-card', TONES[tone], className)} {...rest} />;
}
