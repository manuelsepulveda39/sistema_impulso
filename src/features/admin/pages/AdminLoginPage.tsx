import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { InlineAlert } from '@/components/ui/StateMessage';
import { useAdminAuth } from '../auth/adminAuthContext';
import { Field, TextInput } from '../components/AdminUi';

const LoginSchema = z.object({
  email: z.email('Escribe un correo válido.'),
  password: z.string().min(1, 'Escribe tu contraseña.'),
});

/** /admin/login — correo + contraseña (sin registro público: enable_signup = false). */
export function AdminLoginPage() {
  const { state, signIn } = useAdminAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (state.status === 'ready') return <Navigate to="/admin" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = LoginSchema.safeParse({ email: email.trim(), password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Revisa los datos.');
      return;
    }
    setLoading(true);
    setError(null);
    const problem = await signIn(parsed.data.email, parsed.data.password);
    setLoading(false);
    if (problem) {
      setError(problem);
      setPassword('');
    }
  }

  const notice = state.status === 'signedOut' ? state.notice : undefined;

  return (
    <main className="grid min-h-dvh place-items-center bg-impulso-purple-deep p-6 text-white">
      <div className="w-full max-w-md space-y-6 rounded-3xl bg-impulso-purple-dark p-8 shadow-card ring-1 ring-white/10">
        <div className="space-y-1 text-center">
          <p className="text-xs font-bold tracking-widest text-impulso-gold uppercase">Sistema IMPULSO</p>
          <h1 className="font-display text-2xl uppercase">Panel de administración</h1>
          <p className="text-sm text-white/70">Acceso exclusivo para la mesa técnica.</p>
        </div>

        {state.status === 'loading' ? (
          <div className="flex justify-center py-6">
            <Spinner size="lg" label="Verificando sesión…" />
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            {notice && !error ? <InlineAlert tone="info">{notice}</InlineAlert> : null}
            <Field label="Correo">
              {(id) => (
                <TextInput id={id} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
              )}
            </Field>
            <Field label="Contraseña">
              {(id) => (
                <TextInput
                  id={id}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              )}
            </Field>
            {error ? <InlineAlert>{error}</InlineAlert> : null}
            <Button type="submit" variant="gold" size="lg" className="w-full" loading={loading} loadingText="Ingresando…">
              Ingresar
            </Button>
            <p className="text-center text-xs text-white/55">Las cuentas las crea la mesa técnica en Supabase. No hay registro público.</p>
          </form>
        )}
      </div>
    </main>
  );
}
