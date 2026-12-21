/**
 * Enlaces de contacto SANEADOS (nunca se pinta un href escrito por el usuario tal cual):
 *  · WhatsApp → https://wa.me/<solo dígitos>  (10 dígitos que empiezan por 3 → se antepone 57)
 *  · Teléfono → tel:+<dígitos>
 *  · Correo   → mailto: (formato básico validado)
 *  · Instagram→ https://instagram.com/<usuario>
 *  · Web      → solo http(s); cualquier otro esquema (javascript:, data:…) se descarta
 *  · Otro     → sin enlace (solo texto + copiar)
 */
import type { ContactType, ProjectContact } from './api/schemas';

export const CONTACT_LABELS: Record<ContactType, string> = {
  whatsapp: 'WhatsApp',
  phone: 'Teléfono',
  email: 'Correo',
  instagram: 'Instagram',
  web: 'Sitio web',
  other: 'Contacto',
};

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[A-Za-z]{2,}$/;
const IG_RE = /^[A-Za-z0-9._]{1,30}$/;

export function whatsappDigits(value: string): string | null {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('3')) digits = `57${digits}`; // celular colombiano sin indicativo
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export function instagramHandle(value: string): string | null {
  const handle = value
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0];
  return handle && IG_RE.test(handle) ? handle : null;
}

export function safeWebUrl(value: string): string | null {
  const raw = value.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw)) return null; // otro esquema
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname.includes('.')) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function contactHref(contact: ProjectContact): string | null {
  const value = contact.value.trim();
  switch (contact.type) {
    case 'whatsapp': {
      const digits = whatsappDigits(value);
      return digits ? `https://wa.me/${digits}` : null;
    }
    case 'phone': {
      const digits = value.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) return null;
      return `tel:${value.trim().startsWith('+') ? '+' : ''}${digits}`;
    }
    case 'email':
      return EMAIL_RE.test(value) ? `mailto:${value}` : null;
    case 'instagram': {
      const handle = instagramHandle(value);
      return handle ? `https://instagram.com/${handle}` : null;
    }
    case 'web':
      return safeWebUrl(value);
    default:
      return null;
  }
}

/** Valida el valor según el tipo (lo usa el formulario de /admin con Zod). */
export function isValidContactValue(type: ContactType, value: string): boolean {
  if (!value.trim()) return false;
  if (type === 'other') return value.trim().length <= 300 && !/^\s*(javascript|data|vbscript|file):/i.test(value);
  return contactHref({ type, value }) !== null;
}

export const CONTACT_HINTS: Record<ContactType, string> = {
  whatsapp: 'Número con indicativo, p. ej. +57 300 123 4567',
  phone: 'Número fijo o celular',
  email: 'nombre@dominio.org',
  instagram: '@usuario o enlace de Instagram',
  web: 'https://… (solo enlaces http/https)',
  other: 'Texto libre (sin enlace)',
};
