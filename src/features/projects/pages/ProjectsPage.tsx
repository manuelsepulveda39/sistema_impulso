import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { BrandHeader } from '@/components/brand/BrandHeader';
import { BrandError, BrandMessage } from '@/components/brand/BrandState';
import { PillButton, PillLink, TitlePill } from '@/components/brand/Pill';
import { VoterScreen } from '@/components/brand/VoterScreen';
import { ArrowLeftIcon, CloseIcon, ProjectsIcon, SearchIcon } from '@/components/ui/Icons';
import { listProjects, normalizeSearch } from '../api/projectsApi';
import type { ProjectCard as ProjectCardData } from '../api/schemas';
import { ProjectCard, ProjectCardSkeleton } from '../components/ProjectCard';

interface ListState {
  term: string;
  items: ProjectCardData[];
  total: number;
  page: number;
  status: 'loading' | 'ready' | 'error';
  loadingMore: boolean;
  error: unknown;
}

const INITIAL: ListState = { term: '', items: [], total: 0, page: 0, status: 'loading', loadingMore: false, error: null };

function useDebounced(value: string, ms: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

/**
 * /banco-proyectos — listado paginado (12 por página, botón «Cargar más») con búsqueda en servidor
 * sin tildes. Sin Realtime: caché de 60 s en memoria (ver api/projectsApi.ts).
 */
export function ProjectsPage() {
  const [query, setQuery] = useState('');
  const term = normalizeSearch(useDebounced(query, 300));
  const [state, setState] = useState<ListState>(INITIAL);
  const [reloadKey, setReloadKey] = useState(0);
  const requestRef = useRef(0);

  // Primera página (al cambiar la búsqueda o al reintentar).
  useEffect(() => {
    const request = ++requestRef.current;
    setState((s) => ({ ...s, term, status: 'loading', error: null, loadingMore: false }));
    listProjects({ page: 0, search: term })
      .then((res) => {
        if (request !== requestRef.current) return;
        setState({ term, items: res.items, total: res.total, page: 0, status: 'ready', loadingMore: false, error: null });
      })
      .catch((error: unknown) => {
        if (request !== requestRef.current) return;
        setState((s) => ({ ...s, status: 'error', error }));
      });
  }, [term, reloadKey]);

  async function loadMore() {
    const request = requestRef.current;
    const next = state.page + 1;
    setState((s) => ({ ...s, loadingMore: true, error: null }));
    try {
      const res = await listProjects({ page: next, search: state.term });
      if (request !== requestRef.current) return;
      setState((s) => {
        const seen = new Set(s.items.map((p) => p.id));
        return { ...s, items: [...s.items, ...res.items.filter((p) => !seen.has(p.id))], total: res.total, page: next, loadingMore: false };
      });
    } catch (error) {
      if (request !== requestRef.current) return;
      setState((s) => ({ ...s, loadingMore: false, error }));
    }
  }

  const { items, total, status } = state;
  const hasMore = items.length < total;

  return (
    <VoterScreen>
      <Link
        to="/"
        className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-full px-2 text-sm font-medium text-white/80 hover:text-white lg:-mb-4"
      >
        <ArrowLeftIcon className="size-4" />
        Inicio
      </Link>

      <div className="flex flex-col items-center gap-5">
        <BrandHeader />
        <TitlePill as="h1">Banco de proyectos</TitlePill>
        <p className="text-center text-white/90">Iniciativas de la Asamblea Nacional Rover</p>
      </div>

      <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-3 sm:flex-row">
        <label className="relative w-full flex-1">
          <span className="sr-only">Buscar proyectos</span>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-white/70" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por iniciativa, objetivo o líder…"
            maxLength={80}
            enterKeyHint="search"
            className="min-h-13 w-full rounded-full border-2 border-white/55 bg-impulso-purple-dark/80 py-3 pr-12 pl-12 text-base text-white backdrop-blur-sm placeholder:text-white/55 focus:border-white focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              className="absolute top-1/2 right-2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
            >
              <CloseIcon className="size-5" />
            </button>
          ) : null}
        </label>
        {status === 'ready' ? (
          <span role="status" className="shrink-0 rounded-full bg-impulso-gold px-4 py-2 text-sm font-bold text-white shadow-card text-legible">
            {total === 1 ? '1 iniciativa' : `${total} iniciativas`}
          </span>
        ) : null}
      </div>

      {status === 'loading' ? (
        <ul className="grid w-full gap-5 md:grid-cols-2 lg:grid-cols-3" aria-label="Cargando proyectos">
          {Array.from({ length: 6 }, (_, i) => (
            <ProjectCardSkeleton key={i} />
          ))}
        </ul>
      ) : null}

      {status === 'error' ? <BrandError error={state.error} onRetry={() => setReloadKey((k) => k + 1)} /> : null}

      {status === 'ready' && items.length === 0 ? (
        state.term ? (
          <BrandMessage
            icon={<SearchIcon />}
            title={`No encontramos proyectos para «${query.trim()}»`}
            description="Prueba con otra palabra o revisa la ortografía."
            action={
              <PillButton tone="lime" onClick={() => setQuery('')}>
                Ver todos
              </PillButton>
            }
          />
        ) : (
          <BrandMessage
            icon={<ProjectsIcon />}
            title="Aún no hay proyectos publicados"
            description="Las iniciativas de la asamblea aparecerán aquí muy pronto."
          />
        )
      ) : null}

      {status === 'ready' && items.length > 0 ? (
        <>
          <ul className="grid w-full gap-5 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
            {items.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </ul>
          <div className="flex flex-col items-center gap-3">
            <p className="text-sm text-white/75">
              Mostrando {items.length} de {total}
            </p>
            {state.error ? <p className="text-sm text-white/85">No se pudieron cargar más proyectos. Intenta de nuevo.</p> : null}
            {hasMore ? (
              <PillButton tone="gold" size="lg" loading={state.loadingMore} loadingText="Cargando…" onClick={() => void loadMore()}>
                Cargar más proyectos
              </PillButton>
            ) : null}
          </div>
        </>
      ) : null}

      <PillLink to="/" tone="lime" className="mx-auto w-full max-w-60">
        Regresar
      </PillLink>
    </VoterScreen>
  );
}
