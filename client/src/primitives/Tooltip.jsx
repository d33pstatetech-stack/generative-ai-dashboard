import { useEffect, useRef, useState } from 'react';
import { cn } from '../utils/cn';

// Accessible tooltip: hover/focus on icon shows a popup with role="tooltip".
// Pointer-down outside dismisses; ESC closes (only when focused).
// Auto-clamps to viewport and flips below the trigger if there's no room above.
const PAD = 12;

export default function Tooltip({ label, children, className }) {
  const [show, setShow] = useState(false);
  const [shift, setShift] = useState(0);
  const [below, setBelow] = useState(false);
  const id = useRef(`tip-${Math.random().toString(36).slice(2, 9)}`);
  const triggerRef = useRef(null);
  const popRef = useRef(null);

  useEffect(() => {
    if (!show) return undefined;
    const close = (e) => {
      if (
        triggerRef.current && !triggerRef.current.contains(e.target) &&
        popRef.current && !popRef.current.contains(e.target)
      ) setShow(false);
    };
    const esc = (e) => { if (e.key === 'Escape') setShow(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [show]);

  // Clamp on open.
  useEffect(() => {
    if (!show || !popRef.current || !triggerRef.current) return;
    const r = popRef.current.getBoundingClientRect();
    let dx = 0;
    if (r.left < PAD) dx = PAD - r.left;
    else if (r.right > window.innerWidth - PAD) dx = window.innerWidth - PAD - r.right;
    setShift(dx);
    const a = triggerRef.current.getBoundingClientRect();
    setBelow(a.top < r.height + PAD * 2);
  }, [show]);

  if (!label) return children ?? null;

  return (
    // Hover intent spans the wrapper so the tooltip stays visible while the
    // pointer moves onto it (WCAG 1.4.13 "Content on Hover or Focus").
    <span
      className="relative inline-flex"
      onMouseEnter={() => setShow(true)}
      onMouseLeave={() => setShow(false)}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-describedby={show ? id.current : undefined}
        onClick={() => setShow((v) => !v)}
        onFocus={() => setShow(true)}
        onBlur={() => setShow(false)}
        className={cn(
          'inline-flex h-7 w-7 items-center justify-center rounded text-zinc-500 hover:bg-zinc-800 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400',
          className,
        )}
      >
        {children || <i aria-hidden="true" className="fas fa-circle-info text-xs" />}
        <span className="sr-only">More information</span>
      </button>
      {show && (
        <span
          ref={popRef}
          id={id.current}
          role="tooltip"
          style={shift ? { marginLeft: `${shift}px` } : undefined}
          className={cn(
            'absolute z-50 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs leading-relaxed text-zinc-100 shadow-xl',
            'w-64 max-w-[80vw]',
            below ? 'top-full left-1/2 mt-1.5 -translate-x-1/2' : 'bottom-full left-1/2 mb-1.5 -translate-x-1/2',
          )}
        >
          {label}
        </span>
      )}
    </span>
  );
}
