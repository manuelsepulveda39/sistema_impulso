import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Modal';
import { ArrowDownIcon, ArrowUpIcon, ExternalIcon, PencilIcon, PlusIcon, ProjectsIcon, SearchIcon, TrashIcon } from '@/components/ui/Icons';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { usePolling } from '@/lib/hooks/usePolling';
import { projectImageUrl } from '@/lib/storage';
import * as api from '../api/projectsAdminApi';
import { AdminPageHeader, IconButton, Notice, Panel, SelectInput } from '../components/AdminUi';
import { ProjectFormModal } from '../components/ProjectFormModal';
import { tableClasses as t } from '../components/tableClasses';
import { useAction } from '../hooks/useAction';

type Filter = 'all' | 'published' | 'draft';

/**
 * /admin/proyectos — CRUD del Banco de proyectos (§7.9).
 * Sin Realtime (el banco cambia poco): recarga tras cada acción y cada 30 s.
 */
export function ProjectsAdminPage() {
  const projects = usePolling(api.listAdminProjects, { intervalMs: 30_000 });
  const { refresh } = projects;
  const { run, isPending, pending } = useAction();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<api.AdminProject | 'new' | null>(null);
  const [deleting, setDeleting] = useState<api.AdminProject | null>(null);

  const all = useMemo(() => projects.data ?? [], [projects.data]);
  const visible = useMemo(
    () =>
      all.filter(
        (p) => (filter === 'all' || (filter === 'published' ? p.is_published : !p.is_published)) && api.matchesSearch(p, search),
      ),
    [all, filter, search],
  );
  const reorderable = filter === 'all' && !search.trim();
  const nextOrder = all.length ? Math.max(...all.map((p) => p.display_order)) + 10 : 10;
  const publishedCount = all.filter((p) => p.is_published).length;

  async function move(index: number, delta: -1 | 1) {
    const ids = all.map((p) => p.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    if (await run('reorder', () => api.reorderProjects(ids))) void refresh();
  }

  return (
    <>
      <AdminPageHeader
        title="Banco de proyectos"
        description={`${all.length} proyectos · ${publishedCount} publicados. Los borradores solo los ven los administradores.`}
        actions={
          <Button variant="gold" size="md" icon={<PlusIcon className="size-4" />} onClick={() => setEditing('new')}>
            Nuevo proyecto
          </Button>
        }
      />

      <Panel>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <label className="relative min-w-64 flex-1">
            <span className="sr-only">Buscar proyectos</span>
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por iniciativa, objetivos o líder…"
              className="min-h-10 w-full rounded-xl border border-neutral-300 bg-white py-2 pr-3 pl-9 text-sm focus:border-impulso-gold focus:outline-none"
            />
          </label>
          <SelectInput
            aria-label="Filtrar por estado"
            value={filter}
            onChange={(e) => setFilter(e.target.value as Filter)}
            className="w-48 border-neutral-300 text-sm"
          >
            <option value="all">Todos</option>
            <option value="published">Publicados</option>
            <option value="draft">Borradores</option>
          </SelectInput>
          {!reorderable ? <span className="text-xs text-neutral-500">Para reordenar, quita la búsqueda y el filtro.</span> : null}
        </div>

        {projects.loading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : null}
        {!projects.data && projects.error ? <Notice tone="error">{errorMessage(projects.error)}</Notice> : null}

        {projects.data && visible.length === 0 ? (
          <p className="flex items-center gap-2 py-8 text-neutral-600">
            <ProjectsIcon className="size-5" />
            {all.length === 0 ? 'Aún no hay proyectos. Crea el primero con «Nuevo proyecto».' : 'Ningún proyecto coincide con la búsqueda.'}
          </p>
        ) : null}

        {visible.length > 0 ? (
          <div className={t.wrap}>
            <table className={t.table}>
              <thead>
                <tr>
                  <th className={cn(t.th, 'w-20')}>Orden</th>
                  <th className={cn(t.th, 'w-24')}>Portada</th>
                  <th className={t.th}>Iniciativa</th>
                  <th className={cn(t.th, 'text-center')}>Fotos</th>
                  <th className={cn(t.th, 'text-center')}>Líderes</th>
                  <th className={t.th}>Estado</th>
                  <th className={cn(t.th, 'text-right')}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((project) => {
                  const index = all.indexOf(project);
                  const cover = projectImageUrl(project.project_images[0]?.thumb_path);
                  return (
                    <tr key={project.id}>
                      <td className={t.td}>
                        <div className="flex gap-1">
                          <IconButton label="Subir" disabled={!reorderable || index === 0 || pending !== null} onClick={() => void move(index, -1)}>
                            <ArrowUpIcon className="size-4" />
                          </IconButton>
                          <IconButton label="Bajar" disabled={!reorderable || index === all.length - 1 || pending !== null} onClick={() => void move(index, 1)}>
                            <ArrowDownIcon className="size-4" />
                          </IconButton>
                        </div>
                      </td>
                      <td className={t.td}>
                        {cover ? (
                          <img src={cover} alt="" loading="lazy" className="h-12 w-20 rounded-lg object-cover" />
                        ) : (
                          <span className="grid h-12 w-20 place-items-center rounded-lg bg-neutral-100 text-neutral-400">
                            <ProjectsIcon className="size-5" />
                          </span>
                        )}
                      </td>
                      <td className={cn(t.td, 'max-w-md')}>
                        <p className="line-clamp-2 font-bold">{project.initiative}</p>
                      </td>
                      <td className={cn(t.td, 'text-center tabular-nums')}>{project.project_images.length}</td>
                      <td className={cn(t.td, 'text-center tabular-nums')}>{project.leaders.length}</td>
                      <td className={t.td}>
                        <span
                          className={cn(
                            'rounded-full px-2.5 py-0.5 text-xs font-bold',
                            project.is_published ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-200 text-neutral-700',
                          )}
                        >
                          {project.is_published ? 'Publicado' : 'Borrador'}
                        </span>
                      </td>
                      <td className={cn(t.td, 'text-right whitespace-nowrap')}>
                        <div className="inline-flex gap-2">
                          <Button variant="light" size="sm" icon={<PencilIcon className="size-4" />} onClick={() => setEditing(project)}>
                            Editar
                          </Button>
                          <Button
                            variant="light"
                            size="sm"
                            loading={isPending(`pub-${project.id}`)}
                            disabled={pending !== null}
                            onClick={async () => {
                              const ok = await run(
                                `pub-${project.id}`,
                                () => api.setProjectPublished(project.id, !project.is_published),
                                project.is_published ? 'Proyecto oculto (borrador).' : 'Proyecto publicado.',
                              );
                              if (ok) void refresh();
                            }}
                          >
                            {project.is_published ? 'Ocultar' : 'Publicar'}
                          </Button>
                          <a
                            href={`/banco-proyectos/${project.id}`}
                            target="_blank"
                            rel="noopener"
                            aria-disabled={!project.is_published}
                            title={project.is_published ? 'Ver en público' : 'Publícalo para verlo en la vista pública'}
                            className={cn(
                              'inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-extrabold uppercase hover:bg-neutral-100',
                              !project.is_published && 'pointer-events-none opacity-40',
                            )}
                          >
                            <ExternalIcon className="size-4" />
                            Ver
                          </a>
                          <Button variant="light" size="sm" aria-label={`Eliminar ${project.initiative}`} onClick={() => setDeleting(project)}>
                            <TrashIcon className="size-4 text-red-700" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>

      {editing ? (
        <ProjectFormModal
          key={editing === 'new' ? 'new' : editing.id}
          project={editing === 'new' ? null : editing}
          nextOrder={nextOrder}
          onClose={() => setEditing(null)}
          onSaved={() => void refresh()}
        />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        title="¿Eliminar proyecto?"
        message={
          deleting ? (
            <>
              Se eliminará <strong>«{deleting.initiative}»</strong> junto con sus {deleting.project_images.length} imágenes. Esta acción no se puede deshacer.
            </>
          ) : null
        }
        confirmLabel="Eliminar"
        tone="danger"
        loading={isPending('delete')}
        onConfirm={async () => {
          if (!deleting) return;
          const ok = await run('delete', () => api.deleteProject(deleting), 'Proyecto eliminado.');
          setDeleting(null);
          if (ok) void refresh();
        }}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
