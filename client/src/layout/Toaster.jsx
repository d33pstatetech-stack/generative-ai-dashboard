import { useApp } from '../context/AppContext';
import { cn } from '../utils/cn';

// Toast layer. role="status" with aria-live="polite" so screen readers
// announce new toasts without interrupting. Stacked bottom-right; furthest
// right edge is always within max-w-[90vw] so it never escapes narrow phones.
const TONE = {
  error: 'border-red-800 bg-red-950/85 text-red-100',
  warn: 'border-amber-800 bg-amber-950/85 text-amber-100',
  success: 'border-emerald-800 bg-emerald-950/85 text-emerald-100',
  info: 'border-zinc-700 bg-zinc-900/90 text-zinc-100',
};
const ICON = {
  error: 'fa-circle-xmark',
  warn: 'fa-triangle-exclamation',
  success: 'fa-circle-check',
  info: 'fa-circle-info',
};

export default function Toaster() {
  const { toasts, dismissToast } = useApp();
  if (!toasts?.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-3 lg:bottom-4 lg:right-4 lg:left-auto lg:items-end">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-xl border px-3 py-2 shadow-2xl backdrop-blur',
            TONE[t.kind] || TONE.info,
          )}
          role="status"
        >
          <i aria-hidden="true" className={cn('fas', ICON[t.kind] || ICON.info, 'mt-0.5 text-xs')} />
          <p className="m-0 flex-1 text-xs leading-relaxed">{t.message}</p>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="flex h-7 w-7 flex-none items-center justify-center rounded text-current/70 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
          >
            <i aria-hidden="true" className="fas fa-xmark text-[11px]" />
          </button>
        </div>
      ))}
    </div>
  );
}
