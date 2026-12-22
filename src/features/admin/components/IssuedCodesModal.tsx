import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { CopyIcon, DownloadIcon } from '@/components/ui/Icons';
import { Modal } from '@/components/ui/Modal';
import type { IssuedCode } from '../api/schemas';
import { useToast } from './toastContext';

/**
 * El código va como fórmula de texto ="0482": Excel lo muestra tal cual y NO se come el cero
 * inicial (si se pega como número, "0482" pasaría a 482).
 */
function csvCode(code: string): string {
  return `="${code}"`;
}

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV generado EN MEMORIA (Blob) y descargado; nunca se guarda en localStorage ni en la BD. */
function downloadCsv(codes: IssuedCode[]) {
  const stamp = new Date();
  const header = ['grupo', 'codigo', 'votos_habilitados', 'tipo', 'generado'];
  const rows = codes.map((c) => [c.groupName, csvCode(c.code), c.votesAllowed ?? '', c.kind === 'created' ? 'nuevo' : 'regenerado', stamp.toLocaleString('es-CO')]);
  const body = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' }); // BOM: Excel abre bien las tildes
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const slug = codes.length === 1 ? codes[0]!.groupName.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40) : `${codes.length}-grupos`;
  a.download = `codigos-votacion-${slug}-${stamp.toISOString().slice(0, 16).replace(/[:T]/g, '')}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false; // contexto no seguro o permiso denegado: el código queda visible para copiarlo a mano
  }
}

/**
 * Modal de código de ÚNICA vez (§12.3). El código en claro solo vive en el estado de este
 * componente: al cerrarlo se pierde (en la BD solo existe su HMAC).
 */
export function IssuedCodesModal({ codes, onClose }: { codes: IssuedCode[]; onClose: () => void }) {
  const toast = useToast();
  const [saved, setSaved] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const single = codes.length === 1 ? codes[0]! : null;

  function requestClose() {
    if (saved || confirmClose) onClose();
    else setConfirmClose(true);
  }

  async function copy(text: string) {
    if (await copyText(text)) {
      setSaved(true);
      toast.show('Copiado al portapapeles.', 'success');
    } else {
      toast.show('No se pudo copiar automáticamente: selecciona el código y cópialo a mano.', 'error');
    }
  }

  return (
    <Modal
      open
      size="lg"
      title={single ? (single.kind === 'created' ? 'Código del grupo nuevo' : 'Nuevo código del grupo') : `Códigos de ${codes.length} grupos nuevos`}
      onClose={requestClose}
      actions={
        <>
          <Button
            variant="gold"
            size="md"
            icon={<DownloadIcon className="size-5" />}
            onClick={() => {
              downloadCsv(codes);
              setSaved(true);
            }}
          >
            Descargar CSV
          </Button>
          <Button variant={confirmClose && !saved ? 'danger' : 'ghost'} size="md" onClick={requestClose}>
            {confirmClose && !saved ? 'Cerrar sin guardar' : saved ? 'Listo, cerrar' : 'Cerrar'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div role="alert" className="rounded-2xl bg-impulso-orange px-4 py-3 text-sm font-bold text-white">
          ⚠ Este código se muestra UNA SOLA VEZ. Al cerrar esta ventana no podrá recuperarse (solo regenerarse). Cópialo o descarga el CSV ahora.
        </div>
        <p className="text-xs text-white/75">
          Los códigos son de <strong>4 dígitos</strong> y pueden empezar por cero (p. ej. 0482): escríbelos siempre completos. En el CSV
          van como <code>="0482"</code> para que Excel conserve el cero inicial.
        </p>

        {single ? (
          <div className="space-y-3 text-center">
            <p className="text-white/80">
              <strong className="text-white">{single.groupName}</strong>
              {single.votesAllowed ? ` · ${single.votesAllowed} votos habilitados` : ''}
            </p>
            <p className="rounded-2xl bg-white px-6 py-5 font-mono text-7xl font-black tracking-[0.35em] text-impulso-ink tabular-nums select-all">{single.code}</p>
            <Button variant="light" size="md" icon={<CopyIcon className="size-5" />} onClick={() => void copy(single.code)}>
              Copiar código
            </Button>
            {single.kind === 'regenerated' ? (
              <p className="text-sm text-white/75">
                El código anterior dejó de funcionar
                {single.revokedSessions ? ` y se cerraron ${single.revokedSessions} sesiones abiertas` : ''}.
              </p>
            ) : null}
          </div>
        ) : (
          <>
            <div className="max-h-[50dvh] overflow-y-auto rounded-2xl bg-white text-impulso-ink">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-neutral-100">
                  <tr>
                    <th className="px-4 py-2">Grupo</th>
                    <th className="px-4 py-2">Código</th>
                    <th className="px-4 py-2">Votos</th>
                  </tr>
                </thead>
                <tbody>
                  {codes.map((c) => (
                    <tr key={c.groupId} className="border-t border-neutral-100">
                      <td className="px-4 py-2 font-semibold">{c.groupName}</td>
                      <td className="px-4 py-2 font-mono text-2xl font-black tracking-[0.25em] tabular-nums select-all">{c.code}</td>
                      <td className="px-4 py-2">{c.votesAllowed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button
              variant="light"
              size="md"
              icon={<CopyIcon className="size-5" />}
              onClick={() => void copy(codes.map((c) => `${c.groupName}\t${c.code}`).join('\n'))}
            >
              Copiar todos (grupo + código)
            </Button>
          </>
        )}

        {confirmClose && !saved ? (
          <p className="rounded-xl bg-red-900/60 px-4 py-3 text-sm font-semibold">
            Aún no copiaste ni descargaste {single ? 'el código' : 'los códigos'}. Si cierras ahora tendrás que regenerar{single ? 'lo' : 'los'}.
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
