import { cn } from '@/lib/cn';

const SIZE = { sm: 'size-5 border-2', md: 'size-8 border-[3px]', lg: 'size-12 border-4' } as const;

export function Spinner({ size = 'md', className, label }: { size?: keyof typeof SIZE; className?: string; label?: string }) {
  return (
    <span role={label ? 'status' : undefined} className="inline-flex items-center gap-3">
      <span
        aria-hidden="true"
        className={cn('inline-block animate-spin rounded-full border-current border-r-transparent', SIZE[size], className)}
      />
      {label ? <span className="text-sm font-semibold">{label}</span> : null}
    </span>
  );
}
