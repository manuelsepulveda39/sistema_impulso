import { ComingSoon } from '@/components/ui/ComingSoon';
import { HandIcon } from '@/components/ui/Icons';

/** /pedir-la-palabra — Fase 5 (ARCHITECTURE.md §7.6): cola por created_at del servidor. */
export function FloorQueuePage() {
  return (
    <ComingSoon
      title="Pedir la palabra"
      icon={<HandIcon />}
      description="Muy pronto podrás pedir la palabra desde tu celular. Las solicitudes se atenderán en estricto orden de llegada."
    />
  );
}
