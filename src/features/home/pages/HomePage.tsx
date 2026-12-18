import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { brandAssets } from '@/assets';
import { ButtonLink } from '@/components/ui/Button';
import { AgendaIcon, BallotBoxIcon, ChartIcon, HandIcon, ProjectsIcon } from '@/components/ui/Icons';
import { WowButton } from '../components/WowButton';

const SECTIONS: Array<{ to: string; label: string; icon: ReactNode }> = [
  { to: '/votar', label: 'Votaciones', icon: <BallotBoxIcon /> },
  { to: '/orden-del-dia', label: 'Orden del día', icon: <AgendaIcon /> },
  { to: '/pedir-la-palabra', label: 'Pedir la palabra', icon: <HandIcon /> },
  { to: '/banco-proyectos', label: 'Banco de proyectos', icon: <ProjectsIcon /> },
];

/** Pantalla 1 — Inicio (ARCHITECTURE.md §7.1). */
export function HomePage() {
  const { heroIllustration, logos } = brandAssets;

  return (
    <div className="flex min-h-dvh flex-1 flex-col md:min-h-0">
      <main className="flex flex-1 flex-col items-center gap-6 px-5 pt-[max(env(safe-area-inset-top),1.25rem)] pb-6">
        {/* Ilustración superior (slot reemplazable en src/assets) */}
        <img
          src={heroIllustration.src}
          alt={heroIllustration.alt}
          width={400}
          height={200}
          className="aspect-[2/1] w-full object-contain"
          fetchPriority="high"
        />

        {/* Banner */}
        <h1 className="-mt-10 w-[92%] -rotate-1 rounded-2xl border-b-[6px] border-impulso-gold-dark bg-impulso-gold px-4 py-3 text-center font-display text-3xl uppercase leading-none tracking-wide text-on-gold text-shadow-soft shadow-card">
          Sistema IMPULSO
        </h1>

        {/* Fila de 4 accesos */}
        <nav aria-label="Secciones" className="grid w-full grid-cols-4 gap-2">
          {SECTIONS.map((s) => (
            <Link
              key={s.to}
              to={s.to}
              className="group flex flex-col items-center gap-2 rounded-2xl p-1 text-center text-white"
            >
              <span className="grid aspect-square w-full max-w-[76px] place-items-center rounded-2xl border-b-4 border-impulso-gold-dark bg-impulso-gold text-on-gold shadow-card transition-transform group-active:translate-y-0.5 [&_svg]:size-9">
                {s.icon}
              </span>
              <span className="text-[0.72rem] font-bold leading-tight text-shadow-soft">{s.label}</span>
            </Link>
          ))}
        </nav>

        <p className="text-center font-display text-lg uppercase leading-snug text-white text-shadow-soft">
          Asamblea Nacional de Juventudes Scout
        </p>

        {/* Botón principal (nombre estandarizado: RESULTADOS, nunca "INFORMES") */}
        <ButtonLink to="/resultados" variant="gold" size="xl" className="w-full" icon={<ChartIcon className="size-7" />}>
          Resultados
        </ButtonLink>

        {/* Logos institucionales */}
        <div className="mt-auto flex w-full items-center justify-center gap-8 rounded-3xl bg-white/95 px-6 py-4 shadow-card">
          <img src={logos.scoutsColombia.src} alt={logos.scoutsColombia.alt} className="h-16 w-auto object-contain" loading="lazy" />
          <img src={logos.redJovenes.src} alt={logos.redJovenes.alt} className="h-16 w-auto object-contain" loading="lazy" />
        </div>
      </main>

      {/* Pie dorado */}
      <footer className="relative bg-impulso-gold px-5 pt-8 pb-[max(env(safe-area-inset-bottom),1rem)] text-on-gold">
        <WowButton className="absolute -top-5 right-5" />
        <div className="flex items-center gap-4">
          <img
            src={logos.antioquiaScout.src}
            alt={logos.antioquiaScout.alt}
            className="size-14 shrink-0 object-contain"
            loading="lazy"
          />
          {/* ⚠ Contraste: texto pequeño blanco sobre dorado (ver --color-on-gold en index.css). */}
          <p className="text-xs font-bold leading-snug text-shadow-soft">
            Desarrollado por la Comisión Regional de Proyectos de la Región Antioquia Scout 2026
          </p>
        </div>
      </footer>
    </div>
  );
}
