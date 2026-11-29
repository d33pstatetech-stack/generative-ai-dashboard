import { cn } from '../utils/cn';

// Page-level toolbar: a row of filters, grouped controls, and a primary
// action. Sticks to the top of the content region on desktop; flows inline on
// mobile.
export function Toolbar({ children, className, sticky }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/50 px-3 py-2',
        sticky && 'lg:sticky lg:top-[57px] lg:z-20',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function ToolbarGroup({ children, className }) {
  return <div className={cn('flex flex-wrap items-center gap-2', className)}>{children}</div>;
}

export function ToolbarDivider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px bg-zinc-800" />;
}

export function ToolbarSpacer() {
  return <span aria-hidden="true" className="flex-1" />;
}
