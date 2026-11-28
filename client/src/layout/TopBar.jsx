import { Link, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import ConnectionStatus from './ConnectionStatus';
import { cn } from '../utils/cn';

// Persistent top bar: brand mark on the left, main app link chips the user
// asked for, connection badge + a small overflow menu on the right. Always
// visible across routes; doesn't trap the user.
export default function TopBar() {
  const { links, linksNote } = useApp();
  const [open, setOpen] = useState(false);
  const loc = useLocation();

  // Close overflow whenever the route changes.
  useEffect(() => { setOpen(false); }, [loc.pathname]);

  const apps = links.filter((l) => l.kind === 'app');
  const fallbackApps = [
    { id: 'muapi', title: 'MuAPI', url: 'https://muapi-prompt-generator.d33pstatetech.workers.dev' },
    { id: 'replicate', title: 'Replicate', url: 'https://replicate-prompt-orchestrator.d33pstatetech.workers.dev' },
    { id: 'wavespeed', title: 'WaveSpeed', url: 'https://wavespeed-prompt-generator.d33pstatetech.workers.dev' },
    { id: 'prompt-atlas', title: 'Prompt Atlas', url: './prompt-atlas.html' },
  ];
  const headerApps = apps.length ? apps : fallbackApps;

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur supports-[backdrop-filter]:bg-zinc-950/80">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-3 sm:px-5">
        <Link to="/" className="flex flex-none items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400" aria-label="Generative AI Dashboard — home">
          <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600 text-zinc-950">
            <i className="fas fa-chart-simple text-sm"></i>
          </span>
          <span className="hidden text-sm font-semibold text-emerald-200 sm:inline">Dashboard</span>
        </Link>

        <nav aria-label="Quick app links" className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
          {headerApps.map((l) => (
            <a
              key={l.id}
              href={l.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex flex-none items-center gap-1 rounded-lg border border-emerald-700/40 bg-emerald-950/30 px-3 text-xs font-semibold text-emerald-100 hover:border-emerald-500 hover:bg-emerald-900/60 min-h-[36px]"
            >
              {l.title}
              <i aria-hidden="true" className="fas fa-arrow-up-right-from-square text-[10px]" />
            </a>
          ))}
        </nav>

        <div className="flex flex-none items-center gap-2">
          <ConnectionStatus />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label="More"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-emerald-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <i aria-hidden="true" className={cn('fas', open ? 'fa-xmark' : 'fa-ellipsis-vertical')} />
          </button>
          {open && (
            <div role="menu" className="absolute right-3 top-12 z-40 mt-2 w-56 rounded-lg border border-zinc-800 bg-zinc-950 p-1 shadow-xl">
              <Link to="/billing" role="menuitem" className="block rounded-md px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800">Billing</Link>
              <Link to="/loras" role="menuitem" className="block rounded-md px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800">LoRA library</Link>
              <Link to="/tools/mask" role="menuitem" className="block rounded-md px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800">Mask painter</Link>
              <a href="./prompt-atlas.html" role="menuitem" target="_blank" rel="noreferrer" className="block rounded-md px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800">Prompt Atlas ↗</a>
              {linksNote && <p className="px-3 py-2 text-[11px] text-zinc-500">{linksNote}</p>}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
