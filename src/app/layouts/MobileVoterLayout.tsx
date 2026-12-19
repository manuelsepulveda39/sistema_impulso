import type { CSSProperties } from 'react';
import { Outlet, ScrollRestoration } from 'react-router';
import { brandAssets } from '@/assets';

/**
 * Layout de votantes (ARCHITECTURE.md §6.1). Mobile-first; en computador el fondo
 * morado con la trama y el pie dorado van de borde a borde y cada vista usa su
 * propia composición `lg:` (ya no es una columna de celular flotando).
 */
export function MobileVoterLayout() {
  const patternStyle = { '--scout-pattern-url': `url("${brandAssets.scoutPattern}")` } as CSSProperties;

  return (
    <div className="voter-ui min-h-dvh overflow-x-clip bg-scout-pattern font-brand text-white antialiased" style={patternStyle}>
      <Outlet />
      <ScrollRestoration />
    </div>
  );
}
