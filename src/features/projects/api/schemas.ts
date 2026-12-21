/** Contratos del Banco de proyectos (ARCHITECTURE.md §7.9), validados con Zod en cada respuesta. */
import { z } from 'zod';

export const CONTACT_TYPES = ['whatsapp', 'phone', 'email', 'instagram', 'web', 'other'] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];

export const ProjectLeaderSchema = z.object({
  name: z.string(),
  role: z.string().nullish(),
});
export type ProjectLeader = z.infer<typeof ProjectLeaderSchema>;

export const ProjectContactSchema = z.object({
  type: z.enum(CONTACT_TYPES),
  label: z.string().nullish(),
  value: z.string(),
});
export type ProjectContact = z.infer<typeof ProjectContactSchema>;

export const ProjectImageSchema = z.object({
  id: z.uuid(),
  image_path: z.string(),
  thumb_path: z.string(),
  alt_text: z.string().nullable(),
  display_order: z.number().int(),
});
export type ProjectImage = z.infer<typeof ProjectImageSchema>;

/** Fila del listado: solo lo que pinta la tarjeta (portada = miniatura de la 1.ª imagen). */
export const ProjectCardSchema = z.object({
  id: z.uuid(),
  initiative: z.string(),
  objectives_excerpt: z.string().nullable(),
  leaders: z.array(ProjectLeaderSchema),
  cover: z.array(z.object({ thumb_path: z.string(), alt_text: z.string().nullable() })),
  photos: z.array(z.object({ count: z.number().int() })),
});
export type ProjectCardRow = z.infer<typeof ProjectCardSchema>;

export interface ProjectCard {
  id: string;
  initiative: string;
  excerpt: string;
  leaders: ProjectLeader[];
  coverPath: string | null;
  coverAlt: string | null;
  photoCount: number;
}

export interface ProjectPage {
  items: ProjectCard[];
  total: number;
}

export const ProjectDetailSchema = z.object({
  id: z.uuid(),
  initiative: z.string(),
  objectives: z.string(),
  needs: z.string(),
  leaders: z.array(ProjectLeaderSchema),
  contacts: z.array(ProjectContactSchema),
  is_published: z.boolean(),
  display_order: z.number().int(),
  created_at: z.string(),
  updated_at: z.string(),
  project_images: z.array(ProjectImageSchema),
});
export type ProjectDetail = z.infer<typeof ProjectDetailSchema>;
