import { NavLink } from 'react-router-dom';
import { cn } from '../utils/cn';

// Persistent sidebar (≥1024px). Two sections: Tools (the day-to-day pages)
// and Build (advanced/power-user pages). Active link sets aria-current="page"
// and the same active styling state regardless of which route section is
// hovered, so the eye reads the same accent everywhere.

const TOOLS = [
  { to: '/', label: 'Overview', icon: 'fa-gauge-high', end: true },
  { to: '/files', label: 'Files', icon: 'fa-folder-open' },
  { to: '/runs', label: 'Runs', icon: 'fa-clock-rotate-left' },
  { to: '/enhancements', label: 'Enhancements', icon: 'fa-wand-magic-sparkles' },
  { to: '/loras', label: 'LoRAs', icon: 'fa-layer-group' },
  { to: '/billing', label: 'Billing', icon: 'fa-credit-card' },
];

const BUILDS = [
  { to: '/tools/headshots', label: 'Headshots', icon: 'fa-scissors' },
  { to: '/tools/mask', label: 'Mask painter', icon: 'fa-paintbrush' },
];

function NavItem({ to, label, icon, end }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) => cn(
        'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
        'min-h-[40px]',
        isActive
          ? 'bg-emerald-950/60 text-emerald-100 ring-1 ring-emerald-700/50'
          : 'text-zinc-400 hover:bg-zinc-900 hover:text-white',
      )}
    >
      {({ isActive }) => (
        <>
          <i aria-hidden="true" className={cn('fas', icon, 'w-4 text-center text-xs', isActive ? 'text-emerald-300' : 'text-zinc-500 group-hover:text-zinc-300')} />
          <span className="flex-1 truncate">{label}</span>
          {isActive && <span aria-hidden="true" className="ml-auto h-2 w-2 rounded-full bg-emerald-400" />}
        </>
      )}
    </NavLink>
  );
}

export default function Sidebar() {
  return (
    <aside aria-label="Main navigation" className="hidden w-56 flex-none border-r border-zinc-800 bg-zinc-950 lg:block lg:sticky lg:top-14 lg:max-h-[calc(100vh-3.5rem)] lg:overflow-y-auto">
      <nav className="flex flex-col gap-6 p-4">
        <section aria-labelledby="nav-tools">
          <h2 id="nav-tools" className="m-0 mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Tools</h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {TOOLS.map((t) => (
              <li key={t.to}><NavItem {...t} /></li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="nav-build">
          <h2 id="nav-build" className="m-0 mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Build</h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {BUILDS.map((t) => (
              <li key={t.to}><NavItem {...t} /></li>
            ))}
          </ul>
        </section>
      </nav>
    </aside>
  );
}
