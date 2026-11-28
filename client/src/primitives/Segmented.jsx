import { cn } from '../utils/cn';

// Segmented control: 2–5 mutually exclusive choices. Renders as role="radiogroup"
// so the single-select semantics clear to AT. Each option is a real radio
// input positioned off-screen — visual chip is the label.
export default function Segmented({ value, onChange, options, ariaLabel, className, size = 'md' }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/50 p-1', className)}>
      {options.map((o) => {
        const active = value === o.value;
        return (
          <label
            key={o.value}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-md font-medium transition-colors select-none',
              size === 'sm' ? 'min-h-[32px] px-2.5 text-xs' : 'min-h-[40px] px-3 text-sm',
              active ? 'bg-zinc-800 text-white shadow-inner' : 'text-zinc-400 hover:text-white',
            )}
          >
            <input
              type="radio"
              name={ariaLabel || 'segmented'}
              value={o.value}
              checked={active}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.icon && <i aria-hidden="true" className={cn('fas', o.icon, 'text-xs')} />}
            <span>{o.label}</span>
          </label>
        );
      })}
    </div>
  );
}
