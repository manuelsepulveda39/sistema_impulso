/**
 * Slots de assets de marca (ver src/assets/README.md).
 * Para reemplazar un asset: sustituir el archivo (mismo nombre) o cambiar el import aquí.
 * Ningún componente importa archivos de esta carpeta directamente.
 */
import scoutPattern from './pattern/scout-pattern.svg';
import heroRovers from './illustrations/hero-rovers.svg';
import logoScoutsColombia from './logos/scouts-colombia.svg';
import logoRedJovenes from './logos/red-jovenes.svg';
import logoAntioquiaScout from './logos/antioquia-scout.svg';

export const brandAssets = {
  scoutPattern,
  heroIllustration: { src: heroRovers, alt: 'Rovers de la Asamblea Nacional de Juventudes Scout' },
  logos: {
    scoutsColombia: { src: logoScoutsColombia, alt: 'Scouts de Colombia' },
    redJovenes: { src: logoRedJovenes, alt: 'Red de Jóvenes - Scouts de Colombia' },
    antioquiaScout: { src: logoAntioquiaScout, alt: 'Antioquia Scout' },
  },
} as const;
