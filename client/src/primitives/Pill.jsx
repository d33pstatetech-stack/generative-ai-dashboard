import { cn } from '../utils/cn';

// Toggleable chip used for filter groups (provider, type, etc). Owns its own
// pressed-state styling and a 44px hit area so it stays tappable.
export default function Pill({ active, onToggle, label, value, disabled, className }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={!!active}
      className={cn(
        'inline-flex min-h-[44px] items-center rounded-full border px-3 text-xs font-medium transition-colors',
        active
          ? 'border-emerald-500 bg-emerald-600/90 text-white hover:bg-emerald-500'
          : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-emerald-500 hover:text-white',
        disabled && 'opacity-50',
        className,
      )}
    >
      {label}
      {value != null && <span className={cn('ml-1.5 rounded-full px-1.5 py-0.5 text-[10px]', active ? 'bg-white/15' : 'bg-zinc-800 text-zinc-400')}>{value}</span>}
    </button>
  );
}
