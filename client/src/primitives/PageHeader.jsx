import { cn } from '../utils/cn';

// Page header: title, optional subtitle, badges, and primary/secondary actions
// on the right. Stays consistent across all routes so users always know where
// they are.
export default function PageHeader({ title, subtitle, badges, actions, breadcrumb, className }) {
  return (
    <header className={cn('mb-5 flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="min-w-0 flex-1">
        {breadcrumb}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="m-0 text-xl font-semibold text-zinc-50">{title}</h1>
          {badges}
        </div>
        {subtitle && <p className="mt-1 text-sm text-zinc-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
