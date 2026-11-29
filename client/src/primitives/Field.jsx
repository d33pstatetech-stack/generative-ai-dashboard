import { forwardRef, useId } from 'react';
import { cn } from '../utils/cn';

// Form field primitive: label + input + helper text. Wires aria-labelledby /
// aria-describedby so the input always knows its name and any helper text.
export const Field = forwardRef(function Field(
  { label, helper, error, required, htmlFor: htmlForProp, className, children },
  ref,
) {
  const id = useId();
  const htmlFor = htmlForProp || id;
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      {label && (
        <label htmlFor={htmlFor} className="text-xs font-medium text-zinc-300">
          {label}{required && <span className="ml-1 text-amber-400" aria-hidden="true">*</span>}
        </label>
      )}
      {typeof children === 'function'
        ? children({ id: htmlFor, ref, 'aria-invalid': error || undefined, 'aria-describedby': helper ? `${id}-help` : undefined })
        : children}
      {helper && (
        <p id={`${id}-help`} className={cn('m-0 text-xs', error ? 'text-red-300' : 'text-zinc-500')}>
          {helper}
        </p>
      )}
    </div>
  );
});

export const Input = forwardRef(function Input({ className, invalid, ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        'block w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder-zinc-500',
        'min-h-[44px] focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/30',
        invalid && 'border-red-700 focus:border-red-500 focus:ring-red-500/30',
        className,
      )}
      {...rest}
    />
  );
});

export const Textarea = forwardRef(function Textarea({ className, rows = 3, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn(
        'block w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500',
        'focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/30',
        className,
      )}
      {...rest}
    />
  );
});

export const Select = forwardRef(function Select({ className, children, ...rest }, ref) {
  return (
    <select
      ref={ref}
      className={cn(
        'block w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100',
        'min-h-[44px] focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/30',
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
});
