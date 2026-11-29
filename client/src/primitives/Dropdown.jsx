import { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '../utils/cn';

// Click-to-open dropdown menu with focus management:
// - Outside-click dismisses
// - Escape closes (focus returns to trigger)
// - ArrowDown/Up move focus through items (roving tabindex)
// - Enter / Space activates the focused item
// Works for both router links (NavLink) and external links.

export function Dropdown({ trigger, children, align = 'right' }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const itemsRef = useRef([]);
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key === 'Escape') { setOpen(false); triggerRef.current?.focus(); }
      else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const idx = itemsRef.current.findIndex((el) => el === document.activeElement);
        const next = itemsRef.current[(idx + 1) % itemsRef.current.length];
        next?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const idx = itemsRef.current.findIndex((el) => el === document.activeElement);
        const prev = itemsRef.current[(idx - 1 + itemsRef.current.length) % itemsRef.current.length];
        prev?.focus();
      }
    };
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Open: focus the first item.
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => itemsRef.current[0]?.focus(), 0);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          'inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 transition-colors hover:border-emerald-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400',
          open && 'border-emerald-500 text-white',
        )}
      >
        {trigger}
        <i aria-hidden="true" className={cn('fas', open ? 'fa-chevron-up' : 'fa-chevron-down', 'text-[10px]')} />
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            'absolute top-full mt-2 z-40 min-w-[280px] rounded-lg border border-zinc-800 bg-zinc-950 p-2 shadow-2xl',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {typeof children === 'function' ? children({ itemsRef, onPick: () => setOpen(false) }) : children}
        </div>
      )}
    </div>
  );
}

export function DropdownSection({ title, children }) {
  return (
    <div className="pb-1">
      {title && <p className="m-0 px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{title}</p>}
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">{children}</ul>
    </div>
  );
}

export function DropdownLink({ to, icon, label, end, itemsRef }) {
  return (
    <li>
      <NavLink
        ref={itemsRef}
        to={to}
        end={end}
        role="menuitem"
        tabIndex={-1}
        className={({ isActive }) => cn(
          'flex min-h-[36px] items-center gap-2.5 rounded-md px-3 text-sm transition-colors focus-visible:outline-none focus-visible:bg-zinc-800 focus-visible:text-white',
          isActive ? 'bg-emerald-950/60 text-emerald-100' : 'text-zinc-300 hover:bg-zinc-800 hover:text-white',
        )}
      >
        {({ isActive }) => (
          <>
            {icon && <i aria-hidden="true" className={cn('fas', icon, 'w-4 text-center text-xs', isActive ? 'text-emerald-300' : 'text-zinc-500')} />}
            <span className="flex-1 truncate">{label}</span>
            {isActive && <span aria-hidden="true" className="ml-auto text-[10px] uppercase tracking-wider text-emerald-300">●</span>}
          </>
        )}
      </NavLink>
    </li>
  );
}

export function DropdownExternal({ href, icon, label, itemsRef }) {
  return (
    <li>
      <a
        ref={itemsRef}
        role="menuitem"
        tabIndex={-1}
        href={href}
        target="_blank"
        rel="noreferrer"
        className="flex min-h-[36px] items-center gap-2.5 rounded-md px-3 text-sm text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white focus-visible:outline-none focus-visible:bg-zinc-800 focus-visible:text-white"
      >
        {icon && <i aria-hidden="true" className={cn('fas', icon, 'w-4 text-center text-xs text-zinc-500')} />}
        <span className="flex-1 truncate">{label}</span>
        <i aria-hidden="true" className="fas fa-arrow-up-right-from-square text-[10px] text-zinc-500" />
      </a>
    </li>
  );
}

export function DropdownDivider() {
  return <li aria-hidden="true"><div className="my-2 h-px bg-zinc-800" /></li>;
}
