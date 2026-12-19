import { BrandMessage } from '@/components/brand/BrandState';
import { SecondaryScreen } from '@/components/brand/SecondaryScreen';

export function NotFoundPage() {
  return (
    <SecondaryScreen title="Página no encontrada">
      <BrandMessage title="Este enlace no existe" description="Puede que haya cambiado. Vuelve al inicio para continuar." />
    </SecondaryScreen>
  );
}
