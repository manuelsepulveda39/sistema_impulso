import type { CSSProperties } from 'react';
import { Outlet, ScrollRestoration } from 'react-router';
import { brandAssets } from '@/assets';

/**
 * Layout de votantes (ARCHITECTURE.md §6.1): mobile-first.
 * En escritorio la app se centra en una columna de ~430 px (como un celular) sobre
 * el morado de marca, para conservar la identidad visual sin estirar el diseño.
 */
export function MobileVoterLayout() {
  const patternStyle = { '--scout-pattern-url': `url("${brandAssets.scoutPattern}")` } as CSSProperties;

  return (
    <div className="min-h-dvh bg-impulso-purple-deep bg-scout-pattern md:py-6" style={patternStyle}>
      <div
        className="relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-scout-pattern md:min-h-[calc(100dvh-3rem)] md:overflow-hidden md:rounded-[2rem] md:shadow-[0_30px_80px_-20px_rgb(0_0_0/0.7)] md:ring-1 md:ring-white/15"
        style={patternStyle}
      >
        <Outlet />
      </div>
      <ScrollRestoration />
    </div>
  );
}
