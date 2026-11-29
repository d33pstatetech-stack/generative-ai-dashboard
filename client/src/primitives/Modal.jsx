import { useCallback, useEffect, useRef } from 'react';
import { cn } from '../utils/cn';

// Dialog primitive built on the native <dialog> element + showModal():
// - Top layer + inert background: the browser owns the focus trap and the
//   platform close requests (Esc, mobile back / assistive dismiss gestures).
// - Every close path (Esc, backdrop click, caller's close buttons) routes
//   through onClose exactly once, so callers can veto a close (e.g. a
//   dirty-changes guard). Native close requests arrive as the dialog's
//   `cancel` event; we preventDefault and delegate to onClose instead.
// - Background scrolling is contained via overscroll-behavior CSS in
//   index.css (dialog:modal / dialog::backdrop) rather than locking body
//   overflow, which shifts layout and breaks position: sticky.
// - Focus returns to the opener on close (where possible).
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
  const onCloseRef = useRef(onClose);
  const initialFocusRefRef = useRef(initialFocusRef);
  onCloseRef.current = onClose;
  initialFocusRefRef.current = initialFocusRef;

  const requestClose = useCallback(() => {
    onCloseRef.current?.();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const d = dialogRef.current;
    if (!d) return undefined;
    openerRef.current = document.activeElement;
    if (!d.open) d.showModal();

    // Native close requests (Esc, mobile back / assistive dismiss gestures)
    // arrive as `cancel`. Prevent the default close and route through onClose
    // so callers can veto; the modal only closes when the caller follows
    // through and flips `open` to false.
    const onCancel = (e) => {
      e.preventDefault();
      requestClose();
    };
    d.addEventListener('cancel', onCancel);

    // Initial focus: prefer caller-supplied ref, else dialog root (announces its label).
    const t = setTimeout(() => {
      const el = initialFocusRefRef.current?.current || d;
      try {
        el?.focus?.({ preventScroll: true });
      } catch {
        el?.focus?.();
      }
    }, 0);

    return () => {
      clearTimeout(t);
      d.removeEventListener('cancel', onCancel);
      if (d.open) d.close();
      const opener = openerRef.current;
      if (opener && opener.isConnected && typeof opener.focus === 'function') {
        try { opener.focus({ preventScroll: true }); } catch { /* noop */ }
      }
    };
  }, [open, requestClose]);

  if (!open) return null;

  const sizeCls =
    size === 'sm' ? 'max-w-md' :
    size === 'lg' ? 'max-w-3xl' :
    size === 'xl' ? 'max-w-5xl' :
    'max-w-xl';

  return (
    // Overlay-style dialog: the <dialog> fills the viewport and paints the
    // dim; the panel sits inside it. Clicks on the dim (or on the ::backdrop
    // behind it, which targets the dialog element) close; panel clicks don't.
    <dialog
      ref={dialogRef}
      aria-label={ariaLabel || title || 'Dialog'}
      tabIndex={-1}
      onClick={(e) => { if (e.target === e.currentTarget) requestClose(); }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div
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
    </dialog>
  );
}
