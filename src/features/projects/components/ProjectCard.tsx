import { Link } from 'react-router';
import { brandAssets } from '@/assets';
import { CameraIcon } from '@/components/ui/Icons';
import { projectImageUrl } from '@/lib/storage';
import type { ProjectCard as ProjectCardData } from '../api/schemas';

function leadersSummary(leaders: { name: string }[], max = 2): string {
  if (leaders.length === 0) return '';
  const shown = leaders.slice(0, max).map((l) => l.name).join(', ');
  return leaders.length > max ? `${shown} +${leaders.length - max} más` : shown;
}

/** Tarjeta del listado: portada 16:10 (miniatura), título, extracto y líderes. */
export function ProjectCard({ project }: { project: ProjectCardData }) {
  const cover = projectImageUrl(project.coverPath);
  return (
    <li className="motion-safe:animate-rise">
      <Link
        to={`/banco-proyectos/${project.id}`}
        className="group press flex h-full flex-col overflow-hidden rounded-[24px] border-2 border-white/50 bg-impulso-purple-dark shadow-float transition-transform duration-150 hover:-translate-y-1 hover:border-white/80 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <div className="relative aspect-[16/10] overflow-hidden bg-impulso-purple">
          {cover ? (
            <img
              src={cover}
              alt={project.coverAlt ?? ''}
              loading="lazy"
              decoding="async"
              width={480}
              height={300}
              className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            />
          ) : (
            <div className="grid size-full place-items-center bg-gradient-to-br from-impulso-purple to-impulso-purple-dark">
              <img src={brandAssets.icons.proyectos} alt="" width={96} height={96} className="size-20 object-contain opacity-80" />
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-impulso-purple-dark/85 to-transparent" />
          {project.photoCount > 1 ? (
            <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-xs font-bold backdrop-blur-sm">
              <CameraIcon className="size-3.5" />
              {project.photoCount}
            </span>
          ) : null}
        </div>
        <div className="flex flex-1 flex-col gap-2 p-5">
          <h3 className="line-clamp-2 text-lg leading-snug font-bold">{project.initiative}</h3>
          {project.excerpt ? <p className="line-clamp-2 text-sm text-white/80">{project.excerpt}</p> : null}
          {project.leaders.length > 0 ? (
            <p className="line-clamp-1 text-xs text-white/65">
              <span className="font-semibold text-white/80">Líderes:</span> {leadersSummary(project.leaders)}
            </p>
          ) : null}
          <span className="mt-auto pt-2 font-bold text-impulso-lime group-hover:underline">Ver proyecto →</span>
        </div>
      </Link>
    </li>
  );
}

export function ProjectCardSkeleton() {
  return (
    <li aria-hidden="true" className="overflow-hidden rounded-[24px] border-2 border-white/20 bg-impulso-purple-dark/70">
      <div className="skeleton aspect-[16/10]" />
      <div className="flex flex-col gap-3 p-5">
        <div className="skeleton h-5 w-4/5 rounded-full" />
        <div className="skeleton h-3.5 w-full rounded-full" />
        <div className="skeleton h-3.5 w-2/3 rounded-full" />
      </div>
    </li>
  );
}
