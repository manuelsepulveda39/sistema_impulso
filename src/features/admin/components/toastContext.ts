import { createContext, useContext } from 'react';

export type ToastTone = 'success' | 'error' | 'info';
export interface ToastApi {
  show: (message: string, tone?: ToastTone) => void;
}
export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast debe usarse dentro de <ToastProvider>');
  return value;
}
