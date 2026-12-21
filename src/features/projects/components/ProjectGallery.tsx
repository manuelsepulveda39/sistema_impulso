import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '@/components/ui/Icons';
import { cn } from '@/lib/cn';
import { projectImageUrl } from '@/lib/storage';
import type { ProjectImage } from '../api/schemas';

/**
 * Galería del detalle: carrusel con scroll-snap (deslizar en celular), flechas y miniaturas en
 * escritorio, y visor a pantalla completa (Esc, ×, ← →). Sin librerías.
 */
export function ProjectGallery({ images, title }: { images: ProjectImage[]; title: string }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const count = images.length;

  const goTo = useCallback((i: number) => {
    const track = trackRef.current;
    if (!track) return;
    const clamped = Math.max(0, Math.min(i, track.children.length - 1));
    track.scrollTo({ left: clamped * track.clientWidth, behavior: 'smooth' });
  }, []);

  // Sincroniza el índice con el deslizamiento nativo.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setIndex(Math.round(track.scrollLeft / Math.max(1, track.clientWidth))));
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      track.removeEventListener('scroll', onScroll);
    };
  }, []);

  if (count === 0) return null;

  return (
    <section aria-label="Galería de fotos" className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-[24px] border-2 border-white/50 bg-impulso-purple-dark shadow-float">
        <div
          ref={trackRef}
          className="flex aspect-[16/10] snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {images.map((image, i) => (
            <button
              key={image.id}
              type="button"
              onClick={() => setLightbox(i)}
              className="relative h-full w-full shrink-0 snap-center cursor-zoom-in"
              aria-label={`Ampliar foto ${i + 1} de ${count}`}
            >
              <img
                src={projectImageUrl(image.image_path) ?? undefined}
                alt={image.alt_text ?? `${title} — foto ${i + 1}`}
                loading={i === 0 ? 'eager' : 'lazy'}
                fetchPriority={i === 0 ? 'high' : undefined}
                decoding="async"
                width={1200}
                height={750}
                className="size-full object-cover"
              />
            </button>
          ))}
        </div>

        {count > 1 ? (
          <>
            <button
              type="button"
              onClick={() => goTo(index - 1)}
              disabled={index === 0}
              aria-label="Foto anterior"
              className="absolute top-1/2 left-3 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur-sm transition hover:bg-black/70 disabled:opacity-0 md:grid"
            >
              <ChevronLeftIcon className="size-6" />
            </button>
            <button
              type="button"
              onClick={() => goTo(index + 1)}
              disabled={index === count - 1}
              aria-label="Foto siguiente"
              className="absolute top-1/2 right-3 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur-sm transition hover:bg-black/70 disabled:opacity-0 md:grid"
            >
              <ChevronRightIcon className="size-6" />
            </button>
            <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5" aria-hidden="true">
              {images.map((image, i) => (
                <span key={image.id} className={cn('h-2 rounded-full bg-white transition-all', i === index ? 'w-6' : 'w-2 opacity-55')} />
              ))}
            </div>
          </>
        ) : null}
      </div>

      {count > 1 ? (
        <div className="hidden gap-2 md:flex">
          {images.map((image, i) => (
            <button
              key={image.id}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Ver foto ${i + 1}`}
              aria-current={i === index ? 'true' : undefined}
              className={cn(
                'press size-20 overflow-hidden rounded-xl border-2 transition',
                i === index ? 'border-impulso-lime' : 'border-white/30 opacity-70 hover:opacity-100',
              )}
            >
              <img src={projectImageUrl(image.thumb_path) ?? undefined} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}

      {lightbox !== null ? (
        <Lightbox images={images} title={title} start={lightbox} onClose={(last) => {
          setLightbox(null);
          goTo(last);
        }} />
      ) : null}
    </section>
  );
}

function Lightbox({ images, title, start, onClose }: { images: ProjectImage[]; title: string; start: number; onClose: (last: number) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState(start);
  const count = images.length;
  // count > 0 garantizado por ProjectGallery
  const image = images[Math.min(current, count - 1)]!;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setCurrent((c) => Math.min(count - 1, c + 1));
      if (e.key === 'ArrowLeft') setCurrent((c) => Math.max(0, c - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count]);

  return (
    <dialog
      ref={ref}
      aria-label={`Fotos de ${title}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose(current);
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(current);
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black/92 p-0 text-white backdrop:bg-black/80"
    >
      <div className="flex h-full flex-col" onClick={(e) => e.target === e.currentTarget && onClose(current)}>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-sm text-white/80 tabular-nums">
            {current + 1} / {count}
          </span>
          <button
            type="button"
            onClick={() => onClose(current)}
            aria-label="Cerrar visor"
            className="grid size-12 place-items-center rounded-full bg-white/10 hover:bg-white/20"
          >
            <CloseIcon className="size-6" />
          </button>
        </div>
        <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-6" onClick={(e) => e.target === e.currentTarget && onClose(current)}>
          <img
            key={image.id}
            src={projectImageUrl(image.image_path) ?? undefined}
            alt={image.alt_text ?? `${title} — foto ${current + 1}`}
            className="max-h-full max-w-full rounded-lg object-contain motion-safe:animate-rise"
          />
          {count > 1 ? (
            <>
              <button
                type="button"
                onClick={() => setCurrent((c) => Math.max(0, c - 1))}
                disabled={current === 0}
                aria-label="Foto anterior"
                className="absolute top-1/2 left-3 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-0"
              >
                <ChevronLeftIcon className="size-7" />
              </button>
              <button
                type="button"
                onClick={() => setCurrent((c) => Math.min(count - 1, c + 1))}
                disabled={current === count - 1}
                aria-label="Foto siguiente"
                className="absolute top-1/2 right-3 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-0"
              >
                <ChevronRightIcon className="size-7" />
              </button>
            </>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
