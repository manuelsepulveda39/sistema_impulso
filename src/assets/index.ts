/**
 * Assets de marca OFICIALES de Sistema IMPULSO (ver src/assets/README.md).
 *
 * Se importan SOLO las versiones .webp optimizadas (generadas con
 * `node scripts/optimize-assets.mjs` a partir de los PNG/SVG maestros de Canva,
 * que se conservan en las mismas carpetas pero no entran al bundle).
 * Ningún componente importa archivos de esta carpeta directamente.
 */
import patternTile from './bg/bg-trama-scout-seamless.webp';
import scoutsMapa from './illustrations/scouts-mapa.webp';
import scoutsVotando from './illustrations/scouts-votando.webp';
import scoutsResultados from './illustrations/scouts-resultados.webp';
import bannerImpulso from './logos/banner-sistema-impulso.webp';
import logoScoutsColombia from './logos/logo-scouts-colombia.webp';
import logoRedJovenes from './logos/logo-red-jovenes.webp';
import logoAntioquiaScout from './logos/logo-antioquia-scout.webp';
import iconVotar from './icons/icon-votar.webp';
import iconAgenda from './icons/icon-agenda.webp';
import iconPalabra from './icons/icon-palabra.webp';
import iconProyectos from './icons/icon-proyectos.webp';

export interface BrandImage {
  src: string;
  alt: string;
  /** Tamaño intrínseco del archivo (evita saltos de layout). */
  width: number;
  height: number;
}

const img = (src: string, alt: string, width: number, height: number): BrandImage => ({ src, alt, width, height });

export const illustrations = {
  mapa: img(scoutsMapa, 'Dos rovers revisando un mapa de ruta', 401, 401),
  votando: img(scoutsVotando, 'Grupo de rovers participando en la votación', 417, 330),
  resultados: img(scoutsResultados, 'Rovers celebrando los resultados de la asamblea', 447, 306),
} as const;

export type IllustrationKey = keyof typeof illustrations;

export const brandAssets = {
  /** Mosaico CONTINUO de la trama Scout (1200 px → 600 css px, decorativo). */
  scoutPattern: patternTile,
  /** Banner dorado "Sistema IMPULSO": ya viene inclinado y con la mano (no rotar). */
  banner: img(bannerImpulso, 'Sistema IMPULSO', 960, 358),
  /** Compatibilidad con /proyeccion. */
  heroIllustration: illustrations.mapa,
  logos: {
    scoutsColombia: img(logoScoutsColombia, 'Scouts de Colombia', 640, 290),
    redJovenes: img(logoRedJovenes, 'Red de Jóvenes - Scouts de Colombia', 520, 198),
    antioquiaScout: img(logoAntioquiaScout, 'Antioquia Scout', 520, 211),
  },
  icons: {
    votar: iconVotar,
    agenda: iconAgenda,
    palabra: iconPalabra,
    proyectos: iconProyectos,
  },
} as const;
