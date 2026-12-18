import type { ReactNode } from 'react';
import { ButtonLink } from './Button';
import { PageBody, PageHeader } from './PageHeader';
import { StateMessage } from './StateMessage';

/** Vista "Próximamente" para módulos de fases futuras (mismo diseño, sin 404). */
export function ComingSoon({ title, icon, description }: { title: string; icon: ReactNode; description: string }) {
  return (
    <>
      <PageHeader title={title} icon={icon} />
      <PageBody>
        <StateMessage
          icon={icon}
          title="Próximamente"
          description={description}
          action={
            <ButtonLink to="/" variant="gold" size="md">
              Volver al inicio
            </ButtonLink>
          }
        />
      </PageBody>
    </>
  );
}
