import { ComingSoon } from '@/components/ui/ComingSoon';
import { ProjectsIcon } from '@/components/ui/Icons';

/** /banco-proyectos — Fase 5 (ARCHITECTURE.md §7.7): consulta con filtros y fichas en PDF. */
export function ProjectsPage() {
  return (
    <ComingSoon
      title="Banco de proyectos"
      icon={<ProjectsIcon />}
      description="Aquí podrás consultar los proyectos de las regiones, con filtros y fichas descargables."
    />
  );
}
