import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { BrandError, BrandLoading, BrandMessage } from '@/components/brand/BrandState';
import { PillLink } from '@/components/brand/Pill';
import { VoterScreen } from '@/components/brand/VoterScreen';
import {
  ArrowLeftIcon,
  ChatIcon,
  CheckIcon,
  CopyIcon,
  GlobeIcon,
  InstagramIcon,
  LinkIcon,
  MailIcon,
  PhoneIcon,
  ProjectsIcon,
  ShareIcon,
} from '@/components/ui/Icons';
import { cn } from '@/lib/cn';
import { getProject } from '../api/projectsApi';
import type { ContactType, ProjectContact, ProjectDetail } from '../api/schemas';
import { ProjectGallery } from '../components/ProjectGallery';
import { CONTACT_LABELS, contactHref } from '../contactLinks';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type LoadState = { status: 'loading' } | { status: 'ready'; project: ProjectDetail | null } | { status: 'error'; error: unknown };
type Loaded = { key: string } & LoadState;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Aviso breve (2,5 s) para «Enlace copiado» / «Copiado». */
function useFlash(): [string | null, (message: string) => void] {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(() => setMessage(null), 2500);
    return () => window.clearTimeout(id);
  }, [message]);
  return [message, setMessage];
}

/** /banco-proyectos/:id — detalle completo con galería, objetivos, necesidades, líderes y contactos. */
export function ProjectDetailPage() {
  const { id = '' } = useParams();
  const validId = UUID_RE.test(id);
  const [reloadKey, setReloadKey] = useState(0);
  const requestKey = `${id}|${reloadKey}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // Mientras llega la respuesta de la petición actual se considera «cargando» (sin setState síncrono).
  const state: LoadState = loaded && loaded.key === requestKey ? loaded : { status: 'loading' };
  const [flash, setFlash] = useFlash();

  useEffect(() => {
    if (!validId) return;
    let alive = true;
    getProject(id)
      .then((project) => alive && setLoaded({ key: requestKey, status: 'ready', project }))
      .catch((error: unknown) => alive && setLoaded({ key: requestKey, status: 'error', error }));
    return () => {
      alive = false;
    };
  }, [id, validId, requestKey]);

  const project = state.status === 'ready' ? state.project : null;

  useEffect(() => {
    if (!project) return;
    const previous = document.title;
    document.title = `${project.initiative} · Banco de proyectos`;
    return () => {
      document.title = previous;
    };
  }, [project]);

  const share = useCallback(async () => {
    const url = window.location.href;
    if (project && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: project.initiative, text: 'Banco de proyectos · Asamblea Nacional Rover', url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return; // la persona cerró el menú
      }
    }
    setFlash((await copyText(url)) ? 'Enlace copiado' : 'No se pudo copiar el enlace');
  }, [project, setFlash]);

  return (
    <VoterScreen>
      <div className="flex items-center justify-between gap-3">
        <Link to="/banco-proyectos" className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-white/85 hover:text-white">
          <ArrowLeftIcon className="size-4" />
          Volver al banco
        </Link>
        {project ? (
          <button
            type="button"
            onClick={() => void share()}
            className="press inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-white/60 px-4 text-sm font-bold hover:border-white hover:bg-white/10"
          >
            <ShareIcon className="size-4" />
            Compartir
          </button>
        ) : null}
      </div>

      {!validId || (state.status === 'ready' && !project) ? (
        <BrandMessage
          icon={<ProjectsIcon />}
          title="Proyecto no disponible"
          description="Puede que haya sido retirado o que el enlace esté incompleto."
          action={
            <PillLink to="/banco-proyectos" tone="lime">
              Ver todos los proyectos
            </PillLink>
          }
        />
      ) : null}
      {validId && state.status === 'loading' ? <BrandLoading label="Cargando proyecto…" /> : null}
      {validId && state.status === 'error' ? <BrandError error={state.error} onRetry={() => setReloadKey((k) => k + 1)} /> : null}

      {project ? (
        <article className="mx-auto flex w-full max-w-5xl flex-col gap-6">
          <header className="flex flex-col gap-3 text-center lg:text-left">
            <span className="mx-auto rounded-full bg-impulso-lime px-4 py-1 text-xs font-extrabold tracking-wide uppercase shadow-card text-legible lg:mx-0 lg:self-start">
              Banco de proyectos
            </span>
            <h1 className="text-legible text-3xl leading-tight font-extrabold text-balance lg:text-5xl">{project.initiative}</h1>
          </header>

          <div className={cn('grid gap-6', project.project_images.length > 0 && 'lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start')}>
            {project.project_images.length > 0 ? <ProjectGallery images={project.project_images} title={project.initiative} /> : null}

            <div className="flex flex-col gap-5">
              <TextCard title="Objetivos" accent="lime">
                {project.objectives}
              </TextCard>
              <TextCard title="Necesidades" accent="gold">
                {project.needs}
              </TextCard>
            </div>
          </div>

          {project.leaders.length > 0 ? (
            <section className="flex flex-col gap-3">
              <h2 className="text-sm font-bold tracking-wide text-white/80 uppercase">Líderes</h2>
              <ul className="flex flex-wrap gap-2">
                {project.leaders.map((leader, i) => (
                  <li key={`${leader.name}-${i}`} className="rounded-full border-2 border-white/50 bg-impulso-purple-dark px-4 py-2">
                    <span className="font-semibold">{leader.name}</span>
                    {leader.role ? <span className="text-white/70"> · {leader.role}</span> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {project.contacts.length > 0 ? (
            <section className="flex flex-col gap-3">
              <h2 className="text-sm font-bold tracking-wide text-white/80 uppercase">Contacto</h2>
              <ul className="grid gap-3 sm:grid-cols-2">
                {project.contacts.map((contact, i) => (
                  <ContactRow key={`${contact.type}-${i}`} contact={contact} onCopied={setFlash} />
                ))}
              </ul>
            </section>
          ) : null}
        </article>
      ) : null}

      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
        {flash ? (
          <span className="rounded-full bg-impulso-night/95 px-5 py-3 text-sm font-semibold shadow-float motion-safe:animate-rise">{flash}</span>
        ) : null}
      </div>

      <PillLink to="/banco-proyectos" tone="lime" className="mx-auto w-full max-w-60">
        Regresar
      </PillLink>
    </VoterScreen>
  );
}

function TextCard({ title, accent, children }: { title: string; accent: 'lime' | 'gold'; children: ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-[24px] border-2 border-white/50 bg-impulso-purple-dark p-5 pl-6 shadow-float lg:p-6 lg:pl-7">
      <span aria-hidden="true" className={cn('absolute inset-y-0 left-0 w-2', accent === 'lime' ? 'bg-impulso-lime' : 'bg-impulso-gold')} />
      <h2 className={cn('mb-2 text-lg font-extrabold uppercase', accent === 'lime' ? 'text-impulso-lime' : 'text-impulso-gold')}>{title}</h2>
      <p className="leading-relaxed whitespace-pre-line text-white/90">{children}</p>
    </section>
  );
}

const CONTACT_ICONS: Record<ContactType, (p: { className?: string }) => ReactNode> = {
  whatsapp: ChatIcon,
  phone: PhoneIcon,
  email: MailIcon,
  instagram: InstagramIcon,
  web: GlobeIcon,
  other: LinkIcon,
};

function ContactRow({ contact, onCopied }: { contact: ProjectContact; onCopied: (message: string) => void }) {
  const href = contactHref(contact);
  const Icon = CONTACT_ICONS[contact.type];
  const [copied, setCopied] = useState(false);
  const external = href?.startsWith('http');

  async function copy() {
    const ok = await copyText(contact.value);
    onCopied(ok ? 'Copiado' : 'No se pudo copiar');
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  }

  const body = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10">
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-white/70 uppercase">{contact.label || CONTACT_LABELS[contact.type]}</span>
        <span className="block truncate font-semibold">{contact.value}</span>
      </span>
    </>
  );

  return (
    <li className="flex items-center gap-2 rounded-2xl border-2 border-white/35 bg-impulso-purple-dark p-2 pr-2">
      {href ? (
        <a
          href={href}
          target={external ? '_blank' : undefined}
          rel={external ? 'noopener noreferrer nofollow' : undefined}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 hover:bg-white/5"
        >
          {body}
        </a>
      ) : (
        <div className="flex min-h-12 min-w-0 flex-1 items-center gap-3 px-2">{body}</div>
      )}
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Copiar ${CONTACT_LABELS[contact.type]}`}
        className="grid size-11 shrink-0 place-items-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
      >
        {copied ? <CheckIcon className="size-5 text-impulso-lime" /> : <CopyIcon className="size-5" />}
      </button>
    </li>
  );
}
