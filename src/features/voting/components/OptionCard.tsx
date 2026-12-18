import { OptionImage } from '@/components/ui/OptionImage';
import { cn } from '@/lib/cn';
import type { BallotOption } from '@/lib/validation/schemas';

interface OptionCardProps {
  option: BallotOption;
  name: string;
  checked: boolean;
  disabled: boolean;
  onSelect: (optionId: string) => void;
}

/** Opción seleccionable (radio nativo → accesible con teclado y lectores de pantalla). */
export function OptionCard({ option, name, checked, disabled, onSelect }: OptionCardProps) {
  return (
    <label
      className={cn(
        'flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 transition-colors',
        checked
          ? 'border-white bg-impulso-olive-dark text-white shadow-card'
          : 'border-white/25 bg-impulso-olive/90 text-on-olive hover:border-white/60',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <input
        type="radio"
        name={name}
        value={option.id}
        checked={checked}
        disabled={disabled}
        onChange={() => onSelect(option.id)}
        className="peer sr-only"
      />
      <OptionImage imagePath={option.image_path} alt={`Foto de ${option.label}`} className="size-16" />
      <span className="flex-1 text-base leading-snug font-bold break-words text-shadow-soft">{option.label}</span>
      <span
        aria-hidden="true"
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-full border-2 border-white peer-focus-visible:ring-4 peer-focus-visible:ring-impulso-gold',
          checked ? 'bg-white' : 'bg-transparent',
        )}
      >
        {checked ? <span className="size-3.5 rounded-full bg-impulso-orange" /> : null}
      </span>
    </label>
  );
}
