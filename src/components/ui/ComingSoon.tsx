import type { ReactNode } from 'react';
import { BrandMessage } from '../brand/BrandState';
import { SecondaryScreen } from '../brand/SecondaryScreen';

/** Vista "Próximamente" para módulos de fases futuras (mismo diseño, sin 404). */
export function ComingSoon({ title, icon, description }: { title: string; icon: ReactNode; description: string }) {
  return (
    <SecondaryScreen title={title}>
      <BrandMessage icon={icon} title="Próximamente" description={description} />
    </SecondaryScreen>
  );
}
