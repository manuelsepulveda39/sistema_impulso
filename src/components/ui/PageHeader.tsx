import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowLeftIcon } from './Icons';

interface PageHeaderProps {
  title: string;
  icon?: ReactNode;
  /** Ruta del botón "atrás" (por defecto, Inicio). */
  backTo?: string;
  backLabel?: string;
}

/** Cabecera de las vistas internas de votante: botón atrás + cintillo dorado con el título. */
export function PageHeader({ title, icon, backTo = '/', backLabel = 'Volver al inicio' }: PageHeaderProps) {
  return (
    <header className="sticky top-0 z-10 bg-impulso-purple/90 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 backdrop-blur">
      <div className="flex items-center gap-3">
        <Link
          to={backTo}
          aria-label={backLabel}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
        >
          <ArrowLeftIcon className="size-6" />
        </Link>
        <h1 className="flex flex-1 items-center justify-center gap-2 rounded-2xl border-b-4 border-impulso-gold-dark bg-impulso-gold px-4 py-2 font-display text-xl uppercase tracking-wide text-on-gold text-shadow-soft">
          {icon ? <span className="[&_svg]:size-6">{icon}</span> : null}
          {title}
        </h1>
        {/* Espaciador simétrico al botón atrás para centrar el título. */}
        <span className="size-11 shrink-0" aria-hidden="true" />
      </div>
    </header>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  return <main className="flex flex-1 flex-col gap-5 px-4 pt-2 pb-[max(env(safe-area-inset-bottom),1.5rem)]">{children}</main>;
}
