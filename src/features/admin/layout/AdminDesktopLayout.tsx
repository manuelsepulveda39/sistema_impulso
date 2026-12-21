import type { ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router';
import { AgendaIcon, BallotBoxIcon, ExternalIcon, HandIcon, LiveIcon, LogoutIcon, ProjectsIcon, UsersIcon } from '@/components/ui/Icons';
import { cn } from '@/lib/cn';
import { useAdminAuth, useAdminProfile } from '../auth/adminAuthContext';

const NAV: Array<{ to: string; label: string; icon: ReactNode; end?: boolean }> = [
  { to: '/admin', label: 'Control en vivo', icon: <LiveIcon />, end: true },
  { to: '/admin/preguntas', label: 'Preguntas y opciones', icon: <BallotBoxIcon /> },
  { to: '/admin/grupos', label: 'Grupos y códigos', icon: <UsersIcon /> },
  { to: '/admin/orden-del-dia', label: 'Orden del día', icon: <AgendaIcon /> },
  { to: '/admin/pedir-la-palabra', label: 'Pedir la palabra', icon: <HandIcon /> },
  { to: '/admin/proyectos', label: 'Banco de proyectos', icon: <ProjectsIcon /> },
];

const ROLE_LABEL = { owner: 'Propietario', admin: 'Administrador', moderator: 'Moderador' } as const;

/** Layout desktop-first del panel (ARCHITECTURE.md §6.2): barra lateral + área de trabajo amplia. */
export function AdminDesktopLayout() {
  const { profile, email } = useAdminProfile();
  const { signOut } = useAdminAuth();

  return (
    <div className="flex min-h-dvh bg-neutral-100 text-impulso-ink">
      <aside className="sticky top-0 flex h-dvh w-72 shrink-0 flex-col bg-impulso-purple-deep text-white">
        <div className="border-b border-white/10 px-6 py-5">
          <p className="font-display text-xl uppercase">Sistema IMPULSO</p>
          <p className="text-xs font-semibold tracking-wider text-impulso-gold uppercase">Panel de administración</p>
        </div>

        <nav aria-label="Secciones del panel" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors [&_svg]:size-5',
                  isActive ? 'bg-impulso-gold text-on-gold' : 'text-white/85 hover:bg-white/10 hover:text-white',
                )
              }
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}

          <a
            href="/proyeccion"
            target="_blank"
            rel="noopener"
            className="mt-3 flex items-center gap-3 rounded-xl border border-white/20 px-3 py-2.5 text-sm font-bold text-white/85 hover:bg-white/10 [&_svg]:size-5"
          >
            <ExternalIcon />
            Abrir proyección
          </a>
        </nav>

        <div className="space-y-3 border-t border-white/10 px-5 py-4">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{profile.full_name}</p>
            <p className="truncate text-xs text-white/60">
              {ROLE_LABEL[profile.role]}
              {email ? ` · ${email}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm font-bold hover:bg-white/20 [&_svg]:size-5"
          >
            <LogoutIcon />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-8 py-6">
        <div className="mx-auto max-w-7xl space-y-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
