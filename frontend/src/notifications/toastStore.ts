/**
 * Tiny global toast store. Kept outside React so it can be used from anywhere — components,
 * mutation callbacks, the API client — without prop drilling. <Toaster /> subscribes to it via
 * useSyncExternalStore.
 */
export type ToastKind = 'success' | 'error' | 'warning' | 'info';

export interface Toast {
  id: number;
  kind: ToastKind;
  title?: string;
  message: string;
  /** Auto-dismiss after this many ms. 0 keeps it until closed. */
  duration: number;
  /** Bumped when an identical toast is shown again, to restart its timer. */
  version: number;
}

export interface ToastOptions {
  title?: string;
  duration?: number;
}

const MAX_VISIBLE = 4;
const DEFAULT_DURATION: Record<ToastKind, number> = { success: 4000, info: 4000, warning: 5000, error: 6000 };

let toasts: Toast[] = [];
let seq = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function push(kind: ToastKind, message: string, options: ToastOptions = {}): number {
  // The same message twice (e.g. a repeated error) refreshes the existing toast instead of stacking.
  const existing = toasts.find((t) => t.kind === kind && t.message === message && t.title === options.title);
  if (existing) {
    toasts = toasts.map((t) => (t.id === existing.id ? { ...t, version: t.version + 1 } : t));
    emit();
    return existing.id;
  }
  const toast: Toast = {
    id: ++seq,
    kind,
    message,
    title: options.title,
    duration: options.duration ?? DEFAULT_DURATION[kind],
    version: 0,
  };
  toasts = [...toasts, toast].slice(-MAX_VISIBLE);
  emit();
  return toast.id;
}

export function dismissToast(id: number): void {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export const toastStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot(): Toast[] {
    return toasts;
  },
};

export const toast = {
  success: (message: string, options?: ToastOptions) => push('success', message, options),
  error: (message: string, options?: ToastOptions) => push('error', message, options),
  warning: (message: string, options?: ToastOptions) => push('warning', message, options),
  info: (message: string, options?: ToastOptions) => push('info', message, options),
  dismiss: dismissToast,
};
