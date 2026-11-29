import { useState } from 'react';
import { cn } from '../../utils/cn';
import { KIND } from './fileKinds';

// Self-loading folder tree (left-hand sidebar in Tree mode). Each node knows
// its children on demand: hitting the chevron triggers `onLoadFolders(prefix)`
// and stores the result locally. Currently-selected prefix sets aria-current.

function FolderRow({ name, depth, expanded, busy, hasChildren, childCount, onToggle, onPick, current, prefix }) {
  const fullPrefix = prefix ? prefix + '/' + name : name;
  const isCurrent = current === fullPrefix + '/' || current === fullPrefix;
  return (
    <div className={cn('group flex items-stretch gap-0.5', isCurrent && 'rounded-md bg-emerald-950/40')}>
      <button
        type="button"
        onClick={() => onToggle(fullPrefix)}
        aria-label={expanded ? 'Collapse' : 'Expand'}
        disabled={!hasChildren && childCount === null}
        className={cn('flex h-9 w-7 flex-none items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-40')}
      >
        {expanded
          ? <i aria-hidden="true" className="fas fa-chevron-down text-[11px]" />
          : <i aria-hidden="true" className="fas fa-chevron-right text-[11px]" />}
      </button>
      <button
        type="button"
        onClick={() => onPick(fullPrefix)}
        aria-current={isCurrent ? 'page' : undefined}
        className={cn(
          'flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-sm transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400',
          isCurrent ? 'text-emerald-100' : 'text-zinc-300',
        )}
      >
        <i aria-hidden="true" className={cn('fas', expanded ? 'fa-folder-open' : 'fa-folder', 'text-xs', isCurrent ? 'text-amber-300' : 'text-amber-400/80')} />
        <span className="truncate" title={name}>{name}</span>
        {childCount != null && (
          <span className="ml-auto flex-none rounded-full bg-zinc-800 px-1.5 py-px text-[10px] font-medium text-zinc-400">{childCount}</span>
        )}
      </button>
      {busy && <span aria-hidden="true" className="spinner" />}
    </div>
  );
}

function Row({ prefix, depth, expandedNodes, busyNodes, current, onToggle, onPick }) {
  const name = prefix.split('/').filter(Boolean).pop() || 'root';
  return (
    <li role="treeitem" aria-expanded={!!expandedNodes[prefix]}>
      <FolderRow
        name={name}
        depth={depth}
        prefix=""
        expanded={!!expandedNodes[prefix]}
        busy={!!busyNodes[prefix]}
        hasChildren
        onToggle={onToggle}
        onPick={onPick}
        current={current}
      />
      {expandedNodes[prefix] && (
        <div role="group" className="ml-3 mt-0.5 border-l border-zinc-800 pl-2">
          {/* Children render below via Node (recursive) */}
        </div>
      )}
    </li>
  );
}

export default function FolderTree({ root = '', current = '', onPick, onLoadFolders, getCachedFolders }) {
  const [expanded, setExpanded] = useState({ '': true });
  const [busy, setBusy] = useState({});
  const [children, setChildren] = useState({ '': getCachedFolders?.('') || [] });

  const toggle = async (prefix) => {
    const isOpen = !!expanded[prefix];
    setExpanded((e) => ({ ...e, [prefix]: !isOpen }));
    if (!isOpen && !children[prefix]) {
      setBusy((b) => ({ ...b, [prefix]: true }));
      try {
        const list = await onLoadFolders?.(prefix);
        setChildren((c) => ({ ...c, [prefix]: list || [] }));
      } finally {
        setBusy((b) => ({ ...b, [prefix]: false }));
      }
    }
  };

  const pick = (prefix) => {
    onPick?.(prefix ? prefix + '/' : '');
  };

  // Recursive rendering of children as expandable folders
  function Node({ prefix, depth }) {
    const subs = children[prefix] || [];
    if (!subs.length && depth > 0) return null;
    return (
      <ul role="group" className="m-0 flex list-none flex-col gap-0.5 p-0">
        {depth === 0 && (
          <li>
            <button
              type="button"
              onClick={() => pick('')}
              aria-current={current === '' ? 'page' : undefined}
              className={cn(
                'flex h-9 min-w-0 w-full items-center gap-2 rounded-md px-2 text-left text-sm transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400',
                current === '' ? 'bg-emerald-950/40 text-emerald-100' : 'text-zinc-300',
              )}
            >
              <i aria-hidden="true" className="fas fa-folder-tree text-xs text-amber-400/80" />
              <span className="truncate">R2</span>
            </button>
          </li>
        )}
        {subs.map((folder) => {
          const sub = prefix ? `${prefix}/${folder}` : folder;
          const isOpen = !!expanded[sub];
          const isCurrent = current === sub + '/';
          return (
            <li key={folder} role="treeitem" aria-expanded={isOpen}>
              <div className={cn('group flex items-stretch gap-0.5', isCurrent && 'rounded-md bg-emerald-950/40')}>
                <button
                  type="button"
                  onClick={() => toggle(sub)}
                  aria-label={isOpen ? 'Collapse' : 'Expand'}
                  className="flex h-9 w-7 flex-none items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <i aria-hidden="true" className={'fas ' + (isOpen ? 'fa-chevron-down' : 'fa-chevron-right') + ' text-[11px]'} />
                </button>
                <button
                  type="button"
                  onClick={() => pick(sub)}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={cn(
                    'flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-sm transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400',
                    isCurrent ? 'text-emerald-100' : 'text-zinc-300',
                  )}
                >
                  <i aria-hidden="true" className={cn('fas', isOpen ? 'fa-folder-open' : 'fa-folder', 'text-xs text-amber-400/80')} />
                  <span className="truncate" title={folder}>{folder.replace(prefix + '/', '')}</span>
                </button>
                {busy[sub] && <span aria-hidden="true" className="spinner" />}
              </div>
              {isOpen && (
                <Node prefix={sub} depth={depth + 1} />
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <aside aria-label="Folder tree" className="hidden w-full max-w-xs overflow-y-auto border-r border-zinc-800 bg-zinc-950 p-3 lg:block">
      <header className="mb-2 flex items-center justify-between gap-2">
        <h2 className="m-0 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Folders</h2>
        <button type="button" onClick={() => pick('')} className="text-[11px] font-medium text-emerald-300 hover:text-white">All</button>
      </header>
      <Node prefix="" depth={0} />
    </aside>
  );
}
