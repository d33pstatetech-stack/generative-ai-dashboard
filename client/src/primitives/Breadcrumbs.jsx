import { Link } from 'react-router-dom';
import { cn } from '../utils/cn';

// Path breadcrumbs for the current page. Each crumb is a Link except the
// last, which is a span marked aria-current="page" so screen readers know
// navigation has ended here.
export default function Breadcrumbs({ items = [], className }) {
  if (!items.length) return null;
  return (
    <nav aria-label="Breadcrumb" className={cn('text-xs', className)}>
      <ol className="flex flex-wrap items-center gap-1 text-zinc-500">
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} className="flex items-center gap-1">
              {!last && it.to ? (
                <Link to={it.to} className="rounded px-1 text-emerald-300 hover:underline hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
                  {it.label}
                </Link>
              ) : (
                <span aria-current={last ? 'page' : undefined} className={cn('px-1', last && 'text-zinc-300')}>
                  {it.label}
                </span>
              )}
              {!last && <span aria-hidden="true" className="text-zinc-700">/</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
