import { useCallback, useEffect, useRef, useSyncExternalStore, type CSSProperties } from 'react';
import { dismissToast, toastStore, type Toast, type ToastKind } from './toastStore';

const ICONS: Record<ToastKind, string> = {
  success: 'M20 6 9 17l-5-5',
  error: 'M18 6 6 18M6 6l12 12',
  warning: 'M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  info: 'M12 16v-4m0-4h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z',
};

const DEFAULT_TITLES: Record<ToastKind, string> = {
  success: 'Success',
  error: 'Something went wrong',
  warning: 'Heads up',
  info: 'Notice',
};

function ToastItem({ toast }: { toast: Toast }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remaining = useRef(toast.duration);
  const startedAt = useRef(0);

  const close = useCallback(() => dismissToast(toast.id), [toast.id]);

  const start = useCallback(() => {
    if (toast.duration <= 0 || timer.current) return;
    startedAt.current = Date.now();
    timer.current = setTimeout(close, remaining.current);
  }, [close, toast.duration]);

  const pause = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    remaining.current -= Date.now() - startedAt.current;
  }, []);

  // (Re)start the timer when the toast appears or is re-triggered with the same message.
  useEffect(() => {
    remaining.current = toast.duration;
    start();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [start, toast.duration, toast.version]);

  const style = { '--toast-duration': `${toast.duration}ms` } as CSSProperties;

  return (
    <li
      className={`toast toast-${toast.kind}`}
      role={toast.kind === 'error' ? 'alert' : 'status'}
      onMouseEnter={pause}
      onMouseLeave={start}
      onFocus={pause}
      onBlur={start}
      style={style}
    >
      <span className="toast-icon" aria-hidden>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d={ICONS[toast.kind]} />
        </svg>
      </span>
      <div className="toast-content">
        <p className="toast-title">{toast.title ?? DEFAULT_TITLES[toast.kind]}</p>
        <p className="toast-message">{toast.message}</p>
      </div>
      <button type="button" className="toast-close" aria-label="Dismiss notification" onClick={close}>
        ×
      </button>
      {toast.duration > 0 && <span className="toast-progress" aria-hidden />}
    </li>
  );
}

/** Mount once near the root. Renders the toast stack (top-right on desktop, bottom on phones). */
export function Toaster() {
  const toasts = useSyncExternalStore(toastStore.subscribe, toastStore.getSnapshot);
  return (
    <section className="toaster" aria-label="Notifications" aria-live="polite">
      <ol>
        {toasts.map((t) => (
          <ToastItem key={`${t.id}-${t.version}`} toast={t} />
        ))}
      </ol>
    </section>
  );
}
