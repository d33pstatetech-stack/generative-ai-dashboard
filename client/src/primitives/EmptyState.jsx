import { cn } from '../utils/cn';
import { Button } from './Button';

// Friendly empty/zero/error state — always offers a next step when one
// exists (call to action button), so the page never feels like a dead end.
export default function EmptyState({ icon = 'fa-inbox', title, body, action, actionLabel, onAction, className }) {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-12 text-center',
        className,
      )}
    >
      <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800 text-emerald-300">
        <i className={cn('fas', icon, 'text-lg')} />
      </span>
      {title && <h3 className="m-0 text-sm font-semibold text-zinc-100">{title}</h3>}
      {body && <p className="m-0 max-w-md text-xs leading-relaxed text-zinc-400">{body}</p>}
      {action && (
        <Button variant="primary" size="md" onClick={onAction} className="mt-1">
          {actionLabel || action}
        </Button>
      )}
    </div>
  );
}
