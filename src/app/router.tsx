import { createBrowserRouter } from 'react-router';
import { HomePage } from '@/features/home/pages/HomePage';
import { MobileVoterLayout } from './layouts/MobileVoterLayout';
import { NotFoundPage } from './NotFoundPage';
import { RouteFallback } from './RouteFallback';

/**
 * Rutas (ARCHITECTURE.md §6). Inicio va en el paquete principal; el resto se carga bajo
 * demanda. El panel /admin (y su cliente Supabase con sesión) vive en chunks propios que
 * los votantes nunca descargan.
 */
export const router = createBrowserRouter([
  {
    element: <MobileVoterLayout />,
    hydrateFallbackElement: <RouteFallback />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/votar', lazy: () => import('@/features/voting/pages/VotePage').then((m) => ({ Component: m.VotePage })) },
      { path: '/resultados', lazy: () => import('@/features/results/pages/ResultsPage').then((m) => ({ Component: m.ResultsPage })) },
      { path: '/orden-del-dia', lazy: () => import('@/features/agenda/pages/AgendaPage').then((m) => ({ Component: m.AgendaPage })) },
      {
        path: '/pedir-la-palabra',
        lazy: () => import('@/features/floor-queue/pages/FloorQueuePage').then((m) => ({ Component: m.FloorQueuePage })),
      },
      {
        path: '/banco-proyectos',
        lazy: () => import('@/features/projects/pages/ProjectsPage').then((m) => ({ Component: m.ProjectsPage })),
      },
      {
        path: '/banco-proyectos/:id',
        lazy: () => import('@/features/projects/pages/ProjectDetailPage').then((m) => ({ Component: m.ProjectDetailPage })),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },

  // Panel de administración (desktop-first, Supabase Auth + admin_users)
  {
    path: '/admin',
    hydrateFallbackElement: <RouteFallback />,
    lazy: () => import('@/features/admin/auth/AdminRoot').then((m) => ({ Component: m.AdminRoot })),
    children: [
      { path: 'login', lazy: () => import('@/features/admin/pages/AdminLoginPage').then((m) => ({ Component: m.AdminLoginPage })) },
      {
        lazy: () => import('@/features/admin/auth/AdminRoot').then((m) => ({ Component: m.AdminGate })),
        children: [
          { index: true, lazy: () => import('@/features/admin/pages/LiveControlPage').then((m) => ({ Component: m.LiveControlPage })) },
          { path: 'preguntas', lazy: () => import('@/features/admin/pages/QuestionsPage').then((m) => ({ Component: m.QuestionsPage })) },
          { path: 'grupos', lazy: () => import('@/features/admin/pages/GroupsPage').then((m) => ({ Component: m.GroupsPage })) },
          { path: 'orden-del-dia', lazy: () => import('@/features/admin/pages/AgendaAdminPage').then((m) => ({ Component: m.AgendaAdminPage })) },
          {
            path: 'pedir-la-palabra',
            lazy: () => import('@/features/admin/pages/FloorModerationPage').then((m) => ({ Component: m.FloorModerationPage })),
          },
          { path: 'proyectos', lazy: () => import('@/features/admin/pages/ProjectsAdminPage').then((m) => ({ Component: m.ProjectsAdminPage })) },
          { path: '*', lazy: () => import('@/features/admin/pages/LiveControlPage').then((m) => ({ Component: m.LiveControlPage })) },
        ],
      },
    ],
  },

  // Proyección 16:9 (solo lectura, sin login)
  {
    path: '/proyeccion',
    hydrateFallbackElement: <RouteFallback />,
    lazy: () => import('@/features/projection/pages/ProjectionPage').then((m) => ({ Component: m.ProjectionPage })),
  },
]);
