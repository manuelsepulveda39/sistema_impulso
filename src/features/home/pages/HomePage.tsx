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

/**
 * Escenario de Inicio; también se pinta (inerte) detrás del ingreso de código (Pantalla 2).
 * En computador TODO (incluido el pie dorado con "Evalúa el Efecto WOW") cabe en el
 * viewport sin scroll desde 1366×768: ilustración, banner y casillas doradas se dimensionan
 * con la ALTURA del viewport (vh) y no solo con el ancho.
 */
export function HomeScreen() {
  return (
    <VoterScreen wow fitViewport className="lg:justify-center">
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-12">
        {/* Columna izquierda en escritorio */}
        <div className="flex flex-col items-center gap-6 lg:gap-[2.2vh]">
          <BrandHeader illustration="mapa" size="lg" fitViewport />
          <Subtitle className="hidden lg:block" />
          <InstitutionalLogos className="hidden lg:flex" />
        </div>

        {/* Columna derecha en escritorio: panel con accesos y RESULTADOS */}
        {/* Fondo morado oscuro translúcido: las etiquetas no se mezclan con la trama. */}
        <div className="flex flex-col gap-6 lg:w-fit lg:justify-self-center lg:gap-[2.6vh] lg:rounded-[32px] lg:border lg:border-white/30 lg:bg-impulso-purple-dark/65 lg:p-[3.2vh] lg:px-9 lg:shadow-float lg:backdrop-blur-sm">
          <nav aria-label="Secciones">
            {/* En escritorio cada casilla mide 18vh (138 px a 768 px de alto, 194 px a 1080). */}
            <ul className="grid grid-cols-4 gap-3 lg:grid-cols-[repeat(2,clamp(7.5rem,18vh,13rem))] lg:gap-x-8 lg:gap-y-[2.2vh]">
              {SECTIONS.map((s) => (
                <li key={s.to}>
                  <Link to={s.to} className="group flex flex-col items-center gap-1.5 rounded-[20px] text-center lg:gap-3">
                    <span className="press grid aspect-square w-full place-items-center rounded-[20px] bg-impulso-gold shadow-card group-hover:-translate-y-0.5 group-hover:shadow-[0_14px_28px_-10px_rgb(195_149_81/0.8)] group-active:scale-[0.97] lg:rounded-[26px]">
                      <img src={s.icon} alt="" width={224} height={224} decoding="async" className="size-[68%] object-contain drop-shadow-[0_3px_4px_rgb(0_0_0/0.18)] lg:size-[58%]" />
                    </span>
                    <span className="text-[11px] leading-tight font-semibold text-white lg:text-[clamp(0.9rem,1.9vh,1.05rem)] lg:font-bold">{s.label}</span>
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
    <p className={`text-center text-xl leading-snug font-semibold text-balance text-white lg:text-[clamp(1.6rem,3.6vh,2.1rem)] lg:font-bold ${className ?? ''}`}>
      Asamblea Nacional Rover
    </p>
  );
}

function InstitutionalLogos({ className }: { className?: string }) {
  return (
    <div
      className={`flex w-full items-center justify-center gap-[9%] rounded-[24px] border-[1.5px] border-white/90 bg-impulso-purple-dark/60 px-6 py-4 backdrop-blur-[2px] lg:max-w-[30rem] lg:px-8 lg:py-[2.2vh] ${className ?? ''}`}
    >
      <img
        src={logos.scoutsColombia.src}
        alt={logos.scoutsColombia.alt}
        width={logos.scoutsColombia.width}
        height={logos.scoutsColombia.height}
        loading="lazy"
        decoding="async"
        className="h-auto w-[45%] max-w-52 object-contain lg:max-h-[9vh] lg:w-auto lg:max-w-[45%]"
      />
      <img
        src={logos.redJovenes.src}
        alt={logos.redJovenes.alt}
        width={logos.redJovenes.width}
        height={logos.redJovenes.height}
        loading="lazy"
        decoding="async"
        className="h-auto w-[40%] max-w-44 object-contain lg:max-h-[7.5vh] lg:w-auto lg:max-w-[40%]"
      />
    </div>
  );
}
