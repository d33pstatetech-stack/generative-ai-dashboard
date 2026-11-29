import { cn } from '../utils/cn';

// Lightweight spinning indicator. Hidden from assistive tech — only adjacent
// text announces the loading state. Visible scale respects reduced-motion via
// global rules in index.css.
export default function Spinner({ size = 14, className, label }) {
  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label}
      className={cn('spinner', className)}
      style={{ width: size, height: size }}
    />
  );
}
