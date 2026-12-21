/**
 * Compresión de imágenes en el navegador antes de subirlas a `option-images` y `project-images`
 * (ARCHITECTURE.md §3 y §12.6): redimensiona a ≤ 600×600 px y codifica en WebP; si el
 * navegador no sabe codificar WebP desde Canvas (Safari antiguo), usa JPEG.
 * El bucket acepta webp/jpeg/png y como máximo 300 KB: se baja la calidad hasta cumplir.
 */
import { AppError } from './errors';

export const MAX_IMAGE_SIDE = 600;
export const MAX_IMAGE_BYTES = 300 * 1024;
const TARGET_BYTES = 120 * 1024; // objetivo "bajo peso" (datos móviles en auditorio)
const QUALITY_STEPS = [0.82, 0.72, 0.62, 0.5, 0.4];

export interface CompressedImage {
  blob: Blob;
  mime: 'image/webp' | 'image/jpeg';
  extension: 'webp' | 'jpg';
  width: number;
  height: number;
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // continúa con <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch (cause) {
    URL.revokeObjectURL(url);
    throw new AppError('IMAGE_UNSUPPORTED', { cause });
  }
}

function toBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
}

interface EncodeLimits {
  maxSide: number;
  /** Objetivo de peso: se baja la calidad hasta alcanzarlo. */
  targetBytes: number;
  /** Límite duro (bucket): si no se logra, se prueba el siguiente formato. */
  maxBytes: number;
  /** Formatos a intentar, en orden. */
  mimes?: ReadonlyArray<'image/webp' | 'image/jpeg'>;
}

/** Redimensiona `source` a `maxSide` y codifica WebP (respaldo JPEG) con calidad adaptativa. */
async function encode(source: CanvasImageSource, width: number, height: number, limits: EncodeLimits): Promise<CompressedImage> {
  const scale = Math.min(1, limits.maxSide / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new AppError('IMAGE_UNSUPPORTED');
  ctx.fillStyle = '#ffffff'; // fondo blanco por si el original tenía transparencia y cae a JPEG
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);

  for (const mime of limits.mimes ?? (['image/webp', 'image/jpeg'] as const)) {
    let best: Blob | null = null;
    for (const quality of QUALITY_STEPS) {
      const blob = await toBlob(canvas, mime, quality);
      // Algunos navegadores devuelven PNG cuando no soportan el tipo pedido.
      if (!blob || blob.type !== mime) break;
      best = blob;
      if (blob.size <= limits.targetBytes) break;
    }
    if (best && best.size <= limits.maxBytes) {
      return { blob: best, mime, extension: mime === 'image/webp' ? 'webp' : 'jpg', width: w, height: h };
    }
  }
  throw new AppError('IMAGE_UNSUPPORTED');
}

/** Fotos de opciones (`option-images`): ≤ 600×600 px, objetivo 120 KB, máximo 300 KB. */
export async function compressImage(file: File): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) throw new AppError('IMAGE_UNSUPPORTED');
  const { source, width, height, release } = await decode(file);
  try {
    return await encode(source, width, height, { maxSide: MAX_IMAGE_SIDE, targetBytes: TARGET_BYTES, maxBytes: MAX_IMAGE_BYTES });
  } finally {
    release();
  }
}

// ---------------------------------------------------------------------
// Banco de proyectos (`project-images`, máx. 512 KB por archivo)
// ---------------------------------------------------------------------
export const PROJECT_FULL_SIDE = 1200;
export const PROJECT_THUMB_SIDE = 480;
const PROJECT_BUCKET_MAX_BYTES = 512 * 1024;

export interface CompressedProjectImage {
  /** Versión completa (galería / visor): lado mayor ≤ 1200 px, objetivo < 220 KB. */
  fullBlob: Blob;
  /** Miniatura (tarjetas del listado): lado mayor ≤ 480 px, objetivo < 55 KB. */
  thumbBlob: Blob;
  extension: 'webp' | 'jpg';
  contentType: 'image/webp' | 'image/jpeg';
}

/** Decodifica una sola vez y produce el par full + thumb en el MISMO formato. */
export async function compressProjectImage(file: File): Promise<CompressedProjectImage> {
  if (!file.type.startsWith('image/')) throw new AppError('IMAGE_UNSUPPORTED');
  const { source, width, height, release } = await decode(file);
  try {
    const full = await encode(source, width, height, { maxSide: PROJECT_FULL_SIDE, targetBytes: 220 * 1024, maxBytes: PROJECT_BUCKET_MAX_BYTES });
    // La miniatura usa el MISMO formato que la versión completa (una sola extensión y contentType).
    const thumb = await encode(source, width, height, {
      maxSide: PROJECT_THUMB_SIDE,
      targetBytes: 55 * 1024,
      maxBytes: PROJECT_BUCKET_MAX_BYTES,
      mimes: [full.mime],
    });
    return { fullBlob: full.blob, thumbBlob: thumb.blob, extension: full.extension, contentType: full.mime };
  } finally {
    release();
  }
}
