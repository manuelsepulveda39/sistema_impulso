import { Link } from 'react-router';
import { brandAssets } from '@/assets';
import { BrandHeader } from '@/components/brand/BrandHeader';
import { PillLink } from '@/components/brand/Pill';
import { VoterScreen } from '@/components/brand/VoterScreen';

const { icons, logos } = brandAssets;

const SECTIONS = [
  { to: '/votar', label: 'Votaciones', icon: icons.votar },
  { to: '/orden-del-dia', label: 'Orden del día', icon: icons.agenda },
  { to: '/pedir-la-palabra', label: 'Pedir la palabra', icon: icons.palabra },
  { to: '/banco-proyectos', label: 'Banco de proyectos', icon: icons.proyectos },
] as const;

/** Pantalla 1 — Inicio (ARCHITECTURE.md §7.1). */
export function HomePage() {
  return <HomeScreen />;
}

/** Escenario de Inicio; también se pinta (inerte) detrás del ingreso de código (Pantalla 2). */
export function HomeScreen() {
  return (
    <VoterScreen wow className="lg:justify-center">
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-16">
        {/* Columna izquierda en escritorio */}
        <div className="flex flex-col items-center gap-6">
          <BrandHeader illustration="mapa" size="lg" />
          <Subtitle className="hidden lg:block" />
          <InstitutionalLogos className="hidden lg:flex" />
        </div>

        {/* Columna derecha en escritorio: panel con accesos y RESULTADOS */}
        <div className="flex flex-col gap-6 lg:rounded-[32px] lg:border lg:border-white/30 lg:bg-impulso-purple-dark/35 lg:p-8 lg:shadow-float lg:backdrop-blur-sm">
          <nav aria-label="Secciones">
            <ul className="grid grid-cols-4 gap-3 lg:grid-cols-2 lg:gap-5">
              {SECTIONS.map((s) => (
                <li key={s.to}>
                  <Link to={s.to} className="group flex flex-col items-center gap-1.5 rounded-[20px] text-center lg:gap-3">
                    <span className="press grid aspect-square w-full place-items-center rounded-[20px] bg-impulso-gold shadow-card group-hover:-translate-y-0.5 group-hover:shadow-[0_14px_28px_-10px_rgb(195_149_81/0.8)] group-active:scale-[0.97] lg:rounded-[26px]">
                      <img src={s.icon} alt="" width={224} height={224} decoding="async" className="size-[68%] object-contain drop-shadow-[0_3px_4px_rgb(0_0_0/0.18)] lg:size-[58%]" />
                    </span>
                    <span className="text-[11px] leading-tight font-semibold text-white lg:text-base lg:font-bold">{s.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <Subtitle className="lg:hidden" />

          {/* Nombre estandarizado: RESULTADOS (nunca "INFORMES"). */}
          <PillLink to="/resultados" tone="gold" size="xl" className="w-full">
            Resultados
          </PillLink>
        </div>

        <InstitutionalLogos className="lg:hidden" />
      </div>
    </VoterScreen>
  );
}

function Subtitle({ className }: { className?: string }) {
  return (
    <p className={`text-center text-xl leading-snug font-semibold text-balance text-white lg:text-3xl lg:font-bold ${className ?? ''}`}>
      Asamblea Nacional de Juventudes Scout
    </p>
  );
}

function InstitutionalLogos({ className }: { className?: string }) {
  return (
    <div
      className={`flex w-full items-center justify-center gap-[8%] rounded-[24px] border-[1.5px] border-white/90 bg-transparent px-6 py-4 lg:max-w-md lg:py-5 ${className ?? ''}`}
    >
      <img
        src={logos.scoutsColombia.src}
        alt={logos.scoutsColombia.alt}
        width={logos.scoutsColombia.width}
        height={logos.scoutsColombia.height}
        loading="lazy"
        decoding="async"
        className="h-auto w-[44%] max-w-48 object-contain"
      />
      <img
        src={logos.redJovenes.src}
        alt={logos.redJovenes.alt}
        width={logos.redJovenes.width}
        height={logos.redJovenes.height}
        loading="lazy"
        decoding="async"
        className="h-auto w-[40%] max-w-44 object-contain"
      />
    </div>
  );
}
