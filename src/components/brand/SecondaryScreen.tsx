import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowLeftIcon } from '../ui/Icons';
import { BrandHeader } from './BrandHeader';
import { PillLink, TitlePill } from './Pill';
import { VoterScreen } from './VoterScreen';

/** Vistas secundarias de votante: banner + cintillo con el título + contenido + Regresar. */
export function SecondaryScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <VoterScreen>
      <Link to="/" className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-full px-2 text-sm font-medium text-white/80 hover:text-white">
        <ArrowLeftIcon className="size-4" />
        Inicio
      </Link>
      <div className="-mt-2 flex flex-col items-center gap-5">
        <BrandHeader />
        <TitlePill as="h2">{title}</TitlePill>
      </div>
      <div className="mx-auto flex w-full flex-col gap-4 lg:max-w-3xl">{children}</div>
      <PillLink to="/" tone="lime" className="mx-auto w-full max-w-60">
        Regresar
      </PillLink>
    </VoterScreen>
  );
}
