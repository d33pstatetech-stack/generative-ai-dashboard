import { cn } from '../utils/cn';

// Status badge that pairs color with a glyph + label so the meaning is never
// communicated by color alone (color-blind safe). Variants: live (success),
// error, warn, info, neutral.
const STYLES = {
  live: 'bg-emerald-950/60 text-emerald-200 border-emerald-800/70',
  error: 'bg-red-950/60 text-red-200 border-red-800/70',
  warn: 'bg-amber-950/60 text-amber-200 border-amber-800/70',
  info: 'bg-sky-950/60 text-sky-200 border-sky-800/70',
  neutral: 'bg-zinc-900 text-zinc-300 border-zinc-700',
};

const ICONS = {
  live: 'fa-circle-check',
  error: 'fa-circle-xmark',
  warn: 'fa-triangle-exclamation',
  info: 'fa-circle-info',
  neutral: 'fa-circle',
};

export default function Badge({ variant = 'neutral', icon, label, className, title }) {
  const v = STYLES[variant] || STYLES.neutral;
  const i = icon || ICONS[variant] || ICONS.neutral;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-none',
        v,
        className,
      )}
      title={title}
    >
      <i aria-hidden="true" className={cn('fas', i, 'text-[10px]')} />
      <span>{label}</span>
    </span>
  );
}
