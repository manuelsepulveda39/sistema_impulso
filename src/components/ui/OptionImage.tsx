import { useState } from 'react';
import { cn } from '@/lib/cn';
import { optionImageUrl } from '@/lib/storage';
import { ImagePlaceholderIcon } from './Icons';

/** Foto cuadrada opcional de una opción (bucket option-images, a partir de `image_path`). */
export function OptionImage({ imagePath, alt, className }: { imagePath: string | null; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const url = optionImageUrl(imagePath);
  if (!url) return null;

  return (
    <span className={cn('block aspect-square shrink-0 overflow-hidden rounded-xl bg-black/20', className)}>
      {failed ? (
        <span className="grid size-full place-items-center text-white/60" aria-label={alt}>
          <ImagePlaceholderIcon className="size-1/2" />
        </span>
      ) : (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          width={600}
          height={600}
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}
