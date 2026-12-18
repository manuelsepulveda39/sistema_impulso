import { env } from './env';

/** Bucket público de fotos de opciones (ARCHITECTURE.md §12.6). */
export const OPTION_IMAGES_BUCKET = 'option-images';

/**
 * URL pública de una imagen a partir de `question_options.image_path`
 * (ruta DENTRO del bucket, p. ej. "<question_id>/<option_id>-<uuid>.webp").
 */
export function optionImageUrl(imagePath: string | null | undefined): string | null {
  if (!imagePath) return null;
  const safePath = imagePath
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${env.supabaseUrl}/storage/v1/object/public/${OPTION_IMAGES_BUCKET}/${safePath}`;
}
