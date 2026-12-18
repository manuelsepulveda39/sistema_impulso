import { Spinner } from '@/components/ui/Spinner';

export function RouteFallback() {
  return (
    <div className="grid min-h-dvh place-items-center text-white">
      <Spinner size="lg" label="Cargando…" />
    </div>
  );
}
