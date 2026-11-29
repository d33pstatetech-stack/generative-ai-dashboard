import { Link, useLocation } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import ConnectionStatus from './ConnectionStatus';
import { cn } from '../utils/cn';
import { Dropdown, DropdownSection, DropdownLink, DropdownExternal, DropdownDivider } from '../primitives/Dropdown';

// Persistent top bar: brand, app link pills (horizontal scrollable on narrow),
// full-route More dropdown, connection badge.

const APP_FALLBACKS = [
  { id: 'muapi', title: 'MuAPI', url: 'https://muapi-prompt-generator.d33pstatetech.workers.dev' },
  { id: 'replicate', title: 'Replicate', url: 'https://replicate-prompt-orchestrator.d33pstatetech.workers.dev' },
  { id: 'wavespeed', title: 'WaveSpeed', url: 'https://wavespeed-prompt-generator.d33pstatetech.workers.dev' },
  { id: 'lora-studio', title: 'LoRA Studio', url: 'https://lora-studio.d33pstatetech.workers.dev' },
  { id: 'prompt-atlas', title: 'Prompt Atlas', url: '/prompt-atlas.html' },
];

const ROUTES_SECTION = [
  { to: '/', label: 'Overview', icon: 'fa-gauge-high', end: true },
  { to: '/files', label: 'Files', icon: 'fa-folder-open' },
  { to: '/runs', label: 'Runs', icon: 'fa-clock-rotate-left' },
  { to: '/enhancements', label: 'Enhancements', icon: 'fa-wand-magic-sparkles' },
  { to: '/loras', label: 'LoRAs', icon: 'fa-layer-group' },
  { to: '/billing', label: 'Billing', icon: 'fa-credit-card' },
];

const TOOLS_SECTION = [
  { to: '/tools/headshots', label: 'Headshots', icon: 'fa-scissors' },
  { to: '/tools/mask', label: 'Mask painter', icon: 'fa-paintbrush' },
];

export default function TopBar() {
  const { links, linksNote } = useApp();
  const apps = links.filter((l) => l.kind === 'app');
  const headerApps = apps.length ? apps : APP_FALLBACKS;
  const loc = useLocation();
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur supports-[backdrop-filter]:bg-zinc-950/80">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-3 sm:px-5">
        <Link
          to="/"
          className="flex flex-none items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          aria-label="Generative AI Dashboard — home"
        >
          <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600 text-zinc-950">
            <i className="fas fa-chart-simple text-sm" />
          </span>
          <span className="hidden text-sm font-semibold text-emerald-200 sm:inline">Dashboard</span>
        </Link>

        <nav aria-label="Quick app links" className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
          {headerApps.map((l) => (
            <a
              key={l.id}
              href={l.url}
              target={String(l.url).startsWith('/') ? undefined : '_blank'}
              rel="noreferrer"
              className="inline-flex flex-none items-center gap-1 rounded-lg border border-emerald-700/40 bg-emerald-950/30 px-3 text-xs font-semibold text-emerald-100 hover:border-emerald-500 hover:bg-emerald-900/60 min-h-[36px]"
            >
              {l.title}
              <i aria-hidden="true" className="fas fa-arrow-up-right-from-square text-[10px]" />
            </a>
          ))}
          {linksNote && <span className="flex-none text-[11px] text-zinc-500">{linksNote}</span>}
        </nav>

        <div className="flex flex-none items-center gap-2">
          <ConnectionStatus />
          <NavDropdown />
        </div>
      </div>
    </header>
  );
}

function NavDropdown() {
  const [open, setOpen] = useState(false);
  return (
    <Dropdown
      align="right"
      trigger={open ? <>Menu <span className="sr-only">(open)</span></> : 'Menu'}
    >
      {({ itemsRef, onPick }) => (
        <>
          <DropdownSection title="Workspace">
            {ROUTES_SECTION.map((r, i) => (
              <DropdownLink
                key={r.to}
                to={r.to}
                end={r.end}
                icon={r.icon}
                label={r.label}
                itemsRef={(el) => { itemsRef.current[i] = el; }}
              />
            ))}
          </DropdownSection>
          <DropdownDivider />
          <DropdownSection title="Tools">
            {TOOLS_SECTION.map((t, i) => (
              <DropdownLink
                key={t.to}
                to={t.to}
                icon={t.icon}
                label={t.label}
                itemsRef={(el) => { itemsRef.current[ROUTES_SECTION.length + i] = el; }}
              />
            ))}
          </DropdownSection>
          <DropdownDivider />
          <DropdownSection title="Help">
            <DropdownExternal href="/prompt-atlas.html" icon="fa-book-open" label="Prompt Atlas" itemsRef={(el) => { itemsRef.current[ROUTES_SECTION.length + TOOLS_SECTION.length] = el; }} />
          </DropdownSection>
        </>
      )}
    </Dropdown>
  );
}
