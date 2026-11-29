import { NavLink } from 'react-router-dom';
import { cn } from '../utils/cn';

// Mobile (<1024px) bottom tab bar. Five primary destinations + a "More" tier
// covering the rest. Selected tab uses the emerald accent and a top border
// indicator; everything else is muted.
const PRIMARY = [
  { to: '/', label: 'Home', icon: 'fa-gauge-high', end: true },
  { to: '/files', label: 'Files', icon: 'fa-folder-open' },
  { to: '/runs', label: 'Runs', icon: 'fa-clock-rotate-left' },
  { to: '/enhancements', label: 'Enhance', icon: 'fa-wand-magic-sparkles' },
  { to: '/loras', label: 'LoRAs', icon: 'fa-layer-group' },
];

const SECONDARY = [
  { to: '/billing', label: 'Billing', icon: 'fa-credit-card' },
  { to: '/tools/headshots', label: 'Headshots', icon: 'fa-scissors' },
  { to: '/tools/mask', label: 'Mask', icon: 'fa-paintbrush' },
];

export default function BottomNav() {
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-800 bg-zinc-950/95 backdrop-blur lg:hidden">
      <ul className="m-0 flex list-none items-stretch justify-between gap-1 p-1">
        {PRIMARY.map((t) => (
          <li key={t.to} className="flex-1">
            <NavLink to={t.to} end={t.end} className={({ isActive }) => cn(
              'flex h-12 flex-col items-center justify-center gap-0.5 rounded-md text-[11px] font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400',
              isActive ? 'bg-emerald-950/60 text-emerald-100' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white',
            )}>
              {({ isActive }) => (
                <>
                  <i aria-hidden="true" className={cn('fas', t.icon, 'text-base', isActive && 'text-emerald-300')} />
                  <span className="leading-none">{t.label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
        <li className="flex-1">
          <details className="group h-12">
            <summary className={cn(
              'flex h-12 cursor-pointer list-none flex-col items-center justify-center gap-0.5 rounded-md text-[11px] font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400',
              'text-zinc-400 hover:bg-zinc-900 hover:text-white [&::-webkit-details-marker]:hidden',
            )}>
              <i aria-hidden="true" className="fas fa-ellipsis text-base"></i>
              <span className="leading-none">More</span>
            </summary>
            <div className="absolute inset-x-0 bottom-12 mb-1 grid grid-cols-3 gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-2 shadow-2xl">
              {SECONDARY.map((t) => (
                <NavLink key={t.to} to={t.to} className={({ isActive }) => cn(
                  'flex h-12 flex-col items-center justify-center gap-0.5 rounded-md text-[11px] font-medium',
                  isActive ? 'bg-emerald-950/60 text-emerald-100' : 'text-zinc-300 hover:bg-zinc-900',
                )}>
                  <i aria-hidden="true" className={cn('fas', t.icon, 'text-base')} />
                  <span className="leading-none">{t.label}</span>
                </NavLink>
              ))}
            </div>
          </details>
        </li>
      </ul>
    </nav>
  );
}
