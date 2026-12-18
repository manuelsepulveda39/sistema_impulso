import { Navigate, Outlet } from 'react-router';
import { Spinner } from '@/components/ui/Spinner';
import { ToastProvider } from '../components/ToastProvider';
import { AdminDesktopLayout } from '../layout/AdminDesktopLayout';
import { AdminAuthProvider } from './AdminAuthProvider';
import { useAdminAuth } from './adminAuthContext';

/** Raíz de /admin/*: sesión de admin + avisos. */
export function AdminRoot() {
  return (
    <AdminAuthProvider>
      <ToastProvider>
        <Outlet />
      </ToastProvider>
    </AdminAuthProvider>
  );
}

/** Rutas protegidas: solo con sesión verificada contra admin_users. */
export function AdminGate() {
  const { state } = useAdminAuth();
  if (state.status === 'loading') {
    return (
      <div className="grid min-h-dvh place-items-center bg-impulso-purple-deep text-white">
        <Spinner size="lg" label="Verificando sesión…" />
      </div>
    );
  }
  if (state.status === 'signedOut') return <Navigate to="/admin/login" replace />;
  return <AdminDesktopLayout />;
}
