import { useEffect, useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { InlineAlert } from '@/components/ui/StateMessage';
import { AppError, errorMessage } from '@/lib/errors';
import { validateVoterCode } from '@/lib/rpc';
import { formatVoterCodeInput, VoterCodeFormSchema } from '@/lib/validation/schemas';
import { saveVoterSession } from '@/lib/voterSession';

/** Pantalla 2 — Ingreso de código (ARCHITECTURE.md §7.2). */
export function CodeEntryForm({ notice }: { notice?: string | null }) {
  const inputId = useId();
  const hintId = useId();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Cuenta regresiva tras un 429 (RATE_LIMITED).
  useEffect(() => {
    if (!cooldownUntil) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= cooldownUntil) {
        setCooldownUntil(null);
        setError(null);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  const cooldownLeft = cooldownUntil ? Math.max(0, Math.ceil((cooldownUntil - now) / 1000)) : 0;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || cooldownLeft > 0) return;

    const parsed = VoterCodeFormSchema.safeParse(value);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Código inválido.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const session = await validateVoterCode(parsed.data);
      saveVoterSession(session); // el código NO se guarda; solo el token opaco
    } catch (err) {
      if (err instanceof AppError && err.code === 'RATE_LIMITED') {
        const seconds = err.retryAfter ?? 60;
        setCooldownUntil(Date.now() + seconds * 1000);
        setNow(Date.now());
      }
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card tone="purple" as="section" className="space-y-5">
      <div className="space-y-1 text-center">
        <h2 className="font-display text-2xl uppercase">Votaciones</h2>
        <p className="text-sm text-white/80">Usa el código entregado a tu grupo o delegación.</p>
      </div>

      {notice ? <InlineAlert tone="info">{notice}</InlineAlert> : null}

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <label htmlFor={inputId} className="block text-center text-base font-bold">
          Ingresa tu código de votación
        </label>
        <input
          id={inputId}
          name="voter-code"
          value={value}
          onChange={(e) => {
            setValue(formatVoterCodeInput(e.target.value));
            if (error && !cooldownUntil) setError(null);
          }}
          placeholder="XXXX-XXXX"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={12}
          aria-describedby={hintId}
          aria-invalid={error ? true : undefined}
          className="block w-full rounded-2xl border-2 border-white/40 bg-white px-4 py-4 text-center font-mono text-3xl font-bold tracking-[0.18em] text-impulso-ink uppercase placeholder:text-impulso-ink/30 focus:border-impulso-gold focus:outline-none"
        />
        <p id={hintId} className="text-center text-xs text-white/70">
          Puedes pegarlo con o sin guion. No distingue mayúsculas.
        </p>

        {error ? <InlineAlert>{error}</InlineAlert> : null}

        <Button
          type="submit"
          variant="orange"
          size="xl"
          className="w-full"
          loading={loading}
          loadingText="Validando…"
          disabled={cooldownLeft > 0}
        >
          {cooldownLeft > 0 ? `Espera ${cooldownLeft} s` : 'Ingresar'}
        </Button>
      </form>
    </Card>
  );
}
