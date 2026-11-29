import { cn } from '../utils/cn';

// Surface container: replaces .panel with an explicit elevation tier.
// tier=1 is the default; tier=2 lifts above per-section cards; tier=inset is
// a sunken canvas for empty/well zones. All variants share the same border
// language so the eye reads depth, not color.
const TIERS = {
  1: 'bg-zinc-900/70 border-zinc-800',
  2: 'bg-zinc-900 border-zinc-800 shadow-[0_4px_24px_-12px_rgba(0,0,0,0.6)]',
  inset: 'bg-black/30 border-zinc-800/70',
};

export function Card({ tier = 1, className, as = 'div', children, ...rest }) {
  const Tag = as;
  return (
    <Tag
      className={cn(
        'rounded-xl border p-4 sm:p-5',
        TIERS[tier] || TIERS[1],
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function CardHeader({ title, subtitle, actions, icon, className }) {
  return (
    <header className={cn('mb-3 flex items-start gap-2', className)}>
      {icon && <i aria-hidden="true" className={cn('fas', icon, 'mt-0.5 text-emerald-300')} />}
      <div className="min-w-0 flex-1">
        <h2 className="m-0 text-sm font-semibold uppercase tracking-wider text-emerald-200">{title}</h2>
        {subtitle && <p className="mt-1 text-xs text-zinc-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-none items-center gap-1.5">{actions}</div>}
    </header>
  );
}
