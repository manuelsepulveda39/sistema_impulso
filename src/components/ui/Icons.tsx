/**
 * Íconos SVG en línea (sin librería externa; trazo = currentColor).
 * PROVISIONALES: si el diseño oficial trae íconos propios, reemplazar aquí.
 */
import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

function Base({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

/** Urna de votación. */
export const BallotBoxIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 11h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
    <path d="M9 11V4.5a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5V11" />
    <path d="M10.5 7.5l1.2 1.2 2-2.2" />
    <path d="M8 15h8" />
  </Base>
);

/** Libreta con reloj (orden del día). */
export const AgendaIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="4" y="3" width="12" height="17" rx="1.5" />
    <path d="M7 7h6M7 10.5h6M7 14h3" />
    <circle cx="17" cy="17" r="4.2" fill="currentColor" fillOpacity="0.15" />
    <path d="M17 15v2.2l1.4 1" />
  </Base>
);

/** Mano levantada (pedir la palabra). */
export const HandIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11" />
    <path d="M11 10V4a1.5 1.5 0 0 1 3 0v6" />
    <path d="M14 10V5.5a1.5 1.5 0 0 1 3 0V13" />
    <path d="M8 11.5 6.6 10a1.6 1.6 0 0 0-2.4 2.1L7.5 17a6 6 0 0 0 5 3h.5a5 5 0 0 0 5-5v-3.5" />
  </Base>
);

/** Carpeta con bombillo (banco de proyectos). */
export const ProjectsIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M3 7.5V18a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1h-8l-2-2.5H4a1 1 0 0 0-1 1z" />
    <path d="M12 11a2.6 2.6 0 0 0-1.5 4.7V17h3v-1.3A2.6 2.6 0 0 0 12 11z" />
  </Base>
);

export const ChartIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 20h16" />
    <rect x="6" y="11" width="3" height="7" rx=".5" />
    <rect x="11" y="6" width="3" height="12" rx=".5" />
    <rect x="16" y="13" width="3" height="5" rx=".5" />
  </Base>
);

export const ArrowLeftIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Base>
);

export const CheckCircleIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.5 2.7 2.7L16 9.5" />
  </Base>
);

export const LogoutIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
    <path d="M10 16l-4-4 4-4M6 12h10" />
  </Base>
);

export const HourglassIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 3h12M6 21h12" />
    <path d="M7 3v3a5 5 0 0 0 5 5 5 5 0 0 0 5-5V3M7 21v-3a5 5 0 0 1 5-5 5 5 0 0 1 5 5v3" />
  </Base>
);

export const LockIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Base>
);

export const ImagePlaceholderIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="9" cy="10" r="2" />
    <path d="m21 16-5-5-9 9" />
  </Base>
);
