import { cn } from '../utils/cn';

// Skeleton placeholder for content we expect but haven't loaded. Use card /
// row variants under list grids; use text for thin copy rows.
export default function Skeleton({ variant = 'text', className }) {
  const shapes = {
    text: 'h-3 w-full rounded',
    title: 'h-4 w-2/3 rounded',
    avatar: 'h-10 w-10 rounded-full',
    card: 'h-24 w-full rounded-lg',
    tile: 'aspect-square w-full rounded-lg',
  };
  return (
    <span
      aria-hidden="true"
      className={cn('block bg-zinc-800/70 animate-pulse', shapes[variant] || shapes.text, className)}
    />
  );
}
