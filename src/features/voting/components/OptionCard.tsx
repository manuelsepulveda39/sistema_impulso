import { OptionImage } from '@/components/ui/OptionImage';
import { CheckIcon } from '@/components/ui/Icons';
import { cn } from '@/lib/cn';
import type { BallotOption } from '@/lib/validation/schemas';

interface OptionCardProps {
  option: BallotOption;
  name: string;
  checked: boolean;
  disabled: boolean;
  onSelect: (optionId: string) => void;
}

/**
 * Opción en pastilla verde lima (radio nativo → accesible con teclado y lectores de pantalla).
 * Seleccionada: anillo blanco nítido + leve elevación + check a la derecha.
 */
export function OptionCard({ option, name, checked, disabled, onSelect }: OptionCardProps) {
  const hasImage = Boolean(option.image_path);
  return (
    <label
      className={cn(
        'press relative flex min-h-12 cursor-pointer items-center gap-3 rounded-[28px] bg-impulso-lime py-3 pr-12 text-white shadow-card',
        'has-focus-visible:outline-3 has-focus-visible:outline-offset-4 has-focus-visible:outline-white',
        hasImage ? 'pl-2.5' : 'pl-12',
        checked && 'z-10 scale-[1.02] shadow-float ring-3 ring-white ring-offset-2 ring-offset-impulso-purple',
        disabled && 'cursor-not-allowed opacity-70',
      )}
    >
      <input
        type="radio"
        name={name}
        value={option.id}
        checked={checked}
        disabled={disabled}
        onChange={() => onSelect(option.id)}
        className="sr-only"
      />
      {hasImage ? <OptionImage imagePath={option.image_path} alt={`Foto de ${option.label}`} className="size-12 ring-2 ring-white/70" /> : null}
      <span className="text-legible flex-1 text-center text-base leading-snug font-bold break-words">{option.label}</span>
      <span
        aria-hidden="true"
        className={cn(
          'absolute top-1/2 right-3 grid size-7 -translate-y-1/2 place-items-center rounded-full border-2 border-white transition-colors',
          checked ? 'bg-white text-impulso-lime-dark' : 'bg-transparent',
        )}
      >
        {checked ? <CheckIcon className="size-4" /> : null}
      </span>
    </label>
  );
}
