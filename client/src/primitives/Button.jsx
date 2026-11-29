import { forwardRef } from 'react';
import { cn } from '../utils/cn';

// Button vocabulary replaces the ad-hoc .btn / .btn-primary-sm / .btn-secondary
// mix. Variants share the same hit-area floor (44px) and focus ring; only the
// visual weight changes.
const VARIANTS = {
  primary: 'bg-emerald-600 text-white hover:bg-emerald-500 active:bg-emerald-700',
  secondary: 'bg-gray-800 text-gray-100 border border-gray-700 hover:border-emerald-500 hover:text-white',
  ghost: 'bg-transparent text-gray-300 hover:bg-gray-800 hover:text-white',
  danger: 'bg-red-900/70 text-red-100 border border-red-800 hover:bg-red-900 hover:text-white',
  outline: 'border border-gray-700 bg-transparent text-gray-300 hover:bg-gray-800 hover:text-white',
};

const SIZES = {
  sm: 'h-9 px-3 text-xs',
  md: 'min-h-[44px] px-4 text-sm',
  lg: 'min-h-[48px] px-5 text-sm',
  icon: 'min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-0',
};

export const Button = forwardRef(function Button(
  {
    variant = 'primary',
    size = 'md',
    type = 'button',
    block,
    busy,
    disabled,
    className,
    children,
    ...rest
  },
  ref,
) {
  const isDisabled = disabled || busy;
  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={busy || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        VARIANTS[variant] || VARIANTS.primary,
        SIZES[size] || SIZES.md,
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {busy && <span aria-hidden="true" className="spinner !border-white/40 !border-t-white !w-3.5 !h-3.5" />}
      {children}
    </button>
  );
});

export function IconButton({ children, label, className, ...rest }) {
  return (
    <Button variant="ghost" size="icon" aria-label={label} className={className} {...rest}>
      {children}
    </Button>
  );
}
