import { createBrowserRouter } from 'react-router';
import { HomePage } from '@/features/home/pages/HomePage';
import { MobileVoterLayout } from './layouts/MobileVoterLayout';
import { NotFoundPage } from './NotFoundPage';
import { RouteFallback } from './RouteFallback';

/**
 * Rutas (ARCHITECTURE.md §6). Las de votante comparten MobileVoterLayout.
 * Inicio va en el paquete principal (primera pintura rápida con datos móviles); el resto se
 * carga bajo demanda, así el cliente Supabase no bloquea la pantalla de inicio.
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
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  // Fase 3: placeholders (tendrán layouts propios: AdminDesktopLayout / ProjectionLayout).
  {
    path: '/admin/*',
    lazy: () => import('@/features/admin/pages/AdminPlaceholderPage').then((m) => ({ Component: m.AdminPlaceholderPage })),
  },
  {
    path: '/proyeccion',
    lazy: () =>
      import('@/features/projection/pages/ProjectionPlaceholderPage').then((m) => ({ Component: m.ProjectionPlaceholderPage })),
  },
]);
