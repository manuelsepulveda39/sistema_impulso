/**
 * Compresión de imágenes en el navegador antes de subirlas a `option-images`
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

export async function compressImage(file: File): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) throw new AppError('IMAGE_UNSUPPORTED');

  const { source, width, height, release } = await decode(file);
  try {
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height));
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

    for (const mime of ['image/webp', 'image/jpeg'] as const) {
      let best: Blob | null = null;
      for (const quality of QUALITY_STEPS) {
        const blob = await toBlob(canvas, mime, quality);
        // Algunos navegadores devuelven PNG cuando no soportan el tipo pedido.
        if (!blob || blob.type !== mime) break;
        best = blob;
        if (blob.size <= TARGET_BYTES) break;
      }
      if (best && best.size <= MAX_IMAGE_BYTES) {
        return { blob: best, mime, extension: mime === 'image/webp' ? 'webp' : 'jpg', width: w, height: h };
      }
    }
    throw new AppError('IMAGE_UNSUPPORTED');
  } finally {
    release();
  }
}
