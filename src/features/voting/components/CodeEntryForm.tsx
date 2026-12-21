import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { PillButton } from '@/components/brand/Pill';
import { BrandAlert as InlineAlert } from '@/components/brand/BrandAlert';
import { AppError, errorMessage } from '@/lib/errors';
import { validateVoterCode } from '@/lib/rpc';
import { formatVoterCodeInput, VoterCodeFormSchema } from '@/lib/validation/schemas';
import { saveVoterSession } from '@/lib/voterSession';

/**
 * Pantalla 2 — Ingreso de código (ARCHITECTURE.md §7.2). También la usa /pedir-la-palabra:
 * la sesión guardada sirve para ambas vistas.
 */
export function CodeEntryForm({ notice, title = 'Votaciones' }: { notice?: string | null; title?: string }) {
  const inputId = useId();
  const hintId = useId();
  const titleId = useId();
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
    <section aria-labelledby={titleId} className="w-full max-w-sm space-y-6 text-center motion-safe:animate-rise lg:max-w-md">
      <h1 id={titleId} className="text-[2.6rem] leading-none font-extrabold tracking-wide text-white uppercase lg:text-5xl">
        {title}
      </h1>

      {notice ? <InlineAlert tone="info">{notice}</InlineAlert> : null}

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <label htmlFor={inputId} className="sr-only">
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
          placeholder="Ingresa tu código de votación"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={12}
          aria-describedby={hintId}
          aria-invalid={error ? true : undefined}
          className="text-legible block min-h-16 w-full rounded-[22px] border-2 border-transparent bg-impulso-gold px-4 py-4 text-center text-[1.7rem] font-bold tracking-[0.14em] text-white uppercase shadow-card transition-colors placeholder:text-base placeholder:font-medium placeholder:tracking-normal placeholder:text-white/85 placeholder:normal-case placeholder:italic focus:border-white focus:outline-none aria-invalid:border-impulso-orange lg:min-h-[4.5rem]"
        />
        <p id={hintId} className="text-xs text-white/75">
          Formato XXXX-XXXX · puedes pegarlo con o sin guion, sin importar mayúsculas.
        </p>

        {error ? <InlineAlert>{error}</InlineAlert> : null}

        <PillButton
          type="submit"
          tone="gold"
          size="lg"
          className="w-full text-xl"
          loading={loading}
          loadingText="Validando…"
          disabled={cooldownLeft > 0}
        >
          {cooldownLeft > 0 ? `Espera ${cooldownLeft} s` : 'Ingresar'}
        </PillButton>
      </form>

      <Link to="/" className="inline-flex min-h-11 items-center px-3 text-sm font-semibold text-white/85 underline-offset-4 hover:text-white hover:underline">
        ← Volver al inicio
      </Link>
    </section>
  );
}
