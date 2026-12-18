import { ButtonLink } from '@/components/ui/Button';
import { PageBody, PageHeader } from '@/components/ui/PageHeader';
import { StateMessage } from '@/components/ui/StateMessage';

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Sistema IMPULSO" />
      <PageBody>
        <StateMessage
          title="Página no encontrada"
          description="El enlace no existe o cambió."
          action={
            <ButtonLink to="/" variant="gold" size="md">
              Ir al inicio
            </ButtonLink>
          }
        />
      </PageBody>
    </>
  );
}
