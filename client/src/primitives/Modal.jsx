import { useCallback, useEffect, useRef } from 'react';
import { cn } from '../utils/cn';

// Dialog primitive with proper focus management:
// - Body scroll locked while open
// - ESC closes
// - Tab focus is trapped inside the dialog
// - Focus returns to the opener on close (where possible)
// - Backdrop click closes; dialog body click does not
// The dialog itself owns its DOM, so callers only pass `open` + `onClose`.
export default function Modal({
  open,
  onClose,
  title,
  ariaLabel,
  size = 'md',
  initialFocusRef,
  children,
  className,
  footer,
}) {
  const dialogRef = useRef(null);
  const openerRef = useRef(null);

  const close = useCallback(() => {
    if (onClose) onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    openerRef.current = document.activeElement;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Initial focus: prefer caller-supplied ref, else dialog root.
    const t = setTimeout(() => {
      const el = initialFocusRef?.current || dialogRef.current;
      try {
        el?.focus?.({ preventScroll: true });
      } catch {
        el?.focus?.();
      }
    }, 0);

    return () => {
      clearTimeout(t);
      document.body.style.overflow = prev;
      const opener = openerRef.current;
      if (opener && typeof opener.focus === 'function') {
        try { opener.focus({ preventScroll: true }); } catch { /* noop */ }
      }
    };
  }, [open, initialFocusRef]);

  // ESC + focus trap.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const els = [...dialogRef.current.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )].filter((el) => el.getClientRects().length > 0);
        if (!els.length) {
          e.preventDefault();
          return;
        }
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, close]);

  if (!open) return null;

  const sizeCls =
    size === 'sm' ? 'max-w-md' :
    size === 'lg' ? 'max-w-3xl' :
    size === 'xl' ? 'max-w-5xl' :
    'max-w-xl';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel || title || 'Dialog'}
        tabIndex={-1}
        className={cn(
          'relative flex w-full flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl outline-none',
          sizeCls,
          'max-h-[90vh]',
          className,
        )}
      >
        {(title || ariaLabel) && (
          <header className="flex items-center gap-2 border-b border-zinc-800 px-4 py-3">
            <h2 className="m-0 flex-1 truncate text-sm font-semibold text-zinc-100">{title}</h2>
          </header>
        )}
        <div className="flex-1 overflow-auto px-4 py-4">{children}</div>
        {footer && (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-800 bg-zinc-950/60 px-4 py-3">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
