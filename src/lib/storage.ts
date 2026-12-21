import { env } from './env';

/** Bucket público de fotos de opciones (ARCHITECTURE.md §12.6). */
export const OPTION_IMAGES_BUCKET = 'option-images';

/** Bucket público de fotos del Banco de proyectos (full + thumb por imagen). */
export const PROJECT_IMAGES_BUCKET = 'project-images';

function publicObjectUrl(bucket: string, path: string): string {
  const safePath = path
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${env.supabaseUrl}/storage/v1/object/public/${bucket}/${safePath}`;
}

/** URL pública de `project_images.image_path` / `thumb_path`. */
export function projectImageUrl(path: string | null | undefined): string | null {
  return path ? publicObjectUrl(PROJECT_IMAGES_BUCKET, path) : null;
}

/**
 * URL pública de una imagen a partir de `question_options.image_path`
 * (ruta DENTRO del bucket, p. ej. "<question_id>/<option_id>-<uuid>.webp").
 */
export function optionImageUrl(imagePath: string | null | undefined): string | null {
  if (!imagePath) return null;
  return publicObjectUrl(OPTION_IMAGES_BUCKET, imagePath);
}
